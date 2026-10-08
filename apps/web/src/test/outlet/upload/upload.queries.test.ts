import { expect, it, vi } from "vitest";
vi.mock("@/features/outlet/upload/upload.service", () => ({ getPreview: vi.fn() }));
import { uploadQueries } from "@/features/outlet/upload/upload.queries";
import * as service from "@/features/outlet/upload/upload.service";
import { detail, preview } from "./fixtures";
it("isolates preview cache by type/session/page and fetches the exact page", async () => {
    const query = { page: 2, take: 25 };
    const options = uploadQueries.preview("SALES", preview.upload_id, query);
    expect(options.queryKey).toEqual(["outlet-upload", "SALES", "preview", preview.upload_id, query]);
    expect(options.queryKey).not.toEqual(uploadQueries.preview("BARDAT", preview.upload_id, query).queryKey);
    expect(options.queryKey).not.toEqual(uploadQueries.preview("SALES", "other", query).queryKey);
    expect(options.queryKey).not.toEqual(uploadQueries.preview("SALES", preview.upload_id, { page: 1, take: 25 }).queryKey);
    vi.mocked(service.getPreview).mockResolvedValueOnce(detail);
    if (typeof options.queryFn !== "function") throw new Error("Query function missing");
    await options.queryFn({ queryKey: options.queryKey, signal: new AbortController().signal, client: new (await import("@tanstack/react-query")).QueryClient(), meta: undefined });
    expect(service.getPreview).toHaveBeenCalledWith("SALES", preview.upload_id, query);
});
