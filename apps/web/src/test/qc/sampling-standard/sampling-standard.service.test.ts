import { afterEach, describe, expect, it, vi } from "vitest";
import { QCInspectionLevel } from "@erp/shared";
import type { RequestQCSamplingStandardSaveDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/qc/sampling-standard/sampling-standard.service";
import { KEY_1 } from "../qc.fixtures";

vi.mock("@/lib/api", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/lib/api")>(),
    apiFetch: vi.fn(),
}));

const request = vi.mocked(apiFetch);
afterEach(() => { request.mockReset(); });

const base = "/qc/sampling-standard";
const slug = "standard/1";
const path = base + "/standard%2F1";
const guard = () => true;
const key = { idempotency_key: KEY_1 };
const version = { expected_version: 4, ...key };
const save: RequestQCSamplingStandardSaveDTO = {
    ...version, document_code: "QC-01", revision: "B", basis: "ISO", aql: 2.5, default_level: "III",
    full_inspection_limit: 10, effective_from: "2026-12-05", notes: "Draft",
    ranges: [{ lot_min: 1, lot_max: null, cells: QCInspectionLevel.map((level) => ({ level, sample_size: 2, ac: 0 })) }],
};
const row = {
    slug, status: "DRAFT", version_number: null, is_active: false, version: 4,
    document_code: save.document_code, revision: save.revision, basis: save.basis, aql: save.aql,
    default_level: save.default_level, full_inspection_limit: 10, effective_from: save.effective_from, notes: save.notes,
    created_by: "qc@example.test", created_at: "2026-12-05T00:00:00Z", published_by: null, published_at: null,
};
const detail = { ...row, ranges: [], replayed: true };
const write = { isCurrent: guard, throwOnUnknownOutcome: true };

describe("sampling standard service", () => {
    it("T19.1 list sends the page, size and status in the query", async () => {
        const query = { page: 2, take: 10, status: "PUBLISHED" as const };
        request.mockResolvedValueOnce({ items: [row], total: 11, page: 2, take: 10, query });
        const result = await service.list(query);
        expect(request.mock.calls).toEqual([[base, { searchParams: query }]]);
        expect(result.items[0]?.created_at).toBeInstanceOf(Date);
    });

    it("T19.1 detail reads the encoded slug", async () => {
        request.mockResolvedValueOnce(detail);
        const result = await service.detail(slug);
        expect(request.mock.calls).toEqual([[path]]);
        expect(result.created_at).toBeInstanceOf(Date);
    });

    it.each([
        { name: "create", send: () => service.create(key, guard), url: base, options: { method: "POST", json: key } },
        { name: "save", send: () => service.save(slug, save, guard), url: path, options: { method: "PUT", json: save } },
        { name: "publish", send: () => service.publish(slug, version, guard), url: path + "/publish", options: { method: "POST", json: version } },
        { name: "delete", send: () => service.remove(slug, version, guard), url: path, options: { method: "DELETE", searchParams: version } },
    ])("T19.1 $name sends the exact request and parses the write result", async ({ send, url, options }) => {
        request.mockResolvedValueOnce(detail);
        const result = await send();
        expect(request.mock.calls).toEqual([[url, { ...options, ...write }]]);
        expect(result).toMatchObject({ slug, replayed: true, created_at: new Date(row.created_at) });
    });
});
