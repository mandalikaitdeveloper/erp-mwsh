import { describe, expect, it } from "vitest";
import type { ResponseProdevFgOptionRowDTO } from "@erp/shared/prodev/options.schema";
import type { ResponseProdevBomDTO, ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { RequestProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import {
    applyAbbreviation,
    defaultGender,
    emptyProjectionFormValues,
    fgOptionRowsToMembers,
    includedMemberIndexes,
    isStepValid,
    mapServerPath,
    memberKey,
    membersRootMessages,
    newFgMember,
    projectionToFormValues,
    ProjectionFormSchema,
    recipeLinesToFormLines,
    stepOfPath,
    suggestSku,
    toProjectionRequest,
    toProjectionUpdateRequest,
    type ProjectionFormMember,
    type ProjectionFormValues,
} from "@/features/prodev/projection-form.schema";

const REF_GROUP = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const ADOPT_GROUP = "5c2f7a10-3d4e-4b6f-9a1c-7e8d9f0a1b2c";
const gid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const REF_110 = gid(110);
const REF_2 = gid(2);
const REF_10 = gid(10);
const ITEM_V2E = gid(30);
const ITEM_PU120E = gid(40);
const COMPONENT_A = gid(900);
const UNIT_KG = { unit_id: 1, name: "KG", ratio: { n: "1", d: "1" } };
const UNIT_PCS = { unit_id: 4, name: "PCS", ratio: { n: "1", d: "232" } };

const line = (overrides: Partial<ProjectionFormMember["bom"][number]> = {}) => ({
    component_item_id: COMPONENT_A,
    component_sku: "KA",
    component_name: "Karton A",
    component_unit: "KG",
    unit_options: [UNIT_KG, UNIT_PCS],
    quantity: 2,
    unit_id: null,
    use_size_calc: false,
    ...overrides,
});

/** A new FG item row: no item id yet, the SKU comes from the reference SKU and the abbreviation. */
function newRow(overrides: Partial<ProjectionFormMember> = {}): ProjectionFormMember {
    return {
        kind: "NEW_FG",
        reference_item_id: REF_110,
        reference_sku: "PW110E-HOL",
        reference_name: "HOLY SWEET 110",
        reference_size: 110,
        role: "MAIN_BOTTLE",
        item_id: "",
        sku: "PW110E-MAG",
        name: "",
        sku_edited: false,
        included: true,
        is_extra: false,
        is_manual: false,
        bom: [line()],
        bom_copied_from: null,
        ...overrides,
    };
}

/** An FG item of the adopted group. */
function adoptedRow(overrides: Partial<ProjectionFormMember> = {}): ProjectionFormMember {
    return newRow({
        kind: "ADOPTED",
        reference_item_id: REF_2,
        reference_sku: "V2E-HOL",
        reference_name: "HOLY SWEET 2",
        reference_size: null,
        role: "VIAL",
        item_id: ITEM_V2E,
        sku: "V2E-MAG",
        name: "MAGNETISM",
        ...overrides,
    });
}

function values(overrides: Partial<ProjectionFormValues> = {}): ProjectionFormValues {
    return {
        group_mode: "NEW",
        group_name: "Magnetism Baru",
        abbreviation: "MAG",
        gender: "UNISEX",
        gender_picked: false,
        adopt_group_id: "",
        adopt_group_name: "",
        reference_group_id: REF_GROUP,
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        members: [newRow()],
        ...overrides,
    };
}

function messagesAt(input: ProjectionFormValues, prefix: string): string[] {
    const result = ProjectionFormSchema.safeParse(input);
    if (result.success) return [];
    return result.error.issues.filter((issue) => issue.path.join(".").startsWith(prefix)).map((issue) => issue.message);
}

describe("emptyProjectionFormValues", () => {
    it("starts a new group, launches next month with a horizon of 3, and has no members", () => {
        expect(emptyProjectionFormValues(new Date(2026, 10, 6))).toEqual({
            group_mode: "NEW",
            group_name: "",
            abbreviation: "",
            gender: "UNISEX",
            gender_picked: false,
            adopt_group_id: "",
            adopt_group_name: "",
            reference_group_id: "",
            launch_month: 12,
            launch_year: 2026,
            horizon: 3,
            members: [],
        });
    });

    it("rolls December into January of the next year", () => {
        const empty = emptyProjectionFormValues(new Date(2026, 11, 20));
        expect([empty.launch_month, empty.launch_year]).toEqual([1, 2027]);
    });
});

describe("suggestSku (BR4, AC6)", () => {
    it("keeps the reference SKU up to its first dash and adds the abbreviation", () => {
        expect(suggestSku("PW110E-HOL", "MAG")).toBe("PW110E-MAG");
        expect(suggestSku("A10M-HOL-X", " MGB ")).toBe("A10M-MGB");
    });

    it("uses a reference SKU without a dash whole", () => {
        expect(suggestSku("DIFFUSER", "MAG")).toBe("DIFFUSER-MAG");
    });
});

describe("applyAbbreviation (BR4)", () => {
    it("suggests the SKU again for a new FG row the user did not edit", () => {
        const [row] = applyAbbreviation([newRow()], "MGB");
        expect(row?.sku).toBe("PW110E-MGB");
    });

    it("keeps an edited SKU, a saved member, an adopted FG item, and a row without a reference SKU", () => {
        const rows = applyAbbreviation(
            [
                newRow({ sku: "PW110E-SPECIAL", sku_edited: true }),
                newRow({ item_id: gid(50), sku: "PW110E-MAG" }),
                adoptedRow(),
                newRow({ reference_sku: null, sku: "X-MAG" }),
            ],
            "MGB",
        );
        expect(rows.map((row) => row.sku)).toEqual(["PW110E-SPECIAL", "PW110E-MAG", "V2E-MAG", "X-MAG"]);
    });
});

describe("defaultGender (BR3)", () => {
    it("takes the gender of most reference members", () => {
        expect(defaultGender(["WOMEN", "MEN", "WOMEN"])).toBe("WOMEN");
    });

    it("gives UNISEX on a tie or with no members", () => {
        expect(defaultGender(["WOMEN", "MEN"])).toBe("UNISEX");
        expect(defaultGender([])).toBe("UNISEX");
    });
});

describe("fgOptionRowsToMembers (step 2 rows)", () => {
    const newFgRow = (id: string, sku: string, size: number | null = 110): ResponseProdevFgOptionRowDTO => ({
        kind: "NEW_FG",
        reference_item_id: id,
        reference_sku: `${sku}-HOL`,
        reference_name: `HOLY ${sku}`,
        reference_role: "MAIN_BOTTLE",
        reference_size: size,
        fg: null,
        suggested_sku: `${sku}-MAG`,
        is_extra: false,
    });
    const adopted = (id: string, reference: string | null): ResponseProdevFgOptionRowDTO => ({
        kind: "ADOPTED",
        reference_item_id: reference,
        reference_sku: reference ? "A10M-HOL" : null,
        reference_name: reference ? "HOLY 10" : null,
        reference_role: reference ? "ATOMIZER" : null,
        fg: { item_id: id, sku: `SKU-${id.slice(-3)}`, name: "MAGNETISM", suggested_role: "ATOMIZER" },
        suggested_sku: null,
        is_extra: false,
    });

    it("makes a new FG row with the suggested SKU and size, and an adopted row with its FG item", () => {
        const [fresh, kept, unmatched] = fgOptionRowsToMembers([
            newFgRow(REF_110, "PW110E"),
            adopted(gid(51), REF_10),
            adopted(gid(52), null),
        ]);

        expect(fresh).toMatchObject({
            kind: "NEW_FG",
            reference_item_id: REF_110,
            reference_sku: "PW110E-HOL",
            reference_size: 110,
            role: "MAIN_BOTTLE",
            item_id: "",
            sku: "PW110E-MAG",
            sku_edited: false,
            included: true,
        });
        expect(kept).toMatchObject({ kind: "ADOPTED", reference_item_id: REF_10, item_id: gid(51), role: "ATOMIZER", included: true });
        // An adopted FG item without a role match waits for a reference pick.
        expect(unmatched).toMatchObject({ kind: "ADOPTED", reference_item_id: "", reference_sku: null, reference_name: "" });
    });

    it("keeps a missing reference size as null", () => {
        // The server may omit the additive field: build the row without the key.
        const { reference_size: _omitted, ...withoutSize } = newFgRow(REF_110, "PW110E") as Extract<ResponseProdevFgOptionRowDTO, { kind: "NEW_FG" }>; // reason: narrow the union to read the key
        const [fresh] = fgOptionRowsToMembers([withoutSize]);

        expect(fresh?.reference_size).toBeNull();
    });

    it("turns new FG rows on in reference order while slots remain", () => {
        const group = Array.from({ length: 18 }, (_, i) => adopted(gid(200 + i), gid(300 + i)));
        const fresh = ["A", "B", "C", "D"].map((sku, i) => newFgRow(gid(400 + i), sku));

        const members = fgOptionRowsToMembers([...fresh, ...group]);

        expect(members.slice(0, 4).map((member) => member.included)).toEqual([true, true, false, false]);
        expect(members.filter((member) => member.included)).toHaveLength(20);
    });
});

describe("newFgMember (Tambah FG baru)", () => {
    it("builds an included manual new FG row with the typed SKU and the picked reference item", () => {
        const added = newFgMember(" A10M-MAG ", {
            item_id: REF_10,
            sku: "A10M-HOL",
            name: "HOLY 10",
            role: "ATOMIZER",
            size: 10,
        });

        expect(added).toMatchObject({
            kind: "NEW_FG",
            reference_item_id: REF_10,
            reference_sku: "A10M-HOL",
            reference_size: 10,
            role: "ATOMIZER",
            item_id: "",
            sku: "A10M-MAG",
            sku_edited: true,
            included: true,
            is_manual: true,
            bom: [],
        });
    });

    it("keeps a missing size as null", () => {
        expect(newFgMember("A-MAG", { item_id: REF_10, sku: "A-HOL", name: "A", role: null }).reference_size).toBeNull();
    });
});

describe("memberKey", () => {
    it("names a row by its item id, or by its SKU while the FG item is new", () => {
        expect(memberKey(adoptedRow())).toBe(ITEM_V2E);
        expect(memberKey(newRow())).toBe("new:PW110E-MAG");
    });
});

describe("recipeLinesToFormLines (AC10)", () => {
    it("keeps the unit, the unit list, and 'Hitung per ukuran' of each recipe line", () => {
        const lines = recipeLinesToFormLines([
            {
                component_item_id: COMPONENT_A,
                component_sku: "KA",
                component_name: "Karton A",
                component_unit: "KG",
                component_type: "RM",
                quantity: 1,
                unit_id: 4,
                unit: "PCS",
                use_size_calc: true,
                valid: true,
                invalid_reason: null,
                unit_options: [UNIT_KG, UNIT_PCS],
            },
            {
                component_item_id: gid(901),
                component_sku: "BTL",
                component_name: "Botol",
                component_unit: "PCS",
                component_type: "RM",
                quantity: 1,
                use_size_calc: false,
                valid: true,
                invalid_reason: null,
            },
        ]);

        expect(lines).toEqual([
            {
                component_item_id: COMPONENT_A,
                component_sku: "KA",
                component_name: "Karton A",
                component_unit: "KG",
                unit_options: [UNIT_KG, UNIT_PCS],
                quantity: 1,
                unit_id: 4,
                use_size_calc: true,
            },
            {
                component_item_id: gid(901),
                component_sku: "BTL",
                component_name: "Botol",
                component_unit: "PCS",
                unit_options: [],
                quantity: 1,
                unit_id: null,
                use_size_calc: false,
            },
        ]);
    });
});

describe("ProjectionFormSchema", () => {
    it("accepts a complete new group form and a complete adoption form", () => {
        expect(ProjectionFormSchema.safeParse(values()).success).toBe(true);
        expect(
            ProjectionFormSchema.safeParse(values({ group_mode: "ADOPT", group_name: "", adopt_group_id: ADOPT_GROUP, members: [adoptedRow()] })).success,
        ).toBe(true);
    });

    it("takes the group, period, and horizon rules from the shared request schema", () => {
        expect(messagesAt(values({ group_name: " " }), "group_name")).toEqual(["Nama grup wajib diisi"]);
        expect(messagesAt(values({ abbreviation: "" }), "abbreviation")).toEqual(["CODE wajib diisi"]);
        expect(messagesAt(values({ reference_group_id: "" }), "reference_group_id")).toEqual(["Grup referensi tidak valid"]);
        expect(messagesAt(values({ horizon: 13 }), "horizon")).toEqual(["Horizon 1-12 bulan"]);
        expect(messagesAt(values({ launch_month: 0 }), "launch_month")).toEqual(["Bulan launching 1-12"]);
    });

    it("lets an adoption without a new FG keep the abbreviation empty, and needs it for a new FG", () => {
        const adoption = (members: ProjectionFormMember[]) =>
            values({ group_mode: "ADOPT", group_name: "", adopt_group_id: ADOPT_GROUP, abbreviation: "", members });

        expect(messagesAt(adoption([adoptedRow(), newRow({ item_id: gid(60) })]), "abbreviation")).toEqual([]);
        expect(messagesAt(adoption([adoptedRow(), newRow({ included: false })]), "abbreviation")).toEqual([]);
        expect(messagesAt(adoption([adoptedRow(), newRow()]), "abbreviation")).toEqual(["CODE wajib diisi"]);
        // No rows yet: `fg-options` suggests the SKUs from the abbreviation.
        expect(messagesAt(adoption([]), "abbreviation")).toEqual(["CODE wajib diisi"]);
        // A new group sends the abbreviation in the body.
        expect(messagesAt(values({ abbreviation: "", members: [newRow({ item_id: gid(60) })] }), "abbreviation")).toEqual([
            "CODE wajib diisi",
        ]);
        // A typed abbreviation still follows the FG code rule.
        expect(messagesAt({ ...adoption([adoptedRow()]), abbreviation: "-X" }, "abbreviation")).toHaveLength(1);
    });

    it("needs a picked gender", () => {
        expect(messagesAt(values({ gender: "" }), "gender")).toEqual(["Pilih gender"]);
        expect(messagesAt(values({ gender: "WOMEN" }), "gender")).toEqual([]);
    });

    it("needs the adopted group in adoption mode, and no group name", () => {
        expect(messagesAt(values({ group_mode: "ADOPT", group_name: "" }), "adopt_group_id")).toEqual(["Grup tidak valid"]);
        expect(messagesAt(values({ group_mode: "ADOPT", group_name: "", adopt_group_id: ADOPT_GROUP }), "group_name")).toEqual([]);
    });

    it("checks the SKU of a new FG item with the item SKU rule (BR4)", () => {
        expect(messagesAt(values({ members: [newRow({ sku: "" })] }), "members.0.sku")).toEqual(["SKU wajib diisi"]);
        expect(messagesAt(values({ members: [newRow({ sku: "-X" })] }), "members.0.sku")).toHaveLength(1);
    });

    it("refuses two rows with one SKU, on every row that shares it (BR4)", () => {
        const input = values({ members: [newRow(), newRow({ reference_item_id: REF_2 }), newRow({ sku: "V2E-MAG" })] });

        expect(messagesAt(input, "members.0.sku")).toEqual(["SKU sama dengan baris lain"]);
        expect(messagesAt(input, "members.1.sku")).toEqual(["SKU sama dengan baris lain"]);
        expect(messagesAt(input, "members.2.sku")).toEqual([]);
    });

    it("lets a skipped row hold the same SKU without an error", () => {
        const input = values({ members: [newRow(), newRow({ included: false, bom: [] })] });

        expect(ProjectionFormSchema.safeParse(input).success).toBe(true);
    });

    it("needs at least one included row", () => {
        expect(messagesAt(values({ members: [newRow({ included: false })] }), "members")).toEqual(["Minimal 1 FG ikut"]);
    });

    it("needs a reference item on an adopted row without a role match", () => {
        const input = values({ members: [adoptedRow({ reference_item_id: "", reference_name: "" })] });

        expect(messagesAt(input, "members.0.reference_item_id")).toEqual(["Pilih FG referensi"]);
    });

    it("limits the members to 20, adopted and new FG items together", () => {
        const many = [
            ...Array.from({ length: 11 }, (_, i) => adoptedRow({ item_id: gid(500 + i), sku: `FG${i}-MAG` })),
            ...Array.from({ length: 10 }, (_, i) => newRow({ sku: `NEW${i}-MAG` })),
        ];

        expect(messagesAt(values({ members: many }), "members")).toContain("Maksimal 20 FG per Proyeksi");
    });

    it("needs a BOM line on an included row, and ignores the BOM of a skipped row", () => {
        expect(messagesAt(values({ members: [newRow({ bom: [] })] }), "members.0.bom")).toEqual(["BOM minimal punya 1 bahan"]);
        expect(
            ProjectionFormSchema.safeParse(
                values({ members: [newRow(), newRow({ sku: "B-MAG", included: false, bom: [line({ component_item_id: "", quantity: 0 })] })] }),
            ).success,
        ).toBe(true);
    });

    it("limits a member BOM to 100 lines (ID7)", () => {
        const lines = Array.from({ length: 101 }, (_, i) => line({ component_item_id: gid(1000 + i) }));

        expect(messagesAt(values({ members: [newRow({ bom: lines })] }), "members.0.bom")).toEqual(["BOM maksimal 100 bahan per FG"]);
    });

    it("checks each BOM line with the shared item recipe line rules", () => {
        const input = values({ members: [newRow({ bom: [line(), line({ component_item_id: "" }), line({ quantity: 0 })] })] });

        expect(messagesAt(input, "members.0.bom.1.component_item_id")).toEqual(["Bahan tidak valid"]);
        expect(messagesAt(input, "members.0.bom.2.quantity")).toEqual(["Kuantitas minimal 0.000001"]);
    });
});

describe("stepOfPath and isStepValid (Lanjut gate)", () => {
    it("maps each field to its step (zero-based)", () => {
        for (const head of ["group_mode", "group_name", "abbreviation", "gender", "adopt_group_id", "reference_group_id"]) {
            expect(stepOfPath(head)).toBe(0);
        }
        expect(stepOfPath("members")).toBe(1);
        expect(stepOfPath("members.2.sku")).toBe(1);
        expect(stepOfPath("members.2.reference_item_id")).toBe(1);
        expect(stepOfPath("members.2.bom")).toBe(2);
        expect(stepOfPath("members.2.bom.1.quantity")).toBe(2);
        expect(stepOfPath("launch_month")).toBe(3);
        expect(stepOfPath("horizon")).toBe(3);
    });

    it("blocks Lanjut on step 1 until the group fields and the reference group are set", () => {
        expect(isStepValid(values({ group_name: "" }), 0)).toBe(false);
        expect(isStepValid(values({ abbreviation: "" }), 0)).toBe(false);
        expect(isStepValid(values({ reference_group_id: "" }), 0)).toBe(false);
        expect(isStepValid(values({ group_mode: "ADOPT", group_name: "" }), 0)).toBe(false);
        expect(isStepValid(values(), 0)).toBe(true);
    });

    it("judges a step only by its own fields", () => {
        const input = values({ members: [newRow({ bom: [] })], horizon: 99 });

        expect(isStepValid(input, 0)).toBe(true);
        expect(isStepValid(input, 1)).toBe(true);
        expect(isStepValid(input, 2)).toBe(false);
        expect(isStepValid(input, 3)).toBe(false);
    });
});

describe("membersRootMessages", () => {
    it("lists the rules that concern the row list as a whole", () => {
        expect(membersRootMessages(values({ members: [newRow({ included: false })] }))).toEqual(["Minimal 1 FG ikut"]);
        expect(membersRootMessages(values())).toEqual([]);
    });
});

describe("toProjectionRequest (FF02)", () => {
    it("sends a new group, a SKU for a new FG item, an item id for an adopted FG item, and leaves skipped rows out", () => {
        const input = values({
            group_name: "  Magnetism Baru  ",
            abbreviation: " MAG ",
            gender: "WOMEN",
            members: [
                newRow({ sku: " PW110E-MAG " }),
                newRow({ sku: "V2E-MAG", included: false, bom: [] }),
                adoptedRow({ bom: [line({ quantity: 0.5, use_size_calc: true, unit_id: 4 })] }),
            ],
        });

        const body = toProjectionRequest(input);

        expect(body).toEqual({
            group: { mode: "NEW", name: "Magnetism Baru", abbreviation: "MAG", gender: "WOMEN" },
            reference_group_id: REF_GROUP,
            launch_month: 2,
            launch_year: 2027,
            horizon: 3,
            members: [
                {
                    sku: "PW110E-MAG",
                    reference_item_id: REF_110,
                    bom: [{ component_item_id: COMPONENT_A, quantity: 2, unit_id: null, use_size_calc: false }],
                },
                {
                    item_id: ITEM_V2E,
                    reference_item_id: REF_2,
                    bom: [{ component_item_id: COMPONENT_A, quantity: 0.5, unit_id: 4, use_size_calc: true }],
                },
            ],
        });
        expect(RequestProdevProjectionSchema.safeParse(body).success).toBe(true);
    });

    it("sends the group id and the step-1 gender for an adoption (BR3)", () => {
        const body = toProjectionRequest(
            values({ group_mode: "ADOPT", adopt_group_id: ADOPT_GROUP, abbreviation: "", gender: "MEN", members: [adoptedRow()] }),
        );

        expect(body.group).toEqual({ mode: "ADOPT", group_id: ADOPT_GROUP, gender: "MEN" });
        expect(RequestProdevProjectionSchema.safeParse(body).success).toBe(true);
    });

    it("sends a saved new FG item by its item id, since it exists now (BR17)", () => {
        const body = toProjectionRequest(values({ members: [newRow({ item_id: ITEM_PU120E })] }));

        expect(body.members).toEqual([
            {
                item_id: ITEM_PU120E,
                reference_item_id: REF_110,
                bom: [{ component_item_id: COMPONENT_A, quantity: 2, unit_id: null, use_size_calc: false }],
            },
        ]);
    });

    it("never sends a copied attribute of a new member (AB1)", () => {
        const body = toProjectionRequest(values());
        const [member] = body.members;

        expect(Object.keys(member ?? {}).sort()).toEqual(["bom", "reference_item_id", "sku"]);
    });

    it("adds the version for an edit", () => {
        expect(toProjectionUpdateRequest(values(), 7).version).toBe(7);
    });

    it("lists the form index of each submitted member", () => {
        const input = values({ members: [newRow({ included: false }), newRow({ sku: "B-MAG" }), adoptedRow()] });

        expect(includedMemberIndexes(input)).toEqual([1, 2]);
    });
});

describe("mapServerPath", () => {
    const input = values({ members: [newRow({ included: false }), newRow({ sku: "B-MAG" }), adoptedRow()] });

    it("maps a submitted member index back to its form row, and a SKU to the SKU input", () => {
        expect(mapServerPath(input, "members.1.bom.0.quantity")).toBe("members.2.bom.0.quantity");
        expect(mapServerPath(input, ["members", 0, "sku"])).toBe("members.1.sku");
        expect(mapServerPath(input, ["members", 1, "item_id"])).toBe("members.2.item_id");
    });

    it("maps a group field to its step-1 field and keeps a period field", () => {
        expect(mapServerPath(input, "group.name")).toBe("group_name");
        expect(mapServerPath(input, ["group", "abbreviation"])).toBe("abbreviation");
        expect(mapServerPath(input, "group.gender")).toBe("gender");
        expect(mapServerPath(input, "group.group_id")).toBe("adopt_group_id");
        expect(mapServerPath(input, ["horizon"])).toBe("horizon");
    });

    it("returns null for a path that has no form field", () => {
        expect(mapServerPath(input, "version")).toBeNull();
        expect(mapServerPath(input, "group")).toBeNull();
        expect(mapServerPath(input, "members.9.sku")).toBeNull();
        expect(mapServerPath(input, "")).toBeNull();
    });
});

describe("projectionToFormValues (edit)", () => {
    const projection = {
        group_id: ADOPT_GROUP,
        group_name: "MAGNETISM",
        group_adopted: true,
        reference_group_id: REF_GROUP,
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        members: [
            {
                item_id: ITEM_PU120E,
                sku: "PU120E-MAG",
                name: "MAGNETISM",
                role: "MAIN_BOTTLE",
                reference_item_id: REF_110,
                reference_sku: "PW110E-HOL",
                reference_name: "HOLY 110",
                fg_created: false,
            },
            {
                item_id: ITEM_V2E,
                sku: "V2E-MAG",
                name: "MAGNETISM",
                role: "VIAL",
                reference_item_id: REF_2,
                reference_sku: "V2E-HOL",
                reference_name: "HOLY 2",
                fg_created: true,
            },
        ],
        default_abbreviation: "MAGX",
        gender: "WOMEN",
    } as ResponseProdevProjectionDTO;
    const bom: ResponseProdevBomDTO = {
        members: [
            {
                item_id: ITEM_PU120E,
                sku: "PU120E-MAG",
                name: "MAGNETISM",
                items: [
                    {
                        component_item_id: COMPONENT_A,
                        component_sku: "KA",
                        component_name: "Karton A",
                        component_unit: "KG",
                        component_type: "RM",
                        quantity: 2.5,
                        unit_id: 4,
                        unit: "PCS",
                        use_size_calc: true,
                        valid: true,
                        invalid_reason: null,
                        unit_options: [UNIT_KG, UNIT_PCS],
                    },
                ],
            },
        ],
    };

    it("fills an adoption with the group, the saved members by kind, and their saved BOM", () => {
        const result = projectionToFormValues(projection, bom);

        expect([result.group_mode, result.adopt_group_id, result.adopt_group_name]).toEqual(["ADOPT", ADOPT_GROUP, "MAGNETISM"]);
        expect(result.members.map((m) => [m.kind, m.item_id, m.sku, m.included, m.bom.length])).toEqual([
            ["ADOPTED", ITEM_PU120E, "PU120E-MAG", true, 1],
            ["NEW_FG", ITEM_V2E, "V2E-MAG", true, 0],
        ]);
        expect(result.members[0]?.bom[0]).toEqual({
            component_item_id: COMPONENT_A,
            component_sku: "KA",
            component_name: "Karton A",
            component_unit: "KG",
            unit_options: [UNIT_KG, UNIT_PCS],
            quantity: 2.5,
            unit_id: 4,
            use_size_calc: true,
        });
        expect(ProjectionFormSchema.safeParse({ ...result, members: result.members.slice(0, 1) }).success).toBe(true);
    });

    it("fills a new group with its name", () => {
        const result = projectionToFormValues({ ...projection, group_adopted: false }, bom);

        expect([result.group_mode, result.group_name, result.adopt_group_id]).toEqual(["NEW", "MAGNETISM", ""]);
    });

    it("takes the abbreviation and the gender from the detail, and keeps the gender as picked (FS09)", () => {
        const result = projectionToFormValues(projection, bom);

        expect([result.abbreviation, result.gender, result.gender_picked]).toEqual(["MAGX", "WOMEN", true]);
    });

    it("leaves the abbreviation empty when the detail has none, and the gender empty when it is missing (FS09)", () => {
        const result = projectionToFormValues({ ...projection, default_abbreviation: null, gender: undefined }, bom);

        expect([result.abbreviation, result.gender, result.gender_picked]).toEqual(["", "", false]);
    });

    it("gives an empty member list when the detail has no members", () => {
        expect(projectionToFormValues({ ...projection, members: undefined }, { members: [] }).members).toEqual([]);
    });
});
