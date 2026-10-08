import { createHash } from "node:crypto";
import { resolve, sep } from "node:path";
import { env } from "../../../config/env.js";
import { StorageError } from "../../../lib/errors.js";
import { isAbsoluteStorageRoot, readBoundedFile, resolveStoragePath } from "../../../lib/atomic-json-file.js";
import {
    OUTLET_UPLOAD_MAX_ROWS,
    OutletUploadRowSchema,
    type OutletUploadKindDTO,
    type OutletUploadRowDTO,
} from "@erp/shared/outlet/upload/upload.schema";

const KIND_DIR: Record<OutletUploadKindDTO, string> = { SALES: "sales", BARDAT: "bardat" };
export const getOutletStorageRoot = (): string => {
    const configured = (process.env.OUTLET_JSON_STORAGE_DIR ?? env.OUTLET_JSON_STORAGE_DIR ?? "").trim();
    if (!configured) throw new StorageError("Konfigurasi storage OUTLET_JSON_STORAGE_DIR belum diatur");
    if (!isAbsoluteStorageRoot(configured)) throw new StorageError("Konfigurasi storage OUTLET_JSON_STORAGE_DIR harus absolute");
    const resolved = resolve(configured);
    for (const segment of ["src", "public", "static", "dist"]) {
        const forbidden = resolve(process.cwd(), segment);
        if (resolved === forbidden || resolved.startsWith(forbidden + sep)) {
            throw new StorageError("Konfigurasi storage tidak boleh berada di dalam direktori aplikasi");
        }
    }
    return resolved;
};
export const periodStamp = (year: number, month: number): string => `${year}-${String(month).padStart(2, "0")}`;
export const periodLockTag = (kind: OutletUploadKindDTO, year: number, month: number): string => `${kind}-${periodStamp(year, month)}`;
export const resolveOutletPeriodPath = (kind: OutletUploadKindDTO, year: number, month: number): string =>
    resolveStoragePath(getOutletStorageRoot(), KIND_DIR[kind], `${periodStamp(year, month)}.json`);
export const resolveOutletLockPath = (kind: OutletUploadKindDTO, year: number, month: number): string =>
    resolveStoragePath(getOutletStorageRoot(), ".locks", `${periodLockTag(kind, year, month)}.lock`);

// 50k rows × (150 UTF-16 code units × 6 escaped bytes + <150 other bytes) <64 MiB.
export const ACTIVE_JSON_MAX_BYTES = 64 * 1024 * 1024;
export type OutletSnapshot = { rows: OutletUploadRowDTO[]; revision: string };

// Same bytes produce both the rows and the revision, so they can never describe different files.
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

// Years outside the supported range are treated as absent without resolving any path.
export const readPeriodSnapshot = async (kind: OutletUploadKindDTO, year: number, month: number): Promise<OutletSnapshot | null> => {
    if (year < 2000 || year > 2100) return null;
    const bytes = await readBoundedFile(resolveOutletPeriodPath(kind, year, month), ACTIVE_JSON_MAX_BYTES);
    return bytes === null ? null : parseSnapshot(bytes, year, month);
};
