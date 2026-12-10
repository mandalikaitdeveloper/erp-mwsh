import { describe, expect, test } from "vitest";
import { remarkFormDefaults, remarkFormSchema, remarkFormToRequest, remarkFieldForApiPath } from "@/features/purchase/tracking/tracking-remark-form.schema";

describe("remarkFormSchema (BR21, BR22)", () => {
    test("accepts an empty text: it clears the remark", () => {
        expect(remarkFormSchema({ requireNote: false }).safeParse({ remark: "", note: "" }).success).toBe(true);
    });

    test("accepts 1,000 characters and refuses 1,001 with the Indonesian message (AC30)", () => {
        const schema = remarkFormSchema({ requireNote: false });
        expect(schema.safeParse({ remark: "a".repeat(1000), note: "" }).success).toBe(true);
        const result = schema.safeParse({ remark: "a".repeat(1001), note: "" });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Keterangan maksimal 1.000 karakter");
        expect(result.error?.issues[0]?.path).toEqual(["remark"]);
    });

    test("requires the correction note on a completed PO (AC33)", () => {
        const result = remarkFormSchema({ requireNote: true }).safeParse({ remark: "Baru", note: "  " });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]).toMatchObject({ path: ["note"], message: "Catatan koreksi wajib diisi" });
        expect(remarkFormSchema({ requireNote: true }).safeParse({ remark: "Baru", note: "Salah ketik" }).success).toBe(true);
    });
});

describe("remarkFormToRequest", () => {
    test("sends version 0 for a PO without a remark and trims the text", () => {
        expect(remarkFormToRequest({ remark: "  DP 30%  ", note: "" }, null)).toEqual({ expected_version: 0, remark: "DP 30%" });
    });

    test("sends the saved version and the note when it is filled", () => {
        expect(remarkFormToRequest({ remark: "Baru", note: " Koreksi " }, 4)).toEqual({ expected_version: 4, remark: "Baru", note: "Koreksi" });
    });

    test("starts from the saved text", () => {
        expect(remarkFormDefaults(null)).toEqual({ remark: "", note: "" });
        expect(remarkFormDefaults("Lama")).toEqual({ remark: "Lama", note: "" });
    });
});

describe("remarkFieldForApiPath", () => {
    test("maps remark and note, not other paths", () => {
        expect(remarkFieldForApiPath(["remark"])).toBe("remark");
        expect(remarkFieldForApiPath(["note"])).toBe("note");
        expect(remarkFieldForApiPath(["expected_version"])).toBeNull();
    });
});
