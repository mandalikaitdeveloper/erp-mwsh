import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
    ResponseQCSamplingIsoMatrixSchema,
    ResponseQCSamplingStandardListSchema,
    ResponseQCSamplingStandardSchema,
    type ResponseQCSamplingIsoMatrixDTO,
    type ResponseQCSamplingStandardDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { Client } from "pg";
import type { ZodType } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { logger } from "../../../lib/logger.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { jakartaToday, qcScope, type QCActor } from "../../../modules/application/qc/internal/qc.shared.js";
import * as service from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { cleanupQcRows } from "../qc.fixture.js";
import {
    ALL_LEVELS,
    commitLargestPageFixture,
    commitPublishedSeries,
    commitTemplateDraft,
    commitTemplateVersion,
    connectTestClient,
    contiguousBounds,
    createInputFor,
    eventInsert,
    ISO_BOUNDS,
    matrixOf,
    samplingState,
    saveInputFrom,
    sql,
    templateRanges,
    withCell,
    type VersionInput,
} from "./sampling-standard.fixture.js";

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts
// Cases T13.1 to T13.11 of docs/plans/2026-12-04-qc-sampling-standard.md and T10 of
// docs/plans/2026-12-09-qc-sampling-standard-simplify.md: the ten endpoints of
// docs/modules/qc/sampling-standard-simplify/api.md through the real `app` (authenticate, requirePerm, bodyLimit,
// validate, the controller, the request logger). The preload reset runs once per bun test run (L494), and a published
// version has no scoped delete (AB1). So each case starts from cleanupQcRows(), and the file ends with it.

const BASE = "/api/app/qc/sampling-standard";
const P = PERMISSIONS.qc;
const MANAGER_EMAIL = "qc-sampling-route-manager@test.local";
// Text of every activity log row that the controller writes; a count compares two reads of it.
const ACTIVITY_MARK = "QC sampling standard";
// One byte above the bodyLimit of 64 KiB (api.md → Request bounds).
const OVER_LIMIT = 64 * 1024 + 1;

// The three keys of BR15 (plan 2026-12-09 T10, sampling-standard-simplify/api.md): `read` sees the list and a version;
// `write` creates, saves, and deletes the draft and reads the ISO matrix; `publish` publishes, sets the default,
// archives, and restores.
type StandardKey = "read" | "write" | "publish";
const STANDARD_KEYS: readonly StandardKey[] = ["read", "write", "publish"];
const KEY_OF: Record<StandardKey, string> = { read: P.samplingStandardRead, write: P.samplingStandardWrite, publish: P.samplingStandardPublish };

// Every token is a non-system token: a system token bypasses requirePerm and proves no 403 (T02).
// `only[key]` holds that key alone; `allBut[key]` holds the two other sampling standard keys.
const keyTokens = (): Record<StandardKey, string> => ({ read: "", write: "", publish: "" });
const tokens = { manager: "", reader: "", incomingReader: "", only: keyTokens(), allBut: keyTokens() };
const token = (perms: string[], email: string) =>
    encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
// The actor of a service call that only prepares a case: another account, so its keys never meet a route key scope.
const SETUP_ACTOR: QCActor = { id: TEST_SUPERADMIN_ID, email: "qc-sampling-route-setup@test.local", perms: [], is_system: false };

let observer: Client;

beforeAll(async () => {
    tokens.manager = await token(STANDARD_KEYS.map((key) => KEY_OF[key]), MANAGER_EMAIL);
    // AC21: a reader holds only qc:sampling-standard:read.
    tokens.reader = await token([P.samplingStandardRead], "qc-sampling-route-reader@test.local");
    // AC23: a reader of Incoming without qc:sampling-standard:read.
    tokens.incomingReader = await token([P.incomingRead], "qc-sampling-route-incoming-reader@test.local");
    await Promise.all(STANDARD_KEYS.map(async (key) => {
        tokens.only[key] = await token([KEY_OF[key]], `qc-sampling-route-only-${key}@test.local`);
        tokens.allBut[key] = await token(STANDARD_KEYS.filter((other) => other !== key).map((other) => KEY_OF[other]), `qc-sampling-route-all-but-${key}@test.local`);
    }));
    observer = await connectTestClient();
});

beforeEach(async () => {
    await cleanupQcRows();
});

afterAll(async () => {
    await observer.end();
    await cleanupQcRows();
    await prisma.loggingActivity.deleteMany({ where: { description: { contains: ACTIVITY_MARK } } });
});

// ─── Requests ────────────────────────────────────────────────────────────────

type WriteRequest = { method: string; path: string; body?: unknown };
type ErrorBody = { code: string; details?: Array<{ path: Array<string | number> }> };

const newKey = (): string => crypto.randomUUID();
const auth = (bearer?: string): Record<string, string> => (bearer ? { Authorization: `Bearer ${bearer}` } : {});

const send = async (request: WriteRequest, bearer?: string): Promise<Response> =>
    app.request(request.path, {
        method: request.method,
        headers: { ...auth(bearer), ...(request.body === undefined ? {} : { "content-type": "application/json" }) },
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
    });
const read = (path: string, bearer?: string): Promise<Response> => send({ method: "GET", path }, bearer);

// Plan 2026-12-09 T9: the create body holds the name, the AQL value, and the level (BR1, BR4).
const createRequest = (key = newKey()): WriteRequest => ({ method: "POST", path: BASE, body: createInputFor(key) });
const saveRequest = (draft: ResponseQCSamplingStandardDTO, overrides: Parameters<typeof saveInputFrom>[1] = {}): WriteRequest =>
    ({ method: "PUT", path: `${BASE}/${draft.slug}`, body: saveInputFrom(draft, overrides) });
const publishRequest = (draft: ResponseQCSamplingStandardDTO, overrides: Record<string, unknown> = {}): WriteRequest =>
    ({ method: "POST", path: `${BASE}/${draft.slug}/publish`, body: { expected_version: draft.version, idempotency_key: newKey(), ...overrides } });
const deleteRequest = (draft: ResponseQCSamplingStandardDTO, query: Record<string, string> = {}): WriteRequest => {
    const search = new URLSearchParams({ expected_version: String(draft.version), idempotency_key: newKey(), ...query });
    return { method: "DELETE", path: `${BASE}/${draft.slug}?${search.toString()}` };
};
// "Jadikan Default", "Arsipkan", and "Pulihkan" (BR9, BR10): the row version and a key, as publish.
// Plan 2026-12-21 T11: "Jadikan Default Uji Khusus" (special-test BR6) has the same body.
type Transition = "set-default" | "archive" | "restore" | "set-special-default";
const transitionRequest = (action: Transition, version: ResponseQCSamplingStandardDTO, overrides: Record<string, unknown> = {}): WriteRequest =>
    ({ method: "POST", path: `${BASE}/${version.slug}/${action}`, body: { expected_version: version.version, idempotency_key: newKey(), ...overrides } });
const isoMatrixPath = (aql: string): string => `${BASE}/iso-matrix?aql=${aql}`;

const dataOf = async (res: Response): Promise<unknown> => ((await res.json()) as { data: unknown }).data;
const detailOf = async (res: Response): Promise<ResponseQCSamplingStandardDTO> => ResponseQCSamplingStandardSchema.parse(await dataOf(res));
const errorOf = async (res: Response): Promise<ErrorBody> => (await res.json()) as ErrorBody;

// ─── Fixtures ────────────────────────────────────────────────────────────────

/** A committed draft with the template matrix that every write accepts: today in Asia/Jakarta as its effective date. */
const seedDraft = async (input: VersionInput = {}): Promise<ResponseQCSamplingStandardDTO> => {
    const row = await commitTemplateDraft(observer, { effective_from: jakartaToday(), ...input });
    return service.detail(row.slug);
};
const state = (): Promise<string> => samplingState(observer);
const activityRows = () => prisma.loggingActivity.findMany({
    where: { description: { contains: ACTIVITY_MARK } },
    orderBy: { id: "asc" },
    select: { email: true, activity: true, description: true },
});
const storedRangesOf = async (slug: string): Promise<Array<{ lot_min: number; lot_max: number | null }>> => {
    const { rows } = await observer.query<{ lot_min: number; lot_max: number | null }>(sql`
        SELECT r."lot_min", r."lot_max" FROM "qc_sampling_ranges" r JOIN "qc_sampling_standards" s ON s."id" = r."standard_id"
         WHERE s."slug" = ${slug} ORDER BY r."lot_min"`);
    return rows;
};

/** The default (version 1) and a second published version, which is not the default: set default and archive accept it. */
const seedPublished = async (): Promise<ResponseQCSamplingStandardDTO> => {
    await commitTemplateVersion(observer, 1);
    const second = await commitTemplateVersion(observer, 2);
    return service.detail(second.slug);
};
/** The version of `seedPublished`, archived through the service (BR10): restore accepts it. */
const seedArchived = async (): Promise<ResponseQCSamplingStandardDTO> => {
    const published = await seedPublished();
    await service.archive(published.slug, { expected_version: published.version, idempotency_key: newKey() }, SETUP_ACTOR);
    return service.detail(published.slug);
};

// The ten endpoints of api.md and set-special-default of special-test/api.md, each with its key (BR15), the version it needs, and a request that its key passes.
type Needs = "none" | "draft" | "published" | "archived";
type RouteCase = {
    endpoint: string;
    key: StandardKey;
    needs: Needs;
    status: 200 | 201;
    request: (target: ResponseQCSamplingStandardDTO | null) => WriteRequest;
};
const withTarget = (target: ResponseQCSamplingStandardDTO | null): ResponseQCSamplingStandardDTO => {
    if (!target) throw new Error("this endpoint case needs a version");
    return target;
};
const seedTarget = async (needs: Needs): Promise<ResponseQCSamplingStandardDTO | null> => {
    if (needs === "draft") return seedDraft();
    if (needs === "published") return seedPublished();
    if (needs === "archived") return seedArchived();
    return null;
};
const ROUTES: RouteCase[] = [
    { endpoint: "GET list", key: "read", needs: "none", status: 200, request: () => ({ method: "GET", path: BASE }) },
    // A static path before /:slug: a token with `write` alone reaches it (api.md → iso-matrix).
    { endpoint: "GET iso-matrix", key: "write", needs: "none", status: 200, request: () => ({ method: "GET", path: isoMatrixPath("4") }) },
    { endpoint: "GET detail", key: "read", needs: "draft", status: 200, request: (target) => ({ method: "GET", path: `${BASE}/${withTarget(target).slug}` }) },
    // Create starts without a draft: with one the manager would get 409, not 201.
    { endpoint: "POST create", key: "write", needs: "none", status: 201, request: () => createRequest() },
    { endpoint: "PUT save", key: "write", needs: "draft", status: 200, request: (target) => saveRequest(withTarget(target)) },
    { endpoint: "DELETE", key: "write", needs: "draft", status: 200, request: (target) => deleteRequest(withTarget(target)) },
    { endpoint: "POST publish", key: "publish", needs: "draft", status: 200, request: (target) => publishRequest(withTarget(target)) },
    { endpoint: "POST set-default", key: "publish", needs: "published", status: 200, request: (target) => transitionRequest("set-default", withTarget(target)) },
    { endpoint: "POST archive", key: "publish", needs: "published", status: 200, request: (target) => transitionRequest("archive", withTarget(target)) },
    { endpoint: "POST restore", key: "publish", needs: "archived", status: 200, request: (target) => transitionRequest("restore", withTarget(target)) },
    {
        endpoint: "POST set-special-default",
        key: "publish",
        needs: "published",
        status: 200,
        request: (target) => transitionRequest("set-special-default", withTarget(target)),
    },
];
/** The eight writes (special-test/api.md adds one), and the ISO matrix that only the edit form reads: none of them takes `read` (AC21). */
const NOT_READ_ROUTES = ROUTES.filter((row) => row.key !== "read");

// ─── T13.1 401 ───────────────────────────────────────────────────────────────

describe("T13.1 401 without a token", () => {
    for (const row of ROUTES) {
        test(`T13.1 ${row.endpoint} answers 401 without a token and stores nothing`, async () => {
            const target = await seedTarget(row.needs);
            const before = await state();

            const res = await send(row.request(target));

            expect(res.status).toBe(401);
            expect((await errorOf(res)).code).toBe("UNAUTHORIZED");
            expect(await state()).toBe(before);
        });
    }
});

// ─── T10 the key of each route (BR15, AC21, AC22, AC23) ──────────────────────

describe("T10 403 for a token with the two other sampling standard keys (BR15, AC22)", () => {
    for (const row of ROUTES) {
        test(`T10 ${row.endpoint} answers 403 FORBIDDEN without qc:sampling-standard:${row.key}; nothing stored`, async () => {
            const target = await seedTarget(row.needs);
            const before = await state();

            const res = await send(row.request(target), tokens.allBut[row.key]);

            expect(res.status).toBe(403);
            const body = await errorOf(res);
            expect(body.code).toBe("FORBIDDEN");
            expect(body).not.toHaveProperty("data");
            expect(await state()).toBe(before);
        });
    }
});

describe("T10 success for a token with only the key of the route (BR15)", () => {
    for (const row of ROUTES) {
        test(`T10 ${row.endpoint} answers ${row.status} with qc:sampling-standard:${row.key} alone`, async () => {
            const target = await seedTarget(row.needs);

            const res = await send(row.request(target), tokens.only[row.key]);

            expect(res.status).toBe(row.status);
        });
    }
});

describe("T10 a reader with only qc:sampling-standard:read (AC21)", () => {
    for (const row of NOT_READ_ROUTES) {
        test(`T10 AC21 ${row.endpoint} answers 403 FORBIDDEN to a reader; nothing stored`, async () => {
            const target = await seedTarget(row.needs);
            const before = await state();

            const res = await send(row.request(target), tokens.reader);

            expect(res.status).toBe(403);
            expect((await errorOf(res)).code).toBe("FORBIDDEN");
            expect(await state()).toBe(before);
        });
    }
});

describe("T10 a reader of Incoming without qc:sampling-standard:read (AC23)", () => {
    test("T10 AC23 GET list answers 403 FORBIDDEN to a token with qc:incoming:read alone", async () => {
        await seedDraft();

        const res = await read(BASE, tokens.incomingReader);

        expect(res.status).toBe(403);
        const body = await errorOf(res);
        expect(body.code).toBe("FORBIDDEN");
        expect(body).not.toHaveProperty("data");
    });

    test("T10 AC23 GET detail answers 403 FORBIDDEN to a token with qc:incoming:read alone", async () => {
        const draft = await seedDraft();

        const res = await read(`${BASE}/${draft.slug}`, tokens.incomingReader);

        expect(res.status).toBe(403);
        expect((await errorOf(res)).code).toBe("FORBIDDEN");
    });
});

// ─── T13.3 reader (AC21) ─────────────────────────────────────────────────────

describe("T13.3 a reader with qc:sampling-standard:read sees the draft (AC21, BR14)", () => {
    let draft: ResponseQCSamplingStandardDTO;
    beforeEach(async () => {
        await commitTemplateVersion(observer, 1);
        draft = await seedDraft();
    });

    test("T13.3 the list returns the draft first", async () => {
        const res = await read(BASE, tokens.reader);

        expect(res.status).toBe(200);
        const list = ResponseQCSamplingStandardListSchema.parse(await dataOf(res));
        expect(list.items.map((item) => [item.slug, item.status])).toEqual([[draft.slug, "DRAFT"], [expect.any(String), "PUBLISHED"]]);
    });

    test("T13.3 the filter status=DRAFT returns the draft alone", async () => {
        const res = await read(`${BASE}?status=DRAFT`, tokens.reader);

        expect(res.status).toBe(200);
        const list = ResponseQCSamplingStandardListSchema.parse(await dataOf(res));
        expect(list.items.map((item) => item.slug)).toEqual([draft.slug]);
        expect(list.total).toBe(1);
    });

    test("T13.3 the draft by its slug returns the draft with its matrix", async () => {
        const res = await read(`${BASE}/${draft.slug}`, tokens.reader);

        expect(res.status).toBe(200);
        const detail = await detailOf(res);
        expect(detail).toMatchObject({ slug: draft.slug, status: "DRAFT", is_default: false, version: draft.version });
        expect(detail.ranges).toEqual(draft.ranges);
    });
});

// ─── T13.4 422 (AC9, AC36, AC31, AC27, AB6, AB9) ─────────────────────────────

type RefusalCase = {
    clause: string;
    request: (draft: ResponseQCSamplingStandardDTO) => WriteRequest;
    /** The `details` path that names the refused field, when the clause names one. */
    path?: Array<string | number>;
};

/** The save request of `draft` whose first range has its matrix replaced by `edit`. */
const saveWithFirstRange = (
    draft: ResponseQCSamplingStandardDTO,
    edit: (cells: ReturnType<typeof saveInputFrom>["ranges"][number]["cells"]) => ReturnType<typeof saveInputFrom>["ranges"][number]["cells"],
): WriteRequest => {
    const ranges = saveInputFrom(draft).ranges.map((range, index) => (index === 0 ? { ...range, cells: edit(range.cells) } : range));
    return saveRequest(draft, { ranges });
};
// The cells of a range come in level order (S1 to III), so the cell of Level II has this index.
const LEVEL_II = ALL_LEVELS.indexOf("II");
const saveWithFirstCell = (draft: ResponseQCSamplingStandardDTO, values: { sample_size: number; ac: number }): WriteRequest =>
    saveRequest(draft, { ranges: withCell(saveInputFrom(draft).ranges, draft.ranges[0]!.lot_min, "II", values) });

const REFUSALS: RefusalCase[] = [
    { clause: "n 0 (AC9)", request: (draft) => saveWithFirstCell(draft, { sample_size: 0, ac: 0 }) },
    { clause: "Ac -1 (AC9)", request: (draft) => saveWithFirstCell(draft, { sample_size: 2, ac: -1 }) },
    { clause: "n 3 with Ac 3 (AC36)", request: (draft) => saveWithFirstCell(draft, { sample_size: 3, ac: 3 }), path: ["ranges", 0, "cells", LEVEL_II, "ac"] },
    { clause: "full-inspection limit 1.000.001 (AC31)", request: (draft) => saveRequest(draft, { full_inspection_limit: 1_000_001 }), path: ["full_inspection_limit"] },
    { clause: "page 101 with take 100 (AC27)", request: () => ({ method: "GET", path: `${BASE}?page=101&take=100` }), path: ["page"] },
    { clause: "take 501 (AC27)", request: () => ({ method: "GET", path: `${BASE}?take=501` }), path: ["take"] },
    { clause: "51 ranges (AB6)", request: (draft) => saveRequest(draft, { ranges: matrixOf(contiguousBounds(51)) }), path: ["ranges"] },
    {
        clause: "eight cells in one range (AB9)",
        request: (draft) => saveWithFirstRange(draft, (cells) => [...cells, { level: "II", sample_size: 2, ac: 0 }]),
        path: ["ranges", 0, "cells"],
    },
    {
        clause: "one level twice in one range (AB9)",
        request: (draft) => saveWithFirstRange(draft, (cells) => cells.map((cell, index) => (index === 6 ? { ...cell, level: cells[0]!.level } : cell))),
        path: ["ranges", 0, "cells", 6, "level"],
    },
    { clause: "a long document code, 51 characters (AB9)", request: (draft) => saveRequest(draft, { document_code: "D".repeat(51) }), path: ["document_code"] },
    { clause: "a long revision, 21 characters (AB9)", request: (draft) => saveRequest(draft, { revision: "R".repeat(21) }), path: ["revision"] },
    { clause: "a long basis, 201 characters (AB9)", request: (draft) => saveRequest(draft, { basis: "B".repeat(201) }), path: ["basis"] },
    { clause: "a long note, 1.001 characters (AB9)", request: (draft) => saveRequest(draft, { notes: "N".repeat(1_001) }), path: ["notes"] },
    // BR3, AC28: the AQL value is one of the six; 3,0 is refused on the save, the create, and the ISO matrix read.
    { clause: "PUT save with AQL 3,0 (AC28)", request: (draft) => ({ ...saveRequest(draft), body: { ...saveInputFrom(draft), aql: 3 } }), path: ["aql"] },
    { clause: "POST create with AQL 3,0 (AC28)", request: () => ({ method: "POST", path: BASE, body: { ...createInputFor(), aql: 3 } }), path: ["aql"] },
    { clause: "GET iso-matrix with AQL 3,0 (AC28)", request: () => ({ method: "GET", path: isoMatrixPath("3") }), path: ["aql"] },
    {
        clause: "one lot_min twice through PUT, with a details path under ranges",
        request: (draft) => saveRequest(draft, { ranges: matrixOf([[2, 8], [2, null]]) }),
        path: ["ranges", 1, "lot_min"],
    },
    {
        clause: "a lot_max below its lot_min through PUT, with the path of that lot_max",
        request: (draft) => saveRequest(draft, { ranges: matrixOf([[2, 8], [20, 10], [21, null]]) }),
        path: ["ranges", 1, "lot_max"],
    },
];

describe("T13.4 422 VALIDATION_ERROR through the route; nothing stored", () => {
    for (const row of REFUSALS) {
        test(`T13.4 ${row.clause} answers 422 VALIDATION_ERROR; the draft, its matrix, its version, and the events are unchanged`, async () => {
            const draft = await seedDraft();
            const before = await state();

            const res = await send(row.request(draft), tokens.manager);

            expect(res.status).toBe(422);
            const body = await errorOf(res);
            expect(body.code).toBe("VALIDATION_ERROR");
            if (row.path) expect(body.details?.map((issue) => issue.path)).toContainEqual(row.path);
            expect(await state()).toBe(before);
        });
    }

    test("T13.4 control: a PUT whose last range has lot_max null answers 200 and stores the open range", async () => {
        const draft = await seedDraft();

        // Plan 2026-12-09 BR4: a save holds the 15 ISO ranges; the last one is open.
        const res = await send(saveRequest(draft, { ranges: matrixOf(ISO_BOUNDS) }), tokens.manager);

        expect(res.status).toBe(200);
        expect((await detailOf(res)).ranges.map((range) => range.lot_max)).toEqual(ISO_BOUNDS.map(([, lotMax]) => lotMax));
        expect((await storedRangesOf(draft.slug)).at(-1)).toEqual({ lot_min: 500_001, lot_max: null });
        expect(await storedRangesOf(draft.slug)).toEqual(ISO_BOUNDS.map(([lotMin, lotMax]) => ({ lot_min: lotMin, lot_max: lotMax })));
    });
});

// ─── T13.5 413 (AB9) ─────────────────────────────────────────────────────────

describe("T13.5 413 PAYLOAD_TOO_LARGE before the validation (AB9, S06)", () => {
    const padding = "x".repeat(OVER_LIMIT);
    const invalidPadded = { idempotency_key: "not-a-uuid", padding };
    const OVERSIZED: Array<Pick<RouteCase, "endpoint" | "needs" | "request">> = [
        // Each body also fails its schema: a strict object refuses `padding`, and a note above 1.000 characters is refused.
        { endpoint: "POST create", needs: "none", request: () => ({ method: "POST", path: BASE, body: invalidPadded }) },
        { endpoint: "PUT save", needs: "draft", request: (target) => saveRequest(withTarget(target), { notes: padding }) },
        { endpoint: "POST publish", needs: "draft", request: (target) => publishRequest(withTarget(target), invalidPadded) },
        { endpoint: "POST set-default", needs: "published", request: (target) => transitionRequest("set-default", withTarget(target), invalidPadded) },
        { endpoint: "POST archive", needs: "published", request: (target) => transitionRequest("archive", withTarget(target), invalidPadded) },
        { endpoint: "POST restore", needs: "archived", request: (target) => transitionRequest("restore", withTarget(target), invalidPadded) },
        {
            endpoint: "POST set-special-default",
            needs: "published",
            request: (target) => transitionRequest("set-special-default", withTarget(target), invalidPadded),
        },
    ];

    for (const row of OVERSIZED) {
        test(`T13.5 ${row.endpoint} with a body above 64 KiB that also fails validation answers 413, not 422; nothing stored`, async () => {
            const target = await seedTarget(row.needs);
            const before = await state();

            const res = await send(row.request(target), tokens.manager);

            expect(res.status).toBe(413);
            expect((await errorOf(res)).code).toBe("PAYLOAD_TOO_LARGE");
            expect(await state()).toBe(before);
        });
    }
});

// ─── T13.6 404 ───────────────────────────────────────────────────────────────

describe("T13.6 404 on an unknown slug", () => {
    const UNKNOWN = { slug: `qcs-unknown-${crypto.randomUUID()}` };
    const unknownOf = (draft: ResponseQCSamplingStandardDTO): ResponseQCSamplingStandardDTO => ({ ...draft, ...UNKNOWN });
    const UNKNOWN_SLUG: Array<{ endpoint: string; request: (draft: ResponseQCSamplingStandardDTO) => WriteRequest }> = [
        { endpoint: "GET detail", request: () => ({ method: "GET", path: `${BASE}/${UNKNOWN.slug}` }) },
        { endpoint: "PUT save", request: (draft) => saveRequest(unknownOf(draft)) },
        { endpoint: "POST publish", request: (draft) => publishRequest(unknownOf(draft)) },
        { endpoint: "DELETE", request: (draft) => deleteRequest(unknownOf(draft)) },
        { endpoint: "POST set-default", request: (draft) => transitionRequest("set-default", unknownOf(draft)) },
        { endpoint: "POST archive", request: (draft) => transitionRequest("archive", unknownOf(draft)) },
        { endpoint: "POST restore", request: (draft) => transitionRequest("restore", unknownOf(draft)) },
        { endpoint: "POST set-special-default", request: (draft) => transitionRequest("set-special-default", unknownOf(draft)) },
    ];

    for (const row of UNKNOWN_SLUG) {
        test(`T13.6 ${row.endpoint} of an unknown slug answers 404 SAMPLING_STANDARD_NOT_FOUND; nothing stored`, async () => {
            const draft = await seedDraft();
            const before = await state();

            const res = await send(row.request(draft), tokens.manager);

            expect(res.status).toBe(404);
            expect((await errorOf(res)).code).toBe("SAMPLING_STANDARD_NOT_FOUND");
            expect(await state()).toBe(before);
        });
    }

    test("T13.6 a path without a route under the base answers the generic NOT_FOUND", async () => {
        const draft = await seedDraft();

        const res = await read(`${BASE}/${draft.slug}/history`, tokens.manager);

        expect(res.status).toBe(404);
        expect((await errorOf(res)).code).toBe("NOT_FOUND");
    });
});

// ─── T13.7 create status ─────────────────────────────────────────────────────

describe("T13.7 create answers 201, its replay 200 (AC29)", () => {
    test("T13.7 the first send of a create answers 201 with replayed false", async () => {
        const res = await send(createRequest(), tokens.manager);

        expect(res.status).toBe(201);
        const draft = await detailOf(res);
        expect(draft.status).toBe("DRAFT");
        expect(draft.replayed).toBe(false);
    });

    test("T13.7 the replay of a create answers 200 with replayed true and the first draft; one draft exists", async () => {
        const request = createRequest();
        const first = await detailOf(await send(request, tokens.manager));

        const res = await send(request, tokens.manager);

        expect(res.status).toBe(200);
        const replay = await detailOf(res);
        expect(replay.replayed).toBe(true);
        expect(replay.slug).toBe(first.slug);
        const drafts = await observer.query<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standards" WHERE "status" = 'DRAFT'`);
        expect(drafts.rows[0]!.total).toBe(1);
    });
});

// ─── T13.8 activity log (S02) ────────────────────────────────────────────────

type ActivityCase = {
    write: string;
    activity: "CREATE" | "UPDATE" | "DELETE";
    status: 200 | 201;
    accepted: () => Promise<WriteRequest>;
    /** A request that the service refuses with 409 `code`, after its own setup. */
    refused: () => Promise<{ request: WriteRequest; code: string }>;
};

const ACTIVITY_CASES: ActivityCase[] = [
    {
        write: "create",
        activity: "CREATE",
        status: 201,
        accepted: async () => createRequest(),
        refused: async () => {
            await seedDraft();
            return { request: createRequest(), code: "SAMPLING_STANDARD_DRAFT_EXISTS" };
        },
    },
    {
        write: "save",
        activity: "UPDATE",
        status: 200,
        accepted: async () => saveRequest(await seedDraft()),
        refused: async () => {
            const draft = await seedDraft();
            return { request: saveRequest(draft, { expected_version: draft.version + 1 }), code: "STALE_VERSION" };
        },
    },
    {
        write: "publish",
        activity: "UPDATE",
        status: 200,
        accepted: async () => publishRequest(await seedDraft()),
        refused: async () => {
            const draft = await seedDraft();
            return { request: publishRequest(draft, { expected_version: draft.version + 1 }), code: "STALE_VERSION" };
        },
    },
    {
        write: "delete",
        activity: "DELETE",
        status: 200,
        accepted: async () => deleteRequest(await seedDraft()),
        refused: async () => {
            const draft = await seedDraft();
            return { request: deleteRequest(draft, { expected_version: String(draft.version + 1) }), code: "STALE_VERSION" };
        },
    },
    // Plan 2026-12-09 T10: the three transitions of BR9 and BR10 are the fifth to seventh writes.
    ...([
        { action: "set-default", seed: seedPublished },
        { action: "archive", seed: seedPublished },
        { action: "restore", seed: seedArchived },
        { action: "set-special-default", seed: seedPublished },
    ] as const).map(({ action, seed }): ActivityCase => ({
        write: action,
        activity: "UPDATE",
        status: 200,
        accepted: async () => transitionRequest(action, await seed()),
        refused: async () => {
            const version = await seed();
            return { request: transitionRequest(action, version, { expected_version: version.version + 1 }), code: "STALE_VERSION" };
        },
    })),
];

describe("T13.8 activity log: one row per accepted write; none for a refused write or a replay", () => {
    for (const row of ACTIVITY_CASES) {
        test(`T13.8 an accepted ${row.write} adds one ${row.activity} activity log row that names the slug`, async () => {
            const request = await row.accepted();
            const before = await activityRows();

            const res = await send(request, tokens.manager);

            expect(res.status).toBe(row.status);
            const { slug } = await detailOf(res);
            const added = (await activityRows()).slice(before.length);
            expect(added).toHaveLength(1);
            expect(added[0]).toMatchObject({ email: MANAGER_EMAIL, activity: row.activity });
            expect(added[0]!.description).toContain(slug);
        });

        test(`T13.8 the replay of a ${row.write} adds no activity log row`, async () => {
            const request = await row.accepted();
            expect((await send(request, tokens.manager)).status).toBe(row.status);
            const before = await activityRows();

            const res = await send(request, tokens.manager);

            expect(res.status).toBe(200);
            expect((await detailOf(res)).replayed).toBe(true);
            expect(await activityRows()).toEqual(before);
        });

        test(`T13.8 a refused ${row.write} (409) adds no activity log row`, async () => {
            const { request, code } = await row.refused();
            const before = await activityRows();

            const res = await send(request, tokens.manager);

            expect(res.status).toBe(409);
            expect((await errorOf(res)).code).toBe(code);
            expect(await activityRows()).toEqual(before);
        });
    }
});

// ─── T13.9 request log (S03) ─────────────────────────────────────────────────

const http = spyOn(logger, "http");
const warn = spyOn(logger, "warn");

/** Every metadata object of the request logger for `path`, at either level, in call order. */
const requestLogsFor = (path: string): Array<Record<string, unknown>> =>
    ([...http.mock.calls, ...warn.mock.calls] as unknown[][])
        .map((call) => call[1] as Record<string, unknown> | undefined)
        .filter((meta): meta is Record<string, unknown> => meta?.["path"] === path);

/** Sends `request` as a small JSON body with an explicit Content-Length, so the raw-body re-read path is reachable too. */
const sendWithLength = async (request: WriteRequest, bearer: string): Promise<Response> => {
    const text = JSON.stringify(request.body);
    return app.request(request.path, {
        method: request.method,
        headers: { ...auth(bearer), "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(text)) },
        body: text,
    });
};

// "Catatan" is free text that the key filter of the logger does not mask (api.md → Request bounds).
const NOTE_MARK = "Catatan-T13.9-route-log";
type LogCase = { write: string; status: 200 | 201; accepted: () => Promise<WriteRequest>; refused: () => Promise<WriteRequest> };
const LOG_CASES: LogCase[] = [
    {
        write: "POST create",
        status: 201,
        accepted: async () => createRequest(),
        refused: async () => ({ method: "POST", path: BASE, body: { idempotency_key: "not-a-uuid", notes: NOTE_MARK } }),
    },
    {
        write: "PUT save",
        status: 200,
        accepted: async () => saveRequest(await seedDraft(), { notes: NOTE_MARK }),
        refused: async () => saveRequest(await seedDraft(), { notes: NOTE_MARK, full_inspection_limit: -1 }),
    },
    {
        write: "POST publish",
        status: 200,
        accepted: async () => publishRequest(await seedDraft()),
        refused: async () => publishRequest(await seedDraft(), { expected_version: 0, notes: NOTE_MARK }),
    },
];

describe("T13.9 the request log keeps no body of a sampling standard request (S03)", () => {
    beforeEach(() => {
        http.mockClear();
        warn.mockClear();
    });

    afterAll(() => {
        http.mockRestore();
        warn.mockRestore();
    });

    for (const row of LOG_CASES) {
        test(`T13.9 an accepted ${row.write}: one log entry for the path, with the answer status and no body`, async () => {
            const request = await row.accepted();
            const path = request.path.split("?")[0]!;
            http.mockClear();
            warn.mockClear();

            const res = await sendWithLength(request, tokens.manager);

            expect(res.status).toBe(row.status);
            const entries = requestLogsFor(path);
            expect(entries).toHaveLength(1);
            expect(entries[0]!["status"]).toBe(res.status);
            expect(entries[0]).not.toHaveProperty("body");
            expect(JSON.stringify([http.mock.calls, warn.mock.calls])).not.toContain(NOTE_MARK);
        });

        test(`T13.9 a refused ${row.write} (readable JSON, 422 VALIDATION_ERROR): one log entry for the path, with the answer status and no body`, async () => {
            const request = await row.refused();
            const path = request.path.split("?")[0]!;
            http.mockClear();
            warn.mockClear();

            const res = await sendWithLength(request, tokens.manager);

            expect(res.status).toBe(422);
            expect((await errorOf(res)).code).toBe("VALIDATION_ERROR");
            const entries = requestLogsFor(path);
            expect(entries).toHaveLength(1);
            expect(entries[0]!["status"]).toBe(422);
            expect(entries[0]).not.toHaveProperty("body");
            expect(JSON.stringify([http.mock.calls, warn.mock.calls])).not.toContain(NOTE_MARK);
        });
    }
});

// ─── T13.10 response schemas ─────────────────────────────────────────────────

describe("T13.10 every success answer parses with its shared response schema", () => {
    const parsesAs = async (res: Response, schema: ZodType) => {
        const result = schema.safeParse(await dataOf(res));
        expect(result.error).toBeUndefined();
    };

    test("T13.10 GET list parses with ResponseQCSamplingStandardListSchema", async () => {
        await seedDraft();

        const res = await read(BASE, tokens.reader);

        expect(res.status).toBe(200);
        await parsesAs(res, ResponseQCSamplingStandardListSchema);
    });

    test("T13.10 GET detail parses with ResponseQCSamplingStandardSchema", async () => {
        const draft = await seedDraft();

        const res = await read(`${BASE}/${draft.slug}`, tokens.reader);

        expect(res.status).toBe(200);
        await parsesAs(res, ResponseQCSamplingStandardSchema);
    });

    test("T13.10 POST create parses with ResponseQCSamplingStandardSchema", async () => {
        const res = await send(createRequest(), tokens.manager);

        expect(res.status).toBe(201);
        await parsesAs(res, ResponseQCSamplingStandardSchema);
    });

    test("T13.10 PUT save parses with ResponseQCSamplingStandardSchema", async () => {
        const res = await send(saveRequest(await seedDraft()), tokens.manager);

        expect(res.status).toBe(200);
        await parsesAs(res, ResponseQCSamplingStandardSchema);
    });

    test("T13.10 POST publish parses with ResponseQCSamplingStandardSchema", async () => {
        const res = await send(publishRequest(await seedDraft()), tokens.manager);

        expect(res.status).toBe(200);
        await parsesAs(res, ResponseQCSamplingStandardSchema);
    });

    test("T13.10 DELETE parses with ResponseQCSamplingStandardSchema", async () => {
        const res = await send(deleteRequest(await seedDraft()), tokens.manager);

        expect(res.status).toBe(200);
        await parsesAs(res, ResponseQCSamplingStandardSchema);
    });

    test("T10 GET iso-matrix parses with ResponseQCSamplingIsoMatrixSchema", async () => {
        const res = await read(isoMatrixPath("4"), tokens.manager);

        expect(res.status).toBe(200);
        await parsesAs(res, ResponseQCSamplingIsoMatrixSchema);
    });

    for (const { action, seed } of [
        { action: "set-default", seed: seedPublished },
        { action: "archive", seed: seedPublished },
        { action: "restore", seed: seedArchived },
        { action: "set-special-default", seed: seedPublished },
    ] as const) {
        test(`T10 POST ${action} parses with ResponseQCSamplingStandardSchema`, async () => {
            const res = await send(transitionRequest(action, await seed()), tokens.manager);

            expect(res.status).toBe(200);
            await parsesAs(res, ResponseQCSamplingStandardSchema);
        });
    }

    test("T13.10 control: the detail of a draft with four empty text fields returns each key with the value \"\"", async () => {
        const draft = await seedDraft({ document_code: "", revision: "", basis: "", notes: "" });

        const res = await read(`${BASE}/${draft.slug}`, tokens.reader);

        expect(res.status).toBe(200);
        const data = (await dataOf(res)) as Record<string, unknown>;
        expect({ document_code: data["document_code"], revision: data["revision"], basis: data["basis"], notes: data["notes"] })
            .toEqual({ document_code: "", revision: "", basis: "", notes: "" });
    });

    test("T13.10 control: the list row of a draft with four empty text fields returns each key with the value \"\"", async () => {
        await seedDraft({ document_code: "", revision: "", basis: "", notes: "" });

        const res = await read(BASE, tokens.reader);

        expect(res.status).toBe(200);
        const item = ((await dataOf(res)) as { items: Array<Record<string, unknown>> }).items[0]!;
        expect({ document_code: item["document_code"], revision: item["revision"], basis: item["basis"], notes: item["notes"] })
            .toEqual({ document_code: "", revision: "", basis: "", notes: "" });
    });
});

// ─── T13.11 largest page (AC27) ──────────────────────────────────────────────

describe("T13.11 largest page through the route (AC27, ADR 0026)", () => {
    test("T13.11 GET without a filter and take=500 on the T11.20 fixture answers 200, take 500, and exactly 500 items", async () => {
        await commitLargestPageFixture(observer);

        const res = await read(`${BASE}?take=500`, tokens.reader);

        expect(res.status).toBe(200);
        const list = ResponseQCSamplingStandardListSchema.parse(await dataOf(res));
        expect(list.take).toBe(500);
        expect(list.items).toHaveLength(500);
    }, 60_000);
});

// ─── T47 black-box clauses through the route (QA Q13) ────────────────────────
// docs/qa/2026-12-06-qc-sampling-standard.md: BB2, BB3, BB4, BB7, BB8 had only service evidence. Each case below sends
// the HTTP request through `app` and reads the result back through GET or the state snapshot of the five tables.

const settingsOf = (version: ResponseQCSamplingStandardDTO) => ({
    document_code: version.document_code, revision: version.revision, basis: version.basis, aql: version.aql,
    default_level: version.default_level, full_inspection_limit: version.full_inspection_limit, notes: version.notes,
});
const SOURCE_HEADER = {
    document_code: "IK.QC.01.01", revision: "07", basis: "Dasar versi sumber", aql: "2.500",
    default_level: "III", full_inspection_limit: 3, notes: "Catatan versi sumber",
} as const;
const draftTotal = async (): Promise<number> =>
    (await observer.query<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM "qc_sampling_standards" WHERE "status" = 'DRAFT'`)).rows[0]!.total;

describe("T53.2 DELETE query with an unknown key (QA Q17)", () => {
    test("T53.2 DELETE with an unknown query key answers 422 VALIDATION_ERROR; the draft stays", async () => {
        const draft = await seedDraft();
        const before = await state();

        const res = await send(deleteRequest(draft, { force: "true" }), tokens.manager);

        expect(res.status).toBe(422);
        expect((await errorOf(res)).code).toBe("VALIDATION_ERROR");
        expect(await state()).toBe(before);
    });
});

describe("T47.1 BB2 (AC2): PUT and DELETE of a published version", () => {
    test("T47.1 BB2 PUT save and DELETE of a published version answer 409 SAMPLING_STANDARD_PUBLISHED; GET returns the same version and matrix", async () => {
        const published = await commitTemplateVersion(observer, 1);
        const version = await service.detail(published.slug);
        const before = await state();

        const saved = await send(saveRequest(version, { notes: "Ubah versi terbit", ranges: matrixOf([[2, 8], [9, null]]) }), tokens.manager);
        const removed = await send(deleteRequest(version), tokens.manager);

        expect(saved.status).toBe(409);
        expect((await errorOf(saved)).code).toBe("SAMPLING_STANDARD_PUBLISHED");
        expect(removed.status).toBe(409);
        expect((await errorOf(removed)).code).toBe("SAMPLING_STANDARD_PUBLISHED");
        expect(await state()).toBe(before);
        const res = await read(`${BASE}/${published.slug}`, tokens.reader);
        expect(res.status).toBe(200);
        expect(await detailOf(res)).toEqual(version);
    });
});

// Plan 2026-12-09 T9 (BR1, BR4, AC1): create no longer copies a version. The draft holds the request, empty document
// fields, the ISO matrix of its AQL value, and today in Asia/Jakarta, whatever versions exist.
describe("T47.2 BB3 (AC3): POST create builds from its request and takes today in Asia/Jakarta", () => {
    /** The settings of a create from createInputFor: AQL 4,0, Level II, the template limit, empty document fields (AC6). */
    const REQUEST_SETTINGS = { document_code: "", revision: "", basis: "", aql: 4, default_level: "II", full_inspection_limit: 0, notes: "" } as const;

    test("T47.2 BB3 with an active version that has a corrected cell, the draft holds the 105 ISO cells of AQL 4,0 and the request settings, not a copy; effective_from is today in Asia/Jakarta", async () => {
        const ranges = withCell(templateRanges(), 281, "III", { sample_size: 60, ac: 6 });
        const active = await commitTemplateVersion(observer, 1, { ...SOURCE_HEADER, effective_from: "2026-07-13", ranges });
        const source = await service.detail(active.slug);

        const todayBefore = jakartaToday();
        const res = await send(createRequest(), tokens.manager);
        const todayAfter = jakartaToday();

        expect(res.status).toBe(201);
        const draft = await detailOf(res);
        expect(draft.status).toBe("DRAFT");
        expect(draft.ranges.flatMap((range) => range.cells)).toHaveLength(105);
        expect(draft.ranges.flatMap((range) => range.cells).every((cell) => cell.is_corrected === false)).toBe(true);
        expect(draft.ranges).not.toEqual(source.ranges);
        expect(settingsOf(draft)).toEqual(REQUEST_SETTINGS);
        expect([todayBefore, todayAfter]).toContain(draft.effective_from);
    });

    test("T47.2 BB3 with only future published versions the draft copies none of them; effective_from is today in Asia/Jakarta", async () => {
        await commitTemplateVersion(observer, 1, { effective_from: "2099-03-01", document_code: "V-1" });
        const latestRanges = withCell(templateRanges(), 16, "III", { sample_size: 20, ac: 1 });
        await commitTemplateVersion(observer, 2, { ...SOURCE_HEADER, document_code: "V-2", effective_from: "2099-02-01", ranges: latestRanges });

        const todayBefore = jakartaToday();
        const res = await send(createRequest(), tokens.manager);
        const todayAfter = jakartaToday();

        expect(res.status).toBe(201);
        const draft = await detailOf(res);
        expect(settingsOf(draft)).toEqual(REQUEST_SETTINGS);
        expect(draft.ranges.map((range) => [range.lot_min, range.lot_max])).toEqual(ISO_BOUNDS.map(([lotMin, lotMax]) => [lotMin, lotMax]));
        expect([todayBefore, todayAfter]).toContain(draft.effective_from);
    });
});

describe("T47.3 BB4 (AC4): a second POST create while a draft exists", () => {
    test("T47.3 BB4 answers 409 SAMPLING_STANDARD_DRAFT_EXISTS; exactly one draft remains and nothing is stored", async () => {
        const draft = await seedDraft();
        const before = await state();

        const res = await send(createRequest(), tokens.manager);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("SAMPLING_STANDARD_DRAFT_EXISTS");
        expect(await draftTotal()).toBe(1);
        expect(await state()).toBe(before);
        const list = ResponseQCSamplingStandardListSchema.parse(await dataOf(await read(`${BASE}?status=DRAFT`, tokens.reader)));
        expect(list.items.map((item) => item.slug)).toEqual([draft.slug]);
    });
});

type IncompleteBody = { code: string; details?: Array<{ path: Array<string | number>; message: string }> };
const LAST_TEMPLATE_RANGE = templateRanges().length - 1;

describe("T47.4 and T47.5 POST publish of an incomplete stored draft (BR5)", () => {
    const rows: Array<{ id: string; name: string; ranges: VersionInput["ranges"]; path: Array<string | number>; cause: string }> = [
        {
            id: "T47.4 BB7 (AC7)",
            name: "a gap after the first range (2–8, 10–15)",
            ranges: matrixOf([[2, 8], [10, 15], [16, null]]),
            path: ["ranges", 1, "lot_min"],
            cause: "lot 9 tidak masuk",
        },
        {
            id: "T47.5 BB8 (AC8)",
            name: "a last range with an upper bound (500.001–900.000)",
            ranges: templateRanges().map((range, index) => (index === LAST_TEMPLATE_RANGE ? { ...range, lot_max: 900_000 } : range)),
            path: ["ranges", LAST_TEMPLATE_RANGE, "lot_max"],
            cause: "500.001–900.000",
        },
    ];

    for (const row of rows) {
        test(`${row.id} ${row.name} answers 422 SAMPLING_STANDARD_INCOMPLETE with the cause; the draft stays a draft and nothing is stored`, async () => {
            const draft = await seedDraft({ ranges: row.ranges });
            const before = await state();

            const res = await send(publishRequest(draft), tokens.manager);

            expect(res.status).toBe(422);
            const body = (await res.json()) as IncompleteBody;
            expect(body.code).toBe("SAMPLING_STANDARD_INCOMPLETE");
            expect(body.details).toEqual([{ path: row.path, message: expect.stringContaining(row.cause) }]);
            expect(await state()).toBe(before);
            const stored = await detailOf(await read(`${BASE}/${draft.slug}`, tokens.reader));
            expect({ status: stored.status, version: stored.version, version_number: stored.version_number })
                .toEqual({ status: "DRAFT", version: draft.version, version_number: null });
        });
    }
});

// ─── T10 ISO matrix (BR4, BR6, AC1, AC2) ─────────────────────────────────────

describe("T10 GET iso-matrix returns the ISO cells of one AQL value (BR4, BR6)", () => {
    const cellOf = (matrix: ResponseQCSamplingIsoMatrixDTO, lotMin: number, level: string) =>
        matrix.ranges.find((range) => range.lot_min === lotMin)?.cells.find((cell) => cell.level === level);
    const matrixAt = async (aql: string): Promise<ResponseQCSamplingIsoMatrixDTO> => {
        const res = await read(isoMatrixPath(aql), tokens.only.write);
        expect(res.status).toBe(200);
        return ResponseQCSamplingIsoMatrixSchema.parse(await dataOf(res));
    };

    test("T10 AC2 AQL 1,0: the 15 ISO ranges; 501–1.200 × II is 80 / 2 / 3 and 91–150 × II is 13 / 0 / 1; nothing stored", async () => {
        const before = await state();

        const matrix = await matrixAt("1");

        expect(matrix.aql).toBe(1);
        expect(matrix.ranges.map((range) => [range.lot_min, range.lot_max])).toEqual(ISO_BOUNDS.map(([lotMin, lotMax]) => [lotMin, lotMax]));
        expect(cellOf(matrix, 501, "II")).toEqual({ level: "II", sample_size: 80, ac: 2, re: 3 });
        expect(cellOf(matrix, 91, "II")).toEqual({ level: "II", sample_size: 13, ac: 0, re: 1 });
        expect(await state()).toBe(before);
    });

    test("T10 AC1 AQL 4,0: 3.201–10.000 × III is 315 / 21 / 22, and the 105 cells equal the template", async () => {
        const matrix = await matrixAt("4");

        expect(cellOf(matrix, 3_201, "III")).toEqual({ level: "III", sample_size: 315, ac: 21, re: 22 });
        const withoutRe = matrix.ranges.map((range) => ({
            lot_min: range.lot_min,
            lot_max: range.lot_max,
            cells: range.cells.map(({ level, sample_size, ac }) => ({ level, sample_size, ac })),
        }));
        expect(withoutRe).toEqual(templateRanges());
    });
});

// ─── T10 list: status, order, and search (AC26, N5) ──────────────────────────

describe("T10 the list: status filter, fixed order, and search (AC26, N5)", () => {
    const archiveThroughService = async (slug: string): Promise<void> => {
        const version = await service.detail(slug);
        await service.archive(slug, { expected_version: version.version, idempotency_key: newKey() }, SETUP_ACTOR);
    };
    /** One draft, the default (version 1), one published version (2), and one archived version (3) (AC26). */
    const seedFourStatuses = async () => {
        const defaultVersion = await commitTemplateVersion(observer, 1);
        const published = await commitTemplateVersion(observer, 2);
        const archived = await commitTemplateVersion(observer, 3);
        await archiveThroughService(archived.slug);
        const draft = await seedDraft();
        return { draft: draft.slug, defaultVersion: defaultVersion.slug, published: published.slug, archived: archived.slug };
    };
    const listAt = async (query: string) => {
        const res = await read(`${BASE}?${query}`, tokens.reader);
        expect(res.status).toBe(200);
        return ResponseQCSamplingStandardListSchema.parse(await dataOf(res));
    };

    test("T10 AC26 the list orders the draft, the default, the published version, and the archived version, each with its status and default mark", async () => {
        const slugs = await seedFourStatuses();

        const list = await listAt("take=25");

        expect(list.items.map((item) => [item.slug, item.status, item.is_default])).toEqual([
            [slugs.draft, "DRAFT", false],
            [slugs.defaultVersion, "PUBLISHED", true],
            [slugs.published, "PUBLISHED", false],
            [slugs.archived, "ARCHIVED", false],
        ]);
        expect(list.total).toBe(4);
    });

    test("T10 status=ARCHIVED returns the archived version alone", async () => {
        const slugs = await seedFourStatuses();

        const list = await listAt("status=ARCHIVED");

        expect(list.items.map((item) => [item.slug, item.status])).toEqual([[slugs.archived, "ARCHIVED"]]);
        expect(list.total).toBe(1);
    });

    // MAX_LIST_WINDOW holds 10.000 rows. The order rule, not the row count, keeps a version reachable inside it: the
    // exact name leads page 1 although the fixed order puts every other match before it. 31 other matches prove it.
    test("T10 N5 search: the exact name, case and outer spaces ignored, comes first ahead of 31 other matches; then the fixed order", async () => {
        await commitPublishedSeries(observer, 30);
        // Archived, so the fixed order puts it after the draft and the 30 published matches.
        const exact = await commitTemplateVersion(observer, 31, { name: "QCS-Series" });
        await archiveThroughService(exact.slug);
        // A version whose name does not hold the term stays out of the result and its total.
        await commitTemplateVersion(observer, 32, { name: "Versi lain" });
        const draft = await seedDraft({ name: "Draft qcs-series baru" });
        const search = `search=${encodeURIComponent("  qcs-series ")}`;

        const first = await listAt(`${search}&take=1`);
        const second = await listAt(`${search}&take=1&page=2`);

        expect(first.items.map((item) => item.slug)).toEqual([exact.slug]);
        expect(first.total).toBe(32);
        expect(second.items.map((item) => item.slug)).toEqual([draft.slug]);
    });

    test("T10 N5 search matches a part of the name with case ignored and treats % as a character", async () => {
        await commitTemplateVersion(observer, 1, { name: "Kritis AQL 1,0" });
        await commitTemplateVersion(observer, 2, { name: "Umum AQL 4,0" });

        const part = await listAt(`search=${encodeURIComponent("kritis")}`);
        const percent = await listAt(`search=${encodeURIComponent("%")}`);

        expect(part.items.map((item) => item.name)).toEqual(["Kritis AQL 1,0"]);
        expect(percent.items).toEqual([]);
        expect(percent.total).toBe(0);
    });
});

// ─── T10 old request shapes (BR20, AC33) ─────────────────────────────────────

describe("T10 the old request shapes of create and save through the route (BR20, AC33)", () => {
    const CREATE = "QC_SAMPLING_STANDARD_CREATE";
    const SAVE = "QC_SAMPLING_STANDARD_SAVE";
    /** One event of the route actor (TEST_STAFF_ID) stored before plan 2026-12-09: result_version 1. */
    const oldEvent = (operation: typeof CREATE | typeof SAVE, key: string, standard: { id: string; slug: string }) =>
        observer.query(eventInsert({
            event_type: operation === CREATE ? "CREATED" : "UPDATED",
            standard,
            idempotency_scope: qcScope(operation, TEST_STAFF_ID),
            idempotency_key: key,
            ...(operation === SAVE && { before_state: { status: "DRAFT" } }),
            after_state: { status: "DRAFT" },
            result_version: 1,
        }));
    const oldCreate = (key: string): WriteRequest => ({ method: "POST", path: BASE, body: { idempotency_key: key } });
    const oldSave = (draft: ResponseQCSamplingStandardDTO, key: string): WriteRequest => {
        const { name: _name, ...current } = saveInputFrom(draft, { idempotency_key: key });
        return { method: "PUT", path: `${BASE}/${draft.slug}`, body: { ...current, aql: 2.5, effective_from: "2026-12-09" } };
    };

    test("T10 AC33 an old create body (only the key) whose event is result_version 1 answers 409 IDEMPOTENCY_REPLAY_UNAVAILABLE; one draft stays; no activity row", async () => {
        const draft = await seedDraft();
        const key = newKey();
        await oldEvent(CREATE, key, { id: crypto.randomUUID(), slug: draft.slug });
        const before = await state();
        const logged = await activityRows();

        const res = await send(oldCreate(key), tokens.manager);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("IDEMPOTENCY_REPLAY_UNAVAILABLE");
        expect(await state()).toBe(before);
        expect(await draftTotal()).toBe(1);
        expect(await activityRows()).toEqual(logged);
    });

    test("T10 AC33 an old create body with a key that has no event answers 422 VALIDATION_ERROR and writes nothing", async () => {
        const before = await state();
        const logged = await activityRows();

        const res = await send(oldCreate(newKey()), tokens.manager);

        expect(res.status).toBe(422);
        expect((await errorOf(res)).code).toBe("VALIDATION_ERROR");
        expect(await state()).toBe(before);
        expect(await draftTotal()).toBe(0);
        expect(await activityRows()).toEqual(logged);
    });

    test("T10 BR20 an old save body answers 409 IDEMPOTENCY_REPLAY_UNAVAILABLE with a result_version 1 event, else 422; the draft is unchanged", async () => {
        const draft = await seedDraft();
        const replayKey = newKey();
        await oldEvent(SAVE, replayKey, { id: crypto.randomUUID(), slug: draft.slug });
        const before = await state();

        const replay = await send(oldSave(draft, replayKey), tokens.manager);
        const fresh = await send(oldSave(draft, newKey()), tokens.manager);

        expect(replay.status).toBe(409);
        expect((await errorOf(replay)).code).toBe("IDEMPOTENCY_REPLAY_UNAVAILABLE");
        expect(fresh.status).toBe(422);
        expect((await errorOf(fresh)).code).toBe("VALIDATION_ERROR");
        expect(await state()).toBe(before);
    });

    test("T10 BR20 an old body needs the key of its route: a reader gets 403 and nothing is read", async () => {
        const res = await send(oldCreate(newKey()), tokens.reader);

        expect(res.status).toBe(403);
        expect((await errorOf(res)).code).toBe("FORBIDDEN");
    });
});

// ─── Plan 2026-12-21 T11: POST /:slug/set-special-default (special-test BR6, AC11 to AC14) ─

describe("T11 the mark \"Default Uji Khusus\" through the route (special-test AC11 to AC14)", () => {
    const specialRequest = (version: ResponseQCSamplingStandardDTO, overrides: Record<string, unknown> = {}): WriteRequest =>
        transitionRequest("set-special-default", version, overrides);
    const markSpecialDirect = (slug: string) => observer.query(sql`UPDATE "qc_sampling_standards" SET "is_special_default" = true WHERE "slug" = ${slug}`);
    const specialEvents = async (): Promise<Array<{ standard_slug: string; actor_email: string }>> => {
        const { rows } = await observer.query<{ standard_slug: string; actor_email: string }>(sql`
            SELECT "standard_slug", "actor_email" FROM "qc_sampling_standard_events" WHERE "event_type" = 'SPECIAL_DEFAULT_SET' ORDER BY "id"`);
        return rows;
    };
    /** README AC11: "Umum AQL 4,0" is the visual default; "Uji Khusus AQL 1,0" holds the mark; "Kritis AQL 0,65" is PUBLISHED. */
    const seedCase = async () => {
        await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" });
        const ujiKhusus = await commitTemplateVersion(observer, 2, { name: "Uji Khusus AQL 1,0" });
        const kritis = await commitTemplateVersion(observer, 3, { name: "Kritis AQL 0,65" });
        await markSpecialDirect(ujiKhusus.slug);
        return { ujiKhusus: await service.detail(ujiKhusus.slug), kritis: await service.detail(kritis.slug) };
    };

    test("T11 AC11 a publisher marks Kritis AQL 0,65: 200, it holds the mark and Uji Khusus AQL 1,0 loses it; one SPECIAL_DEFAULT_SET event; one activity log row", async () => {
        const { ujiKhusus, kritis } = await seedCase();
        const activityBefore = await activityRows();

        const res = await send(specialRequest(kritis), tokens.only.publish);

        expect(res.status).toBe(200);
        expect(await detailOf(res)).toMatchObject({ slug: kritis.slug, is_special_default: true, version: kritis.version + 1, replayed: false });
        expect((await service.detail(kritis.slug)).special_default_slug).toBe(kritis.slug);
        expect((await service.detail(ujiKhusus.slug)).is_special_default).toBe(false);
        expect(await specialEvents()).toEqual([{ standard_slug: kritis.slug, actor_email: "qc-sampling-route-only-publish@test.local" }]);
        const added = (await activityRows()).slice(activityBefore.length);
        expect(added).toHaveLength(1);
        expect(added[0]).toMatchObject({ activity: "UPDATE" });
        expect(added[0]!.description).toContain(kritis.slug);
    });

    test("T11 AC12 a user without qc:sampling-standard:publish gets 403 FORBIDDEN; without a token 401; the mark stays on Uji Khusus AQL 1,0", async () => {
        const { ujiKhusus, kritis } = await seedCase();
        const before = await state();

        const forbidden = await send(specialRequest(kritis), tokens.allBut.publish);
        const anonymous = await send(specialRequest(kritis));

        expect(forbidden.status).toBe(403);
        expect((await errorOf(forbidden)).code).toBe("FORBIDDEN");
        expect(anonymous.status).toBe(401);
        expect((await errorOf(anonymous)).code).toBe("UNAUTHORIZED");
        expect(await state()).toBe(before);
        expect((await service.detail(kritis.slug)).special_default_slug).toBe(ujiKhusus.slug);
    });

    test("T11 an unknown slug answers 404 SAMPLING_STANDARD_NOT_FOUND; nothing stored", async () => {
        const { kritis } = await seedCase();
        const before = await state();

        const res = await send(specialRequest({ ...kritis, slug: `qcs-unknown-${crypto.randomUUID()}` }), tokens.manager);

        expect(res.status).toBe(404);
        expect((await errorOf(res)).code).toBe("SAMPLING_STANDARD_NOT_FOUND");
        expect(await state()).toBe(before);
    });

    for (const row of [
        { clause: "a missing expected_version", body: { expected_version: undefined }, path: ["expected_version"] },
        { clause: "an idempotency_key that is not a UUID", body: { idempotency_key: "not-a-uuid" }, path: ["idempotency_key"] },
        { clause: "an unknown field", body: { is_special_default: true }, path: null },
    ]) {
        test(`T11 ${row.clause} answers 422 VALIDATION_ERROR; nothing stored`, async () => {
            const { kritis } = await seedCase();
            const before = await state();

            const res = await send(specialRequest(kritis, row.body), tokens.manager);

            expect(res.status).toBe(422);
            const body = await errorOf(res);
            expect(body.code).toBe("VALIDATION_ERROR");
            if (row.path) expect(body.details?.map((issue) => issue.path)).toContainEqual(row.path);
            expect(await state()).toBe(before);
        });
    }

    test("T11 AC13 a publisher archives Uji Khusus AQL 1,0 while it holds the mark: 409 SAMPLING_STANDARD_IS_SPECIAL_DEFAULT; nothing stored", async () => {
        const { ujiKhusus } = await seedCase();
        const before = await state();

        const res = await send(transitionRequest("archive", ujiKhusus), tokens.manager);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("SAMPLING_STANDARD_IS_SPECIAL_DEFAULT");
        expect(await state()).toBe(before);
    });

    test("T11 BR6 a publisher archives the version with both marks: 409 SAMPLING_STANDARD_IS_DEFAULT first (review be r1 B4); nothing stored", async () => {
        const umum = await commitTemplateVersion(observer, 1, { name: "Umum AQL 4,0" });
        expect((await send(specialRequest(await service.detail(umum.slug)), tokens.manager)).status).toBe(200);
        const both = await service.detail(umum.slug);
        expect([both.is_default, both.is_special_default]).toEqual([true, true]);
        const before = await state();

        const res = await send(transitionRequest("archive", both), tokens.manager);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("SAMPLING_STANDARD_IS_DEFAULT");
        expect(await state()).toBe(before);
    });

    test("T11 AC14 a publisher marks a draft version: 409 SAMPLING_STANDARD_NOT_PUBLISHED; nothing stored", async () => {
        await seedCase();
        const draft = await seedDraft();
        const before = await state();

        const res = await send(specialRequest(draft), tokens.manager);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("SAMPLING_STANDARD_NOT_PUBLISHED");
        expect(await state()).toBe(before);
    });

    test("T11 a resend with the same key answers 200 with replayed true and the first result; one event", async () => {
        const { kritis } = await seedCase();
        const request = specialRequest(kritis);
        const first = await detailOf(await send(request, tokens.manager));

        const res = await send(request, tokens.manager);

        expect(res.status).toBe(200);
        expect(await detailOf(res)).toEqual({ ...first, replayed: true });
        expect(await specialEvents()).toHaveLength(1);
    });

    test("T11 the same key with another body answers 409 IDEMPOTENCY_CONFLICT; nothing stored", async () => {
        const { kritis } = await seedCase();
        const request = specialRequest(kritis);
        expect((await send(request, tokens.manager)).status).toBe(200);
        const before = await state();

        const res = await send({ ...request, body: { ...(request.body as object), expected_version: kritis.version + 7 } }, tokens.manager);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await state()).toBe(before);
    });

    test("T11 the same key from another actor runs as its own command: it meets the changed row (409 STALE_VERSION), not the first result", async () => {
        const { kritis } = await seedCase();
        const request = specialRequest(kritis);
        expect((await send(request, tokens.manager)).status).toBe(200);
        // Every other token of this file has the account TEST_STAFF_ID; the scope of a key is the account (S11).
        const otherActor = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "staff", perms: [P.samplingStandardPublish], is_system: false, email: "qc-sampling-route-other-actor@test.local" });

        const res = await send(request, otherActor);

        expect(res.status).toBe(409);
        expect((await errorOf(res)).code).toBe("STALE_VERSION");
        expect(await specialEvents()).toHaveLength(1);
    });

    test("T11 GET detail gives special_default_slug and GET list gives is_special_default on each row", async () => {
        const { ujiKhusus, kritis } = await seedCase();

        const detail = await detailOf(await read(`${BASE}/${kritis.slug}`, tokens.reader));
        const listRes = await read(BASE, tokens.reader);

        expect(detail).toMatchObject({ special_default_slug: ujiKhusus.slug, is_special_default: false });
        expect(listRes.status).toBe(200);
        const list = ResponseQCSamplingStandardListSchema.parse(await dataOf(listRes));
        expect(list.items.map((item) => [item.slug, item.is_special_default])).toContainEqual([ujiKhusus.slug, true]);
        expect(list.items.filter((item) => item.is_special_default)).toHaveLength(1);
        expect(list.items.every((item) => typeof item.is_special_default === "boolean")).toBe(true);
    });
});
