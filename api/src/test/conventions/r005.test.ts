import { test, expect } from "bun:test";
import { Project } from "ts-morph";
import { r005 } from "../../../scripts/conventions/r005-schema-dto.js";

const schema = (code: string): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile("src/modules/application/user/user.schema.ts", code);
    return p;
};

test("R005: passes when every Schema has a DTO", () => {
    const p = schema(
        `import { z } from "zod";
         export const RequestUserSchema = z.object({});
         export type RequestUserDTO = z.input<typeof RequestUserSchema>;`,
    );
    expect(r005.check(p)).toEqual([]);
});

test("R005: flags a Schema missing its DTO", () => {
    const p = schema(`export const QueryUserSchema = {} as const;`);
    const v = r005.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("QueryUserDTO");
});

test("R005: flags a derived RequestUpdate* export", () => {
    const p = schema(
        `export const RequestUpdateUserSchema = {} as const;
         export type RequestUpdateUserDTO = unknown;`,
    );
    const v = r005.check(p);
    expect(v.some((x) => x.message.includes("IRON LAW"))).toBe(true);
});
