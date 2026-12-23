import type { FieldPath, UseFormSetError } from "react-hook-form";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import {
  RequestQCIncomingSchema,
  validateQCIncomingRequest,
  type QCIncomingItemInputDTO,
  type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import type { useIncomingReceive } from "../use.incoming";
import {
  PACKING_LIST_REQUIRED_MESSAGE, blankReceiveItem, receiveItemsOfRequest, syncReceiveItems, type ReceiveItemLines, type ReceiveRowLines,
} from "../incoming-forms";
import { showQCApiError, todayInJakarta, type QCPathMapper } from "@/features/qc/qc-form";
import type { ReceiveFormValues as Values } from "./receive-item";

// The form values, the request checks, and the error paths of Terima Fisik (IncomingReceiveDialog).

type Item = NonNullable<ResponseQCIncomingDTO["items"]>[number];
type ReceivePayload = Parameters<ReturnType<typeof useIncomingReceive>["submit"]>[0];

// Check the receipt date and items against the shared request schema.
// The mark "Tidak ada nomor SJ" is in the check, because the internal number goes with it (BR64).
export const ReceiveCheckSchema = RequestQCIncomingSchema
  .pick({ received_on: true, items: true, internal_batch_number: true, delivery_note_number_absent: true })
  .required({ received_on: true, items: true })
  .superRefine(validateQCIncomingRequest);

// Terima Fisik has no note (plan 2026-12-21-remove-physical-receipt-notes): a refused `notes` path names no field.
const ROOT_FIELDS: readonly string[] = ["received_on", "delivery_note_number", "delivery_note_date", "internal_batch_number"];
const isRootField = (path: string): path is "received_on" | "delivery_note_number" | "delivery_note_date" | "internal_batch_number" => ROOT_FIELDS.includes(path);

// `rows` maps each request row and its packing index to the line that the warehouse typed (ui.md → Terima ke Gudang QC);
// `wireItemSlugs` are the PO item slugs of the request rows: a refused destination of row N belongs to the Tujuan select of that PO item (BR14).
export const pathMapper = (rows: readonly ReceiveRowLines[], wireItemSlugs: readonly string[], items: readonly ReceiveItemLines[]) => (path: string): FieldPath<Values> | null => {
  if (isRootField(path)) return path;
  // A refused file (size, type, or the file rule of the server) shows on its file area.
  if (path === "sj_files" || path.startsWith("sj_files.")) return "sj_files";
  if (path === "packing_list_files" || path.startsWith("packing_list_files.")) return "packing_list_files";
  const match = /^items\.(\d+)(?:\.(.+))?$/.exec(path);
  if (!match) return null;
  if (match[2] === "destination_warehouse_slug") {
    const poItemSlug = wireItemSlugs[Number(match[1])];
    return poItemSlug === undefined ? null : `destinations.${poItemSlug}`;
  }
  const row = rows[Number(match[1])];
  if (!row) return null;
  const field = match[2];
  const lineOf = (packing: number) => row.lines[packing] ?? row.lines[0];
  // The quantity is the total of the boxes, so its error shows on the first box line of the row.
  const box = /^packing_lines\.(\d+)\.(box_count|box_content_qty)$/.exec(field ?? "");
  const line = lineOf(box ? Number(box[1]) : 0);
  if (line === undefined) return null;
  if (box) return `items.${row.item}.lines.${line}.${box[2] === "box_content_qty" ? "box_content_qty" : "box_count"}`;
  if (field === "received_qty" || field === "packing_lines") return `items.${row.item}.lines.${line}.box_count`;
  if (field === "over_receipt_reason") return `items.${row.item}.over_receipt_reason`;
  // A duplicate row or a batch with the mark is reported on the row: it shows on the batch of its first line, or on the root
  // when that line has "Tidak ada batch" and so no batch field.
  if (field !== undefined && field !== "supplier_batch" && field !== "supplier_batch_absent") return null;
  return items[row.item]?.lines[line]?.supplier_batch_absent ? null : `items.${row.item}.lines.${line}.supplier_batch`;
};

// The stored destination of each item (BR14). An old-flow item has none.
export const storedDestinations = (items: Item[]): Record<string, string> =>
  Object.fromEntries(items.flatMap((item) => (item.destination_warehouse ? [[item.po_item_slug, item.destination_warehouse.slug]] : [])));

// The SJ data prefills from the arrival. Files are always new selections; the stored ones stay on the arrival.
export const initialValues = (incoming: ResponseQCIncomingDTO): Values => ({
  received_on: todayInJakarta(),
  items: (incoming.items ?? []).map((item) => blankReceiveItem(item.po_item_slug)),
  absent: {},
  delivery_note_number: incoming.delivery_note_number ?? "",
  delivery_note_date: incoming.delivery_note_date ?? "",
  delivery_note_number_absent: false,
  sj_files: [],
  packing_list_files: [],
  destinations: storedDestinations(incoming.items ?? []),
  internal_batch_number: "",
});

// The values a pending receive was sent with. A dialog that opens on an uncertain attempt shows them read-only (FS12-1): the
// visible lines, the absent items, and the number that the attempt keeps for display. An attempt without them shows its rows.
// An item that the attempt did not name gets an empty line and no mark: it can be newer than the attempt, so QC decides after a refusal.
// An item that the attempt did not change shows its stored destination.
export const attemptValues = (payload: ReceivePayload, incoming: ResponseQCIncomingDTO): Values => {
  const slugs = (incoming.items ?? []).map((item) => item.po_item_slug);
  const { display } = payload;
  return {
    received_on: payload.received_on,
    items: display ? [...syncReceiveItems(display.items, slugs)] : receiveItemsOfRequest(payload.items, slugs),
    absent: display ? { ...display.absent } : {},
    // The request sends no empty SJ field, and the stored value stays then.
    delivery_note_number: payload.delivery_note_number ?? incoming.delivery_note_number ?? "",
    delivery_note_date: payload.delivery_note_date ?? incoming.delivery_note_date ?? "",
    // An uncertain save keeps the mark, so a reopen shows it and a resend sends the same body (ui.md → Terima ke Gudang QC).
    delivery_note_number_absent: payload.delivery_note_number_absent === true,
    sj_files: [...(payload.sj_files ?? [])],
    packing_list_files: [...(payload.packing_list_files ?? [])],
    destinations: {
      ...storedDestinations(incoming.items ?? []),
      ...Object.fromEntries(payload.items.flatMap((item) => (item.destination_warehouse_slug ? [[item.po_item_slug, item.destination_warehouse_slug]] : []))),
    },
    internal_batch_number: display?.internal_batch_number ?? payload.internal_batch_number ?? "",
  };
};

// BR14: a destination goes on the row only when QC changed it; the stored one stays otherwise.
export const withChangedDestinations = <T extends Pick<QCIncomingItemInputDTO, "po_item_slug">>(wireItems: T[], destinations: Record<string, string>, items: Item[]): T[] => {
  const stored = storedDestinations(items);
  return wireItems.map((row) => {
    const chosen = destinations[row.po_item_slug];
    return chosen && chosen !== stored[row.po_item_slug] ? { ...row, destination_warehouse_slug: chosen } : row;
  });
};

// A server refusal of the receive: the Packing List and the receive date show on their fields; the rest follows the shared mapping.
export const showReceiveError = (error: unknown, setError: UseFormSetError<Values>, mapPath: QCPathMapper<Values>) => {
  const code = apiErrorCode(error);
  if (code === "QC_PACKING_LIST_REQUIRED") setError("packing_list_files", { type: "server", message: PACKING_LIST_REQUIRED_MESSAGE });
  else if (code === "STOCK_DATE_INVALID" && error instanceof ApiClientError) setError("received_on", { type: "server", message: error.message });
  else showQCApiError(error, setError, mapPath);
};
