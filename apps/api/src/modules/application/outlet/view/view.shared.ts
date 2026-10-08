import { createHash } from "node:crypto";
import { StorageError } from "../../../../lib/errors.js";
import { OUTLET_UPLOAD_MAX_ROWS, OutletUploadRowSchema, type OutletUploadRowDTO } from "@erp/shared/outlet/upload/upload.schema";
import { periodStamp } from "../outlet.shared.js";

// 50k rows × (150 UTF-16 code units × 6 escaped bytes + <150 other bytes) <64 MiB.
export const ACTIVE_JSON_MAX_BYTES = 64 * 1024 * 1024;
export type OutletSnapshot = { rows: OutletUploadRowDTO[]; revision: string };
export const parseSnapshot = (bytes: Buffer, year: number, month: number): OutletSnapshot => {
    try {
        const raw: unknown = JSON.parse(bytes.toString("utf8"));
        const rows = OutletUploadRowSchema.array().min(1).max(OUTLET_UPLOAD_MAX_ROWS).parse(raw);
        const seen = new Set<string>();
        for (const row of rows) {
            const key = JSON.stringify([row.outlet_code, row.product_code, row.date]);
            if (seen.has(key) || row.date.slice(0, 7) !== periodStamp(year, month)) throw new StorageError("Integritas file JSON aktif tidak valid");
            seen.add(key);
        }
        return { rows, revision: createHash("sha256").update(bytes).digest("hex") };
    } catch {
        throw new StorageError("Integritas file JSON aktif tidak valid");
    }
};
