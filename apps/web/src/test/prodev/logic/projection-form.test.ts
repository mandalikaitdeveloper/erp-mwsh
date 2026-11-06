import { describe, expect, it } from "vitest";
import type { ResponseProdevFgOptionRowDTO } from "@erp/shared/prodev/options.schema";
import type { ResponseProdevBomDTO, ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { RequestProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import {
    emptyProjectionFormValues,
    fgOptionRowsToMembers,
    includedMemberIndexes,
    isStepValid,
    manualMember,
    mapServerPath,
    membersRootMessages,
    projectionToFormValues,
    ProjectionFormSchema,
    stepOfPath,
    toProjectionRequest,
    toProjectionUpdateRequest,
    type ProjectionFormMember,
    type ProjectionFormValues,
} from "@/features/prodev/projection-form.schema";

const REF_GROUP = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";

const line = (overrides: Partial<ProjectionFormMember["bom"][number]> = {}) => ({
    rm_slug: "rm-a",
    rm_name: "RM A",
    quantity: 2,
    use_size_calc: false,
    ...overrides,
});

function member(overrides: Partial<ProjectionFormMember> = {}): ProjectionFormMember {
    return {
        reference_fg_slug: "ref-100",
        reference_fg_code: "R100",
        reference_fg_name: "SERENITY 100",
        role: "MAIN_BOTTLE",
        fg_slug: "aurora-100",
        fg_code: "PP100E-AURORA",
        fg_name: "AURORA 100",
        included: true,
        is_extra: false,
        is_manual: false,
        bom: [line()],
        bom_copied_from: null,
        ...overrides,
    };
}

function values(overrides: Partial<ProjectionFormValues> = {}): ProjectionFormValues {
    return {
        group_name: "Aurora",
        reference_group_id: REF_GROUP,
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        members: [member()],
        ...overrides,
    };
}

function messagesAt(input: ProjectionFormValues, prefix: string): string[] {
    const result = ProjectionFormSchema.safeParse(input);
    if (result.success) return [];
    return result.error.issues.filter((issue) => issue.path.join(".").startsWith(prefix)).map((issue) => issue.message);
}

describe("emptyProjectionFormValues", () => {
    it("launches next month with a horizon of 3 and no members", () => {
        expect(emptyProjectionFormValues(new Date(2026, 10, 6))).toEqual({
            group_name: "",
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

describe("fgOptionRowsToMembers (AC17 step 2 rows)", () => {
    const rows: ResponseProdevFgOptionRowDTO[] = [
        {
            reference_fg_slug: "ref-100",
            reference_fg_code: "R100",
            reference_fg_name: "SERENITY 100",
            reference_role: "MAIN_BOTTLE",
            fg: { fg_slug: "aurora-100", fg_code: "PP100E-AURORA", fg_name: "AURORA 100", suggested_role: "MAIN_BOTTLE" },
            is_extra: false,
        },
        {
            reference_fg_slug: "ref-30",
            reference_fg_code: "R30",
            reference_fg_name: "SERENITY 30",
            reference_role: "SINGLE",
            fg: null,
            is_extra: false,
        },
        {
            reference_fg_slug: "ref-100",
            reference_fg_code: "R100",
            reference_fg_name: "SERENITY 100",
            reference_role: "MAIN_BOTTLE",
            fg: { fg_slug: "aurora-100b", fg_code: "PP100F-AURORA", fg_name: "AURORA 100 B", suggested_role: "MAIN_BOTTLE" },
            is_extra: true,
        },
    ];

    it("makes one member per row; a row with a match takes part, a row without a match is skipped", () => {
        const members = fgOptionRowsToMembers(rows);

        expect(members.map((m) => [m.reference_fg_slug, m.fg_slug, m.included, m.is_extra])).toEqual([
            ["ref-100", "aurora-100", true, false],
            ["ref-30", "", false, false],
            ["ref-100", "aurora-100b", true, true],
        ]);
        expect(members.every((m) => m.bom.length === 0 && m.bom_copied_from === null && !m.is_manual)).toBe(true);
    });
});

describe("manualMember", () => {
    it("builds an included, manual row with the picked reference FG and the FG's suggested role", () => {
        const added = manualMember(
            { fg_slug: "x", fg_code: "X1", fg_name: "X ONE", suggested_role: "VIAL" },
            { fg_slug: "ref-2", fg_code: null, fg_name: "SERENITY 2", role: "VIAL" },
        );

        expect(added).toMatchObject({
            reference_fg_slug: "ref-2",
            reference_fg_name: "SERENITY 2",
            fg_slug: "x",
            role: "VIAL",
            included: true,
            is_manual: true,
            bom: [],
        });
    });
});

describe("ProjectionFormSchema", () => {
    it("accepts a complete form", () => {
        expect(ProjectionFormSchema.safeParse(values()).success).toBe(true);
    });

    it("takes group, period, and horizon rules from the shared request schema", () => {
        expect(messagesAt(values({ group_name: " " }), "group_name")).toEqual(["Nama grup wajib diisi"]);
        expect(messagesAt(values({ reference_group_id: "" }), "reference_group_id")).toEqual(["Grup referensi tidak valid"]);
        expect(messagesAt(values({ horizon: 13 }), "horizon")).toEqual(["Horizon 1-12 bulan"]);
        expect(messagesAt(values({ launch_month: 0 }), "launch_month")).toEqual(["Bulan launching 1-12"]);
    });

    it("blocks the same FG in two included rows", () => {
        const input = values({ members: [member(), member({ reference_fg_slug: "ref-2" })] });

        expect(messagesAt(input, "members.1.fg_slug")).toEqual(["FG sudah dipakai di baris lain"]);
    });

    it("lets a skipped row hold the same FG without an error", () => {
        const input = values({ members: [member(), member({ included: false, bom: [] })] });

        expect(ProjectionFormSchema.safeParse(input).success).toBe(true);
    });

    it("needs at least one included row", () => {
        const input = values({ members: [member({ included: false })] });

        expect(messagesAt(input, "members")).toEqual(["Minimal 1 FG ikut"]);
    });

    it("needs an FG on a row that takes part", () => {
        const input = values({ members: [member({ fg_slug: "", fg_code: null, fg_name: "" })] });

        expect(messagesAt(input, "members.0.fg_slug")).toEqual(["Pilih FG baru atau hilangkan centang Ikut"]);
    });

    it("needs a reference FG on a manual row", () => {
        const input = values({ members: [member({ reference_fg_slug: "", is_manual: true })] });

        expect(messagesAt(input, "members.0.reference_fg_slug")).toEqual(["Pilih FG referensi"]);
    });

    it("limits the members to 20", () => {
        const many = Array.from({ length: 21 }, (_, i) => member({ fg_slug: `fg-${i}` }));

        expect(messagesAt(values({ members: many }), "members")).toContain("Maksimal 20 FG per Proyeksi");
    });

    it("needs a BOM line on an included row, and ignores the BOM of a skipped row", () => {
        expect(messagesAt(values({ members: [member({ bom: [] })] }), "members.0.bom")).toEqual([
            "BOM minimal punya 1 bahan baku",
        ]);
        expect(
            ProjectionFormSchema.safeParse(
                values({ members: [member(), member({ included: false, bom: [line({ rm_slug: "", quantity: 0 })] })] }),
            ).success,
        ).toBe(true);
    });

    it("checks each BOM line with the shared Recipe rules", () => {
        const input = values({ members: [member({ bom: [line(), line({ rm_slug: "" }), line({ quantity: 0 })] })] });

        expect(messagesAt(input, "members.0.bom.1.rm_slug")).toEqual(["RM tidak valid"]);
        expect(messagesAt(input, "members.0.bom.2.quantity")).toEqual(["Kuantitas minimal 0.000001"]);
    });
});

describe("stepOfPath and isStepValid (Lanjut gate)", () => {
    it("maps each field to its step (zero-based)", () => {
        expect(stepOfPath("group_name")).toBe(0);
        expect(stepOfPath("reference_group_id")).toBe(0);
        expect(stepOfPath("members")).toBe(1);
        expect(stepOfPath("members.2.fg_slug")).toBe(1);
        expect(stepOfPath("members.2.reference_fg_slug")).toBe(1);
        expect(stepOfPath("members.2.bom")).toBe(2);
        expect(stepOfPath("members.2.bom.1.quantity")).toBe(2);
        expect(stepOfPath("launch_month")).toBe(3);
        expect(stepOfPath("launch_year")).toBe(3);
        expect(stepOfPath("horizon")).toBe(3);
    });

    it("blocks Lanjut on step 1 until the group name and the reference group are set", () => {
        expect(isStepValid(values({ group_name: "" }), 0)).toBe(false);
        expect(isStepValid(values({ reference_group_id: "" }), 0)).toBe(false);
        expect(isStepValid(values(), 0)).toBe(true);
    });

    it("judges a step only by its own fields", () => {
        const input = values({ members: [member({ bom: [] })], horizon: 99 });

        expect(isStepValid(input, 0)).toBe(true);
        expect(isStepValid(input, 1)).toBe(true);
        expect(isStepValid(input, 2)).toBe(false);
        expect(isStepValid(input, 3)).toBe(false);
    });

    it("blocks step 2 on a duplicate FG", () => {
        expect(isStepValid(values({ members: [member(), member()] }), 1)).toBe(false);
    });
});

describe("membersRootMessages", () => {
    it("lists the rules that concern the row list as a whole", () => {
        expect(membersRootMessages(values({ members: [member({ included: false })] }))).toEqual(["Minimal 1 FG ikut"]);
        expect(membersRootMessages(values())).toEqual([]);
    });
});

describe("toProjectionRequest", () => {
    it("sends only the included rows, with the wire member shape and no form-only field", () => {
        const input = values({
            members: [
                member(),
                member({ fg_slug: "", fg_name: "", included: false, bom: [] }),
                member({ fg_slug: "aurora-2", reference_fg_slug: "ref-2", bom: [line({ quantity: 0.5, use_size_calc: true })] }),
            ],
        });

        const body = toProjectionRequest(input);

        expect(body).toEqual({
            group_name: "Aurora",
            reference_group_id: REF_GROUP,
            launch_month: 2,
            launch_year: 2027,
            horizon: 3,
            members: [
                { fg_slug: "aurora-100", reference_fg_slug: "ref-100", bom: [{ rm_slug: "rm-a", quantity: 2, use_size_calc: false }] },
                { fg_slug: "aurora-2", reference_fg_slug: "ref-2", bom: [{ rm_slug: "rm-a", quantity: 0.5, use_size_calc: true }] },
            ],
        });
        expect(RequestProdevProjectionSchema.safeParse(body).success).toBe(true);
    });

    it("trims the group name", () => {
        expect(toProjectionRequest(values({ group_name: "  Aurora  " })).group_name).toBe("Aurora");
    });

    it("adds the version for an edit", () => {
        expect(toProjectionUpdateRequest(values(), 7).version).toBe(7);
    });

    it("lists the form index of each submitted member", () => {
        const input = values({ members: [member({ included: false }), member({ fg_slug: "b" }), member({ fg_slug: "" })] });

        expect(includedMemberIndexes(input)).toEqual([1]);
    });
});

describe("mapServerPath", () => {
    const input = values({ members: [member({ included: false }), member({ fg_slug: "b" }), member({ fg_slug: "c" })] });

    it("maps a submitted member index back to its form row", () => {
        expect(mapServerPath(input, "members.1.bom.0.quantity")).toBe("members.2.bom.0.quantity");
        expect(mapServerPath(input, ["members", 0, "fg_slug"])).toBe("members.1.fg_slug");
    });

    it("keeps a group or period field as it is", () => {
        expect(mapServerPath(input, "group_name")).toBe("group_name");
        expect(mapServerPath(input, ["horizon"])).toBe("horizon");
    });

    it("returns null for a path that has no form field", () => {
        expect(mapServerPath(input, "version")).toBeNull();
        expect(mapServerPath(input, "members.9.fg_slug")).toBeNull();
        expect(mapServerPath(input, "")).toBeNull();
    });

    it("maps an array path to a dotted form path", () => {
        expect(mapServerPath(input, ["members", 1, "bom"])).toBe("members.2.bom");
    });
});

describe("projectionToFormValues (edit)", () => {
    const projection = {
        group_name: "Aurora",
        reference_group_id: REF_GROUP,
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        members: [
            {
                fg_slug: "aurora-100",
                fg_code: "PP100E-AURORA",
                fg_name: "AURORA 100",
                role: "MAIN_BOTTLE",
                reference_fg_slug: "ref-100",
                reference_fg_code: "R100",
                reference_fg_name: "SERENITY 100",
            },
            {
                fg_slug: "aurora-2",
                fg_code: null,
                fg_name: "AURORA 2",
                role: "VIAL",
                reference_fg_slug: "ref-2",
                reference_fg_code: null,
                reference_fg_name: "SERENITY 2",
            },
        ],
    } as ResponseProdevProjectionDTO;
    const bom: ResponseProdevBomDTO = {
        members: [
            {
                fg_slug: "aurora-100",
                fg_code: "PP100E-AURORA",
                fg_name: "AURORA 100",
                items: [
                    { rm_slug: "rm-a", rm_name: "RM A", rm_barcode: null, rm_unit: "g", quantity: 2.5, use_size_calc: true },
                ],
            },
        ],
    };

    it("fills the form with the saved members and their saved BOM", () => {
        const result = projectionToFormValues(projection, bom);

        expect(result.group_name).toBe("Aurora");
        expect(result.reference_group_id).toBe(REF_GROUP);
        expect([result.launch_month, result.launch_year, result.horizon]).toEqual([2, 2027, 3]);
        expect(result.members.map((m) => [m.fg_slug, m.reference_fg_slug, m.role, m.included, m.bom.length])).toEqual([
            ["aurora-100", "ref-100", "MAIN_BOTTLE", true, 1],
            ["aurora-2", "ref-2", "VIAL", true, 0],
        ]);
        expect(result.members[0]?.bom[0]).toEqual({ rm_slug: "rm-a", rm_name: "RM A", quantity: 2.5, use_size_calc: true });
        expect(ProjectionFormSchema.safeParse({ ...result, members: result.members.slice(0, 1) }).success).toBe(true);
    });

    it("gives an empty member list when the detail has no members", () => {
        expect(projectionToFormValues({ ...projection, members: undefined }, { members: [] }).members).toEqual([]);
    });
});
