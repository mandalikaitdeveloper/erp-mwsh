import { z } from "zod";
import {
    RequestRmAnchorGroupSchema,
    type RequestRmAnchorGroupDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";

const MAX_MEMBERS = 200;
const MAX_BOUND = 1_000_000;

const hasMaxDecimals = (value: number, decimals: number) => Number(value.toFixed(decimals)) === value;

const parseLocalizedNumber = (val: string): number => {
    const normalized = val.trim().replace(",", ".");
    return Number(normalized);
};

const MemberFormSchema = z.object({
    rm_slug: z.string().trim().min(1, "RM wajib diisi").max(150, "Slug RM maksimal 150 karakter"),
    yield_per_anchor_unit: z.string().trim().min(1, "Yield wajib diisi"),
}).superRefine((val, ctx) => {
    const num = parseLocalizedNumber(val.yield_per_anchor_unit);
    if (!Number.isFinite(num) || num <= 0) {
        ctx.addIssue({ code: "custom", path: ["yield_per_anchor_unit"], message: "Yield harus lebih dari 0" });
    } else if (num > MAX_BOUND) {
        ctx.addIssue({ code: "custom", path: ["yield_per_anchor_unit"], message: "Yield maksimal 1.000.000" });
    } else if (!hasMaxDecimals(num, 6)) {
        ctx.addIssue({ code: "custom", path: ["yield_per_anchor_unit"], message: "Yield maksimal 6 angka desimal" });
    }
});

export const AnchorGroupFormSchema = RequestRmAnchorGroupSchema.safeExtend({
    name: z.string().trim().min(1, "Nama grup wajib diisi").max(100, "Nama grup maksimal 100 karakter"),
    anchor_rm_slug: z.string().trim().min(1, "RM wajib diisi").max(150, "Slug RM maksimal 150 karakter"),
    anchor_unit_label: z.string().trim().min(1, "Satuan anchor wajib diisi").max(50, "Satuan anchor maksimal 50 karakter"),
    units_per_pack: z.string().trim().min(1, "Isi per pack wajib diisi"),
    stock_per_anchor_unit: z.string().trim().min(1, "Stok per unit anchor wajib diisi"),
    members: z.array(MemberFormSchema)
        .min(1, "Minimal satu RM anggota")
        .max(MAX_MEMBERS, "Maksimal 200 RM anggota"),
}).superRefine((values, ctx) => {
    const units = parseLocalizedNumber(values.units_per_pack);
    if (!Number.isFinite(units) || !Number.isInteger(units) || units < 1) {
        ctx.addIssue({ code: "custom", path: ["units_per_pack"], message: "Isi per pack minimal 1" });
    } else if (units > 100_000) {
        ctx.addIssue({ code: "custom", path: ["units_per_pack"], message: "Isi per pack maksimal 100.000" });
    }

    const stock = parseLocalizedNumber(values.stock_per_anchor_unit);
    if (!Number.isFinite(stock) || stock <= 0) {
        ctx.addIssue({ code: "custom", path: ["stock_per_anchor_unit"], message: "Stok per unit anchor harus lebih dari 0" });
    } else if (stock > MAX_BOUND) {
        ctx.addIssue({ code: "custom", path: ["stock_per_anchor_unit"], message: "Stok per unit anchor maksimal 1.000.000" });
    } else if (!hasMaxDecimals(stock, 9)) {
        ctx.addIssue({ code: "custom", path: ["stock_per_anchor_unit"], message: "Stok per unit anchor maksimal 9 angka desimal" });
    }

    const slugs = values.members.map((m) => m.rm_slug).filter(Boolean);
    if (new Set(slugs).size !== slugs.length) {
        ctx.addIssue({ code: "custom", path: ["members"], message: "RM anggota tidak boleh duplikat" });
    }
    if (slugs.includes(values.anchor_rm_slug)) {
        ctx.addIssue({ code: "custom", path: ["members"], message: "RM anchor tidak boleh menjadi anggota" });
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
        members: values.members.map((m) => ({
            rm_slug: m.rm_slug.trim(),
            yield_per_anchor_unit: parseLocalizedNumber(m.yield_per_anchor_unit),
        })),
    };
}
