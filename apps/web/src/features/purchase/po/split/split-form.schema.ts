import { z } from "zod";
import {
    RequestSplitFieldsSchema,
    type PoSplitKindDTO,
    type RequestSplitDTO,
    type RequestSplitPreviewDTO,
} from "@erp/shared/purchase/po/split/split.schema";
import { formatQuantity } from "@/lib/utils";

/** BR10: a split has at most 10 parts (the shared schema holds the same limit). */
export const SPLIT_MAX_PARTS = 10;

const hasMaxCents = (value: number): boolean => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const toCents = (value: number): number => Math.round(value * 100);

const SplitFormLineSchema = z.object({
    line_slug: z.string(),
    /** SKU and name, for the table and the cause text. */
    label: z.string(),
    unit: z.string(),
    /** An FG line takes whole units, an RM line 2 decimals (BR11). */
    whole: z.boolean(),
    /** "Awal": the stored `ordered_qty`. */
    original: z.number().nonnegative(),
    /** "Draft asal": what stays in the origin draft. */
    keep: z.number().min(0, "Jumlah tidak boleh negatif"),
    /** One quantity per part column; 0 = the line is not in that part. */
    parts: z.array(z.number().min(0, "Jumlah tidak boleh negatif")).max(SPLIT_MAX_PARTS, "Maksimal 10 bagian"),
});
export type SplitFormLine = z.infer<typeof SplitFormLineSchema>;

/**
 * The Pisah Draft form (L397): the shared base without the wire `parts`, `keep`, and key, plus the table the user edits.
 * `reason` is text in the form and `null` on the wire.
 */
export const SplitFormSchema = RequestSplitFieldsSchema.omit({ parts: true, keep: true, idempotency_key: true, reason: true }).extend({
    reason: z.string().max(500, "Alasan maksimal 500 karakter"),
    lines: z.array(SplitFormLineSchema),
}).superRefine((form, ctx) => {
    const message = (whole: boolean) => (whole ? "Hanya bilangan bulat" : "Maksimal 2 angka desimal");
    const valid = (line: SplitFormLine, value: number) => (line.whole ? Number.isInteger(value) : hasMaxCents(value));
    form.lines.forEach((line, index) => {
        if (!valid(line, line.keep)) ctx.addIssue({ code: "custom", path: ["lines", index, "keep"], message: message(line.whole) });
        line.parts.forEach((value, partIndex) => {
            if (!valid(line, value)) ctx.addIssue({ code: "custom", path: ["lines", index, "parts", partIndex], message: message(line.whole) });
        });
    });
});
export type SplitFormValues = z.input<typeof SplitFormSchema>;

type SplitBody = Omit<RequestSplitDTO, "idempotency_key">;

interface SplitSourceLine {
    slug: string;
    ordered_qty: number;
    unit: { name: string };
    item: { sku: string; name: string; type: "FG" | "RM" };
}

/** Every line keeps its whole quantity and has one empty part (ui.md: "Draft asal" defaults to the whole line). */
export function buildSplitFormDefaults(po: { version: number; items?: readonly SplitSourceLine[] }, kind: PoSplitKindDTO): SplitFormValues {
    return {
        expected_version: po.version,
        kind,
        reason: "",
        lines: (po.items ?? []).map((line) => ({
            line_slug: line.slug,
            label: `${line.item.sku} · ${line.item.name}`,
            unit: line.unit.name,
            whole: line.item.type === "FG",
            original: line.ordered_qty,
            keep: line.ordered_qty,
            parts: [0],
        })),
    };
}

/** "Sisa" = Awal − Draft asal − Σ parts, in cents (no float drift). Above 0 is unallocated, below 0 is too much. */
export function remainingOf(line: SplitFormLine): number {
    const used = line.parts.reduce((sum, value) => sum + toCents(value), toCents(line.keep));
    return (toCents(line.original) - used) / 100;
}

const isNamed = (line: SplitFormLine): boolean => line.parts.some((value) => value > 0);

/** The cause that disables "Pisahkan" while a "Sisa" is not 0 (BR11, AC17); null when all lines add up. */
export function unallocatedText(form: SplitFormValues): string | null {
    const open = form.lines.filter((line) => remainingOf(line) > 0);
    if (open.length > 0) {
        return `Unallocated Quantity: ${open.map((line) => `sisa ${formatQuantity(remainingOf(line))} ${line.unit} (${line.label})`).join("; ")}`;
    }
    const over = form.lines.filter((line) => remainingOf(line) < 0);
    if (over.length > 0) {
        return `Quantity Mismatch: ${over.map((line) => `lebih ${formatQuantity(-remainingOf(line))} ${line.unit} (${line.label})`).join("; ")}`;
    }
    return null;
}

/** The part columns (by form index) that hold a quantity, in order: the parts of the request. */
function sentColumns(form: SplitFormValues): number[] {
    const columns = Math.max(0, ...form.lines.map((line) => line.parts.length));
    return Array.from({ length: columns }, (_, column) => column).filter((column) => form.lines.some((line) => (line.parts[column] ?? 0) > 0));
}

/** The parts and keep entries of the lines that a part names. Empty part columns are dropped. */
function linesBody(form: SplitFormValues): Required<Pick<RequestSplitPreviewDTO, "parts" | "keep">> {
    const parts = sentColumns(form).map((column) => ({
        lines: form.lines.flatMap((line) => ((line.parts[column] ?? 0) > 0 ? [{ line_slug: line.line_slug, quantity: line.parts[column] ?? 0 }] : [])),
    }));
    const keep = form.lines.filter(isNamed).map((line) => ({ line_slug: line.line_slug, quantity: line.keep }));
    return { parts, keep };
}

/**
 * The form field of a server path `parts.<p>.lines.<l>.quantity` (AC18): the request dropped the empty columns and the lines
 * that no part names, so the index of the request is not the index of the table.
 */
export function sentCellPath(form: SplitFormValues, partIndex: number, lineInPartIndex: number): `lines.${number}.parts.${number}` | null {
    const column = sentColumns(form)[partIndex];
    if (column === undefined) return null;
    const hit = form.lines.flatMap((line, index) => ((line.parts[column] ?? 0) > 0 ? [index] : []))[lineInPartIndex];
    return hit === undefined ? null : `lines.${hit}.parts.${column}`;
}

/** The form field of a server path `keep.<k>.quantity`: the request keeps only the lines that a part names, in table order. */
export function sentKeepPath(form: SplitFormValues, keepIndex: number): `lines.${number}.keep` | null {
    const hit = form.lines.flatMap((line, index) => (isNamed(line) ? [index] : []))[keepIndex];
    return hit === undefined ? null : `lines.${hit}.keep`;
}

/** The input of the preview; `null` while a LINES split names no line yet (the preview waits). The reason is not part of it. */
export function toSplitPreviewRequest(form: SplitFormValues): RequestSplitPreviewDTO | null {
    if (form.kind === "PRIORITY") return { expected_version: form.expected_version, kind: "PRIORITY" };
    const { parts, keep } = linesBody(form);
    if (parts.length === 0) return null;
    return { expected_version: form.expected_version, kind: "LINES", parts, keep };
}

/** The request body without the key (the outcome layer adds it). */
export function toSplitRequest(form: SplitFormValues): SplitBody {
    const reason = form.reason.trim() === "" ? null : form.reason.trim();
    if (form.kind === "PRIORITY") return { expected_version: form.expected_version, kind: "PRIORITY", reason };
    const { parts, keep } = linesBody(form);
    return { expected_version: form.expected_version, kind: "LINES", reason, parts, keep };
}
