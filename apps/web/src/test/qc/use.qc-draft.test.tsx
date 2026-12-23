/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { Provider } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";

const drafts = new Map<string, object>();
/** `reads` and `writes`: null answers at once. A list holds each start, and the test ends it. */
const storage: { available: boolean; reads: { key: string; end: () => void }[] | null; writes: (() => void)[] | null } = { available: true, reads: null, writes: null };
vi.mock("@/lib/draft-store", () => ({
  readDraft: async (key: string, parse: (value: unknown) => object | null) => {
    const value = drafts.has(key) ? parse(drafts.get(key)) : null;
    if (storage.reads) await new Promise<void>((end) => { storage.reads!.push({ key, end }); });
    return { available: storage.available, value };
  },
  writeDraft: async (key: string, value: object) => {
    if (storage.writes) await new Promise<void>((end) => { storage.writes!.push(end); });
    if (storage.available) drafts.set(key, value);
    return storage.available;
  },
  removeDraft: async (key: string) => { drafts.delete(key); return storage.available; },
}));

import { currentUserAtom } from "@/features/auth/auth.store";
import { removeQCDraft, useQCDraft } from "@/features/qc/use.qc-draft";
import { signInWith, testUser } from "../purchase/tracking/render-with-store";

type Values = { qty: string };
const START: Values = { qty: "" };
const parse = (value: unknown) => value as Values;

function mount({ user = "user-1", lot = "lot-1", paused = false }: { user?: string; lot?: string; paused?: boolean } = {}) {
  const store = signInWith([]);
  store.set(currentUserAtom, { ...testUser([]), id: user });
  return renderHook((props: { lot: string; paused: boolean }) => {
    const [values, setValues] = useState(START);
    const draft = useQCDraft({ form: "count", lot: props.lot, values, dirty: values.qty !== "", paused: props.paused, sending: false, parse, onRestore: setValues });
    return { values, setValues, ...draft };
  }, { wrapper: ({ children }) => <Provider store={store}>{children}</Provider>, initialProps: { lot, paused } });
}
const ready = (view: ReturnType<typeof mount>) => waitFor(() => expect(view.result.current.kept).toBe(true));
const enter = (view: ReturnType<typeof mount>, qty: string) => act(() => view.result.current.setValues({ qty }));

beforeEach(() => {
  drafts.clear();
  Object.assign(storage, { available: true, reads: null, writes: null });
});

describe("useQCDraft (final-decision BR21)", () => {
  it("keeps the entries of a closed form and shows them at the next open (AC22)", async () => {
    const first = mount();
    await ready(first);
    expect(first.result.current.restored).toBe(false);
    enter(first, "40");
    first.unmount();

    const second = mount();
    await ready(second);
    expect(second.result.current).toMatchObject({ values: { qty: "40" }, restored: true });
  });

  it("writes after a pause, so a reload keeps the entries too", async () => {
    const view = mount();
    await ready(view);
    enter(view, "4");
    enter(view, "40");
    expect(drafts.size).toBe(0);
    await waitFor(() => expect([...drafts.values()]).toEqual([{ qty: "40" }]));
  });

  it("shows nothing after a save, also while the form still holds the saved entries (AC23)", async () => {
    const view = mount();
    await ready(view);
    enter(view, "40");
    act(() => view.result.current.clear());
    view.unmount();
    expect(drafts.size).toBe(0);
  });

  it("removes the draft of a form that the user emptied", async () => {
    drafts.set("qc:user-1:count:lot-1", { qty: "40" });
    const view = mount();
    await waitFor(() => expect(view.result.current.restored).toBe(true));
    enter(view, "");
    view.unmount();
    expect(drafts.size).toBe(0);
  });

  it("gives another account and another lot their own entries (AC23)", async () => {
    const first = mount();
    await ready(first);
    enter(first, "40");
    first.unmount();
    const other = mount({ user: "user-2" });
    await ready(other);
    expect(other.result.current).toMatchObject({ values: START, restored: false });
    other.unmount();
    const lot = mount({ lot: "lot-2" });
    await ready(lot);
    expect(lot.result.current.values).toEqual(START);
  });

  it("keeps the entries of the lot that the user left", async () => {
    const view = mount();
    await ready(view);
    enter(view, "40");
    act(() => { view.result.current.setValues(START); view.rerender({ lot: "lot-2", paused: false }); });
    await ready(view);
    expect(drafts.get("qc:user-1:count:lot-1")).toEqual({ qty: "40" });
    expect(view.result.current.values).toEqual(START);
  });

  it("waits while a save has an unknown result", async () => {
    drafts.set("qc:user-1:count:lot-1", { qty: "40" });
    const view = mount({ paused: true });
    await act(async () => { await Promise.resolve(); });
    expect(view.result.current).toMatchObject({ values: START, kept: false, restored: false });
  });

  it("does not replace entries that the form shows before the read ended, such as those of a sent save", async () => {
    drafts.set("qc:user-1:count:lot-1", { qty: "40" });
    const view = mount();
    enter(view, "5");
    await ready(view);
    expect(view.result.current).toMatchObject({ values: { qty: "5" }, restored: false });
  });

  describe("a draft that the shown stage does not take (FE-r2 F3)", () => {
    const KEY = "qc:user-1:count:lot-1";
    const written = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
    /** The stage takes only numbers that start with `takes`. */
    function mountStage(takes: string) {
      const store = signInWith([]);
      store.set(currentUserAtom, { ...testUser([]), id: "user-1" });
      return renderHook((props: { takes: string }) => {
        const [values, setValues] = useState(START);
        const draft = useQCDraft({
          form: "count", lot: "lot-1", values, dirty: values.qty !== "", paused: false, sending: false, parse, onRestore: setValues,
          fit: (stored) => (stored.qty.startsWith(props.takes) ? stored : null),
        });
        return { values, setValues, ...draft };
      }, { wrapper: ({ children }) => <Provider store={store}>{children}</Provider>, initialProps: { takes } });
    }

    it("stays stored through an open and a close, and says nothing", async () => {
      drafts.set(KEY, { qty: "40" });
      const view = mountStage("9");
      await waitFor(() => expect(view.result.current.kept).toBe(true));
      await written();
      expect(view.result.current).toMatchObject({ values: START, restored: false });
      view.unmount();
      expect(drafts.get(KEY)).toEqual({ qty: "40" });
    });

    it("goes away when the user types, and at a clear", async () => {
      drafts.set(KEY, { qty: "40" });
      const typed = mountStage("9");
      await waitFor(() => expect(typed.result.current.kept).toBe(true));
      act(() => typed.result.current.setValues({ qty: "95" }));
      typed.unmount();
      expect(drafts.get(KEY)).toEqual({ qty: "95" });

      drafts.set(KEY, { qty: "40" });
      const cleared = mountStage("9");
      await waitFor(() => expect(cleared.result.current.kept).toBe(true));
      act(() => cleared.result.current.clear());
      cleared.unmount();
      expect(drafts.size).toBe(0);
    });

    it("changeStage keeps the shown entries, and gives them back when their stage returns", async () => {
      const view = mountStage("4");
      await waitFor(() => expect(view.result.current.kept).toBe(true));
      act(() => view.result.current.setValues({ qty: "40" }));
      view.rerender({ takes: "9" });
      let back: Values | null = null;
      act(() => { back = view.result.current.changeStage(); view.result.current.setValues(START); });
      expect(back).toBeNull();
      await written();
      expect(drafts.get(KEY)).toEqual({ qty: "40" });
      view.rerender({ takes: "4" });
      act(() => { back = view.result.current.changeStage(); });
      expect(back).toEqual({ qty: "40" });
      expect(view.result.current.restored).toBe(true);
    });
  });

  it("reads once per visit: an unknown result that ends starts no second read (FE-r2 F4)", async () => {
    const view = mount();
    await ready(view);
    enter(view, "40");
    view.rerender({ lot: "lot-1", paused: true });
    act(() => view.result.current.setValues(START));
    drafts.set("qc:user-1:count:lot-1", { qty: "40" });
    view.rerender({ lot: "lot-1", paused: false });
    await act(async () => { await Promise.resolve(); });
    expect(view.result.current).toMatchObject({ values: START, restored: false });
  });

  it.each([
    ["a confirmed save leaves them out of the storage", false, []], ["a sure refusal makes them a draft again", true, [["qc:user-1:count:lot-1", { qty: "40" }]]],
  ])("the entries of an unknown result: %s (FE-r2 F4)", async (_name, refused, stored) => {
    const view = mount();
    await ready(view);
    enter(view, "40");
    view.rerender({ lot: "lot-1", paused: true });
    expect([...drafts]).toEqual([["qc:user-1:count:lot-1", { qty: "40" }]]);
    // The write of the send ends. The page removes the draft with each confirmed save, also after a resend outside this form.
    await act(async () => { await Promise.resolve(); });
    drafts.clear();
    if (refused) act(() => view.result.current.resume());
    view.rerender({ lot: "lot-1", paused: false });
    view.unmount();
    expect([...drafts]).toEqual(stored);
  });

  it("without storage it keeps nothing and says so", async () => {
    storage.available = false;
    const view = mount();
    enter(view, "40");
    await act(async () => { await Promise.resolve(); });
    expect(view.result.current).toMatchObject({ kept: false, restored: false });
  });

  // One visit is one key from open to close or lot change. Its phases are in the comment of the hook.
  describe("FE-r3 the visit of a lot", () => {
    const A = "qc:user-1:count:lot-1";
    const B = "qc:user-1:count:lot-2";
    type Props = { lot: string; busy: boolean; unknown: boolean; takes: string };
    const OPEN: Props = { lot: "lot-1", busy: false, unknown: false, takes: "" };
    const tick = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    /** Longer than the delay of a write. */
    const pause = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
    const endRead = async (index: number) => { storage.reads![index]!.end(); await tick(); };

    function open(props: Partial<Props> = {}) {
      const store = signInWith([]);
      store.set(currentUserAtom, { ...testUser([]), id: "user-1" });
      const view = renderHook((shown: Props) => {
        const [values, setValues] = useState(START);
        const draft = useQCDraft({
          form: "count", lot: shown.lot, values, dirty: values.qty !== "", paused: shown.unknown, sending: shown.busy, parse, onRestore: setValues,
          fit: (stored) => (stored.qty.startsWith(shown.takes) ? stored : null),
        });
        return { values, setValues, ...draft };
      }, { wrapper: ({ children }) => <Provider store={store}>{children}</Provider>, initialProps: { ...OPEN, ...props } });
      let now = { ...OPEN, ...props };
      return {
        now: () => view.result.current,
        set: (next: Partial<Props>) => { now = { ...now, ...next }; view.rerender(now); },
        type: (qty: string) => act(() => view.result.current.setValues({ qty })),
        /** The dialog shows another lot, which starts empty. */
        choose: (lot: string) => act(() => { view.result.current.setValues(START); now = { ...now, lot }; view.rerender(now); }),
        close: view.unmount,
      };
    }

    describe("the read has not ended", () => {
      beforeEach(() => { storage.reads = []; });

      it("BR20 the form waits: nothing that the form holds before the read is written, by a pause, a send, or a close", async () => {
        drafts.set(A, { qty: "7" });
        const visit = open();
        expect(visit.now()).toMatchObject({ opening: true, kept: false, restored: false });
        visit.type("40");
        await pause();
        expect([...drafts]).toEqual([[A, { qty: "7" }]]);
        visit.set({ busy: true });
        visit.close();
        await endRead(0);
        await pause();
        expect([...drafts]).toEqual([[A, { qty: "7" }]]);
      });

      it("BR20 the end of the read opens the form with the draft", async () => {
        drafts.set(A, { qty: "7" });
        const visit = open();
        await pause();
        expect(visit.now()).toMatchObject({ opening: true, values: START });
        await endRead(0);
        expect(visit.now()).toMatchObject({ opening: false, values: { qty: "7" }, restored: true, kept: true, failed: false });
      });

      it("BR20 a read that fails opens an empty form and says so", async () => {
        storage.available = false;
        const visit = open();
        expect(visit.now()).toMatchObject({ opening: true, failed: false });
        await endRead(0);
        expect(visit.now()).toMatchObject({ opening: false, failed: true, kept: false, values: START });
      });

      it("a form that opens on a save with an unknown result waits for no read, and the read fills nothing", async () => {
        drafts.set(A, { qty: "7" });
        const visit = open({ unknown: true });
        expect(visit.now().opening).toBe(false);
        await endRead(0);
        expect(visit.now()).toMatchObject({ values: START, opening: false, restored: false });
        visit.set({ unknown: false });
        expect(visit.now().opening).toBe(false);
      });

      it("F2 lot A, B, and A again: a close before the second read of A ends keeps the draft of A", async () => {
        drafts.set(A, { qty: "40" });
        const visit = open();
        await endRead(0);
        expect(visit.now().restored).toBe(true);
        visit.choose("lot-2");
        visit.choose("lot-1");
        // The second read of A starts after the last write of its first visit.
        await tick();
        expect(storage.reads!.map(({ key }) => key)).toEqual([A, B, A]);
        expect(visit.now()).toMatchObject({ kept: false, restored: false });
        await pause();
        visit.close();
        await endRead(1);
        await endRead(2);
        expect([...drafts]).toEqual([[A, { qty: "40" }]]);
      });

      it("F2 the second read of A fills the form again", async () => {
        drafts.set(A, { qty: "40" });
        const visit = open();
        await endRead(0);
        visit.choose("lot-2");
        visit.choose("lot-1");
        await endRead(1);
        expect(visit.now().values).toEqual(START);
        await endRead(2);
        expect(visit.now()).toMatchObject({ values: { qty: "40" }, restored: true, kept: true });
      });

      it("a clear removes the draft, and the read brings nothing back", async () => {
        drafts.set(A, { qty: "40" });
        const visit = open();
        act(() => visit.now().clear());
        await endRead(0);
        expect(visit.now()).toMatchObject({ values: START, restored: false });
        visit.close();
        expect(drafts.size).toBe(0);
      });

      it("the first render of another lot can still hold the entries of the lot before it: they never become its draft", async () => {
        const visit = open();
        await endRead(0);
        visit.type("40");
        visit.set({ lot: "lot-2" });
        let back: Values | null = START;
        act(() => { back = visit.now().changeStage(); visit.now().setValues(START); });
        expect(back).toBeNull();
        await pause();
        visit.close();
        expect([...drafts]).toEqual([[A, { qty: "40" }]]);
      });
    });

    it("F1 a send stores the typed entries at once, and a lost answer and a lost session keep them", async () => {
      const visit = open();
      await tick();
      visit.type("40");
      visit.set({ busy: true });
      expect(drafts.get(A)).toEqual({ qty: "40" });
      visit.set({ busy: false, unknown: true });
      expect(visit.now()).toMatchObject({ values: { qty: "40" }, restored: false });
      visit.close();
      await pause();
      expect([...drafts]).toEqual([[A, { qty: "40" }]]);

      const next = open();
      await tick();
      expect(next.now()).toMatchObject({ values: { qty: "40" }, restored: true });
    });

    it("F1 a confirmed save removes the entries for good", async () => {
      const visit = open();
      await tick();
      visit.type("40");
      visit.set({ busy: true });
      visit.set({ busy: false });
      act(() => { visit.now().clear(); visit.now().setValues(START); });
      await pause();
      expect(visit.now()).toMatchObject({ values: START, restored: false });
      visit.close();
      expect(drafts.size).toBe(0);
    });

    it("F3 a send without typing and its refusal leave the draft of another stage alone", async () => {
      drafts.set(A, { qty: "40" });
      const visit = open({ takes: "9" });
      await tick();
      visit.set({ busy: true });
      visit.set({ busy: false });
      act(() => visit.now().resume());
      await pause();
      visit.close();
      expect([...drafts]).toEqual([[A, { qty: "40" }]]);
    });

    it("BR20 says that a draft of another stage is not used, until a clear or another lot", async () => {
      drafts.set(A, { qty: "40" });
      const visit = open({ takes: "9" });
      await tick();
      expect(visit.now()).toMatchObject({ unused: true, restored: false, values: START });
      visit.type("95");
      await pause();
      // The first new entry took its place.
      expect([...drafts]).toEqual([[A, { qty: "95" }]]);
      expect(visit.now().unused).toBe(true);
      act(() => visit.now().clear());
      expect(visit.now().unused).toBe(false);

      drafts.set(A, { qty: "40" });
      const other = open({ takes: "9" });
      await tick();
      expect(other.now().unused).toBe(true);
      other.choose("lot-2");
      await tick();
      expect(other.now().unused).toBe(false);
    });

    it("BR20 a stage that changes says that the typed entries are not used, and says nothing for an empty form", async () => {
      const visit = open({ takes: "4" });
      await tick();
      act(() => void visit.now().changeStage());
      expect(visit.now().unused).toBe(false);
      visit.type("40");
      visit.set({ takes: "9" });
      act(() => { visit.now().changeStage(); visit.now().setValues(START); });
      expect(visit.now().unused).toBe(true);
    });

    it.each([["the form", () => undefined], ["the page", () => void removeQCDraft(A)]])("F1 a write that is on its way when the save is confirmed does not outlive the removal by %s", async (by, remove) => {
      storage.writes = [];
      const visit = open();
      await tick();
      visit.type("40");
      visit.set({ busy: true });
      expect(storage.writes).toHaveLength(1);
      if (by === "the form") act(() => visit.now().clear());
      else remove();
      visit.close();
      storage.writes[0]!();
      await tick();
      expect(drafts.size).toBe(0);
    });

    it("a visit reads after the writes of the visit before it", async () => {
      storage.writes = [];
      const first = open();
      await tick();
      first.type("40");
      first.close();
      const second = open();
      const [endWrite] = storage.writes;
      storage.writes = null;
      endWrite!();
      await tick();
      expect(second.now()).toMatchObject({ values: { qty: "40" }, restored: true });
    });

    it("the answer that unlocks the form writes nothing before the page tells what it was", async () => {
      const visit = open();
      await tick();
      visit.type("40");
      visit.set({ busy: true });
      // The page removes the draft with the answer; the form hears of it later, or closes first.
      void removeQCDraft(A);
      visit.set({ busy: false });
      await pause();
      visit.close();
      expect(drafts.size).toBe(0);
    });

    it("a refused save that the user empties leaves no draft", async () => {
      const visit = open();
      await tick();
      visit.type("40");
      visit.set({ busy: true });
      visit.set({ busy: false });
      act(() => visit.now().resume());
      visit.type("");
      visit.close();
      // The removal runs after the write of the send.
      await tick();
      expect(drafts.size).toBe(0);
    });

    it("a stage that changes with the refusal, before the refusal is told, keeps the sent entries for their stage", async () => {
      const visit = open({ takes: "4" });
      await tick();
      visit.type("40");
      visit.set({ busy: true });
      visit.set({ busy: false, takes: "9" });
      let back: Values | null = START;
      act(() => { back = visit.now().changeStage(); visit.now().resume(); visit.now().setValues(START); });
      expect(back).toBeNull();
      await pause();
      expect([...drafts]).toEqual([[A, { qty: "40" }]]);
      visit.set({ takes: "4" });
      act(() => { back = visit.now().changeStage(); });
      expect(back).toEqual({ qty: "40" });
    });

    it("entries that end before their write leave the draft of another stage alone", async () => {
      drafts.set(A, { qty: "40" });
      const visit = open({ takes: "9" });
      await tick();
      visit.type("95");
      visit.type("");
      visit.close();
      expect([...drafts]).toEqual([[A, { qty: "40" }]]);
    });

    it("a write that fails says that the form keeps nothing", async () => {
      const visit = open();
      await tick();
      expect(visit.now().kept).toBe(true);
      storage.available = false;
      visit.type("40");
      visit.set({ busy: true });
      await tick();
      expect(visit.now()).toMatchObject({ kept: false, failed: false });
    });
  });
});
