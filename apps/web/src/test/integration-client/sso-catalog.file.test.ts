import { afterEach, describe, expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import type { ResponseSsoCatalogDTO } from "@erp/shared/integration/client/catalog/catalog.schema";
import {
    MAX_SSO_CATALOG_FILE_BYTES, buildSsoCatalogDownload, readSsoCatalogFile, ssoCatalogIssuesOf,
} from "@/features/integration-client/components/sso-catalog.file";

const jsonFile = (content: string, name = "katalog.json") => new File([content], name, { type: "application/json" });
const manifest = {
    format: 1,
    app: "ecommerce",
    permissions: [{ key: "ecommerce:order:read", description: "Lihat order", group: "Order", level: "view", depends_on: [] }],
};

afterEach(() => vi.restoreAllMocks());

describe("readSsoCatalogFile", () => {
    test("reads a JSON manifest and returns the parsed object", async () => {
        const result = await readSsoCatalogFile(jsonFile(JSON.stringify(manifest)));
        expect(result).toEqual({ ok: true, manifest });
    });

    test("refuses a text that is not JSON", async () => {
        const result = await readSsoCatalogFile(jsonFile("{ bukan json"));
        expect(result).toEqual({ ok: false, message: "File bukan JSON yang valid." });
    });

    test("refuses a file over 512 KiB before it reads the content", async () => {
        const file = jsonFile("{}");
        Object.defineProperty(file, "size", { value: MAX_SSO_CATALOG_FILE_BYTES + 1 });
        const text = vi.spyOn(file, "text");
        const result = await readSsoCatalogFile(file);
        expect(result).toEqual({ ok: false, message: "File terlalu besar. Ukuran maksimal 512 KiB." });
        expect(text).not.toHaveBeenCalled();
    });

    test("accepts a file of exactly 512 KiB", async () => {
        const file = jsonFile(JSON.stringify(manifest));
        Object.defineProperty(file, "size", { value: MAX_SSO_CATALOG_FILE_BYTES });
        expect((await readSsoCatalogFile(file)).ok).toBe(true);
    });

    test("refuses valid JSON that is not a manifest", async () => {
        const result = await readSsoCatalogFile(jsonFile(JSON.stringify([1, 2])));
        expect(result.ok).toBe(false);
        const wrongFormat = await readSsoCatalogFile(jsonFile(JSON.stringify({ ...manifest, format: 2 })));
        expect(wrongFormat).toEqual({ ok: false, message: "Isi file tidak sesuai format katalog izin. Format harus 1" });
    });
});

describe("buildSsoCatalogDownload", () => {
    const catalog: ResponseSsoCatalogDTO = {
        catalog_version: 4,
        catalog_updated_at: new Date("2026-11-20T03:15:00Z"),
        permissions: [
            { key: "ecommerce:order:read", description: "Lihat order", group: "Order", level: "view", depends_on: [], retired_at: null },
            { key: "ecommerce:order:refund", description: "Refund order", group: "Order", level: "full", depends_on: ["ecommerce:order:read"], retired_at: null },
            { key: "ecommerce:old:read", description: "Lama", group: "Lama", level: "view", depends_on: [], retired_at: new Date("2026-11-19T00:00:00Z") },
        ],
    };

    test("the file equals the manifest shape of the active rows only", () => {
        const file = buildSsoCatalogDownload("ecommerce", catalog);
        expect(file.fileName).toBe("ecommerce-katalog-izin.json");
        expect(JSON.parse(file.content)).toEqual({
            format: 1,
            app: "ecommerce",
            permissions: [
                { key: "ecommerce:order:read", description: "Lihat order", group: "Order", level: "view", depends_on: [] },
                { key: "ecommerce:order:refund", description: "Refund order", group: "Order", level: "full", depends_on: ["ecommerce:order:read"] },
            ],
        });
    });
});

describe("ssoCatalogIssuesOf", () => {
    test("lists the key and the reason of each detail of a 422", () => {
        const error = new ApiClientError(422, "Validation error", {
            details: [
                { key: "ecommerce:order:read", path: ["permissions", 0, "key"], message: "Key muncul lebih dari sekali" },
                { path: ["app"], message: "App harus sama dengan kode client (ecommerce)" },
            ],
        });
        expect(ssoCatalogIssuesOf(error)).toEqual([
            { key: "ecommerce:order:read", message: "Key muncul lebih dari sekali" },
            { key: null, message: "App harus sama dengan kode client (ecommerce)" },
        ]);
    });

    test("returns an empty list for an error without details", () => {
        expect(ssoCatalogIssuesOf(new ApiClientError(409, "Konflik"))).toEqual([]);
        expect(ssoCatalogIssuesOf(new Error("x"))).toEqual([]);
    });
});
