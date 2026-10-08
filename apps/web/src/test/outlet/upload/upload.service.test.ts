import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/api", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/lib/api")>(), apiFetch: vi.fn(),
}));
import { apiFetch, ApiClientError } from "@/lib/api";
import * as service from "@/features/outlet/upload/upload.service";
import { preview, detail, saved } from "./fixtures";

const fetchMock = vi.mocked(apiFetch);
afterEach(() => fetchMock.mockReset());
describe("Outlet JSON upload transport", () => {
    it.each(["SALES", "BARDAT"] as const)("uploads %s file as multipart and parses dates", async (kind) => {
        fetchMock.mockResolvedValueOnce(JSON.parse(JSON.stringify({ ...preview, kind })));
        const file = new File(["[]"], "monthly.json", { type: "application/json" });
        const result = await service.preview(kind, file);
        const [path, options] = fetchMock.mock.calls[0];
        expect(path).toBe(`/outlet/${kind.toLowerCase()}/upload/preview`);
        expect(options?.method).toBe("POST");
        expect(options?.formData?.get("file")).toBe(file);
        expect(options?.headers).toBeUndefined();
        expect(result.expires_at).toBeInstanceOf(Date);
    });
    it("GETs the selected session and invalid page", async () => {
        fetchMock.mockResolvedValueOnce(detail);
        expect(await service.getPreview("SALES", preview.upload_id, { page: 2, take: 25 })).toEqual(detail);
        expect(fetchMock).toHaveBeenCalledWith(`/outlet/sales/upload/preview/${preview.upload_id}`, { searchParams: { page: 2, take: 25 } });
    });
    it("executes synchronously with only the session ID", async () => {
        fetchMock.mockResolvedValueOnce(saved);
        expect(await service.execute("SALES", { upload_id: preview.upload_id })).toEqual(saved);
        expect(fetchMock).toHaveBeenCalledWith("/outlet/sales/upload/execute", { method: "POST", json: { upload_id: preview.upload_id } });
    });
    it("rejects malformed wire responses", async () => {
        fetchMock.mockResolvedValueOnce({ upload_id: preview.upload_id });
        await expect(service.preview("SALES", new File(["[]"], "x.json"))).rejects.toMatchObject({ status: 502 });
    });
    it("rejects a response for the wrong kind or session", async () => {
        fetchMock.mockResolvedValueOnce({ ...preview, kind: "BARDAT" });
        await expect(service.preview("SALES", new File(["[]"], "x.json"))).rejects.toMatchObject({ status: 502 });
        fetchMock.mockResolvedValueOnce({ ...detail, preview: { ...preview, upload_id: "11111111-1111-4111-8111-111111111111" } });
        await expect(service.getPreview("SALES", preview.upload_id, { page: 1, take: 25 })).rejects.toMatchObject({ status: 502 });
        fetchMock.mockResolvedValueOnce({ ...saved, kind: "BARDAT" });
        await expect(service.execute("SALES", { upload_id: preview.upload_id })).rejects.toMatchObject({ status: 502 });
    });
    it.each([404, 409, 413, 422])("preserves API error %s", async (status) => {
        const error = new ApiClientError(status, "Upload gagal");
        fetchMock.mockRejectedValueOnce(error);
        await expect(service.execute("SALES", { upload_id: preview.upload_id })).rejects.toBe(error);
    });
});
