/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import type { ResponseQCDecisionPhotoLinksDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";

vi.mock("@/features/qc/incoming/incoming-decision.service", () => ({ decisionPhotoLinks: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { actAsGenerationAtom } from "@/features/auth/auth.store";
import { decisionPhotoLinks } from "@/features/qc/incoming/incoming-decision.service";
import { useBaHoldRender } from "@/features/qc/incoming/use.ba-hold-print";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireDecision, wireDefect, wireHold, wireLot } from "./decision.fixtures";

type Wire = Record<string, unknown>;

function mount() {
  const { wrapper: Client, client } = setupQueryClient();
  const store = signInWith(["qc:incoming:read"]);
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><Client>{children}</Client></Provider>;
  return { client, store, ...renderHook(() => useBaHoldRender(), { wrapper }) };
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

  it("AC73: a held rest asks the first decision, whose lines it prints", async () => {
    vi.mocked(decisionPhotoLinks).mockResolvedValue(linksOf("photo-1"));
    const { result } = mount();
    const first = wireDecision("qcd-first", { result: "RELEASED", sample_defect_qty: 9, defects: [wireDefect(1, 9, "Tutup bocor")], sampling_plan: planFields });
    const data = source([], { sample_defect_qty: null, sample_decision_slug: "qcd-first", held_qty: 400 }, [first]);

    const html = await result.current(data);

    expect(calls()).toEqual([[data.incoming.slug, "qcd-first", "function"]]);
    expect(html.match(/<img /g)).toHaveLength(1);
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
  ])("stops the print on %s, so a BA never prints without its photos", async (_label, arrange, message) => {
    arrange();
    const { result } = mount();
    await expect(result.current(source())).rejects.toThrow(message);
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
