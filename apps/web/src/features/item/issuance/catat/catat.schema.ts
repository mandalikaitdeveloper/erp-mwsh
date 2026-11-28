import { z } from "zod";
import {
  ItemIssuanceFgQtySchema,
  ItemIssuanceRmQtySchema,
  type RequestSaveItemIssuanceFgDTO,
  type RequestSaveItemIssuanceRmDTO,
  type ResponseItemIssuanceEntryFgDTO,
  type ResponseItemIssuanceEntryRmDTO,
} from "@erp/shared/item/issuance/issuance.schema";

// Form side of the Catat page (docs/modules/item/issuance/ui.md). The quantity is text in the form and a number on
// the wire. The wire limits (BR5) come from the shared quantity schemas, so the messages are the server's own.
// The field names equal the request DTO names (`channels[].channel_code`, `channels[].qty`).

// The URL segment of the item type. A schema file must not import the service (FL1), so the union is spelled here.
type ItemIssuanceType = "fg" | "rm";

export type CatatEntryDTO = ResponseItemIssuanceEntryFgDTO | ResponseItemIssuanceEntryRmDTO;
export type CatatEntryChannel = CatatEntryDTO["channels"][number];
export type CatatSaveRequest = RequestSaveItemIssuanceFgDTO | RequestSaveItemIssuanceRmDTO;

export interface CatatFormValues {
  channels: Array<{ channel_code: string; qty: string }>;
}

export interface CatatTarget {
  item_id: string;
  year: number;
  month: number;
}

const QTY_TEXT = /^\d+(?:[.,]\d+)?$/;
const qtySchema = { fg: ItemIssuanceFgQtySchema, rm: ItemIssuanceRmQtySchema } as const;

/** "1,25" and "1.25" are the same number. Returns null for text that is not a number of 0 or more. */
function parseQtyText(text: string): number | null {
  const trimmed = text.trim();
  return QTY_TEXT.test(trimmed) ? Number(trimmed.replace(",", ".")) : null;
}

/** A channel takes input only when it is active and its record is not locked (BR6, BR7). */
export const isCatatChannelEditable = (channel: CatatEntryChannel): boolean => channel.is_active && channel.locked_at === null;

export const EMPTY_CATAT_FORM: CatatFormValues = { channels: [] };

/** A channel without a record shows 0, as the list does. */
export function toCatatFormValues(entry: Pick<CatatEntryDTO, "channels">): CatatFormValues {
  return { channels: entry.channels.map((channel) => ({ channel_code: channel.channel_code, qty: String(channel.qty ?? 0) })) };
}

/** The form schema of one type. The quantity rules of BR5 apply per row as field errors. */
export function catatFormSchema(type: ItemIssuanceType) {
  return z.object({
    channels: z.array(z.object({ channel_code: z.string(), qty: z.string() })),
  }).superRefine((value, ctx) => {
    value.channels.forEach((row, index) => {
      const path = ["channels", index, "qty"];
      if (row.qty.trim() === "") {
        ctx.addIssue({ code: "custom", path, message: "Qty wajib diisi" });
        return;
      }
      const qty = parseQtyText(row.qty);
      if (qty === null) {
        ctx.addIssue({ code: "custom", path, message: "Qty harus berupa angka 0 atau lebih" });
        return;
      }
      const parsed = qtySchema[type].safeParse(qty);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path, message: issue.message });
      }
    });
  });
}

export interface CatatSaveAttempt {
  body: CatatSaveRequest;
  /** The form index of each sent channel, in sent order. A server path names the sent index. */
  formIndexes: number[];
}

/**
 * The save body: only the channels whose value differs from the loaded value (ui.md). An inactive channel and a locked
 * record are never sent. A record that does not exist counts as 0, so a 0 there is no change. The text must be valid
 * (the form schema runs first).
 */
export function toCatatSaveRequest(target: CatatTarget, loaded: readonly CatatEntryChannel[], values: CatatFormValues): CatatSaveAttempt {
  const channels: CatatSaveRequest["channels"] = [];
  const formIndexes: number[] = [];
  loaded.forEach((entry, index) => {
    const row = values.channels[index];
    if (!row || !isCatatChannelEditable(entry)) return;
    const qty = parseQtyText(row.qty);
    if (qty === null || qty === (entry.qty ?? 0)) return;
    channels.push({ channel_code: entry.channel_code, qty });
    formIndexes.push(index);
  });
  return { body: { ...target, channels }, formIndexes };
}

/** The total row under the table (display only). Text that is not a number counts as 0. RM sums are rounded to 2 decimals. */
export function catatTotal(type: ItemIssuanceType, values: CatatFormValues): number {
  const sum = values.channels.reduce((total, row) => total + (parseQtyText(row.qty) ?? 0), 0);
  return type === "rm" ? Math.round(sum * 100) / 100 : sum;
}

/** Maps a server issue path (`channels.<sent index>.qty`) to the form field of that channel. */
export function mapCatatServerPath(path: string | Array<string | number>, formIndexes: readonly number[]): `channels.${number}.qty` | null {
  const parts = Array.isArray(path) ? path : path.split(".");
  const [root, sentIndex, leaf] = parts;
  if (root !== "channels" || leaf !== "qty" || sentIndex === undefined) return null;
  const formIndex = formIndexes[Number(sentIndex)];
  return formIndex === undefined ? null : `channels.${formIndex}.qty`;
}
