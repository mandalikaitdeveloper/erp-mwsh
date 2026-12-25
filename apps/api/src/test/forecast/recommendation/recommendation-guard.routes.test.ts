import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

/** One registration is the text from `Route.get(` (or post, patch, put, delete) to the closing `);` of its call. */
const registrations = (source: string): Array<{ method: string; path: string; text: string }> =>
  [...source.matchAll(/\w+Route\.(get|post|patch|put|delete)\(\s*"([^"]*)"([\s\S]*?)\n?\);/g)]
    .map((match) => ({ method: match[1]!, path: match[2]!, text: match[0] }));

describe("N9: the route files of forecast/recommendation hold the 503 guard", () => {
  test("Given the folder, then it has a route file and every registration of every route file names requireReleased", () => {
    const files = routeFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const found = registrations(readFileSync(join(FOLDER, file), "utf8"));
      expect(found.length).toBeGreaterThan(0);
      for (const route of found) {
        expect({ file, route: `${route.method} ${route.path}`, guarded: route.text.includes("requireReleased") })
          .toEqual({ file, route: `${route.method} ${route.path}`, guarded: true });
      }
    }
  });

  test("Given the guard sits after the permission check, then requireReleased comes after the key middleware and before validate", () => {
    for (const file of routeFiles()) {
      for (const route of registrations(readFileSync(join(FOLDER, file), "utf8"))) {
        const perm = Math.max(route.text.indexOf("requirePerm("), route.text.indexOf("requireAnyPerm("));
        const guard = route.text.indexOf("requireReleased");
        const validate = route.text.indexOf("validate(");
        expect(perm).toBeGreaterThanOrEqual(0);
        expect(guard).toBeGreaterThan(perm);
        if (validate >= 0) expect(validate).toBeGreaterThan(guard);
      }
    }
  });
});

describe("503 RECOMMENDATION_NOT_RELEASED before the backfill (BR20, A20, N9)", () => {
  test("Given approval_released_at is null, then every GET registration of the folder answers 503 for a token with every key", async () => {
    const token = await tokenWith([KEY.read, KEY.prodevRead, KEY.submit, KEY.approve]);
    const paths = routeFiles().flatMap((file) => registrations(readFileSync(join(FOLDER, file), "utf8")))
      .filter((route) => route.method === "get").map((route) => route.path);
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
