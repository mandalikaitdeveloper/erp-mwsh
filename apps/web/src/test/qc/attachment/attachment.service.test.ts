import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as attachmentService from "@/features/qc/attachment/attachment.service";
import { KEY_1, wireAttachment, wireAttachmentDownload } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const file = new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf" });

function sentFormData(): FormData {
    const options = apiFetchMock.mock.calls[0]?.[1];
    if (!(options?.formData instanceof FormData)) throw new Error("upload did not send FormData");
    return options.formData;
}

describe("attachmentService.upload", () => {
    it("POSTs multipart to /qc/attachment/:owner_type/:owner_slug and parses the response", async () => {
        apiFetchMock.mockResolvedValueOnce(wireAttachment);

        const res = await attachmentService.upload("ISSUE", "iss/1", { file, title: "Foto SJ", expected_version: 4, idempotency_key: KEY_1 });

        expect(apiFetchMock).toHaveBeenCalledWith("/qc/attachment/ISSUE/iss%2F1", { method: "POST", formData: expect.any(FormData) });
        expect(res.created_at).toBeInstanceOf(Date);
        expect(res.owner_version).toBe(4);
    });

    it("sends only file, title, expected_version and idempotency_key; the owner stays in the path", async () => {
        apiFetchMock.mockResolvedValueOnce(wireAttachment);

        await attachmentService.upload("INCOMING", "inc-1", { file, title: "Foto SJ", expected_version: 4, idempotency_key: KEY_1 });

        const formData = sentFormData();
        expect([...formData.keys()].sort()).toEqual(["expected_version", "file", "idempotency_key", "title"]);
        expect(formData.get("file")).toBeInstanceOf(File);
        expect((formData.get("file") as File).name).toBe("sj.pdf");
        expect(formData.get("title")).toBe("Foto SJ");
        expect(formData.get("expected_version")).toBe("4");
        expect(formData.get("idempotency_key")).toBe(KEY_1);
    });

    it("adds document_type to the multipart fields when the caller gives one (owner INCOMING)", async () => {
        apiFetchMock.mockResolvedValueOnce(wireAttachment);

        await attachmentService.upload("INCOMING", "inc-1", {
            file,
            title: "Packing List 1",
            document_type: "PACKING_LIST",
            expected_version: 4,
            idempotency_key: KEY_1,
        });

        const formData = sentFormData();
        expect([...formData.keys()].sort()).toEqual(["document_type", "expected_version", "file", "idempotency_key", "title"]);
        expect(formData.get("document_type")).toBe("PACKING_LIST");
    });

    it("AB7 sends the marker of a client that keeps the version of its opening, only when the caller gives it", async () => {
        apiFetchMock.mockResolvedValueOnce(wireAttachment);

        await attachmentService.upload("DECISION", "qcd-1", { file, title: "BA", expected_version: 4, idempotency_key: KEY_1, keeps_opening_version: true });

        const formData = sentFormData();
        expect([...formData.keys()].sort()).toEqual(["expected_version", "file", "idempotency_key", "keeps_opening_version", "title"]);
        expect(formData.get("keeps_opening_version")).toBe("true");
    });

    it("parses document_type from the response", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireAttachment, document_type: "OTHER" });

        const res = await attachmentService.upload("INCOMING", "inc-1", {
            file,
            title: "Foto",
            document_type: "OTHER",
            expected_version: 4,
            idempotency_key: KEY_1,
        });

        expect(res.document_type).toBe("OTHER");
    });

    it("trims the title and cuts it to the contract maximum of 120 characters", async () => {
        apiFetchMock.mockResolvedValueOnce(wireAttachment);
        await attachmentService.upload("ISSUE", "iss-1", { file, title: `   ${"A".repeat(130)}`, expected_version: 1, idempotency_key: KEY_1 });

        expect(sentFormData().get("title")).toBe("A".repeat(120));
    });

    it("throws ApiClientError(502) when the response leaks a field outside the strict schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireAttachment, file_key: "qc/inc-1/att-1" });

        await expect(
            attachmentService.upload("INCOMING", "inc-1", { file, title: "Foto", expected_version: 4, idempotency_key: KEY_1 }),
        ).rejects.toMatchObject({ status: 502 });
    });

    it("propagates an API error status unchanged (413 file too large)", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(413, "Ukuran file maksimal 50 MB", { code: "DOCUMENT_FILE_TOO_LARGE" }));

        const error = await attachmentService
            .upload("INCOMING", "inc-1", { file, title: "Foto", expected_version: 4, idempotency_key: KEY_1 })
            .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 413 });
    });
});

describe("attachmentService.download", () => {
    it("GETs the inline signed link with the explicit disposition and parses the response schema", async () => {
        apiFetchMock.mockResolvedValueOnce(wireAttachmentDownload);

        const res = await attachmentService.download("ISSUE", "iss-1", "att-1", "inline");

        expect(apiFetchMock.mock.calls).toEqual([[
            "/qc/attachment/ISSUE/iss-1/att-1/download",
            { searchParams: { disposition: "inline" } },
        ]]);
        expect(res.url).toBe(wireAttachmentDownload.url);
        expect(res.expires_at).toBeInstanceOf(Date);
    });

    it("requests the attachment disposition for a saved file", async () => {
        apiFetchMock.mockResolvedValueOnce(wireAttachmentDownload);
        await attachmentService.download("ISSUE", "iss-1", "att-1", "attachment");
        expect(apiFetchMock.mock.calls).toEqual([[
            "/qc/attachment/ISSUE/iss-1/att-1/download",
            { searchParams: { disposition: "attachment" } },
        ]]);
    });

    it("throws ApiClientError(502) when the link is not a URL", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireAttachmentDownload, url: "not a url" });

        await expect(attachmentService.download("ISSUE", "iss-1", "att-1")).rejects.toMatchObject({ status: 502 });
    });
});

describe("attachmentService.remove", () => {
    it("DELETEs /qc/attachment/:owner_type/:owner_slug/:attachment_slug with version, key and reason", async () => {
        const body = { expected_version: 4, idempotency_key: KEY_1, reason: "Foto salah" };
        apiFetchMock.mockResolvedValueOnce({ ...wireAttachment, deleted_at: "2026-10-17T12:00:00.000Z" });

        const res = await attachmentService.remove("INCOMING", "inc-1", "att-1", body);

        expect(apiFetchMock).toHaveBeenCalledWith("/qc/attachment/INCOMING/inc-1/att-1", { method: "DELETE", json: body });
        expect(res.deleted_at).toBeInstanceOf(Date);
    });

    it("throws ApiClientError(502) when the response fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wireAttachment, mime_type: "text/html" });

        await expect(
            attachmentService.remove("INCOMING", "inc-1", "att-1", { expected_version: 4, idempotency_key: KEY_1, reason: "Salah" }),
        ).rejects.toMatchObject({ status: 502 });
    });
});
