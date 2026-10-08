import { resolve, sep } from "node:path";
import { env } from "../../../config/env.js";
import { StorageError } from "../../../lib/errors.js";
import { isAbsoluteStorageRoot, resolveStoragePath } from "../../../lib/atomic-json-file.js";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";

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
