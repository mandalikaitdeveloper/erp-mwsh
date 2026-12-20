/** @vitest-environment jsdom */
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

it("a link that answers while its picture does not shows the error, and Coba Lagi reads a new link", async () => {
  linkMock.mockResolvedValueOnce({ url: "https://files.example.com/old.jpg", expires_at: new Date() }).mockResolvedValueOnce({ url: "https://files.example.com/new.jpg", expires_at: new Date() });
  open({ slug: "photo-1", original_name: "tutup.jpg" });
  fireEvent.error(await screen.findByRole("img"));
  expect(screen.getByText("Foto gagal dimuat. Coba lagi.")).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
  await waitFor(() => expect(screen.getByRole("img").getAttribute("src")).toBe("https://files.example.com/new.jpg"));
  expect(linkMock).toHaveBeenCalledTimes(2);
});

it("Coba Lagi hides the old picture until the new link arrives, so its late error cannot hide the new photo", async () => {
  let answer: (value: unknown) => void = () => undefined;
  linkMock.mockResolvedValueOnce({ url: "https://files.example.com/old.jpg", expires_at: new Date() }).mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  open({ slug: "photo-1", original_name: "tutup.jpg" });
  const old = await screen.findByRole("img");
  fireEvent.error(old);
  fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
  expect(await screen.findByLabelText("Memuat foto")).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
  fireEvent.error(old);
  answer({ url: "https://files.example.com/new.jpg", expires_at: new Date() });
  await waitFor(() => expect(screen.getByRole("img").getAttribute("src")).toBe("https://files.example.com/new.jpg"));
});

it("Escape gives the focus back to the button that opened the photo", async () => {
  linkMock.mockResolvedValue({ url: "https://files.example.com/a.jpg", expires_at: new Date() });
  function Page() {
    const [shown, setShown] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setShown(true)}>Foto 1</button>
        {shown && <IncomingDefectPhotoDialog title="Foto 1" photo={{ slug: "photo-1", original_name: "a.jpg" }} incomingSlug="inc-1" onClose={() => setShown(false)} />}
      </>
    );
  }
  render(<Provider store={signInWith(DECIDE_GRANTS)}><Page /></Provider>, { wrapper: setupQueryClient().wrapper });
  const opener = screen.getByRole("button", { name: "Foto 1" });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(opener));
});
