import { queryOptions } from "@tanstack/react-query";
import type { OutletUploadKindDTO, QueryOutletUploadDTO } from "@erp/shared/outlet/upload/upload.schema";
import * as uploadService from "./upload.service";

export const UPLOAD_QUERY_ROOT = ["outlet-upload"] as const;
export const uploadQueries = {
    preview: (kind: OutletUploadKindDTO, uploadId: string, query: QueryOutletUploadDTO) => queryOptions({
        queryKey: [...UPLOAD_QUERY_ROOT, kind, "preview", uploadId, query],
        queryFn: () => uploadService.getPreview(kind, uploadId, query),
        retry: false,
    }),
};
