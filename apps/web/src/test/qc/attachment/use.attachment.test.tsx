/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

vi.mock("@/features/qc/attachment/attachment.service", () => ({
    upload: vi.fn(async () => ({ slug: "att-1" })),
    download: vi.fn(async () => ({ url: "https://files.example.com/att-1", expires_at: new Date("2026-10-17T12:05:00.000Z") })),
    remove: vi.fn(async () => ({ slug: "att-1" })),
}));

import { ApiClientError } from "@/lib/api";
import * as attachmentService from "@/features/qc/attachment/attachment.service";
import { useAttachmentDelete, useAttachmentDownload, useAttachmentUpload } from "@/features/qc/attachment/use.attachment";
import { KEY_1, KEY_2 } from "../qc.fixtures";
import { invalidatedKeys, keySet, setupQueryClient } from "../qc.render";

const file = new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf", lastModified: 1 });
const SELECTION = "selection-1";
const conflict =() => new ApiClientError(409, "Data sudah berubah. Muat ulang lalu coba lagi.", { code: "VERSION_CONFLICT" });

// The hook makes the keys; the test fixes the sequence to see which key each request carries.
beforeEach(() => {
    vi.spyOn(crypto, "randomUUID").mockReturnValueOnce(KEY_1).mockReturnValueOnce(KEY_2);
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
});

describe("useAttachmentUpload", () => {
    const owners = [
        { ownerType: "INCOMING" as const, slug: "inc-1", keys: [["qc.incoming", "list"], ["qc.incoming", "detail", "inc-1"]] },
        { ownerType: "ISSUE" as const, slug: "iss-1", keys: [["qc.issue", "list"], ["qc.issue", "detail", "iss-1"]] },
    ];

    it.each(owners)("uploads to the $ownerType owner with a hook-owned key and refreshes only that owner", async ({ ownerType, slug, keys }) => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload(ownerType, slug), { wrapper });

        await act(async () => {
            await result.current.mutateAsync({ file, title: "Foto SJ", expected_version: 4, selection_id: SELECTION });
        });

        expect(attachmentService.upload).toHaveBeenCalledWith(ownerType, slug, { file, title: "Foto SJ", expected_version: 4, idempotency_key: KEY_1 });
        expect(invalidatedKeys(invalidate)).toEqual(keySet(keys));
    });

    it("passes document_type to the service and keeps the first key when only the type stays the same", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload("INCOMING", "inc-1"), { wrapper });
        const vars = { file, title: "SJ susulan", document_type: "DELIVERY_NOTE" as const, expected_version: 4 };

        await act(async () => {
            await result.current.mutateAsync({ ...vars, selection_id: SELECTION });
        });

        expect(attachmentService.upload).toHaveBeenCalledWith("INCOMING", "inc-1", { ...vars, idempotency_key: KEY_1 });
    });

    it("sends a new key when the same file is sent again with another document type", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload("INCOMING", "inc-1"), { wrapper });
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(new TypeError("Failed to fetch"));

        await act(async () => {
            await result.current.mutateAsync({ file, title: "SJ", document_type: "DELIVERY_NOTE", expected_version: 4, selection_id: SELECTION }).catch(() => undefined);
        });
        await act(async () => {
            await result.current.mutateAsync({ file, title: "SJ", document_type: "PACKING_LIST", expected_version: 4, selection_id: SELECTION });
        });

        const sent = vi.mocked(attachmentService.upload).mock.calls.map(([, , data]) => [data.document_type, data.idempotency_key]);
        expect(sent).toEqual([
            ["DELIVERY_NOTE", KEY_1],
            ["PACKING_LIST", KEY_2],
        ]);
    });

    it("sends a new key when the same file is chosen again, keeps the key on a retry of one selection, and never puts the selection id on the wire", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload("INCOMING", "inc-1"), { wrapper });
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(new TypeError("Failed to fetch")).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const vars = { file, title: "Foto SJ", expected_version: 4 };

        await act(async () => {
            await result.current.mutateAsync({ ...vars, selection_id: "sel-a" }).catch(() => undefined);
        });
        await act(async () => {
            await result.current.mutateAsync({ ...vars, selection_id: "sel-a" }).catch(() => undefined);
        });
        await act(async () => {
            await result.current.mutateAsync({ ...vars, selection_id: "sel-b" });
        });

        const calls = vi.mocked(attachmentService.upload).mock.calls.map(([, , data]) => data);
        expect(calls.map((data) => data.idempotency_key)).toEqual([KEY_1, KEY_1, KEY_2]);
        for (const data of calls) expect(data).not.toHaveProperty("selection_id");
    });

    it("keeps the first key when the same file is retried after a network failure", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload("INCOMING", "inc-1"), { wrapper });
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const vars = { file, title: "Foto SJ", expected_version: 4, selection_id: SELECTION };

        await act(async () => {
            await result.current.mutateAsync(vars).catch(() => undefined);
        });
        await act(async () => {
            await result.current.mutateAsync(vars);
        });

        const sent = vi.mocked(attachmentService.upload).mock.calls.map(([, , data]) => data.idempotency_key);
        expect(sent).toEqual([KEY_1, KEY_1]);
    });

    it("refreshes the Incoming lists and details, and the lots of Penyerahan, after a Berita Acara of a HOLD", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload("DECISION", "qcd-1"), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ file, title: "BA", expected_version: 4, selection_id: SELECTION });
        });
        expect(vi.mocked(attachmentService.upload).mock.calls.map(([type, slug]) => [type, slug])).toEqual([["DECISION", "qcd-1"]]);
        expect(invalidatedKeys(invalidate)).toEqual(keySet([["qc.incoming", "list"], ["qc.incoming", "detail"], ["qc.penyerahan", "lots"]]));
    });

    it("reloads the owner on 409; the retry with the reloaded version sends a new key", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload("ISSUE", "iss-1"), { wrapper });
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(conflict());

        await act(async () => {
            await result.current.mutateAsync({ file, title: "Foto SJ", expected_version: 4, selection_id: SELECTION }).catch(() => undefined);
        });
        expect(invalidatedKeys(invalidate)).toEqual(keySet([["qc.issue", "list"], ["qc.issue", "detail", "iss-1"]]));

        await act(async () => {
            await result.current.mutateAsync({ file, title: "Foto SJ", expected_version: 5, selection_id: SELECTION });
        });
        const sent = vi.mocked(attachmentService.upload).mock.calls.map(([, , data]) => [data.expected_version, data.idempotency_key]);
        expect(sent).toEqual([
            [4, KEY_1],
            [5, KEY_2],
        ]);
    });
});

describe("useAttachmentDelete", () => {
    it("deletes the attachment of the owner with version, reason and a hook-owned key, then refreshes the owner", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentDelete("ISSUE", "iss-1"), { wrapper });

        await act(async () => {
            await result.current.mutateAsync({ attachment_slug: "att-1", expected_version: 4, reason: "Foto salah" });
        });

        expect(attachmentService.remove).toHaveBeenCalledWith("ISSUE", "iss-1", "att-1", { expected_version: 4, reason: "Foto salah", idempotency_key: KEY_1 });
        expect(invalidatedKeys(invalidate)).toEqual(keySet([["qc.issue", "list"], ["qc.issue", "detail", "iss-1"]]));
    });

    it("reloads the owner on 409 and does not mark the action done", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentDelete("INCOMING", "inc-1"), { wrapper });
        vi.mocked(attachmentService.remove).mockRejectedValueOnce(conflict());

        const error = await act(async () =>
            result.current.mutateAsync({ attachment_slug: "att-1", expected_version: 4, reason: "Foto salah" }).catch((e: unknown) => e),
        );

        expect(error).toMatchObject({ status: 409 });
        expect(invalidatedKeys(invalidate)).toEqual(keySet([["qc.incoming", "list"], ["qc.incoming", "detail", "inc-1"]]));
    });
});

describe("useAttachmentDownload", () => {
    it("requests inline and attachment links through the owner path without refreshing the cache", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentDownload("ISSUE", "iss-1"), { wrapper });

        let inline: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined;
        await act(async () => {
            inline = await result.current.mutateAsync({ attachment_slug: "att-7", disposition: "inline" });
            await result.current.mutateAsync({ attachment_slug: "att-7", disposition: "attachment" });
        });

        expect(vi.mocked(attachmentService.download).mock.calls).toEqual([
            ["ISSUE", "iss-1", "att-7", "inline"],
            ["ISSUE", "iss-1", "att-7", "attachment"],
        ]);
        expect(inline?.url).toBe("https://files.example.com/att-1");
        // A download changes no data: no cache refresh.
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("rejects a link that is not http(s) with ApiClientError 502, so the caller never opens it", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentDownload("INCOMING", "inc-1"), { wrapper });
        vi.mocked(attachmentService.download).mockResolvedValueOnce({ url: "javascript:alert(1)", expires_at: new Date() });

        const error = await act(async () => result.current.mutateAsync({ attachment_slug: "att-1" }).catch((e: unknown) => e));

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });

    describe("plain http: link", () => {
        // Vitest exposes the jsdom instance; reconfigure changes the page origin for one test.
        const page = (globalThis as unknown as { jsdom: { reconfigure: (options: { url: string }) => void } }).jsdom;
        const httpLink = { url: "http://files.example.com/att-1?sig=abc", expires_at: new Date() };

        afterEach(() => {
            page.reconfigure({ url: "http://localhost:3000/" });
        });

        it("rejects it on an https: page, so the signed link never goes over plain http", async () => {
            page.reconfigure({ url: "https://erp.example.com/qc/incoming/inc-1" });
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useAttachmentDownload("INCOMING", "inc-1"), { wrapper });
            vi.mocked(attachmentService.download).mockResolvedValueOnce(httpLink);

            const error = await act(async () => result.current.mutateAsync({ attachment_slug: "att-1" }).catch((e: unknown) => e));

            expect(error).toBeInstanceOf(ApiClientError);
            expect(error).toMatchObject({ status: 502 });
        });

        it("accepts it on an http: page (local development)", async () => {
            page.reconfigure({ url: "http://localhost:3001/qc/incoming/inc-1" });
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useAttachmentDownload("INCOMING", "inc-1"), { wrapper });
            vi.mocked(attachmentService.download).mockResolvedValueOnce(httpLink);

            const link = await act(async () => result.current.mutateAsync({ attachment_slug: "att-1" }));

            expect(link.url).toBe(httpLink.url);
        });
    });

    it("passes an API error through unchanged (403 without read access to the owner)", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentDownload("ISSUE", "iss-1"), { wrapper });
        vi.mocked(attachmentService.download).mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"));

        const error = await act(async () => result.current.mutateAsync({ attachment_slug: "att-1" }).catch((e: unknown) => e));

        expect(error).toMatchObject({ status: 403, message: "Akses ditolak" });
    });
});
