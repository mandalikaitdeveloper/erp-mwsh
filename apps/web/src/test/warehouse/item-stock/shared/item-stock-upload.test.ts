import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { apiFetch, ApiClientError } from "@/lib/api";
import { uploadItemStockAttachment } from "@/features/warehouse/item-stock/shared/item-stock-upload";

vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), apiFetch: vi.fn() }));
afterEach(() => vi.clearAllMocks());
const key = "123e4567-e89b-42d3-a456-426614174000";
const schema = z.object({ ok: z.boolean() });
const data = () => ({ file: new File(["x"], "x.pdf", { type: "application/pdf" }), title: "Bukti", idempotency_key: key });

it("posts the multipart body to the document attachments path and keeps the outcome flag", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: true });
    const input = data();
    const isCurrent = () => true;
    expect(await uploadItemStockAttachment("/warehouse/item-stock/fg/disposal/doc", input, schema, isCurrent)).toEqual({ ok: true });
    const formData = new FormData();
    formData.append("file", input.file);
    formData.append("title", "Bukti");
    formData.append("idempotency_key", key);
    expect(vi.mocked(apiFetch).mock.calls).toEqual([["/warehouse/item-stock/fg/disposal/doc/attachments", { method: "POST", formData, throwOnUnknownOutcome: true, isCurrent }]]);
});

it("maps an HTTP 413 to a clear message and keeps the response body", async () => {
    vi.mocked(apiFetch).mockRejectedValueOnce(new ApiClientError(413, "Request gagal (413)", { code: "TOO_LARGE" }));
    await expect(uploadItemStockAttachment("/p", data(), schema)).rejects.toMatchObject({ status: 413, message: "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", body: { code: "TOO_LARGE" } });
});

it("passes any other error through unchanged", async () => {
    const failure = new ApiClientError(400, "Invalid", { code: "DOCUMENT_FILE_INVALID" });
    vi.mocked(apiFetch).mockRejectedValueOnce(failure);
    await expect(uploadItemStockAttachment("/p", data(), schema)).rejects.toBe(failure);
});
