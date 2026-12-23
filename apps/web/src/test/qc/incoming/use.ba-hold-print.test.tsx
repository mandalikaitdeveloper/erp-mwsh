/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { Provider } from "jotai";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponseQCDecisionPhotoLinksDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";

vi.mock("@/features/qc/incoming/incoming-decision.service", () => ({ decisionPhotoLinks: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { MakeQueryClient } from "@/lib/query";
import { actAsGenerationAtom } from "@/features/auth/auth.store";
import { decisionPhotoLinks } from "@/features/qc/incoming/incoming-decision.service";
import { detail } from "@/features/qc/incoming/incoming.service";
import { useActionBaPrint, useBaHoldRender } from "@/features/qc/incoming/use.ba-hold-print";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { errorAtom } from "@/shared/store";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

type Wire = Record<string, unknown>;

/** The test client turns retries off; pass `MakeQueryClient()` for the retry rule of the app. */
function mount(client?: QueryClient) {
  return mountHook(() => useBaHoldRender(), client);
}
function mountHook<T>(hook: () => T, client: QueryClient = setupQueryClient().client) {
  const store = signInWith(["qc:incoming:read"]);
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
  return { client, store, ...renderHook(hook, { wrapper }) };
}
function source(defects: Wire[] = [wireDefect(1, 6, "Tutup bocor"), wireDefect(2, 3, "Cetakan miring")], hold: Wire = {}, decisions: Wire[] = []) {
  const incoming = incomingWith([wireLot("lot-0012", { sampling_plan: planFields, decisions: [...decisions, { ...wireHold(), defects, ...hold }] })]);
  const item = incoming.items![0]!;
  const lot = item.lots[0]!;
  return { incoming, item, lot, hold: lot.decisions.at(-1)! };
}
const linksOf = (...slugs: string[]): ResponseQCDecisionPhotoLinksDTO => ({
  photos: slugs.map((slug) => ({ slug, url: `https://files.example.com/${slug}.jpg?sig=1`, expires_at: new Date() })),
});
/** Each call as [Incoming slug, decision slug]; the third argument is the identity check of the read. */
const calls = () => vi.mocked(decisionPhotoLinks).mock.calls.map(([slug, decision, isCurrent]) => [slug, decision, typeof isCurrent]);
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("useBaHoldRender (FRM-QC-11 III Dokumentasi, final-decision BR52)", () => {
  it("AC69: reads the links of every photo of the decision in one call and prints the photos", async () => {
    vi.mocked(decisionPhotoLinks).mockResolvedValue(linksOf("photo-1", "photo-2", "photo-3"));
    const { result, client } = mount();
    const data = source([wireDefect(1, 6, "Tutup bocor"), { ...wireDefect(2, 3, "Cetakan miring"), photos: [
      { slug: "photo-2", position: 1, original_name: "a.jpg" }, { slug: "photo-3", position: 2, original_name: "b.jpg" },
    ] }]);

    const html = await result.current(data);

    expect(calls()).toEqual([[data.incoming.slug, "qcd-hold", "function"]]);
    expect(html.match(/<img /g)).toHaveLength(3);
    expect(html).toContain('<img src="https://files.example.com/photo-1.jpg?sig=1" alt="Foto 1. Tutup bocor"');
    expect(html).toContain('<img src="https://files.example.com/photo-3.jpg?sig=1" alt="Foto 3. Cetakan miring"');
    // A link ends after a few minutes, so the print keeps none.
    await vi.waitFor(() => expect(client.getQueryCache().getAll()).toEqual([]));
  });

  it("AC73: a held rest asks the first decision once and prints its two photos in order, not the photo of the Hold's SORTING line", async () => {
    vi.mocked(decisionPhotoLinks).mockResolvedValue(linksOf("photo-b", "photo-a"));
    const { result } = mount();
    const first = wireDecision("qcd-first", { result: "RELEASED", sample_defect_qty: 9, sampling_plan: planFields, defects: [{ ...wireDefect(1, 9, "Tutup bocor"), photos: [
      { slug: "photo-a", position: 1, original_name: "a.jpg" }, { slug: "photo-b", position: 2, original_name: "b.jpg" },
    ] }] });
    const sorting = { ...wireDefect(1, 4, "Sortir tutup", "SORTING"), photos: [{ slug: "photo-sort", position: 1, original_name: "sortir.jpg" }] };
    const data = source([sorting], { sample_defect_qty: null, sample_decision_slug: "qcd-first", held_qty: 400 }, [first]);

    const html = await result.current(data);

    expect(calls()).toEqual([[data.incoming.slug, "qcd-first", "function"]]);
    expect([...html.matchAll(/<img src="https:\/\/files\.example\.com\/([\w-]+)\.jpg/g)].map((match) => match[1])).toEqual(["photo-a", "photo-b"]);
    expect(html).toContain('alt="Foto 2. Tutup bocor"');
    expect(html).not.toContain("photo-sort");
  });

  it("AC64: an older Hold prints its old number; 6 older photos come in one call, in their order", async () => {
    const six = Array.from({ length: 6 }, (_value, index) => wireDefect(index + 1, 1, `Cacat ${index + 1}`));
    vi.mocked(decisionPhotoLinks).mockResolvedValue(linksOf(...six.map((_line, index) => `photo-${index + 1}`).reverse()));
    const { result } = mount();

    const html = await result.current(source(six, { sample_defect_qty: 6 }));

    expect(calls()).toHaveLength(1);
    expect(html).toContain("BAH-202612-00001");
    expect([...html.matchAll(/<img src="https:\/\/files\.example\.com\/(photo-\d)\.jpg/g)].map((match) => match[1])).toEqual(
      ["photo-1", "photo-2", "photo-3", "photo-4", "photo-5", "photo-6"],
    );
  });

  it("reads nothing for a BA without photos", async () => {
    const { result } = mount();
    const html = await result.current(source([]));
    expect(decisionPhotoLinks).not.toHaveBeenCalled();
    expect(html.match(/class="photo-paste"/g)).toHaveLength(2);
  });

  it.each([
    ["a failed call", () => vi.mocked(decisionPhotoLinks).mockRejectedValue(new ApiClientError(404, "Keputusan tidak ditemukan")), "Keputusan tidak ditemukan"],
    ["an unsafe link", () => vi.mocked(decisionPhotoLinks).mockRejectedValue(new ApiClientError(502, "Tautan foto tidak aman.")), "Tautan foto tidak aman."],
    ["a missing photo", () => vi.mocked(decisionPhotoLinks).mockResolvedValue(linksOf("photo-1")), "Foto BA tidak lengkap"],
    ["a photo named twice", () => vi.mocked(decisionPhotoLinks).mockResolvedValue(linksOf("photo-1", "photo-1", "photo-2")), "Foto BA tidak lengkap"],
    // The decision has exactly the photos that the BA prints, so an extra link shows data that does not agree.
    ["an extra link", () => vi.mocked(decisionPhotoLinks).mockResolvedValue(linksOf("photo-1", "photo-2", "photo-9")), "Foto BA tidak lengkap"],
    // One size on both sides, so only the slug check refuses it (CODE branch r2 R2-02).
    ["a link of another photo", () => vi.mocked(decisionPhotoLinks).mockResolvedValue(linksOf("photo-1", "photo-9")), "Foto BA tidak lengkap"],
  ])("stops the print on %s, so a BA never prints without its photos", async (_label, arrange, message) => {
    arrange();
    const { result } = mount();
    await expect(result.current(source())).rejects.toThrow(message);
  });

  it("with the retry rule of the app, one failed read stops the print: no second read, and a later valid answer prints nothing", async () => {
    vi.mocked(decisionPhotoLinks)
      .mockRejectedValueOnce(new ApiClientError(502, "Tautan foto tidak aman."))
      .mockResolvedValue(linksOf("photo-1", "photo-2"));
    const { result } = mount(MakeQueryClient());

    await expect(result.current(source())).rejects.toThrow("Tautan foto tidak aman.");

    expect(calls()).toHaveLength(1);
  });

  it("stops the print when the session changes before the read", async () => {
    const { result, store } = mount();
    // The print started in the earlier session; the session changes before its read.
    const render = result.current;
    store.set(actAsGenerationAtom, store.get(actAsGenerationAtom) + 1);
    await expect(render(source())).rejects.toMatchObject({ status: 401 });
    expect(decisionPhotoLinks).not.toHaveBeenCalled();
  });
});

describe("useActionBaPrint", () => {
  // CODE review R3-2: the print tab hides this page, and a hidden page pauses each retry until the print tab gives up.
  it.each([404, 503])("R3-2 with the retry rule of the app, a %i of the detail stops the print at once: one read, its error, and no print", async (status) => {
    const { incoming, lot, hold } = source([]);
    vi.mocked(detail).mockRejectedValueOnce(new ApiClientError(status, "Gagal membaca Incoming")).mockResolvedValue(incoming);
    const printed = vi.fn();
    vi.mocked(printHtmlInHost).mockImplementation(async (load) => printed(await load()));
    const { result, store } = mountHook(() => useActionBaPrint(), MakeQueryClient());

    await act(() => result.current.printBa(incoming.slug, lot.slug, hold.slug));

    expect(detail).toHaveBeenCalledTimes(1);
    expect(store.get(errorAtom)?.message).toBe("Gagal membaca Incoming");
    expect(printed).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(false);
  });
});
