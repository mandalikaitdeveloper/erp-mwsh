import { z } from "zod";
import { formatQuantity } from "@/lib/utils";
import {
    RequestRmAnchorGroupSchema,
    type RequestRmAnchorGroupDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";

export const parseLocalizedNumber = (val: string): number => {
    const normalized = val.trim().replace(",", ".");
    return Number(normalized);
};

/** Empty input clears the minimum order (null); any other text is validated by the shared schema. */
const toMinimumOrderPacks = (value: string | undefined): number | null =>
    value === undefined || value.trim() === "" ? null : parseLocalizedNumber(value);

const sharedMemberSchema =RequestRmAnchorGroupSchema.shape.members.element;

const MemberFormSchema = sharedMemberSchema
    .omit({ yield_per_anchor_unit: true })
    .extend({
        yield_per_anchor_unit: z.string().trim().min(1, "Yield wajib diisi"),
    })
    .superRefine((val, ctx) => {
        const num = parseLocalizedNumber(val.yield_per_anchor_unit);
        const parsed = sharedMemberSchema.shape.yield_per_anchor_unit.safeParse(num);
        if (!parsed.success) {
            for (const issue of parsed.error.issues) {
                ctx.addIssue({ code: "custom", path: ["yield_per_anchor_unit"], message: issue.message });
            }
        }
    });

const AnchorGroupFormBase = z.object(RequestRmAnchorGroupSchema.shape).omit({
    units_per_pack: true,
    reference_packs: true,
    reference_stock_quantity: true,
    minimum_order_packs: true,
    safety_percentage: true,
    members: true,
});

export const AnchorGroupFormSchema = AnchorGroupFormBase.extend({
    units_per_pack: z.string().trim().min(1, "Isi per pack wajib diisi"),
    reference_packs: z.string().trim().min(1, "Jumlah pack wajib diisi"),
    reference_stock_quantity: z.string().trim().min(1, "Berat wajib diisi"),
    // Empty means no minimum order (null).
    minimum_order_packs: z.string().trim(),
    safety_percentage: z.string().trim().min(1, "% Safety wajib diisi").default("25"),
    members: z.array(MemberFormSchema),
}).superRefine((values, ctx) => {
    const unitsNum = parseLocalizedNumber(values.units_per_pack);
    const unitsParsed = RequestRmAnchorGroupSchema.shape.units_per_pack.safeParse(unitsNum);
    if (!unitsParsed.success) {
        for (const issue of unitsParsed.error.issues) {
            ctx.addIssue({ code: "custom", path: ["units_per_pack"], message: issue.message });
        }
    }

    const packsNum = parseLocalizedNumber(values.reference_packs);
    const packsParsed = RequestRmAnchorGroupSchema.shape.reference_packs.safeParse(packsNum);
    if (!packsParsed.success) {
        for (const issue of packsParsed.error.issues) {
            ctx.addIssue({ code: "custom", path: ["reference_packs"], message: issue.message });
        }
    }

    const stockNum = parseLocalizedNumber(values.reference_stock_quantity);
    const stockParsed = RequestRmAnchorGroupSchema.shape.reference_stock_quantity.safeParse(stockNum);
    if (!stockParsed.success) {
        for (const issue of stockParsed.error.issues) {
            ctx.addIssue({ code: "custom", path: ["reference_stock_quantity"], message: issue.message });
        }
    }

    const minimumNum = toMinimumOrderPacks(values.minimum_order_packs);
    const minimumParsed = RequestRmAnchorGroupSchema.shape.minimum_order_packs.safeParse(minimumNum);
    if (!minimumParsed.success) {
        for (const issue of minimumParsed.error.issues) {
            ctx.addIssue({ code: "custom", path: ["minimum_order_packs"], message: issue.message });
        }
    }

    const safetyNum = parseLocalizedNumber(values.safety_percentage);
    const safetyParsed = RequestRmAnchorGroupSchema.shape.safety_percentage.safeParse(safetyNum);
    if (!safetyParsed.success) {
        for (const issue of safetyParsed.error.issues) {
            ctx.addIssue({ code: "custom", path: ["safety_percentage"], message: issue.message });
        }
    }

    const candidateDTO: RequestRmAnchorGroupDTO = {
        name: values.name,
        anchor_rm_slug: values.anchor_rm_slug,
        anchor_unit_label: values.anchor_unit_label,
        units_per_pack: unitsParsed.success ? unitsNum : 1,
        reference_packs: packsParsed.success ? packsNum : 1,
        reference_stock_quantity: stockParsed.success ? stockNum : 1,
        minimum_order_packs: minimumParsed.success ? minimumNum : null,
        safety_percentage: safetyParsed.success ? safetyNum : 25,
        members: values.members.map((m) => {
            const yieldNum = parseLocalizedNumber(m.yield_per_anchor_unit);
            return {
                rm_slug: m.rm_slug,
                yield_per_anchor_unit: Number.isFinite(yieldNum) && yieldNum > 0 ? yieldNum : 1,
            };
        }),
    };

    const fullParsed = RequestRmAnchorGroupSchema.safeParse(candidateDTO);
    if (!fullParsed.success) {
        for (const issue of fullParsed.error.issues) {
            if (issue.path[0] === "members" && issue.path.length === 1) {
                ctx.addIssue({ code: "custom", path: ["members"], message: issue.message });
            }
        }
    }
});

export type AnchorGroupFormValues = z.input<typeof AnchorGroupFormSchema>;

/**
 * Read-only text under the conversion inputs: "1 lembar = x · 1 pack = y" (stock unit of the anchor RM).
 * Display only; the server derives the stored value (BR16). Null while an input is not a valid number.
 */
export function formatConversionPreview(
    values: Pick<AnchorGroupFormValues, "anchor_unit_label" | "units_per_pack" | "reference_packs" | "reference_stock_quantity">,
): string | null {
    const units = parseLocalizedNumber(values.units_per_pack);
    const packs = parseLocalizedNumber(values.reference_packs);
    const stock = parseLocalizedNumber(values.reference_stock_quantity);
    if (![units, packs, stock].every((n) => Number.isFinite(n) && n > 0)) return null;
    const perPack = stock / packs;
    const perUnit = perPack / units;
    const format = (n: number) => `${formatQuantity(n, 9)} satuan stok RM`;
    return `1 ${values.anchor_unit_label.trim() || "unit"} = ${format(perUnit)} · 1 pack = ${format(perPack)}`;
}

export function toAnchorGroupRequest(values: AnchorGroupFormValues): RequestRmAnchorGroupDTO {
    return {
        name: values.name.trim(),
        anchor_rm_slug: values.anchor_rm_slug.trim(),
        anchor_unit_label: values.anchor_unit_label.trim(),
        units_per_pack: Math.round(parseLocalizedNumber(values.units_per_pack)),
        reference_packs: Math.round(parseLocalizedNumber(values.reference_packs)),
        reference_stock_quantity: parseLocalizedNumber(values.reference_stock_quantity),
        minimum_order_packs: toMinimumOrderPacks(values.minimum_order_packs),
        safety_percentage: parseLocalizedNumber(values.safety_percentage ?? "25"),
        members: values.members.map((m) => ({
            rm_slug: m.rm_slug.trim(),
            yield_per_anchor_unit: parseLocalizedNumber(m.yield_per_anchor_unit),
        })),
    };
}
