import { describe, expect, it } from "vitest";
import {
    BufferFormSchema,
    parseBufferPercentage,
    toBufferRequest,
} from "@/features/forecast/settings/buffer-form.schema";

describe("BufferFormSchema", () => {
    it("accepts a decimal comma and converts to a number", () => {
        const values = { name: " Lebaran ", percentage: "25,5", is_active: true };

        expect(BufferFormSchema.safeParse(values).success).toBe(true);
        expect(toBufferRequest(values)).toEqual({ name: "Lebaran", percentage: 25.5, is_active: true });
    });

    it("rejects an empty name with the shared Indonesian message", () => {
        const result = BufferFormSchema.safeParse({ name: "  ", percentage: "10", is_active: false });

        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Nama buffer wajib diisi");
    });

    it.each(["0", "1000", "10,123", "abc", ""])("rejects percentage %j", (percentage) => {
        const result = BufferFormSchema.safeParse({ name: "Normal", percentage, is_active: false });

        expect(result.success).toBe(false);
        expect(result.error?.issues.some((issue) => issue.path[0] === "percentage")).toBe(true);
    });

    it("parses both separators and blank input", () => {
        expect(parseBufferPercentage("12,25")).toBe(12.25);
        expect(parseBufferPercentage("12.25")).toBe(12.25);
        expect(parseBufferPercentage(" ")).toBeNaN();
    });
});
