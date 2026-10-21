import { z } from "zod";
import {
    RequestRmAnchorGroupSchema,
    type RequestRmAnchorGroupDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";

export const parseLocalizedNumber = (val: string): number => {
    const normalized = val.trim().replace(",", ".");
    return Number(normalized);
};

const sharedMemberSchema = RequestRmAnchorGroupSchema.shape.members.element;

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
    stock_per_anchor_unit: true,
    safety_percentage: true,
    members: true,
});

export const AnchorGroupFormSchema = AnchorGroupFormBase.extend({
    units_per_pack: z.string().trim().min(1, "Isi per pack wajib diisi"),
    stock_per_anchor_unit: z.string().trim().min(1, "Stok per unit anchor wajib diisi"),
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

    const stockNum = parseLocalizedNumber(values.stock_per_anchor_unit);
    const stockParsed = RequestRmAnchorGroupSchema.shape.stock_per_anchor_unit.safeParse(stockNum);
    if (!stockParsed.success) {
        for (const issue of stockParsed.error.issues) {
            ctx.addIssue({ code: "custom", path: ["stock_per_anchor_unit"], message: issue.message });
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
        stock_per_anchor_unit: stockParsed.success ? stockNum : 1,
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

export function toAnchorGroupRequest(values: AnchorGroupFormValues): RequestRmAnchorGroupDTO {
    return {
        name: values.name.trim(),
        anchor_rm_slug: values.anchor_rm_slug.trim(),
        anchor_unit_label: values.anchor_unit_label.trim(),
        units_per_pack: Math.round(parseLocalizedNumber(values.units_per_pack)),
        stock_per_anchor_unit: parseLocalizedNumber(values.stock_per_anchor_unit),
        safety_percentage: parseLocalizedNumber(values.safety_percentage),
        members: values.members.map((m) => ({
            rm_slug: m.rm_slug.trim(),
            yield_per_anchor_unit: parseLocalizedNumber(m.yield_per_anchor_unit),
        })),
    };
}
