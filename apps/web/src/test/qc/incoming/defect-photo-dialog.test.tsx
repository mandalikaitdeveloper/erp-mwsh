/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { ApiClientError } from "@/lib/api";

const { linkMock } = vi.hoisted(() => ({ linkMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), defectPhotoLink: linkMock,
}));

import { IncomingDefectPhotoDialog } from "@/features/qc/incoming/components/defect-photo-dialog";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { DECIDE_GRANTS, image } from "./decision.render";

const onClose = vi.fn();
const open = (photo: Parameters<typeof IncomingDefectPhotoDialog>[0]["photo"]) =>
  render(<Provider store={signInWith(DECIDE_GRANTS)}><IncomingDefectPhotoDialog title="Foto 1: Tutup bocor" photo={photo} incomingSlug="inc-1" onClose={onClose} /></Provider>, { wrapper: setupQueryClient().wrapper });

beforeEach(() => {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:local"), revokeObjectURL: vi.fn() }));
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

it("AB12 a stored photo reads its link when it opens and shows the photo with its reason", async () => {
  linkMock.mockResolvedValue({ url: "https://files.example.com/a.jpg", expires_at: new Date() });
  open({ slug: "photo-1", original_name: "tutup.jpg" });
  expect(screen.getByLabelText("Memuat foto")).toBeTruthy();
  expect((await screen.findByRole("img", { name: "Foto 1: Tutup bocor" })).getAttribute("src")).toBe("https://files.example.com/a.jpg");
  expect(screen.getByRole("dialog", { name: "Foto 1: Tutup bocor" })).toBeTruthy();
  expect(linkMock.mock.calls[0]!.slice(0, 2)).toEqual(["inc-1", "photo-1"]);
});

it("AB12 a refused link shows the error, and Coba Lagi reads it again", async () => {
  linkMock.mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak")).mockResolvedValueOnce({ url: "https://files.example.com/a.jpg", expires_at: new Date() });
  open({ slug: "photo-1", original_name: "tutup.jpg" });
  expect(await screen.findByText("Foto gagal dimuat. Coba lagi.")).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
  expect(await screen.findByRole("img", { name: "Foto 1: Tutup bocor" })).toBeTruthy();
});

it("a new photo shows the local file without a request, and its address ends with the dialog", async () => {
  const { unmount } = open({ id: "new-1", file: image("baru.jpg") });
  expect((await screen.findByRole("img")).getAttribute("src")).toBe("blob:local");
  expect(linkMock).not.toHaveBeenCalled();
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:local");
});
