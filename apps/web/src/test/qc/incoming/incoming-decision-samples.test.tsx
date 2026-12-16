/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

const { decideMock, copyMock } = vi.hoisted(() => ({ decideMock: vi.fn(), copyMock: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming-decision.service", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/incoming-decision.service")>(), decide: decideMock,
}));
vi.mock("@/features/qc/incoming/defect-photo-copy", async (original) => ({
  ...await original<typeof import("@/features/qc/incoming/defect-photo-copy")>(), copyDefectPhoto: copyMock,
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...await original<typeof import("@tanstack/react-router")>(), useBlocker: () => ({ status: "idle" }),
}));

import { incomingWith, wireLot } from "./decision.fixtures";
import { addDefect, click, DECIDE_GRANTS, field, openDecision, type } from "./decision.render";

const SAVE = "Simpan Keputusan";
const GRANTS = [...DECIDE_GRANTS, "qc:issue:write"];
const line = (position: number) => within(screen.getByRole("group", { name: `Sampel ${position}` }));
const item = () => decideMock.mock.calls[0]![1].decision_items[0];

/** The lot of AC44: 2 and 1 cacat, so GOOD is 997. */
async function openAC44(grants = GRANTS) {
  openDecision(incomingWith([wireLot("lot-0012")]), grants);
  await addDefect("cacat sampel", 1, "2", "Tutup bocor");
  await addDefect("cacat sampel", 2, "1", "Cetakan miring");
}
function addSample(position: number, values: { purpose?: "Prodev"; qty: string; recipient: string; detail: string }) {
  click("Tambah Sampel");
  const entry = line(position);
  if (values.purpose) fireEvent.click(entry.getByRole("radio", { name: values.purpose }));
  type("Jumlah", values.qty, entry);
  type("Penerima", values.recipient, entry);
  type("Keperluan", values.detail, entry);
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  copyMock.mockImplementation(async (file: File) => file);
  decideMock.mockResolvedValue(incomingWith([wireLot("lot-0012", { hold_qty: 0 })]));
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

it("AC63 D13 the section starts closed; QC 5 and Prodev 10 leave 982 to hand over and are sent", async () => {
  await openAC44();
  const title = screen.getByRole("button", { name: "Permintaan Sampel (0)" });
  expect(title.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("button", { name: "Tambah Sampel" })).toBeNull();
  fireEvent.click(title);
  addSample(1, { qty: "5", recipient: "Lab QC", detail: "Uji ulang" });
  addSample(2, { purpose: "Prodev", qty: "10", recipient: "Tim Prodev", detail: "Uji aroma" });
  expect(screen.getByRole("button", { name: "Permintaan Sampel (2)" })).toBeTruthy();
  expect(screen.getByText("Jumlah cacat 3 dari 80 · Belum diputuskan 0 · Dapat diserahkan 982")).toBeTruthy();

  click(SAVE);

  await waitFor(() => expect(item()).toMatchObject({
    good_qty: 997, reject_qty: 3,
    samples: [
      { purpose: "SAMPLING", recipient_name: "Lab QC", qty: 5, purpose_detail: "Uji ulang" },
      { purpose: "PRODEV", recipient_name: "Tim Prodev", qty: 10, purpose_detail: "Uji aroma" },
    ],
  }));
});

it("AC63 998 names the most, in an opened section, and nothing is saved", async () => {
  await openAC44();
  click("Permintaan Sampel (0)");
  addSample(1, { qty: "998", recipient: "Lab QC", detail: "Uji ulang" });
  click("Permintaan Sampel (1)");
  click(SAVE);
  await waitFor(() => expect(document.activeElement).toBe(field("Jumlah", line(1))));
  expect(document.getElementById(field("Jumlah", line(1)).getAttribute("aria-describedby")!)?.textContent).toBe("Paling banyak 997 Pcs");
  expect(decideMock).not.toHaveBeenCalled();
});

it("an empty line asks for each field, and a removed line gives the focus to Tambah Sampel", async () => {
  await openAC44();
  click("Permintaan Sampel (0)");
  click("Tambah Sampel");
  expect(document.activeElement).toBe(field("Jumlah", line(1)));
  click(SAVE);
  expect(await line(1).findByText("Penerima wajib diisi")).toBeTruthy();
  expect(line(1).getByText("Keperluan wajib diisi")).toBeTruthy();
  click("Hapus sampel 1");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tambah Sampel" }));
});

it("BR54 ten lines are the most", async () => {
  await openAC44();
  click("Permintaan Sampel (0)");
  for (let index = 0; index < 10; index += 1) click("Tambah Sampel");
  expect(screen.getByRole("button", { name: "Tambah Sampel" }).hasAttribute("disabled")).toBe(true);
});

it("the section is hidden without qc:issue:write, and for a HOLD", async () => {
  await openAC44(DECIDE_GRANTS);
  expect(screen.queryByRole("button", { name: /^Permintaan Sampel/ })).toBeNull();
});

it("a HOLD has no samples", async () => {
  openDecision(incomingWith([wireLot("lot-0012")]), GRANTS);
  expect(screen.getByRole("button", { name: "Permintaan Sampel (0)" })).toBeTruthy();
  await addDefect("cacat sampel", 1, "9", "Tutup bocor");
  expect(screen.queryByRole("button", { name: /^Permintaan Sampel/ })).toBeNull();
});
