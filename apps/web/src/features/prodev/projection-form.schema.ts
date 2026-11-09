import { z } from "zod";
import type { Path } from "react-hook-form";
import { ForecastRoleEnumSchema, GenderEnumSchema, type ForecastRoleDTO, type GenderEnumDTO } from "@erp/shared";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import type { ResponseProdevFgOptionRowDTO } from "@erp/shared/prodev/options.schema";
import {
    RequestProdevProjectionGroupSchema,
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

// The rules of each wire field come from the shared request schema (FF02, FT02).
const wire = RequestProdevProjectionSchema.shape;
const [NewGroupSchema, AdoptGroupSchema] = RequestProdevProjectionGroupSchema.options;
const [, NewMemberSchema] = RequestProdevProjectionMemberSchema.options;
const BomItemsRule = NewMemberSchema.shape.bom;

// A BOM line while the user edits it: `rm_name` is form-only, the RM combobox needs it. The line
// is checked with the shared Recipe rules in `superRefine`, and only for a row that takes part.
const ProjectionFormBomLineSchema = z.object({
    rm_slug: z.string(),
    rm_name: z.string(),
    quantity: z.number(),
    use_size_calc: z.boolean(),
});

// One row of step 2 (BR1). A `NEW_FG` row has no `fg_slug` until it is saved; `fg_code` holds its code input.
// An `ADOPTED` row is an FG of the adopted group; its `reference_fg_slug` is "" until the user picks one (AC29).
// The wire member is `{ fg_slug | code, reference_fg_slug, bom }`; the other fields are form-only.
const ProjectionFormMemberSchema = z.object({
    kind: z.enum(["NEW_FG", "ADOPTED"]),
    reference_fg_slug: z.string(),
    reference_fg_code: z.string().nullable(),
    reference_fg_name: z.string(),
    role: ForecastRoleEnumSchema.nullable(),
    fg_slug: z.string(),
    fg_code: z.string().nullable(),
    fg_name: z.string(),
    /** The user changed the suggested code: a new abbreviation keeps it (BR24). */
    code_edited: z.boolean(),
    included: z.boolean(),
    is_extra: z.boolean(),
    is_manual: z.boolean(),
    bom: z.array(ProjectionFormBomLineSchema),
    /** Name of the reference FG the BOM was copied from; drives the step-3 notice. */
    bom_copied_from: z.string().nullable(),
});

const isTakingPart = (member: ProjectionFormMember) => member.included;

/** A new FG that is not saved yet: the request names it by its code (BR23). */
export const isUnsavedNewFg = (member: ProjectionFormMember) => member.kind === "NEW_FG" && member.fg_slug === "";

const DUPLICATE_CODE = "Kode FG sama dengan baris lain";

export const ProjectionFormSchema = z
    .object({
        group_mode: z.enum(["NEW", "ADOPT"]),
        group_name: z.string(),
        /** Checked in `superRefine`: an adoption edit without a new FG may keep it empty (FS09). */
        abbreviation: z.string(),
        /** "" until the user picks one, when an edit has no saved gender (FS09). */
        gender: z.union([GenderEnumSchema, z.literal("")]),
        /** The user picked the gender, or the edit keeps the saved one: the reference default stops (BR24). */
        gender_picked: z.boolean(),
        adopt_group_id: z.string(),
        /** Name of the adopted group, for the select label and "Baru · <nama grup>". */
        adopt_group_name: z.string(),
        reference_group_id: wire.reference_group_id,
        launch_month: wire.launch_month,
        launch_year: wire.launch_year,
        horizon: wire.horizon,
        members: z.array(ProjectionFormMemberSchema),
    })
    .superRefine((value, ctx) => {
        const group =
            value.group_mode === "NEW"
                ? { field: "group_name", result: NewGroupSchema.shape.name.safeParse(value.group_name) }
                : { field: "adopt_group_id", result: AdoptGroupSchema.shape.group_id.safeParse(value.adopt_group_id) };
        for (const issue of group.result.error?.issues ?? []) {
            ctx.addIssue({ code: "custom", path: [group.field], message: issue.message });
        }

        if (value.gender === "") ctx.addIssue({ code: "custom", path: ["gender"], message: "Pilih gender" });

        const taking = value.members.map((member, index) => ({ member, index })).filter(({ member }) => isTakingPart(member));

        // A new group sends the abbreviation; `fg-options` and a new FG code need it (BR24). Else it may stay empty.
        const needsAbbreviation =
            value.group_mode === "NEW" || value.members.length === 0 || taking.some(({ member }) => isUnsavedNewFg(member));
        if (needsAbbreviation || value.abbreviation !== "") {
            for (const issue of NewGroupSchema.shape.abbreviation.safeParse(value.abbreviation).error?.issues ?? []) {
                ctx.addIssue({ code: "custom", path: ["abbreviation"], message: issue.message });
            }
        }

        if (taking.length === 0) {
            ctx.addIssue({ code: "custom", path: ["members"], message: "Minimal 1 FG ikut" });
        }
        if (taking.length > MAX_PRODEV_MEMBERS) {
            ctx.addIssue({ code: "custom", path: ["members"], message: `Maksimal ${MAX_PRODEV_MEMBERS} FG per Proyeksi` });
        }

        const rowsByCode = new Map<string, number[]>();
        for (const { member, index } of taking) {
            const code = (member.fg_code ?? "").trim();
            if (code !== "") rowsByCode.set(code, [...(rowsByCode.get(code) ?? []), index]);

            if (isUnsavedNewFg(member)) {
                for (const issue of NewMemberSchema.shape.code.safeParse(code).error?.issues ?? []) {
                    ctx.addIssue({ code: "custom", path: ["members", index, "fg_code"], message: issue.message });
                }
            }

            if (member.reference_fg_slug === "") {
                ctx.addIssue({ code: "custom", path: ["members", index, "reference_fg_slug"], message: "Pilih FG referensi" });
            }

            const bom = BomItemsRule.safeParse(toBomItems(member));
            for (const issue of bom.error?.issues ?? []) {
                ctx.addIssue({ code: "custom", path: ["members", index, "bom", ...issue.path], message: issue.message });
            }
        }

        // Two rows with one code (BR24). Only a new FG row can change its code, so only it shows the message.
        for (const indexes of rowsByCode.values()) {
            if (indexes.length < 2) continue;
            for (const index of indexes) {
                const member = value.members[index];
                if (member && isUnsavedNewFg(member)) {
                    ctx.addIssue({ code: "custom", path: ["members", index, "fg_code"], message: DUPLICATE_CODE });
                }
            }
        }
    });

export type ProjectionFormValues = z.input<typeof ProjectionFormSchema>;
export type ProjectionFormMember = z.input<typeof ProjectionFormMemberSchema>;
export type ProjectionFormBomLine = z.input<typeof ProjectionFormBomLineSchema>;

/* ─── Code and gender suggestions (BR24) ──────────────────────────────────── */

/** The reference code up to its first `-`, then `-` and the abbreviation. A code without `-` is used whole. */
export function suggestCode(referenceCode: string, abbreviation: string): string {
    const dash = referenceCode.indexOf("-");
    return `${dash < 0 ? referenceCode : referenceCode.slice(0, dash)}-${abbreviation.trim()}`;
}

/** Suggests the code again for each unsaved new FG row with a reference code that the user did not edit. */
export function applyAbbreviation(members: readonly ProjectionFormMember[], abbreviation: string): ProjectionFormMember[] {
    return members.map((member) =>
        isUnsavedNewFg(member) && !member.code_edited && member.reference_fg_code
            ? { ...member, fg_code: suggestCode(member.reference_fg_code, abbreviation) }
            : member,
    );
}

/** The gender of most reference members; a tie or no member gives `UNISEX`. */
export function defaultGender(genders: readonly GenderEnumDTO[]): GenderEnumDTO {
    const counts = new Map<GenderEnumDTO, number>();
    for (const gender of genders) counts.set(gender, (counts.get(gender) ?? 0) + 1);
    const ranked = [...counts].sort((a, b) => b[1] - a[1]);
    const [first, second] = ranked;
    return first && (!second || second[1] < first[1]) ? first[0] : "UNISEX";
}

/* ─── Step of a field ──────────────────────────────────────────────────────── */

const STEP_ONE_FIELDS = new Set(["group_mode", "group_name", "abbreviation", "gender", "gender_picked", "adopt_group_id", "adopt_group_name", "reference_group_id"]);

const splitPath = (path: string | ReadonlyArray<PropertyKey>): string[] =>
    (typeof path === "string" ? path.split(".") : path.map(String)).filter((part) => part !== "");

/** Zero-based step that holds a form field. A path under `members.<i>.bom` belongs to step 3. */
export function stepOfPath(path: string | ReadonlyArray<PropertyKey>): number {
    const [head, , leaf] = splitPath(path);
    if (head !== undefined && STEP_ONE_FIELDS.has(head)) return 0;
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
    return values.members.flatMap((member, index) => (isTakingPart(member) ? [index] : []));
}

/** Form values → create body. Call after `ProjectionFormSchema` accepted the values. */
export function toProjectionRequest(values: ProjectionFormValues): RequestProdevProjectionDTO {
    // The schema refuses an empty gender, so the parse never throws after it; it narrows the type without a cast.
    const gender = GenderEnumSchema.parse(values.gender);
    return {
        group:
            values.group_mode === "ADOPT"
                ? { mode: "ADOPT", group_id: values.adopt_group_id, gender }
                : { mode: "NEW", name: values.group_name.trim(), abbreviation: values.abbreviation.trim(), gender },
        reference_group_id: values.reference_group_id,
        launch_month: values.launch_month,
        launch_year: values.launch_year,
        horizon: values.horizon,
        members: includedMemberIndexes(values).flatMap((index) => {
            const member = values.members[index];
            if (!member) return [];
            const shared = { reference_fg_slug: member.reference_fg_slug, bom: toBomItems(member) };
            // A saved new FG exists now, so it goes by its slug like an adopted FG (BR26).
            return [isUnsavedNewFg(member) ? { code: (member.fg_code ?? "").trim(), ...shared } : { fg_slug: member.fg_slug, ...shared }];
        }),
    };
}

export function toProjectionUpdateRequest(values: ProjectionFormValues, version: number): RequestUpdateProdevProjectionDTO {
    return { ...toProjectionRequest(values), version };
}

const GROUP_FIELD: Readonly<Record<string, Path<ProjectionFormValues>>> = {
    name: "group_name",
    abbreviation: "abbreviation",
    gender: "gender",
    group_id: "adopt_group_id",
};

const TOP_LEVEL_FIELDS = new Set(["reference_group_id", "launch_month", "launch_year", "horizon"]);

/**
 * Server path → form path. The request holds only the rows that take part, so `members.<k>` is
 * the k-th included row; a member `code` is the row's code input. Returns null for a path the form has no field for.
 */
export function mapServerPath(
    values: ProjectionFormValues,
    path: string | ReadonlyArray<PropertyKey>,
): Path<ProjectionFormValues> | null {
    const parts = splitPath(path);
    const [head, position, ...rest] = parts;
    if (head === undefined) return null;
    if (head === "group") return (position !== undefined && GROUP_FIELD[position]) || null;
    if (head === "members") {
        if (position === undefined) return "members";
        const formIndex = includedMemberIndexes(values)[Number(position)];
        if (formIndex === undefined) return null;
        const leaf = rest[0] === "code" ? ["fg_code", ...rest.slice(1)] : rest;
        // reason: the dotted string is built from a known head and a row index; react-hook-form types cannot see that.
        return ["members", formIndex, ...leaf].join(".") as Path<ProjectionFormValues>;
    }
    // reason: the head is one of the top-level fields, checked on the same line.
    return TOP_LEVEL_FIELDS.has(head) ? (parts.join(".") as Path<ProjectionFormValues>) : null;
}

/* ─── Initial values and rows ──────────────────────────────────────────────── */

/** New Projection: a new group, launch next month, horizon of 3 months. */
export function emptyProjectionFormValues(now: Date = new Date()): ProjectionFormValues {
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return {
        group_mode: "NEW",
        group_name: "",
        abbreviation: "",
        gender: "UNISEX",
        gender_picked: false,
        adopt_group_id: "",
        adopt_group_name: "",
        reference_group_id: "",
        launch_month: next.getMonth() + 1,
        launch_year: next.getFullYear(),
        horizon: 3,
        members: [],
    };
}

/**
 * Step 2 rows from `GET /fg-options`. An adopted FG always takes part (BR25). New FG rows take part in
 * reference order while the 20 FG cap has slots; the rest start skipped (AC31).
 */
export function fgOptionRowsToMembers(rows: readonly ResponseProdevFgOptionRowDTO[]): ProjectionFormMember[] {
    let slots = MAX_PRODEV_MEMBERS - rows.filter((row) => row.kind === "ADOPTED").length;
    return rows.map((row) => {
        const shared = {
            reference_fg_slug: row.reference_fg_slug ?? "",
            reference_fg_code: row.reference_fg_code,
            reference_fg_name: row.reference_fg_name ?? "",
            code_edited: false,
            is_extra: row.is_extra,
            is_manual: false,
            bom: [],
            bom_copied_from: null,
        };
        if (row.kind === "ADOPTED") {
            return { ...shared, kind: row.kind, role: row.fg.suggested_role, fg_slug: row.fg.fg_slug, fg_code: row.fg.fg_code, fg_name: row.fg.fg_name, included: true };
        }
        const included = slots > 0;
        if (included) slots -= 1;
        return { ...shared, kind: row.kind, role: row.reference_role, fg_slug: "", fg_code: row.suggested_code, fg_name: "", included };
    });
}

interface ReferenceFgChoice {
    fg_slug: string;
    fg_code: string | null;
    fg_name: string;
    role: ForecastRoleDTO | null;
}

/** "+ Tambah FG baru": a new FG with the code the user typed and the reference FG the user picked. */
export function newFgMember(code: string, reference: ReferenceFgChoice): ProjectionFormMember {
    return {
        kind: "NEW_FG",
        reference_fg_slug: reference.fg_slug,
        reference_fg_code: reference.fg_code,
        reference_fg_name: reference.fg_name,
        role: reference.role,
        fg_slug: "",
        fg_code: code.trim(),
        fg_name: "",
        code_edited: true,
        included: true,
        is_extra: false,
        is_manual: true,
        bom: [],
        bom_copied_from: null,
    };
}

/** Stable name of a row while the modal is open: the FG slug, or the code of a new FG. */
export const memberKey = (member: ProjectionFormMember): string => member.fg_slug || `new:${member.fg_code ?? ""}`;

/**
 * Edit: the saved group and members with their saved BOM. The abbreviation and the gender come from the
 * detail (BR24); a missing value stays empty, so the request never holds a value the user did not see (FS09).
 */
export function projectionToFormValues(
    projection: ResponseProdevProjectionDTO,
    bom: ResponseProdevBomDTO,
): ProjectionFormValues {
    const itemsByFg = new Map(bom.members.map((member) => [member.fg_slug, member.items]));
    const members = projection.members ?? [];
    return {
        group_mode: projection.group_adopted ? "ADOPT" : "NEW",
        group_name: projection.group_name,
        abbreviation: projection.default_abbreviation ?? "",
        gender: projection.gender ?? "",
        gender_picked: projection.gender !== undefined,
        adopt_group_id: projection.group_adopted ? projection.group_id : "",
        adopt_group_name: projection.group_name,
        reference_group_id: projection.reference_group_id,
        launch_month: projection.launch_month,
        launch_year: projection.launch_year,
        horizon: projection.horizon,
        members: members.map((member) => ({
            kind: member.fg_created ? "NEW_FG" : "ADOPTED",
            reference_fg_slug: member.reference_fg_slug,
            reference_fg_code: member.reference_fg_code,
            reference_fg_name: member.reference_fg_name,
            role: member.role,
            fg_slug: member.fg_slug,
            fg_code: member.fg_code,
            fg_name: member.fg_name,
            code_edited: false,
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
