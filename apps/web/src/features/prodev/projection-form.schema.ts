import { z } from "zod";
import type { Path } from "react-hook-form";
import { ForecastRoleEnumSchema, GenderEnumSchema, type ForecastRoleDTO, type GenderEnumDTO } from "@erp/shared";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import type { ResponseProdevFgOptionRowDTO } from "@erp/shared/prodev/options.schema";
import {
    ProductionRecipeUnitOptionSchema,
    type ResponseProductionRecipeDetailLineDTO,
} from "@erp/shared/production/recipe/recipe.schema";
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

// A BOM line while the user edits it: the component SKU, name, unit, and unit list are form-only, the material
// combobox and the unit select need them. The wire line is `{ component_item_id, quantity, unit_id, use_size_calc }`
// (item recipe line, BR7). The line is checked with the shared rules in `superRefine`, and only for a row that takes part.
const ProjectionFormBomLineSchema = z.object({
    component_item_id: z.string(),
    component_sku: z.string(),
    component_name: z.string(),
    /** The item unit of the component (the base of `unit_options`). */
    component_unit: z.string(),
    /** The units of the conversion of the component; empty when the server sent none (the item unit only). */
    unit_options: z.array(ProductionRecipeUnitOptionSchema),
    quantity: z.number(),
    /** `null` = the item unit of the component (F1, BR37). */
    unit_id: z.number().int().positive().nullable(),
    use_size_calc: z.boolean(),
});

// One row of step 2 (BR2). A `NEW_FG` row has no `item_id` until it is saved; `sku` holds its SKU input.
// An `ADOPTED` row is an FG item of the adopted group; its `reference_item_id` is "" until the user picks one.
// The wire member is `{ item_id | sku, reference_item_id, bom }`; the other fields are form-only.
const ProjectionFormMemberSchema = z.object({
    kind: z.enum(["NEW_FG", "ADOPTED"]),
    reference_item_id: z.string(),
    reference_sku: z.string().nullable(),
    reference_name: z.string(),
    /** Size (ml) of the reference item, for the "Baru · <grup> · <size> ml" preview (AC4); null when unknown. */
    reference_size: z.number().nullable(),
    role: ForecastRoleEnumSchema.nullable(),
    item_id: z.string(),
    sku: z.string().nullable(),
    name: z.string(),
    /** The user changed the suggested SKU: a new abbreviation keeps it (BR4). */
    sku_edited: z.boolean(),
    included: z.boolean(),
    is_extra: z.boolean(),
    is_manual: z.boolean(),
    bom: z.array(ProjectionFormBomLineSchema),
    /** Name of the reference FG item the BOM was copied from; drives the step-3 notice. */
    bom_copied_from: z.string().nullable(),
});

const isTakingPart = (member: ProjectionFormMember) => member.included;

/** A new FG item that is not saved yet: the request names it by its SKU (BR3). */
export const isUnsavedNewFg = (member: ProjectionFormMember) => member.kind === "NEW_FG" && member.item_id === "";

const DUPLICATE_SKU = "SKU sama dengan baris lain";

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

        // A new group sends the abbreviation; `fg-options` and a new FG SKU need it (BR4). Else it may stay empty.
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

        const rowsBySku = new Map<string, number[]>();
        for (const { member, index } of taking) {
            const sku = (member.sku ?? "").trim();
            if (sku !== "") rowsBySku.set(sku, [...(rowsBySku.get(sku) ?? []), index]);

            if (isUnsavedNewFg(member)) {
                for (const issue of NewMemberSchema.shape.sku.safeParse(sku).error?.issues ?? []) {
                    ctx.addIssue({ code: "custom", path: ["members", index, "sku"], message: issue.message });
                }
            }

            if (member.reference_item_id === "") {
                ctx.addIssue({ code: "custom", path: ["members", index, "reference_item_id"], message: "Pilih FG referensi" });
            }

            const bom = BomItemsRule.safeParse(toBomItems(member));
            for (const issue of bom.error?.issues ?? []) {
                ctx.addIssue({ code: "custom", path: ["members", index, "bom", ...issue.path], message: issue.message });
            }
        }

        // Two rows with one SKU (BR4). Only a new FG row can change its SKU, so only it shows the message.
        for (const indexes of rowsBySku.values()) {
            if (indexes.length < 2) continue;
            for (const index of indexes) {
                const member = value.members[index];
                if (member && isUnsavedNewFg(member)) {
                    ctx.addIssue({ code: "custom", path: ["members", index, "sku"], message: DUPLICATE_SKU });
                }
            }
        }
    });

export type ProjectionFormValues = z.input<typeof ProjectionFormSchema>;
export type ProjectionFormMember = z.input<typeof ProjectionFormMemberSchema>;
export type ProjectionFormBomLine = z.input<typeof ProjectionFormBomLineSchema>;

/* ─── SKU and gender suggestions (BR3, BR4) ────────────────────────────────── */

/** The reference SKU up to its first `-`, then `-` and the abbreviation. A SKU without `-` is used whole. */
export function suggestSku(referenceSku: string, abbreviation: string): string {
    const dash = referenceSku.indexOf("-");
    return `${dash < 0 ? referenceSku : referenceSku.slice(0, dash)}-${abbreviation.trim()}`;
}

/** Suggests the SKU again for each unsaved new FG row with a reference SKU that the user did not edit. */
export function applyAbbreviation(members: readonly ProjectionFormMember[], abbreviation: string): ProjectionFormMember[] {
    return members.map((member) =>
        isUnsavedNewFg(member) && !member.sku_edited && member.reference_sku
            ? { ...member, sku: suggestSku(member.reference_sku, abbreviation) }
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
        component_item_id: item.component_item_id,
        quantity: item.quantity,
        unit_id: item.unit_id,
        use_size_calc: item.use_size_calc,
    }));
}

/** Recipe lines of the server (reference recipe or saved BOM) → form lines. A missing unit list stays empty. */
export function recipeLinesToFormLines(lines: readonly ResponseProductionRecipeDetailLineDTO[]): ProjectionFormBomLine[] {
    return lines.map((item) => ({
        component_item_id: item.component_item_id,
        component_sku: item.component_sku,
        component_name: item.component_name,
        component_unit: item.component_unit,
        unit_options: item.unit_options ?? [],
        quantity: item.quantity,
        unit_id: item.unit_id ?? null,
        use_size_calc: item.use_size_calc,
    }));
}

/** The unit the select shows for a line: the picked unit, else the first option (the item unit). */
export function lineUnitValue(line: Pick<ProjectionFormBomLine, "unit_id" | "unit_options">): string {
    const unitId = line.unit_id ?? line.unit_options[0]?.unit_id;
    return unitId === undefined ? "" : String(unitId);
}

/** Picking the item unit (the first option) stores `null`, as the server reads null as the item unit (BR37). */
export function unitIdFromPick(options: ProjectionFormBomLine["unit_options"], picked: string): number | null {
    const unitId = Number(picked);
    return options[0]?.unit_id === unitId ? null : unitId;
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
            const shared = { reference_item_id: member.reference_item_id, bom: toBomItems(member) };
            // A saved new FG item exists now, so it goes by its item id like an adopted FG item (BR17).
            return [isUnsavedNewFg(member) ? { sku: (member.sku ?? "").trim(), ...shared } : { item_id: member.item_id, ...shared }];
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
 * the k-th included row; a member `sku` is the row's SKU input. Returns null for a path the form has no field for.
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
        // reason: the dotted string is built from a known head and a row index; react-hook-form types cannot see that.
        return ["members", formIndex, ...rest].join(".") as Path<ProjectionFormValues>;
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
 * Step 2 rows from `GET /fg-options`. An adopted FG item always takes part (BR5). New FG rows take part in
 * reference order while the 20 FG cap has slots; the rest start skipped.
 */
export function fgOptionRowsToMembers(rows: readonly ResponseProdevFgOptionRowDTO[]): ProjectionFormMember[] {
    let slots = MAX_PRODEV_MEMBERS - rows.filter((row) => row.kind === "ADOPTED").length;
    return rows.map((row) => {
        const shared = {
            reference_item_id: row.reference_item_id ?? "",
            reference_sku: row.reference_sku,
            reference_name: row.reference_name ?? "",
            sku_edited: false,
            is_extra: row.is_extra,
            is_manual: false,
            bom: [],
            bom_copied_from: null,
        };
        if (row.kind === "ADOPTED") {
            return {
                ...shared,
                kind: row.kind,
                reference_size: null,
                role: row.fg.suggested_role,
                item_id: row.fg.item_id,
                sku: row.fg.sku,
                name: row.fg.name,
                included: true,
            };
        }
        const included = slots > 0;
        if (included) slots -= 1;
        return {
            ...shared,
            kind: row.kind,
            reference_size: row.reference_size ?? null,
            role: row.reference_role,
            item_id: "",
            sku: row.suggested_sku,
            name: "",
            included,
        };
    });
}

interface ReferenceFgChoice {
    item_id: string;
    sku: string | null;
    name: string;
    role: ForecastRoleDTO | null;
    size?: number | null;
}

/** "+ Tambah FG baru": a new FG item with the SKU the user typed and the reference FG item the user picked. */
export function newFgMember(sku: string, reference: ReferenceFgChoice): ProjectionFormMember {
    return {
        kind: "NEW_FG",
        reference_item_id: reference.item_id,
        reference_sku: reference.sku,
        reference_name: reference.name,
        reference_size: reference.size ?? null,
        role: reference.role,
        item_id: "",
        sku: sku.trim(),
        name: "",
        sku_edited: true,
        included: true,
        is_extra: false,
        is_manual: true,
        bom: [],
        bom_copied_from: null,
    };
}

/** Stable name of a row while the modal is open: the item id, or the SKU of a new FG item. */
export const memberKey = (member: ProjectionFormMember): string => member.item_id || `new:${member.sku ?? ""}`;

/**
 * Edit: the saved group and members with their saved BOM. The abbreviation and the gender come from the
 * detail (BR24); a missing value stays empty, so the request never holds a value the user did not see (FS09).
 */
export function projectionToFormValues(
    projection: ResponseProdevProjectionDTO,
    bom: ResponseProdevBomDTO,
): ProjectionFormValues {
    const itemsByFg = new Map(bom.members.map((member) => [member.item_id, member.items]));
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
            reference_item_id: member.reference_item_id,
            reference_sku: member.reference_sku,
            reference_name: member.reference_name,
            // The saved detail carries no size; the copied-data preview shows only for an unsaved row.
            reference_size: null,
            role: member.role,
            item_id: member.item_id,
            sku: member.sku,
            name: member.name,
            sku_edited: false,
            included: true,
            is_extra: false,
            is_manual: false,
            bom: recipeLinesToFormLines(itemsByFg.get(member.item_id) ?? []),
            bom_copied_from: null,
        })),
    };
}
