import { afterEach, describe, expect, it, vi } from "vitest";
import { QCInspectionLevel } from "@erp/shared";
import type { RequestQCSamplingStandardSaveDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { apiFetch, ApiClientError } from "@/lib/api";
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
const create = { name: "Kritis AQL 1,0", aql: 1 as const, default_level: "II" as const, ...key };
const save: RequestQCSamplingStandardSaveDTO = {
    ...version, name: "Umum AQL 4,0", document_code: "QC-01", revision: "B", basis: "ISO", aql: 2.5, default_level: "III",
    full_inspection_limit: 10, notes: "Draft",
    ranges: [{ lot_min: 1, lot_max: null, cells: QCInspectionLevel.map((level) => ({ level, sample_size: 2, ac: 0 })) }],
};
const row = {
    slug, name: save.name, status: "DRAFT", is_default: false, iso_based: true, version_number: null, version: 4,
    document_code: save.document_code, revision: save.revision, basis: save.basis, aql: save.aql,
    default_level: save.default_level, full_inspection_limit: 10, effective_from: "2026-12-09", notes: save.notes,
    created_by: "qc@example.test", created_at: "2026-12-09T00:00:00Z", published_by: null, published_at: null,
};
const cell = { level: "II", sample_size: 80, ac: 2, re: 3, iso_sample_size: 80, iso_ac: 2, is_corrected: false };
const detail = { ...row, ranges: [{ lot_min: 501, lot_max: 1200, cells: [cell] }], replayed: true };
const write = { isCurrent: guard, throwOnUnknownOutcome: true };
const isoMatrix = {
    aql: 1,
    ranges: [{ lot_min: 501, lot_max: 1200, cells: [{ level: "II", sample_size: 80, ac: 2, re: 3 }] }],
};

describe("sampling standard service", () => {
    it("T19.1 list sends the page, size and status in the query", async () => {
        const query = { page: 2, take: 10, status: "PUBLISHED" as const };
        request.mockResolvedValueOnce({ items: [row], total: 11, page: 2, take: 10, query });
        const result = await service.list(query);
        expect(request.mock.calls).toEqual([[base, { searchParams: query }]]);
        expect(result.items[0]?.created_at).toBeInstanceOf(Date);
    });

    it("T16 list sends the name search with the published status (combobox of Cek Kualitas)", async () => {
        const query = { page: 1, take: 25, status: "PUBLISHED" as const, search: "kritis" };
        request.mockResolvedValueOnce({ items: [{ ...row, status: "PUBLISHED", version_number: 2 }], total: 1, page: 1, take: 25, query });
        const result = await service.list(query);
        expect(request.mock.calls).toEqual([[base, { searchParams: query }]]);
        expect(result.items[0]).toMatchObject({ name: save.name, is_default: false });
    });

    it("T16 list parses the ARCHIVED status", async () => {
        const query = { page: 1, take: 25, status: "ARCHIVED" as const };
        request.mockResolvedValueOnce({ items: [{ ...row, status: "ARCHIVED", version_number: 1 }], total: 1, page: 1, take: 25, query });
        expect((await service.list(query)).items[0]?.status).toBe("ARCHIVED");
    });

    it("T19.1 detail reads the encoded slug and the ISO values per cell", async () => {
        request.mockResolvedValueOnce(detail);
        const result = await service.detail(slug);
        expect(request.mock.calls).toEqual([[path]]);
        expect(result.created_at).toBeInstanceOf(Date);
        expect(result.ranges[0]?.cells[0]).toEqual(cell);
    });

    it("T16 iso-matrix reads the ISO cells of one AQL value", async () => {
        request.mockResolvedValueOnce(isoMatrix);
        const result = await service.isoMatrix(1);
        expect(request.mock.calls).toEqual([[base + "/iso-matrix", { searchParams: { aql: 1 } }]]);
        expect(result).toEqual(isoMatrix);
    });

    it("T16 iso-matrix refuses an answer outside the contract", async () => {
        request.mockResolvedValueOnce({ ...isoMatrix, aql: 3 });
        await expect(service.isoMatrix(1)).rejects.toMatchObject({ status: 502 });
        await expect(service.isoMatrix(1)).rejects.toBeInstanceOf(ApiClientError);
    });

    it.each([
        { name: "create", send: () => service.create(create, guard), url: base, options: { method: "POST", json: create } },
        { name: "save", send: () => service.save(slug, save, guard), url: path, options: { method: "PUT", json: save } },
        { name: "publish", send: () => service.publish(slug, version, guard), url: path + "/publish", options: { method: "POST", json: version } },
        { name: "delete", send: () => service.remove(slug, version, guard), url: path, options: { method: "DELETE", searchParams: version } },
        { name: "set default", send: () => service.setDefault(slug, version, guard), url: path + "/set-default", options: { method: "POST", json: version } },
        // special-test api.md: the mark "Default Uji Khusus" moves with the body of set-default.
        { name: "set special default", send: () => service.setSpecialDefault(slug, version, guard), url: path + "/set-special-default", options: { method: "POST", json: version } },
        { name: "archive", send: () => service.archive(slug, version, guard), url: path + "/archive", options: { method: "POST", json: version } },
        { name: "restore", send: () => service.restore(slug, version, guard), url: path + "/restore", options: { method: "POST", json: version } },
    ])("T19.1 $name sends the exact request and parses the write result", async ({ send, url, options }) => {
        request.mockResolvedValueOnce(detail);
        const result = await send();
        expect(request.mock.calls).toEqual([[url, { ...options, ...write }]]);
        expect(result).toMatchObject({ slug, replayed: true, created_at: new Date(row.created_at) });
    });
});
