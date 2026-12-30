import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Project, SyntaxKind } from "ts-morph";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { cleanupLegacyUnits } from "../../fixtures/recommendation-units.js";
import { discontinueUnit } from "../sign-off/recommendation-flow.fixtures.js";
import { BASE, KEY, cleanupT27, codeOf, get, tokenWith, unitUrl, unitsUrl } from "./recommendation.fixtures.js";

// T27 (be-core): the guard cases of the unit reads, N9 (503 before the backfill, 200 after), 401, 403 (PJ4, P2-R7-F5,
// api.md:290-291), and the route registration through the public URL. The guard test of N9 reads the route files of
// `forecast/recommendation/` from the directory, so a later task that adds a route without the 503 guard fails here.
const FOLDER = join(import.meta.dir, "../../../modules/application/forecast/recommendation");
const YEAR = 2054;
const unit = discontinueUnit(1, YEAR);

const READ_TOKEN_PERMS = {
  none: [] as string[],
  submitOnly: [KEY.submit],
  approve: [KEY.approve],
  rmRead: [KEY.read],
};

beforeAll(cleanupT27);
beforeEach(cleanupLegacyUnits);
afterAll(cleanupT27);

/** The route files of the folder: every `*.route.ts`, read from the directory (N9). */
const routeFiles = (): string[] =>
  (existsSync(FOLDER) ? readdirSync(FOLDER) : []).filter((name) => name.endsWith(".route.ts")).sort();

const ROUTE_METHODS: ReadonlySet<string> = new Set(["get", "post", "patch", "put", "delete", "all", "on", "use"]);

/**
 * The registrations of a route file, found in the TypeScript AST (C2-R1-F10, N9): every call `<anything>.get|post|patch|put|
 * delete|all|on|use(...)` on any variable, with a string or template path in any quote style, and `app.route(...)` mounts. A
 * registration is the call itself; `text` is its source, and `middleware` holds the names of the call arguments after the path
 * in order (a call argument such as `requirePerm(...)` gives its callee name), so a handler without `requireReleased` fails whatever its
 * variable is named.
 */
const registrations = (source: string): Array<{ method: string; path: string; literal: boolean; text: string; middleware: string[] }> => {
  const file = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true }).createSourceFile("route.ts", source);
  return file.getDescendantsOfKind(SyntaxKind.CallExpression).flatMap((call) => {
    const callee = call.getExpression();
    if (!callee.isKind(SyntaxKind.PropertyAccessExpression) || !ROUTE_METHODS.has(callee.getName())) return [];
    const [first, ...rest] = call.getArguments();
    if (!first) return [];
    const literal = first.isKind(SyntaxKind.StringLiteral) || first.isKind(SyntaxKind.NoSubstitutionTemplateLiteral);
    // C2-R2-F3: a path that is a constant or any other expression is a registration too; the guard check needs the middleware, not
    // the value of the path. `use` without a literal path is a middleware call, not a registration.
    if (!literal && callee.getName() === "use") return [];
    const middleware = rest.map((argument) => argument.isKind(SyntaxKind.CallExpression) ? argument.getExpression().getText() : argument.getText());
    return [{ method: callee.getName(), path: literal ? first.getLiteralText() : `<${first.getText()}>`, literal, text: call.getText(), middleware }];
  });
};

describe("N9: the route files of forecast/recommendation hold the 503 guard", () => {
  test("Given the folder, then it has a route file and every registration of every route file names requireReleased", () => {
    const files = routeFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const found = registrations(readFileSync(join(FOLDER, file), "utf8"));
      expect(found.length).toBeGreaterThan(0);
      for (const route of found) {
        expect({ file, route: `${route.method} ${route.path}`, guarded: route.middleware.includes("requireReleased") })
          .toEqual({ file, route: `${route.method} ${route.path}`, guarded: true });
      }
    }
  });

  test("Given the guard sits after the permission check, then requireReleased comes after the key middleware and before validate", () => {
    for (const file of routeFiles()) {
      for (const route of registrations(readFileSync(join(FOLDER, file), "utf8"))) {
        const perm = Math.max(route.middleware.indexOf("requirePerm"), route.middleware.indexOf("requireAnyPerm"));
        const guard = route.middleware.indexOf("requireReleased");
        const validate = route.middleware.indexOf("validate");
        expect(perm).toBeGreaterThanOrEqual(0);
        expect(guard).toBeGreaterThan(perm);
        if (validate >= 0) expect(validate).toBeGreaterThan(guard);
      }
    }
  });

  test("C2-R1-F10: the finder sees a registration on a variable of any name and with a single-quoted path, and a handler without the guard fails", () => {
    const source = [
      "const anyName = new Hono();",
      "anyName.get('/unit', requirePerm(KEY), requireReleased, handler);",
      "anyName.post(\"/submit\", requirePerm(KEY), handler);",
      "anyName.patch(`/priority`, requirePerm(KEY), requireReleased, validate('json', schema), handler);",
    ].join("\n");

    const found = registrations(source);

    expect(found.map((route) => [route.method, route.path, route.middleware.includes("requireReleased")])).toEqual([
      ["get", "/unit", true], ["post", "/submit", false], ["patch", "/priority", true],
    ]);
  });

  test("C2-R2-F3: a registration whose path is a constant is found, and a missing guard on it fails", () => {
    const source = [
      "const PATH = '/late';",
      "router.get(PATH, requirePerm(KEY), handler);",
      "router.delete(`/${name}`, requirePerm(KEY), requireReleased, handler);",
      "router.use(someMiddleware);",
    ].join("\n");

    const found = registrations(source);

    expect(found.map((route) => [route.method, route.path, route.literal, route.middleware.includes("requireReleased")])).toEqual([
      ["get", "<PATH>", false, false], ["delete", "<`/${name}`>", false, true],
    ]);
  });
});

describe("503 RECOMMENDATION_NOT_RELEASED before the backfill (BR20, A20, N9)", () => {
  test("Given approval_released_at is null, then every GET registration of the folder answers 503 for a token with every key", async () => {
    const token = await tokenWith([KEY.read, KEY.prodevRead, KEY.submit, KEY.approve, KEY.purchaseEstimateRead]);
    const paths = routeFiles().flatMap((file) => registrations(readFileSync(join(FOLDER, file), "utf8")))
      .filter((route) => route.method === "get" && route.literal).map((route) => route.path);
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      const res = await get(`${BASE}${path === "/" ? "" : path}`, token);
      expect({ path, status: res.status }).toEqual({ path, status: 503 });
      expect(await codeOf(res)).toBe("RECOMMENDATION_NOT_RELEASED");
    }
  });

  test("Given approval_released_at is null, then GET unit and GET units answer 503 with the stable code", async () => {
    const token = await tokenWith([KEY.read, KEY.approve]);
    const unitRes = await get(unitUrl(unit), token);
    expect(unitRes.status).toBe(503);
    expect(await codeOf(unitRes)).toBe("RECOMMENDATION_NOT_RELEASED");
    const unitsRes = await get(unitsUrl("1-2054"), token);
    expect(unitsRes.status).toBe(503);
    expect(await codeOf(unitsRes)).toBe("RECOMMENDATION_NOT_RELEASED");
  });
});

describe("503 of the paged reads of the unit (T28, BR20, N9)", () => {
  test("Given approval_released_at is null, then GET unit/draft-pos and GET unit/history answer 503 with the stable code, also for a token that holds a read key", async () => {
    const token = await tokenWith([KEY.read]);
    for (const path of ["draft-pos", "history"]) {
      const res = await get(`${BASE}/unit/${path}?kind=DISCONTINUE&key=DISCONTINUE&month=1&year=${YEAR}`, token);
      expect({ path, status: res.status }).toEqual({ path, status: 503 });
      expect(await codeOf(res)).toBe("RECOMMENDATION_NOT_RELEASED");
    }
  });

  test("Given a token with none of the read keys, then the 403 comes before the 503", async () => {
    const res = await get(`${BASE}/unit/history?kind=DISCONTINUE&key=DISCONTINUE&month=1&year=${YEAR}`, await tokenWith([]));
    expect(res.status).toBe(403);
  });
});

describe("401, 403, and the public URL (released)", () => {
  useApprovalRelease();

  test("Given no token, then GET unit and GET units answer 401", async () => {
    expect((await get(unitUrl(unit))).status).toBe(401);
    expect((await get(unitsUrl("1-2054"))).status).toBe(401);
  });

  test("Given a token with only forecast:rm:submit, then GET units answers 403 (PJ4: the month list needs forecast:rm:approve)", async () => {
    const res = await get(unitsUrl("1-2054"), await tokenWith(READ_TOKEN_PERMS.submitOnly));
    expect(res.status).toBe(403);
  });

  test("Given a token with only forecast:rm:read, then GET units answers 403", async () => {
    expect((await get(unitsUrl("1-2054"), await tokenWith(READ_TOKEN_PERMS.rmRead))).status).toBe(403);
  });

  test("Given a token with none of the four keys, then GET unit answers 403 for any unit id (AB10)", async () => {
    const token = await tokenWith(READ_TOKEN_PERMS.none);
    expect((await get(unitUrl(unit), token)).status).toBe(403);
    const projection = `${BASE}/unit?kind=PRODEV&key=00000000-0000-4000-8000-000000000000&month=1&year=${YEAR}`;
    expect((await get(projection, token)).status).toBe(403);
  });

  test("Given a token with forecast:rm:approve, then GET units answers 200 and GET unit answers 200 (not shadowed by /:item_id)", async () => {
    const token = await tokenWith(READ_TOKEN_PERMS.approve);
    const units = await get(unitsUrl(`1-${YEAR}`), token);
    expect(units.status).toBe(200);
    const one = await get(unitUrl(unit), token);
    expect(one.status).toBe(200);
  });
});
