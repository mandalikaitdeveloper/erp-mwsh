import { z } from "zod";
import {
    RequestSupplierChangeFieldsSchema,
    type RequestSupplierChangeDTO,
    type RequestSupplierChangePreviewDTO,
    type SupplierChangeTargetDTO,
} from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";

/** Form value of "Buat Draft PO baru" (BR2). A draft target is `EXISTING:<slug>`; the prefix keeps it apart from any slug (L335). */
export const SUPPLIER_CHANGE_TARGET_NEW = "NEW";
const EXISTING_PREFIX = "EXISTING:";

export const supplierChangeTargetChoice = (slug: string): string => `${EXISTING_PREFIX}${slug}`;

/**
 * The Ganti Supplier form (ui.md → Forms). `supplier_slug` and `note` keep the rules of the shared request. The checked lines
 * (`line_slugs`, as a list that is never null here) and the target choice are form-only; the converters build the wire body.
 */
export const SupplierChangeFormSchema = RequestSupplierChangeFieldsSchema.pick({ supplier_slug: true, note: true }).extend({
    line_slugs: z.array(z.string()).min(1, "Pilih minimal 1 baris"),
    target_choice: z.string(),
});
export type SupplierChangeFormValues = z.input<typeof SupplierChangeFormSchema>;

/** What the converters read from the draft and the preview. */
export interface SupplierChangeScope {
    expectedVersion: number;
    /** Every line slug of the draft, in its order. */
    allLineSlugs: readonly string[];
    /** The drafts that the preview offers, with their version. */
    targets: readonly { slug: string; version: number }[];
}

type ScopeValues = Pick<SupplierChangeFormValues, "supplier_slug" | "line_slugs" | "target_choice">;

/** All lines checked = the whole draft (`null`, BR1). A part of the lines goes with its target (BR2). */
function scopeFields(values: ScopeValues, scope: SupplierChangeScope): { line_slugs: string[] | null; target?: SupplierChangeTargetDTO } {
    const checked = new Set(values.line_slugs);
    const lines = scope.allLineSlugs.filter((slug) => checked.has(slug));
    if (lines.length === scope.allLineSlugs.length) return { line_slugs: null };
    if (values.target_choice.startsWith(EXISTING_PREFIX)) {
        const slug = values.target_choice.slice(EXISTING_PREFIX.length);
        const target = scope.targets.find((entry) => entry.slug === slug);
        if (target) return { line_slugs: lines, target: { kind: "EXISTING", slug: target.slug, expected_version: target.version } };
    }
    return { line_slugs: lines, target: { kind: "NEW" } };
}

/** The input of the preview; `null` waits for a supplier and one checked line. The note is not part of it. */
export function toSupplierChangePreviewRequest(values: ScopeValues, scope: SupplierChangeScope): RequestSupplierChangePreviewDTO | null {
    if (values.supplier_slug.trim() === "" || values.line_slugs.length === 0) return null;
    return { expected_version: scope.expectedVersion, supplier_slug: values.supplier_slug.trim(), ...scopeFields(values, scope) };
}

/** The body of the write, without the key (the outcome layer adds one per attempt, FS10). Typed to the shared DTO (FF02). */
export function toSupplierChangeRequest(values: SupplierChangeFormValues, scope: SupplierChangeScope): Omit<RequestSupplierChangeDTO, "idempotency_key"> {
    return {
        expected_version: scope.expectedVersion,
        supplier_slug: values.supplier_slug.trim(),
        ...scopeFields(values, scope),
        note: values.note.trim(),
    };
}
