import { z } from "zod";
import { PoActionNoteSchema } from "@erp/shared/purchase/po/po-action.schema";
import { PurchaseQuantitySchema } from "@erp/shared/purchase/po/po.schema";
import {
    RequestSupplierChangeFieldsSchema,
    type RequestSupplierChangeDTO,
    type RequestSupplierChangePreviewDTO,
    type SupplierChangeMoveLineDTO,
    type SupplierChangeTargetDTO,
} from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { formatQuantity } from "@/lib/utils";

/** Form value of "Draft baru" (BR6). */
export const SUPPLIER_CHANGE_TARGET_NEW = "NEW";
/** Form value of "Draft yang ada" while no draft is chosen. A chosen draft is `EXISTING:<slug>`; the prefix keeps it apart from any slug (L335). */
export const SUPPLIER_CHANGE_TARGET_EXISTING = "EXISTING";
const EXISTING_PREFIX = `${SUPPLIER_CHANGE_TARGET_EXISTING}:`;

export const supplierChangeTargetChoice = (slug: string): string => `${EXISTING_PREFIX}${slug}`;

/** What the schema and the converters read from the draft and the preview. */
export interface SupplierChangeScope {
    expectedVersion: number;
    currentSupplierSlug: string;
    /** Every line of the draft, in its order. */
    lines: readonly MoveSourceLine[];
    /** The drafts that the preview offers, with their version. */
    targets: readonly { slug: string; version: number }[];
}
export type MoveSourceLine = { slug: string; ordered_qty: number };

/** The message of a quantity to move, or null when it is valid (BR4). The server checks the precision of the item unit too. */
function quantityIssue(quantity: number | null, orderedQty: number): string | null {
    if (quantity === null || Number.isNaN(quantity)) return "Isi qty pindah";
    if (quantity <= 0) return "Qty pindah harus lebih dari 0";
    if (quantity > orderedQty) return `Maksimal ${formatQuantity(orderedQty)}`;
    return PurchaseQuantitySchema.safeParse(quantity).success ? null : "Maksimal 2 angka desimal";
}

const orderedQtyOf = (lines: readonly MoveSourceLine[], slug: string): number => lines.find((line) => line.slug === slug)?.ordered_qty ?? 0;

/**
 * The form of the panel "Ubah Supplier" (ui.md → Forms). `supplier_slug` keeps the rule of the shared request, and `note` keeps
 * its length rule. The line rows (one per draft line, with its check and quantity) and the target choice are form-only; the
 * converters build the wire body. The quantity bounds and the note rule (BR11) depend on the draft, so each scope has its schema.
 */
export const supplierChangeFormSchema = (scope: Pick<SupplierChangeScope, "currentSupplierSlug" | "lines">) =>
    RequestSupplierChangeFieldsSchema.pick({ supplier_slug: true, note: true }).extend({
        lines: z.array(z.object({ line_slug: z.string(), checked: z.boolean(), quantity: z.number().nullable() })).superRefine((rows, ctx) => {
            if (!rows.some((row) => row.checked)) ctx.addIssue({ code: "custom", message: "Pilih minimal 1 item" });
            rows.forEach((row, index) => {
                const message = row.checked ? quantityIssue(row.quantity, orderedQtyOf(scope.lines, row.line_slug)) : null;
                if (message !== null) ctx.addIssue({ code: "custom", path: [index, "quantity"], message });
            });
        }),
        target_choice: z.string(),
    }).refine((values) => keepsSupplier(values, scope) || PoActionNoteSchema.safeParse(values.note).success, {
        path: ["note"],
        message: "Catatan wajib diisi",
        // Beside the other field errors, once the supplier decides the rule and the note passed its own length rule.
        when: ({ value, issues }) => (value as SupplierChangeFormValues).supplier_slug.trim() !== "" && !issues.some((issue) => issue.path?.[0] === "note"),
    }).refine((values) => values.target_choice !== SUPPLIER_CHANGE_TARGET_EXISTING || isWholeDraftChange(values, scope), {
        path: ["target_choice"],
        message: "Pilih draft tujuan",
    });
export type SupplierChangeFormValues = z.input<ReturnType<typeof supplierChangeFormSchema>>;
export type MoveRow = SupplierChangeFormValues["lines"][number];

type ScopeValues = Pick<SupplierChangeFormValues, "supplier_slug" | "lines" | "target_choice">;
type RuleScope = Pick<SupplierChangeScope, "currentSupplierSlug" | "lines">;

/** U5: every line with its full quantity; from an item row only the lines that the caller names. */
export function startMoveRows(lines: readonly MoveSourceLine[], checkedSlugs: readonly string[] | undefined): MoveRow[] {
    const named = new Set((checkedSlugs ?? []).filter((slug) => lines.some((line) => line.slug === slug)));
    return lines.map((line) => ({ line_slug: line.slug, checked: named.size === 0 || named.has(line.slug), quantity: line.ordered_qty }));
}

/** The rows after the draft was read again: an input stays, a full quantity follows the new quantity, and a new line starts unchecked. */
export function alignMoveRows(rows: readonly MoveRow[], before: readonly MoveSourceLine[], after: readonly MoveSourceLine[]): MoveRow[] {
    return after.map((line) => {
        const row = rows.find((entry) => entry.line_slug === line.slug);
        if (!row) return { line_slug: line.slug, checked: false, quantity: line.ordered_qty };
        return row.quantity === orderedQtyOf(before, line.slug) ? { ...row, quantity: line.ordered_qty } : row;
    });
}

export const keepsSupplier = (values: Pick<ScopeValues, "supplier_slug">, scope: Pick<SupplierChangeScope, "currentSupplierSlug">): boolean =>
    values.supplier_slug.trim() === scope.currentSupplierSlug;

/** BR8, U8: every line in full with another supplier. The draft itself changes its supplier, so there is no destination. */
export function isWholeDraftChange(values: Pick<ScopeValues, "supplier_slug" | "lines">, scope: RuleScope): boolean {
    if (values.supplier_slug.trim() === "" || keepsSupplier(values, scope)) return false;
    return scope.lines.every((line) => values.lines.some((row) => row.line_slug === line.slug && row.checked && row.quantity === line.ordered_qty));
}

/** The checked lines for the supplier options; `undefined` = every line. */
export function checkedLineSlugs(rows: readonly MoveRow[]): string[] | undefined {
    const checked = rows.filter((row) => row.checked);
    return checked.length === rows.length ? undefined : checked.map((row) => row.line_slug);
}

const movedLines = (rows: readonly MoveRow[]): SupplierChangeMoveLineDTO[] =>
    rows.flatMap((row) => (row.checked && row.quantity !== null ? [{ line_slug: row.line_slug, quantity: row.quantity }] : []));

/** A whole-draft change sends no target (api.md: 400 otherwise). Every other request is a move with its destination (BR6). */
function moveFields(values: ScopeValues, scope: SupplierChangeScope): { lines: SupplierChangeMoveLineDTO[]; target?: SupplierChangeTargetDTO } {
    const lines = movedLines(values.lines);
    if (isWholeDraftChange(values, scope)) return { lines };
    const target = scope.targets.find((entry) => supplierChangeTargetChoice(entry.slug) === values.target_choice);
    return { lines, target: target ? { kind: "EXISTING", slug: target.slug, expected_version: target.version } : { kind: "NEW" } };
}

/** The input of the preview; `null` waits for a supplier, one checked line, and valid quantities. The note is not part of it. */
export function toSupplierChangePreviewRequest(values: ScopeValues, scope: SupplierChangeScope): RequestSupplierChangePreviewDTO | null {
    const checked = values.lines.filter((row) => row.checked);
    if (values.supplier_slug.trim() === "" || checked.length === 0) return null;
    if (checked.some((row) => quantityIssue(row.quantity, orderedQtyOf(scope.lines, row.line_slug)) !== null)) return null;
    return { expected_version: scope.expectedVersion, supplier_slug: values.supplier_slug.trim(), ...moveFields(values, scope) };
}

/** The body of the write, without the key (the outcome layer adds one per attempt, FS10). Typed to the shared DTO (FF02). */
export function toSupplierChangeRequest(values: SupplierChangeFormValues, scope: SupplierChangeScope): Omit<RequestSupplierChangeDTO, "idempotency_key"> {
    return { expected_version: scope.expectedVersion, supplier_slug: values.supplier_slug.trim(), ...moveFields(values, scope), note: values.note.trim() };
}

export type MoveFieldPath = "note" | "supplier_slug" | "target_choice" | `lines.${number}.quantity`;

/** The form field of a 400 issue (ui.md → Forms). The server counts the sent lines, so its index becomes the row of the form. */
export function moveFieldPath(path: string | Array<string | number>, rows: readonly MoveRow[]): MoveFieldPath | null {
    const [root, index] = Array.isArray(path) ? path.map(String) : path.split(".");
    if (root === "note" || root === "supplier_slug") return root;
    if (root === "target") return "target_choice";
    if (root !== "lines" || index === undefined) return null;
    const sent = rows.flatMap((row, position) => (row.checked ? [position] : []));
    const position = sent[Number(index)];
    return position === undefined ? null : `lines.${position}.quantity`;
}
