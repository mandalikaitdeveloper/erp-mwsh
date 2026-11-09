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
    stepOfPath,
    suggestCode,
    toProjectionRequest,
    toProjectionUpdateRequest,
    type ProjectionFormMember,
    type ProjectionFormValues,
} from "@/features/prodev/projection-form.schema";

const REF_GROUP = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const ADOPT_GROUP = "5c2f7a10-3d4e-4b6f-9a1c-7e8d9f0a1b2c";

const line = (overrides: Partial<ProjectionFormMember["bom"][number]> = {}) => ({
    rm_slug: "rm-a",
    rm_name: "RM A",
    quantity: 2,
    use_size_calc: false,
    ...overrides,
});

/** A new FG row: no slug yet, the code comes from the reference code and the abbreviation. */
function newRow(overrides: Partial<ProjectionFormMember> = {}): ProjectionFormMember {
    return {
        kind: "NEW_FG",
        reference_fg_slug: "ref-110",
        reference_fg_code: "PW110E-HOL",
        reference_fg_name: "HOLY SWEET 110",
        role: "MAIN_BOTTLE",
        fg_slug: "",
        fg_code: "PW110E-MAG",
        fg_name: "",
        code_edited: false,
        included: true,
        is_extra: false,
        is_manual: false,
        bom: [line()],
        bom_copied_from: null,
        ...overrides,
    };
}

/** An FG of the adopted group. */
function adoptedRow(overrides: Partial<ProjectionFormMember> = {}): ProjectionFormMember {
    return newRow({
        kind: "ADOPTED",
        reference_fg_slug: "ref-2",
        reference_fg_code: "V2E-HOL",
        reference_fg_name: "HOLY SWEET 2",
        role: "VIAL",
        fg_slug: "v2e-mag",
        fg_code: "V2E-MAG",
        fg_name: "MAGNETISM",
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

describe("suggestCode (BR24)", () => {
    it("keeps the reference code up to its first dash and adds the abbreviation", () => {
        expect(suggestCode("PW110E-HOL", "MAG")).toBe("PW110E-MAG");
        expect(suggestCode("A10M-HOL-X", " MGB ")).toBe("A10M-MGB");
    });

    it("uses a reference code without a dash whole", () => {
        expect(suggestCode("15GL", "MAG")).toBe("15GL-MAG");
    });
});

describe("applyAbbreviation (BR24)", () => {
    it("suggests the code again for a new FG row the user did not edit", () => {
        const [row] = applyAbbreviation([newRow()], "MGB");
        expect(row?.fg_code).toBe("PW110E-MGB");
    });

    it("keeps an edited code, a saved member, an adopted FG, and a row without a reference code", () => {
        const rows = applyAbbreviation(
            [
                newRow({ fg_code: "PW110E-SPECIAL", code_edited: true }),
                newRow({ fg_slug: "pw110e-mag", fg_code: "PW110E-MAG" }),
                adoptedRow(),
                newRow({ reference_fg_code: null, fg_code: "X-MAG" }),
            ],
            "MGB",
        );
        expect(rows.map((row) => row.fg_code)).toEqual(["PW110E-SPECIAL", "PW110E-MAG", "V2E-MAG", "X-MAG"]);
    });
});

describe("defaultGender (BR24)", () => {
    it("takes the gender of most reference members", () => {
        expect(defaultGender(["WOMEN", "MEN", "WOMEN"])).toBe("WOMEN");
    });

    it("gives UNISEX on a tie or with no members", () => {
        expect(defaultGender(["WOMEN", "MEN"])).toBe("UNISEX");
        expect(defaultGender([])).toBe("UNISEX");
    });
});

describe("fgOptionRowsToMembers (step 2 rows)", () => {
    const newFgRow = (slug: string, code: string): ResponseProdevFgOptionRowDTO => ({
        kind: "NEW_FG",
        reference_fg_slug: slug,
        reference_fg_code: `${code}-HOL`,
        reference_fg_name: `HOLY ${code}`,
        reference_role: "MAIN_BOTTLE",
        fg: null,
        suggested_code: `${code}-MAG`,
        is_extra: false,
    });
    const adopted = (slug: string, reference: string | null): ResponseProdevFgOptionRowDTO => ({
        kind: "ADOPTED",
        reference_fg_slug: reference,
        reference_fg_code: reference ? "A10M-HOL" : null,
        reference_fg_name: reference ? "HOLY 10" : null,
        reference_role: reference ? "ATOMIZER" : null,
        fg: { fg_slug: slug, fg_code: slug.toUpperCase(), fg_name: "MAGNETISM", suggested_role: "ATOMIZER" },
        suggested_code: null,
        is_extra: false,
    });

    it("makes a new FG row with the suggested code and an adopted row with its FG", () => {
        const [fresh, kept, unmatched] = fgOptionRowsToMembers([
            newFgRow("ref-110", "PW110E"),
            adopted("a10m-mag", "ref-10"),
            adopted("v2e-mag", null),
        ]);

        expect(fresh).toMatchObject({
            kind: "NEW_FG",
            reference_fg_slug: "ref-110",
            reference_fg_code: "PW110E-HOL",
            role: "MAIN_BOTTLE",
            fg_slug: "",
            fg_code: "PW110E-MAG",
            code_edited: false,
            included: true,
        });
        expect(kept).toMatchObject({ kind: "ADOPTED", reference_fg_slug: "ref-10", fg_slug: "a10m-mag", role: "ATOMIZER", included: true });
        // AC29: an adopted FG without a role match waits for a reference pick.
        expect(unmatched).toMatchObject({ kind: "ADOPTED", reference_fg_slug: "", reference_fg_code: null, reference_fg_name: "" });
    });

    it("turns new FG rows on in reference order while slots remain (AC31)", () => {
        const group = Array.from({ length: 18 }, (_, i) => adopted(`fg-${i}`, `ref-a${i}`));
        const fresh = ["A", "B", "C", "D"].map((code) => newFgRow(`ref-${code}`, code));

        const members = fgOptionRowsToMembers([...fresh, ...group]);

        expect(members.slice(0, 4).map((member) => member.included)).toEqual([true, true, false, false]);
        expect(members.filter((member) => member.included)).toHaveLength(20);
    });
});

describe("newFgMember (Tambah FG baru)", () => {
    it("builds an included manual new FG row with the typed code and the picked reference FG", () => {
        const added = newFgMember(" A10M-MAG ", { fg_slug: "ref-10", fg_code: "A10M-HOL", fg_name: "HOLY 10", role: "ATOMIZER" });

        expect(added).toMatchObject({
            kind: "NEW_FG",
            reference_fg_slug: "ref-10",
            reference_fg_code: "A10M-HOL",
            role: "ATOMIZER",
            fg_slug: "",
            fg_code: "A10M-MAG",
            code_edited: true,
            included: true,
            is_manual: true,
            bom: [],
        });
    });
});

describe("memberKey", () => {
    it("names a row by its FG slug, or by its code while the FG is new", () => {
        expect(memberKey(adoptedRow())).toBe("v2e-mag");
        expect(memberKey(newRow())).toBe("new:PW110E-MAG");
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

    it("lets an adoption without a new FG keep the abbreviation empty, and needs it for a new FG (FS09)", () => {
        const adoption = (members: ProjectionFormMember[]) =>
            values({ group_mode: "ADOPT", group_name: "", adopt_group_id: ADOPT_GROUP, abbreviation: "", members });

        expect(messagesAt(adoption([adoptedRow(), newRow({ fg_slug: "pw110e-mag" })]), "abbreviation")).toEqual([]);
        expect(messagesAt(adoption([adoptedRow(), newRow({ included: false })]), "abbreviation")).toEqual([]);
        expect(messagesAt(adoption([adoptedRow(), newRow()]), "abbreviation")).toEqual(["CODE wajib diisi"]);
        // No rows yet: `fg-options` suggests the codes from the abbreviation.
        expect(messagesAt(adoption([]), "abbreviation")).toEqual(["CODE wajib diisi"]);
        // A new group sends the abbreviation in the body (contract `f9fa918b`).
        expect(messagesAt(values({ abbreviation: "", members: [newRow({ fg_slug: "pw110e-mag" })] }), "abbreviation")).toEqual([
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

    it("checks the code of a new FG with the FG code rule (BR24)", () => {
        expect(messagesAt(values({ members: [newRow({ fg_code: "" })] }), "members.0.fg_code")).toEqual(["CODE wajib diisi"]);
        expect(messagesAt(values({ members: [newRow({ fg_code: "-X" })] }), "members.0.fg_code")).toHaveLength(1);
    });

    it("refuses two rows with one code, on every row that shares it (BR24)", () => {
        const input = values({ members: [newRow(), newRow({ reference_fg_slug: "ref-2" }), newRow({ fg_code: "V2E-MAG" })] });

        expect(messagesAt(input, "members.0.fg_code")).toEqual(["Kode FG sama dengan baris lain"]);
        expect(messagesAt(input, "members.1.fg_code")).toEqual(["Kode FG sama dengan baris lain"]);
        expect(messagesAt(input, "members.2.fg_code")).toEqual([]);
    });

    it("lets a skipped row hold the same code without an error", () => {
        const input = values({ members: [newRow(), newRow({ included: false, bom: [] })] });

        expect(ProjectionFormSchema.safeParse(input).success).toBe(true);
    });

    it("needs at least one included row", () => {
        expect(messagesAt(values({ members: [newRow({ included: false })] }), "members")).toEqual(["Minimal 1 FG ikut"]);
    });

    it("needs a reference FG on an adopted row without a role match (AC29)", () => {
        const input = values({ members: [adoptedRow({ reference_fg_slug: "", reference_fg_name: "" })] });

        expect(messagesAt(input, "members.0.reference_fg_slug")).toEqual(["Pilih FG referensi"]);
    });

    it("limits the members to 20, adopted and new FG together (AC31)", () => {
        const many = [
            ...Array.from({ length: 11 }, (_, i) => adoptedRow({ fg_slug: `fg-${i}`, fg_code: `FG${i}-MAG` })),
            ...Array.from({ length: 10 }, (_, i) => newRow({ fg_code: `NEW${i}-MAG` })),
        ];

        expect(messagesAt(values({ members: many }), "members")).toContain("Maksimal 20 FG per Proyeksi");
    });

    it("needs a BOM line on an included row, and ignores the BOM of a skipped row", () => {
        expect(messagesAt(values({ members: [newRow({ bom: [] })] }), "members.0.bom")).toEqual(["BOM minimal punya 1 bahan baku"]);
        expect(
            ProjectionFormSchema.safeParse(
                values({ members: [newRow(), newRow({ fg_code: "B-MAG", included: false, bom: [line({ rm_slug: "", quantity: 0 })] })] }),
            ).success,
        ).toBe(true);
    });

    it("checks each BOM line with the shared Recipe rules", () => {
        const input = values({ members: [newRow({ bom: [line(), line({ rm_slug: "" }), line({ quantity: 0 })] })] });

        expect(messagesAt(input, "members.0.bom.1.rm_slug")).toEqual(["RM tidak valid"]);
        expect(messagesAt(input, "members.0.bom.2.quantity")).toEqual(["Kuantitas minimal 0.000001"]);
    });
});

describe("stepOfPath and isStepValid (Lanjut gate)", () => {
    it("maps each field to its step (zero-based)", () => {
        for (const head of ["group_mode", "group_name", "abbreviation", "gender", "adopt_group_id", "reference_group_id"]) {
            expect(stepOfPath(head)).toBe(0);
        }
        expect(stepOfPath("members")).toBe(1);
        expect(stepOfPath("members.2.fg_code")).toBe(1);
        expect(stepOfPath("members.2.reference_fg_slug")).toBe(1);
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

describe("toProjectionRequest", () => {
    it("sends a new group, a code for a new FG, an FG slug for an adopted FG, and leaves skipped rows out", () => {
        const input = values({
            group_name: "  Magnetism Baru  ",
            abbreviation: " MAG ",
            gender: "WOMEN",
            members: [
                newRow({ fg_code: " PW110E-MAG " }),
                newRow({ fg_code: "V2E-MAG", included: false, bom: [] }),
                adoptedRow({ bom: [line({ quantity: 0.5, use_size_calc: true })] }),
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
                { code: "PW110E-MAG", reference_fg_slug: "ref-110", bom: [{ rm_slug: "rm-a", quantity: 2, use_size_calc: false }] },
                { fg_slug: "v2e-mag", reference_fg_slug: "ref-2", bom: [{ rm_slug: "rm-a", quantity: 0.5, use_size_calc: true }] },
            ],
        });
        expect(RequestProdevProjectionSchema.safeParse(body).success).toBe(true);
    });

    it("sends the group id and the step-1 gender for an adoption (BR23)", () => {
        const body = toProjectionRequest(
            values({ group_mode: "ADOPT", adopt_group_id: ADOPT_GROUP, abbreviation: "", gender: "MEN", members: [adoptedRow()] }),
        );

        expect(body.group).toEqual({ mode: "ADOPT", group_id: ADOPT_GROUP, gender: "MEN" });
        expect(RequestProdevProjectionSchema.safeParse(body).success).toBe(true);
    });

    it("sends a saved new FG by its slug, since it exists now (BR26)", () => {
        const body = toProjectionRequest(values({ members: [newRow({ fg_slug: "pw110e-mag" })] }));

        expect(body.members).toEqual([{ fg_slug: "pw110e-mag", reference_fg_slug: "ref-110", bom: [{ rm_slug: "rm-a", quantity: 2, use_size_calc: false }] }]);
    });

    it("adds the version for an edit", () => {
        expect(toProjectionUpdateRequest(values(), 7).version).toBe(7);
    });

    it("lists the form index of each submitted member", () => {
        const input = values({ members: [newRow({ included: false }), newRow({ fg_code: "B-MAG" }), adoptedRow()] });

        expect(includedMemberIndexes(input)).toEqual([1, 2]);
    });
});

describe("mapServerPath", () => {
    const input = values({ members: [newRow({ included: false }), newRow({ fg_code: "B-MAG" }), adoptedRow()] });

    it("maps a submitted member index back to its form row, and a code to the code input", () => {
        expect(mapServerPath(input, "members.1.bom.0.quantity")).toBe("members.2.bom.0.quantity");
        expect(mapServerPath(input, ["members", 0, "code"])).toBe("members.1.fg_code");
        expect(mapServerPath(input, ["members", 1, "fg_slug"])).toBe("members.2.fg_slug");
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
        expect(mapServerPath(input, "members.9.code")).toBeNull();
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
                fg_slug: "pu120e-mag",
                fg_code: "PU120E-MAG",
                fg_name: "MAGNETISM",
                role: "MAIN_BOTTLE",
                reference_fg_slug: "ref-110",
                reference_fg_code: "PW110E-HOL",
                reference_fg_name: "HOLY 110",
                fg_created: false,
            },
            {
                fg_slug: "v2e-mag",
                fg_code: "V2E-MAG",
                fg_name: "MAGNETISM",
                role: "VIAL",
                reference_fg_slug: "ref-2",
                reference_fg_code: null,
                reference_fg_name: "HOLY 2",
                fg_created: true,
            },
        ],
        default_abbreviation: "MAGX",
        gender: "WOMEN",
    } as ResponseProdevProjectionDTO;
    const bom: ResponseProdevBomDTO = {
        members: [
            {
                fg_slug: "pu120e-mag",
                fg_code: "PU120E-MAG",
                fg_name: "MAGNETISM",
                items: [{ rm_slug: "rm-a", rm_name: "RM A", rm_barcode: null, rm_unit: "g", quantity: 2.5, use_size_calc: true }],
            },
        ],
    };

    it("fills an adoption with the group, the saved members by kind, and their saved BOM", () => {
        const result = projectionToFormValues(projection, bom);

        expect([result.group_mode, result.adopt_group_id, result.adopt_group_name]).toEqual(["ADOPT", ADOPT_GROUP, "MAGNETISM"]);
        expect(result.members.map((m) => [m.kind, m.fg_slug, m.fg_code, m.included, m.bom.length])).toEqual([
            ["ADOPTED", "pu120e-mag", "PU120E-MAG", true, 1],
            ["NEW_FG", "v2e-mag", "V2E-MAG", true, 0],
        ]);
        expect(result.members[0]?.bom[0]).toEqual({ rm_slug: "rm-a", rm_name: "RM A", quantity: 2.5, use_size_calc: true });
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
