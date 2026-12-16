/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";

const { printMock } = vi.hoisted(() => ({ printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));

import { LotLabelDialog } from "@/features/qc/incoming/components/lot-label-dialog";
import { incomingWith, wireDecision, wireLot } from "./decision.fixtures";

const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Jumlah label" });
function open(total_box_count: number | null | undefined) {
  const item = incomingWith([wireLot("lot-0012", { hold_qty: 0, quality_status: "RELEASE", total_box_count, decisions: [wireDecision("qcd-1", { good_qty: 997, reject_qty: 3 })] })]).items![0]!;
  const onClose = vi.fn();
  render(<Provider><LotLabelDialog item={item} lot={item.lots[0]!} onClose={onClose} /></Provider>);
  return onClose;
}
const print = () => fireEvent.click(screen.getByRole("button", { name: "Cetak" }));
afterEach(() => { vi.resetAllMocks(); });

it("AC10 40 boxes start with 40; 39 prints 39 labels", async () => {
  open(40);
  expect(field().value).toBe("40");
  expect(screen.getByText("40 box dari hitungan terakhir")).toBeTruthy();
  expect(screen.getByRole("img", { name: "Contoh label: RELEASE, 16/12/2026, Box Parfum 50 ml, LOT-0012" })).toBeTruthy();
  fireEvent.change(field(), { target: { value: "39" } });
  print();
  await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
  expect((await printMock.mock.calls[0]![0]()).match(/<section/g)).toHaveLength(39);
});

it.each(["0", "", "1.001", "2,5", "abc"])("AC10 %j shows an error and prints nothing", async (value) => {
  open(40);
  fireEvent.change(field(), { target: { value } });
  print();
  expect(await screen.findByText("Isi angka 1 sampai 1.000")).toBeTruthy();
  expect(field().getAttribute("aria-invalid")).toBe("true");
  expect(printMock).not.toHaveBeenCalled();
});

it.each([[null, "1"], [0, "1"], [1200, "1.000"]])("BR11 a count with %s boxes starts with %s", (boxes, value) => {
  open(boxes);
  expect(field().value).toBe(value);
});
