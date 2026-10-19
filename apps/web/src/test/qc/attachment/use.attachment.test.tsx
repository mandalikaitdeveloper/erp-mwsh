/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

vi.mock("@/features/qc/attachment/attachment.service", () => ({
    upload: vi.fn(async () => ({ slug: "att-1" })),
    download: vi.fn(async () => ({ url: "https://files.example.com/att-1" })),
    remove: vi.fn(async () => ({ slug: "att-1" })),
}));

import * as attachmentService from "@/features/qc/attachment/attachment.service";
import { useAttachmentDelete, useAttachmentUpload } from "@/features/qc/attachment/use.attachment";
import { KEY_1, KEY_2 } from "../qc.fixtures";
import { invalidatedKeys, keySet, setupQueryClient } from "../qc.render";

const file = new File(["%PDF-1.7"], "sj.pdf", { type: "application/pdf", lastModified: 1 });

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("useAttachmentUpload", () => {
    const owners = [
        { ownerType: "INCOMING" as const, slug: "inc-1", keys: [["qc.incoming", "list"], ["qc.incoming", "detail", "inc-1"]] },
        { ownerType: "ISSUE" as const, slug: "iss-1", keys: [["qc.issue", "list"], ["qc.issue", "detail", "iss-1"]] },
        { ownerType: "HANDOVER" as const, slug: "hdo-1", keys: [["qc.handover", "list"], ["qc.handover", "detail", "hdo-1"]] },
    ];

    it.each(owners)("uploads to the $ownerType owner and refreshes only that owner", async ({ ownerType, slug, keys }) => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload(ownerType, slug), { wrapper });

        await act(async () => {
            await result.current.mutateAsync({ file, title: "Foto SJ", owner_type: ownerType, owner_slug: slug, expected_version: 4, idempotency_key: KEY_1 });
        });

        expect(attachmentService.upload).toHaveBeenCalledWith(ownerType, slug, { file, title: "Foto SJ", expected_version: 4, idempotency_key: KEY_1 });
        expect(invalidatedKeys(invalidate)).toEqual(keySet(keys));
    });

    it("keeps the first key when the same file is retried with a new caller key", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentUpload("INCOMING", "inc-1"), { wrapper });
        vi.mocked(attachmentService.upload).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const vars = { file, title: "Foto SJ", owner_type: "INCOMING" as const, owner_slug: "inc-1", expected_version: 4 };

        await act(async () => {
            await result.current.mutateAsync({ ...vars, idempotency_key: KEY_1 }).catch(() => undefined);
        });
        await act(async () => {
            await result.current.mutateAsync({ ...vars, idempotency_key: KEY_2 });
        });

        const keys = vi.mocked(attachmentService.upload).mock.calls.map(([, , data]) => data.idempotency_key);
        expect(keys).toEqual([KEY_1, KEY_1]);
    });
});

describe("useAttachmentDelete", () => {
    it("deletes the attachment of the owner with version, key and reason, then refreshes the owner", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useAttachmentDelete("HANDOVER", "hdo-1"), { wrapper });
        const data = { expected_version: 4, idempotency_key: KEY_1, reason: "Foto salah" };

        await act(async () => {
            await result.current.mutateAsync({ attachment_slug: "att-1", data });
        });

        expect(attachmentService.remove).toHaveBeenCalledWith("HANDOVER", "hdo-1", "att-1", data);
        expect(invalidatedKeys(invalidate)).toEqual(keySet([["qc.handover", "list"], ["qc.handover", "detail", "hdo-1"]]));
    });
});
