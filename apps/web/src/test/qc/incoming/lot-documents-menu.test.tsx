/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { ApiClientError } from "@/lib/api";

const { printMock, uploadMock } = vi.hoisted(() => ({ printMock: vi.fn(), uploadMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));
vi.mock("@/features/qc/attachment/attachment.service", () => ({ upload: uploadMock, download: vi.fn(), remove: vi.fn() }));

import { LotDocumentsMenu } from "@/features/qc/incoming/components/lot-documents-menu";
import { errorAtom } from "@/shared/store";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { incomingWith, wireBaFile, wireDecision, wireHold, wireLot } from "./decision.fixtures";
import { DECIDE_GRANTS } from "./decision.render";

function show(decisions: Record<string, unknown>[], { grants = DECIDE_GRANTS, locked = false } = {}) {
  const store = signInWith(grants);
  const ui = (next: Record<string, unknown>[]) => {
    const incoming = incomingWith([wireLot("lot-0012", { decisions: next })]);
    const item = incoming.items![0]!;
    return <Provider store={store}><LotDocumentsMenu incoming={incoming} item={item} lot={item.lots[0]!} locked={locked} /></Provider>;
  };
  const { rerender } = render(ui(decisions), { wrapper: setupQueryClient().wrapper });
  return { store, update: (next: Record<string, unknown>[]) => rerender(ui(next)) };
}
const openMenu = () => fireEvent.keyDown(screen.getByRole("button", { name: "Dokumen LOT-0012" }), { key: "Enter" });
const items = () => screen.getAllByRole("menuitem").map((entry) => entry.textContent?.trim());
afterEach(() => { vi.resetAllMocks(); });

it("AC61 D14 a HOLD offers its BA and the upload, and the BA goes to the print tab", async () => {
  show([wireHold()]);
  openMenu();
  expect(items()).toEqual(["Unduh BA BAH-202612-00001", "Unggah BA"]);
  fireEvent.click(screen.getByRole("menuitem", { name: /^Unduh BA/ }));
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  const html = await printMock.mock.calls[0]![0]();
  expect(html).toContain("BAH-202612-00001");
  expect(html).toContain("Tutup bocor");
});

it("BR51 an ended and a corrected HOLD keep their BA, without an upload", () => {
  show([{ ...wireHold([wireBaFile()]), reversed: true }]);
  openMenu();
  expect(items()).toEqual(["Unduh BA BAH-202612-00001 (Dibatalkan)"]);
});

it("after a sort the BA has no upload", () => {
  show([wireHold([wireBaFile()]), wireDecision("qcd-2", { good_qty: 900, reject_qty: 100 })]);
  openMenu();
  expect(items()).toEqual(["Unduh BA BAH-202612-00001"]);
});

it("a lot without a HOLD, or a reader without the PO category key, has no menu", () => {
  show([wireDecision("qcd-1", { good_qty: 1000 })]);
  show([wireHold()], { grants: ["qc:incoming:read", "qc:incoming:decide"] });
  expect(screen.queryByRole("button", { name: /^Dokumen/ })).toBeNull();
});

it.each([["without qc:incoming:decide", { grants: ["qc:incoming:read", "purchase:po:local:read"] }], ["while a save is uncertain", { locked: true }]])("FS01 %s only the BA shows", (_case, options) => {
  show([wireHold()], options);
  openMenu();
  expect(items()).toEqual(["Unduh BA BAH-202612-00001"]);
});

it("a refused upload keeps its message after the refresh ended the HOLD", async () => {
  uploadMock.mockRejectedValue(new ApiClientError(409, "HOLD sudah dikoreksi", { code: "QC_ATTACHMENT_LOCKED" }));
  const { update } = show([wireHold()]);
  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: "Unggah BA" }));
  fireEvent.change(await screen.findByLabelText("File BA bertanda tangan"), { target: { files: [new File(["%PDF"], "ba.pdf", { type: "application/pdf" })] } });
  fireEvent.click(screen.getByRole("button", { name: "Unggah" }));
  await screen.findByText("HOLD sudah dikoreksi");
  update([{ ...wireHold(), reversed: true }]);
  expect(screen.getByText("HOLD sudah dikoreksi")).toBeTruthy();
});

it("a blocked print tab shows its message", async () => {
  printMock.mockRejectedValue(new ApiClientError(0, "Pop-up diblokir browser."));
  const { store } = show([wireHold()]);
  openMenu();
  fireEvent.click(screen.getByRole("menuitem", { name: /^Unduh BA/ }));
  await waitFor(() => expect(store.get(errorAtom)?.message).toBe("Pop-up diblokir browser."));
});
