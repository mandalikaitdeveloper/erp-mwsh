import { fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { IncomingCountDialogs, IncomingCountNotice } from "@/features/qc/incoming/components/incoming-count-actions";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useIncomingDetail } from "@/features/qc/incoming/use.incoming";
import { useIncomingCountPart, type CountTarget } from "@/features/qc/incoming/use.incoming-count";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { plainLot, wireIncoming, wireItemFields } from "../qc.fixtures";
import { draftRead } from "../draft-read";
import { WithBaUpload } from "./ba-upload.render";
import { signedIn } from "./render-incoming-hook";

// The count dialogs with the real page state and the real outcome layer. A test mocks the two services and the router.

export const countLot = (slug: string, received_qty: number, extra: Record<string, unknown> = {}) => ({
  slug, lot_code: slug.toUpperCase(), version: 2, supplier_batch: null, receipt_item_slug: `receipt-${slug}`,
  received_qty, accepted_qty: received_qty, surplus_remainder_qty: 0, ...plainLot, counted_at: null,
  good_qty: 0, hold_qty: received_qty, reject_qty: 0, allocated_good_qty: 0, free_good_qty: 0,
  permanent_issue_qty: 0, outstanding_loan_qty: 0, counts: [], decisions: [], corrections: [], ...extra,
});

/** One item per lot, so each lot has its own name. `delivery_note_qty` is a number that the dialog must not show (BR11). */
export const countIncoming = (lots: ReturnType<typeof countLot>[], uom = "PCS", version = 3): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming, version,
  items: lots.map((lot) => ({
    slug: `item-${lot.slug}`, po_item_slug: `po-${lot.slug}`, ...wireItemFields({ sku: lot.slug, name: `Bahan ${lot.slug}`, unit: uom }), item_unit_qty: lot.received_qty,
    delivery_note_qty: 777, allocated_qty: lot.received_qty, received_qty: lot.received_qty, accepted_qty: lot.received_qty, difference_qty: 0, lots: [lot],
  })),
  timeline: [], attachments: [],
});

function Page({ incoming, target, reload }: { incoming: ResponseQCIncomingDTO; target: CountTarget; reload: () => Promise<boolean> }) {
  const count = useIncomingCountPart("inc-1");
  // The page reads the Incoming, so a save can refresh it. A test shows the fresh data with `show`.
  useIncomingDetail("inc-1");
  return (
    <WithBaUpload>
      <h1>QCI-2026-0001</h1>
      <button type="button" onClick={() => count.open(target)}>Buka</button>
      <IncomingCountNotice count={count} allowed reload={reload} />
      <IncomingCountDialogs incoming={incoming} count={count} reload={reload} />
    </WithBaUpload>
  );
}

export async function openCount(incoming: ResponseQCIncomingDTO, target: CountTarget = { kind: "COUNT" }, grants = ["qc:incoming:read", "qc:incoming:release"]) {
  const { wrapper } = signedIn(grants);
  vi.mocked(incomingService.detail).mockResolvedValue(incoming);
  const reload = vi.fn(async () => true);
  const view = render(<Page incoming={incoming} target={target} reload={reload} />, { wrapper });
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Buka" }));
  open();
  await draftRead();
  return { open, reload, show: (fresh: ResponseQCIncomingDTO) => view.rerender(<Page incoming={fresh} target={target} reload={reload} />) };
}

export const dialog = () => within(screen.getByRole("dialog"));
/** A required field has a mark at the end of its name. */
export const field = (name: string | RegExp) =>
  dialog().getByRole("textbox", { name: typeof name === "string" ? (found) => found.replace(/\s*\*$/, "") === name : name });
export const type = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
export const click = (name: string | RegExp) => fireEvent.click(dialog().getByRole("button", { name }));
/** Picks an option of "Kelanjutan lot" (final-decision BR4). */
export const choose = (name: string | RegExp) => fireEvent.click(dialog().getByRole("radio", { name }));

/** Opens a select and picks an option: `SelectForm` opens on a click, the Radix select on a key. */
export function pick(select: HTMLElement, option: string | RegExp) {
  fireEvent.click(select);
  if (screen.queryAllByRole("option").length === 0) fireEvent.keyDown(select, { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: option }));
}

/** The visible text without the repeated spaces of the markup. */
export const text = (node: Element | null) => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
/** The number under "Jumlah box dibuka", which QC cannot type (final-decision BR1). */
export const openedBoxCount = () => text(within(dialog().getByRole("group", { name: "Jumlah box dibuka" })).getByRole("status"));
export const dialogText = () => text(screen.getByRole("dialog"));
/** "Jumlah box" and "Jumlah isi" of a column; Issue also has "Selisih lot". */
export const column = (name: "Good" | "Issue") => Array.from(dialog().getByRole("group", { name }).querySelectorAll("dd"), text);
export const goodRows = () => within(dialog().getByRole("list", { name: "Rincian good" })).getAllByRole("listitem").map(text);
