import { z } from "zod";
import type { Path } from "react-hook-form";
import { ForecastRoleEnumSchema, type ForecastRoleDTO } from "@erp/shared";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import type { ResponseProdevFgOptionDTO, ResponseProdevFgOptionRowDTO } from "@erp/shared/prodev/options.schema";
import {
    RequestProdevProjectionMemberSchema,
    RequestProdevProjectionSchema,
    type RequestProdevProjectionDTO,
    type RequestUpdateProdevProjectionDTO,
    type ResponseProdevBomDTO,
    type ResponseProdevProjectionDTO,
} from "@erp/shared/prodev/projection.schema";

/* ─── Steps ────────────────────────────────────────────────────────────────── */

export const PROJECTION_STEPS = [
    { id: "group", label: "Grup & Referensi" },
    { id: "fg", label: "FG Baru" },
    { id: "bom", label: "BOM" },
    { id: "period", label: "Periode" },
] as const;

export const FIRST_STEP = 0;
export const BOM_STEP = 2;
export const LAST_STEP = PROJECTION_STEPS.length - 1;

/* ─── Schema ───────────────────────────────────────────────────────────────── */

// A BOM line while the user edits it: `rm_name` is form-only, the RM combobox needs it. The line
// is checked with the shared Recipe rules in `superRefine`, and only for a row that takes part.
const ProjectionFormBomLineSchema = z.object({
    rm_slug: z.string(),
    rm_name: z.string(),
    quantity: z.number(),
    use_size_calc: z.boolean(),
});

// One row of step 2. The wire member keeps `fg_slug`, `reference_fg_slug`, and `bom` (FF03).
// The other fields are form-only. `fg_slug` is "" while the row has no FG.
const ProjectionFormMemberSchema = z.object({
    reference_fg_slug: z.string(),
    reference_fg_code: z.string().nullable(),
    reference_fg_name: z.string(),
    role: ForecastRoleEnumSchema.nullable(),
    fg_slug: z.string(),
    fg_code: z.string().nullable(),
    fg_name: z.string(),
    included: z.boolean(),
    is_extra: z.boolean(),
    is_manual: z.boolean(),
    bom: z.array(ProjectionFormBomLineSchema),
    /** Name of the reference FG the BOM was copied from; drives the step-3 notice. */
    bom_copied_from: z.string().nullable(),
});

const BomItemsRule = RequestProdevProjectionMemberSchema.shape.bom;

const isTakingPart = (member: ProjectionFormMember) => member.included;

export const ProjectionFormSchema = RequestProdevProjectionSchema.extend({
    members: z.array(ProjectionFormMemberSchema),
}).superRefine((value, ctx) => {
    const taking = value.members.map((member, index) => ({ member, index })).filter(({ member }) => isTakingPart(member));

    if (taking.length === 0) {
        ctx.addIssue({ code: "custom", path: ["members"], message: "Minimal 1 FG ikut" });
    }
    if (taking.length > MAX_PRODEV_MEMBERS) {
        ctx.addIssue({ code: "custom", path: ["members"], message: `Maksimal ${MAX_PRODEV_MEMBERS} FG per Proyeksi` });
    }

    const seen = new Set<string>();
    for (const { member, index } of taking) {
        if (member.fg_slug === "") {
            ctx.addIssue({
                code: "custom",
                path: ["members", index, "fg_slug"],
                message: "Pilih FG baru atau hilangkan centang Ikut",
            });
        } else if (seen.has(member.fg_slug)) {
            ctx.addIssue({ code: "custom", path: ["members", index, "fg_slug"], message: "FG sudah dipakai di baris lain" });
        }
        seen.add(member.fg_slug);

        if (member.reference_fg_slug === "") {
            ctx.addIssue({ code: "custom", path: ["members", index, "reference_fg_slug"], message: "Pilih FG referensi" });
        }

        const bom = BomItemsRule.safeParse(toBomItems(member));
        if (!bom.success) {
            for (const issue of bom.error.issues) {
                ctx.addIssue({ code: "custom", path: ["members", index, "bom", ...issue.path], message: issue.message });
            }
        }
    }
});

export type ProjectionFormValues = z.input<typeof ProjectionFormSchema>;
export type ProjectionFormMember = z.input<typeof ProjectionFormMemberSchema>;
export type ProjectionFormBomLine = z.input<typeof ProjectionFormBomLineSchema>;

/* ─── Step of a field ──────────────────────────────────────────────────────── */

const splitPath = (path: string | ReadonlyArray<PropertyKey>): string[] =>
    (typeof path === "string" ? path.split(".") : path.map(String)).filter((part) => part !== "");

/** Zero-based step that holds a form field. A path under `members.<i>.bom` belongs to step 3. */
export function stepOfPath(path: string | ReadonlyArray<PropertyKey>): number {
    const [head, , leaf] = splitPath(path);
    if (head === "group_name" || head === "reference_group_id") return 0;
    if (head === "members") return leaf === "bom" ? BOM_STEP : 1;
    return LAST_STEP;
}

/** True when no rule of the step fails. Later steps may still be incomplete. */
export function isStepValid(values: ProjectionFormValues, step: number): boolean {
    const result = ProjectionFormSchema.safeParse(values);
    return result.success || result.error.issues.every((issue) => stepOfPath(issue.path) !== step);
}

/** Messages of the rules on the row list itself ("Minimal 1 FG ikut"), for the step-2 footer. */
export function membersRootMessages(values: ProjectionFormValues): string[] {
    const result = ProjectionFormSchema.safeParse(values);
    if (result.success) return [];
    return result.error.issues.filter((issue) => issue.path.join(".") === "members").map((issue) => issue.message);
}

/* ─── Converters ───────────────────────────────────────────────────────────── */

function toBomItems(member: ProjectionFormMember) {
    return member.bom.map((item) => ({
        rm_slug: item.rm_slug,
        quantity: item.quantity,
        use_size_calc: item.use_size_calc,
    }));
}

/** Form indexes of the rows that go into the request, in request order. */
export function includedMemberIndexes(values: ProjectionFormValues): number[] {
    return values.members.flatMap((member, index) => (isTakingPart(member) && member.fg_slug !== "" ? [index] : []));
}

/** Form values → create body. Call after `ProjectionFormSchema` accepted the values. */
export function toProjectionRequest(values: ProjectionFormValues): RequestProdevProjectionDTO {
    return {
        group_name: values.group_name.trim(),
        reference_group_id: values.reference_group_id,
        launch_month: values.launch_month,
        launch_year: values.launch_year,
        horizon: values.horizon,
        members: includedMemberIndexes(values).flatMap((index) => {
            const member = values.members[index];
            return member
                ? [{ fg_slug: member.fg_slug, reference_fg_slug: member.reference_fg_slug, bom: toBomItems(member) }]
                : [];
        }),
    };
}

export function toProjectionUpdateRequest(values: ProjectionFormValues, version: number): RequestUpdateProdevProjectionDTO {
    return { ...toProjectionRequest(values), version };
}

/**
 * Server path → form path. The request holds only the rows that take part, so `members.<k>` is
 * the k-th included row. Returns null for a path the form has no field for.
 */
export function mapServerPath(
    values: ProjectionFormValues,
    path: string | ReadonlyArray<PropertyKey>,
): Path<ProjectionFormValues> | null {
    const parts = splitPath(path);
    const [head, position, ...rest] = parts;
    if (head === undefined) return null;
    if (head === "members") {
        if (position === undefined) return "members";
        const formIndex = includedMemberIndexes(values)[Number(position)];
        // reason: the dotted string is built from a known head and a row index; react-hook-form types cannot see that.
        return formIndex === undefined ? null : (["members", formIndex, ...rest].join(".") as Path<ProjectionFormValues>);
    }
    // reason: the head is one of the five top-level fields, checked on the next line.
    return ["group_name", "reference_group_id", "launch_month", "launch_year", "horizon"].includes(head)
        ? (parts.join(".") as Path<ProjectionFormValues>)
        : null;
}

/* ─── Initial values and rows ──────────────────────────────────────────────── */

/** New Projection: launch next month, horizon of 3 months. */
export function emptyProjectionFormValues(now: Date = new Date()): ProjectionFormValues {
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return {
        group_name: "",
        reference_group_id: "",
        launch_month: next.getMonth() + 1,
        launch_year: next.getFullYear(),
        horizon: 3,
        members: [],
    };
}

/** Step 2 rows from `GET /fg-options`: a row without a match is skipped until the user picks an FG. */
export function fgOptionRowsToMembers(rows: readonly ResponseProdevFgOptionRowDTO[]): ProjectionFormMember[] {
    return rows.map((row) => ({
        reference_fg_slug: row.reference_fg_slug,
        reference_fg_code: row.reference_fg_code,
        reference_fg_name: row.reference_fg_name,
        role: row.reference_role,
        fg_slug: row.fg?.fg_slug ?? "",
        fg_code: row.fg?.fg_code ?? null,
        fg_name: row.fg?.fg_name ?? "",
        included: row.fg !== null,
        is_extra: row.is_extra,
        is_manual: false,
        bom: [],
        bom_copied_from: null,
    }));
}

interface ReferenceFgChoice {
    fg_slug: string;
    fg_code: string | null;
    fg_name: string;
    role: ForecastRoleDTO | null;
}

/** "+ Tambah FG": any `NEW_LAUNCHING` FG with a reference FG the user picked. */
export function manualMember(fg: ResponseProdevFgOptionDTO, reference: ReferenceFgChoice): ProjectionFormMember {
    return {
        reference_fg_slug: reference.fg_slug,
        reference_fg_code: reference.fg_code,
        reference_fg_name: reference.fg_name,
        role: fg.suggested_role,
        fg_slug: fg.fg_slug,
        fg_code: fg.fg_code,
        fg_name: fg.fg_name,
        included: true,
        is_extra: false,
        is_manual: true,
        bom: [],
        bom_copied_from: null,
    };
}

/** Edit: the saved members with their saved BOM. */
export function projectionToFormValues(
    projection: ResponseProdevProjectionDTO,
    bom: ResponseProdevBomDTO,
): ProjectionFormValues {
    const itemsByFg = new Map(bom.members.map((member) => [member.fg_slug, member.items]));
    return {
        group_name: projection.group_name,
        reference_group_id: projection.reference_group_id,
        launch_month: projection.launch_month,
        launch_year: projection.launch_year,
        horizon: projection.horizon,
        members: (projection.members ?? []).map((member) => ({
            reference_fg_slug: member.reference_fg_slug,
            reference_fg_code: member.reference_fg_code,
            reference_fg_name: member.reference_fg_name,
            role: member.role,
            fg_slug: member.fg_slug,
            fg_code: member.fg_code,
            fg_name: member.fg_name,
            included: true,
            is_extra: false,
            is_manual: false,
            bom: (itemsByFg.get(member.fg_slug) ?? []).map((item) => ({
                rm_slug: item.rm_slug,
                rm_name: item.rm_name,
                quantity: item.quantity,
                use_size_calc: item.use_size_calc,
            })),
            bom_copied_from: null,
        })),
    };
}
