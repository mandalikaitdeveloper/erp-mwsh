/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/qc/incoming/incoming-decision.service", () => ({ defectPhotoLink: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { defectPhotoLink } from "@/features/qc/incoming/incoming-decision.service";
import { useBaHoldRender } from "@/features/qc/incoming/use.ba-hold-print";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, planFields, wireDefect, wireHold, wireLot } from "./decision.fixtures";

function mount() {
  const { wrapper: Client, client } = setupQueryClient();
  const store = signInWith(["qc:incoming:read"]);
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><Client>{children}</Client></Provider>;
  return { client, ...renderHook(() => useBaHoldRender(), { wrapper }) };
}
function source(defects = [wireDefect(1, 6, "Tutup bocor"), wireDefect(2, 3, "Cetakan miring")]) {
  const incoming = incomingWith([wireLot("lot-0012", { sampling_plan: planFields, decisions: [{ ...wireHold(), defects }] })]);
  const item = incoming.items![0]!;
  const lot = item.lots[0]!;
  return { incoming, item, lot, hold: lot.decisions[0]! };
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("useBaHoldRender (FRM-QC-11 III Dokumentasi)", () => {
  it("reads a new link for each photo of the BA and prints the photos", async () => {
    vi.mocked(defectPhotoLink).mockImplementation(async (_slug, photo) => ({ url: `https://files.example.com/${photo}.jpg?sig=1`, expires_at: new Date() }));
    const { result, client } = mount();
    const data = source();
    const html = await result.current(data);
    expect(vi.mocked(defectPhotoLink).mock.calls.map(([slug, photo]) => [slug, photo])).toEqual([[data.incoming.slug, "photo-1"], [data.incoming.slug, "photo-2"]]);
    expect(html).toContain('<img src="https://files.example.com/photo-1.jpg?sig=1" alt="Foto 1. Tutup bocor"');
    expect(html).toContain('<img src="https://files.example.com/photo-2.jpg?sig=1" alt="Foto 2. Cetakan miring"');
    // A link ends after a few minutes, so the print keeps none.
    await vi.waitFor(() => expect(client.getQueryCache().getAll()).toEqual([]));
  });

  it("reads nothing for a BA without photos", async () => {
    const { result } = mount();
    const html = await result.current(source([]));
    expect(defectPhotoLink).not.toHaveBeenCalled();
    expect(html.match(/class="photo-paste"/g)).toHaveLength(2);
  });

  it("stops the print when a link fails, so a BA never prints without its photos", async () => {
    vi.mocked(defectPhotoLink).mockRejectedValue(new ApiClientError(404, "Foto tidak ditemukan"));
    const { result } = mount();
    await expect(result.current(source())).rejects.toThrow("Foto tidak ditemukan");
  });
});
