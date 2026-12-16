/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/qc/incoming/incoming-decision.service", () => ({ defectPhotoLink: vi.fn() }));

import { ApiClientError } from "@/lib/api";
import { defectPhotoLink } from "@/features/qc/incoming/incoming-decision.service";
import { useDefectPhotoLink } from "@/features/qc/incoming/use.defect-photo-link";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";

const link = { url: "https://files.example.com/a?sig=1", expires_at: new Date() };
function mount(photo: string | null, store = signInWith(["qc:incoming:read"])) {
  const { wrapper: Client, client } = setupQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}><Client>{children}</Client></Provider>;
  return { client, ...renderHook(({ slug }: { slug: string | null }) => useDefectPhotoLink("inc-1", slug), { wrapper, initialProps: { slug: photo } }) };
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("useDefectPhotoLink (AB12)", () => {
  it("reads nothing without an open photo, and one link when a photo opens", async () => {
    vi.mocked(defectPhotoLink).mockResolvedValue(link);
    const { result, rerender } = mount(null);
    expect(defectPhotoLink).not.toHaveBeenCalled();
    rerender({ slug: "photo-1" });
    await waitFor(() => expect(result.current.data?.url).toBe(link.url));
    expect(vi.mocked(defectPhotoLink).mock.calls).toEqual([["inc-1", "photo-1", expect.any(Function)]]);
  });

  it("never shows a kept link: the cache drops it when the photo closes, and a new open reads again", async () => {
    vi.mocked(defectPhotoLink).mockResolvedValue(link);
    const { client, result, unmount } = mount("photo-1");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    unmount();
    await waitFor(() => expect(client.getQueryCache().getAll()).toEqual([]));
  });

  it("gives the failure to the dialog", async () => {
    vi.mocked(defectPhotoLink).mockRejectedValue(new ApiClientError(404, "Foto tidak ditemukan"));
    const { result } = mount("photo-1");
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
