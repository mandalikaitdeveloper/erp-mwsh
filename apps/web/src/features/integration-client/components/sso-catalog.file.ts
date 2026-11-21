import { ApiClientError } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import {
    SSO_CATALOG_FORMAT, SsoCatalogManifestSchema,
    type ResponseSsoCatalogDTO, type SsoCatalogManifestDTO,
} from "@erp/shared/integration/client/catalog/catalog.schema";

// The browser reads the file and sends its JSON. ERP stores no file (docs/modules/sso/api.md, N5).
// Same limit as the body limit of the catalog routes (AB16); the server stays the authority.
export const MAX_SSO_CATALOG_FILE_BYTES = 512 * 1024;

export type SsoCatalogFileResult = { ok: true; manifest: SsoCatalogManifestDTO } | { ok: false; message: string };

export async function readSsoCatalogFile(file: File): Promise<SsoCatalogFileResult> {
    if (file.size > MAX_SSO_CATALOG_FILE_BYTES) {
        return { ok: false, message: "File terlalu besar. Ukuran maksimal 512 KiB." };
    }
    let content: unknown;
    try {
        content = JSON.parse(await file.text());
    } catch {
        return { ok: false, message: "File bukan JSON yang valid." };
    }
    const parsed = SsoCatalogManifestSchema.safeParse(content);
    if (!parsed.success) {
        return { ok: false, message: `Isi file tidak sesuai format katalog izin. ${parsed.error.issues[0]?.message ?? ""}`.trim() };
    }
    return { ok: true, manifest: parsed.data };
}

/** The manifest of "Unduh katalog": the active rows only, in the shape of the upload file. */
export function buildSsoCatalogDownload(code: string, catalog: ResponseSsoCatalogDTO): { fileName: string; content: string } {
    const manifest: SsoCatalogManifestDTO = {
        format: SSO_CATALOG_FORMAT,
        app: code,
        permissions: catalog.permissions
            .filter((permission) => permission.retired_at === null)
            .map(({ key, description, group, level, depends_on }) => ({ key, description, group, level, depends_on })),
    };
    return { fileName: `${code}-katalog-izin.json`, content: `${JSON.stringify(manifest, null, 2)}\n` };
}

export function downloadSsoCatalogFile(code: string, catalog: ResponseSsoCatalogDTO): void {
    const { fileName, content } = buildSsoCatalogDownload(code, catalog);
    downloadBlob(new Blob([content], { type: "application/json" }), fileName);
}

export type SsoCatalogIssueLine = { key: string | null; message: string };

/** One line per reason of a refused manifest (422 `details`): the key it is about and the reason. */
export function ssoCatalogIssuesOf(error: unknown): SsoCatalogIssueLine[] {
    if (!(error instanceof ApiClientError) || typeof error.body !== "object" || error.body === null || !("details" in error.body)) return [];
    const details: unknown = error.body.details;
    if (!Array.isArray(details)) return [];
    return details.flatMap((detail: unknown): SsoCatalogIssueLine[] => {
        if (typeof detail !== "object" || detail === null || !("message" in detail) || typeof detail.message !== "string") return [];
        const key = "key" in detail && typeof detail.key === "string" ? detail.key : null;
        return [{ key, message: detail.message }];
    });
}
