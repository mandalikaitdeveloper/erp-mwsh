import { test, expect } from "bun:test";
import { Project } from "ts-morph";
import { r002 } from "../../../scripts/conventions/r002-log-activity.js";

const withFiles = (route: string, controller: string): Project => {
    const p = new Project({ useInMemoryFileSystem: true });
    p.createSourceFile("src/modules/application/user/user.route.ts", route);
    p.createSourceFile("src/modules/application/user/user.controller.ts", controller);
    return p;
};

const ROUTE = `const r: any = {};
r.post("/", createHandler);
r.get("/", listHandler);`;

test("R002: passes when mutation handler calls logActivity", () => {
    const p = withFiles(
        ROUTE,
        `export const createHandler = async (c: any) => {
            await svc.create();
            await logActivity(c, "CREATE", "x");
            return ApiResponse.sendSuccess(c, {}, 201);
        };
        export const listHandler = async (c: any) => ApiResponse.sendSuccess(c, []);`,
    );
    expect(r002.check(p)).toEqual([]);
});

test("R002: flags mutation handler missing logActivity", () => {
    const p = withFiles(
        ROUTE,
        `export const createHandler = async (c: any) =>
            ApiResponse.sendSuccess(c, {}, 201);
        export const listHandler = async (c: any) => ApiResponse.sendSuccess(c, []);`,
    );
    const v = r002.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("createHandler");
});

test("R002: ignores GET handlers", () => {
    const p = withFiles(
        ROUTE,
        `export const createHandler = async (c: any) => {
            await logActivity(c, "CREATE", "x");
            return ApiResponse.sendSuccess(c, {}, 201);
        };
        export const listHandler = async (c: any) => ApiResponse.sendSuccess(c, []);`,
    );
    // listHandler is GET and has no logActivity — must NOT be flagged.
    expect(r002.check(p)).toEqual([]);
});

test("R002: detects function-declaration handlers (not just arrow consts)", () => {
    const p = withFiles(
        `const r: any = {};\nr.post("/", createHandler);`,
        `export async function createHandler(c: any) {
            return ApiResponse.sendSuccess(c, {}, 201);
        }`,
    );
    const v = r002.check(p);
    expect(v).toHaveLength(1);
    expect(v[0]!.message).toContain("createHandler");
});

test("R002: exempt handlers (refreshHandler) are not flagged", () => {
    const p = withFiles(
        `const r: any = {};\nr.post("/refresh", refreshHandler);`,
        `export async function refreshHandler(c: any) {
            return ApiResponse.sendSuccess(c, {}, 200);
        }`,
    );
    expect(r002.check(p)).toEqual([]);
});
