import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

// Keyset untuk kedua mode (spec D10/§19): full by slug, incremental by (updated_at, slug).
export type IntegrationCatalogFullCursor = { mode: "full"; slug: string };
export type IntegrationCatalogIncrementalCursor = { mode: "incremental"; updated_at: Date; slug: string };

const CursorPayloadSchema = z.discriminatedUnion("m", [
  z.object({ m: z.literal("full"), s: z.string().min(1).max(255) }).strict(),
  z.object({ m: z.literal("inc"), u: z.iso.datetime({ offset: true }), s: z.string().min(1).max(255) }).strict(),
]);

// Cursor opaque = base64url(encodeURIComponent(JSON)). encodeURIComponent menjaga btoa tetap Latin-1.
const toBase64Url = (value: string): string =>
  btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64Url = (value: string): string => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "="));
};

export const encodeIntegrationCatalogCursor = (cursor: IntegrationCatalogFullCursor | IntegrationCatalogIncrementalCursor): string =>
  toBase64Url(encodeURIComponent(JSON.stringify(
    cursor.mode === "full"
      ? { m: "full", s: cursor.slug }
      : { m: "inc", u: cursor.updated_at.toISOString(), s: cursor.slug },
  )));

export const IntegrationCatalogCursorSchema = z.string().trim().min(1).max(512)
  .transform((raw, ctx): IntegrationCatalogFullCursor | IntegrationCatalogIncrementalCursor => {
    try {
      const decoded: unknown = JSON.parse(decodeURIComponent(fromBase64Url(raw)));
      const parsed = CursorPayloadSchema.safeParse(decoded);
      if (parsed.success) {
        return parsed.data.m === "full"
          ? { mode: "full", slug: parsed.data.s }
          : { mode: "incremental", updated_at: new Date(parsed.data.u), slug: parsed.data.s };
      }
    } catch {
      // jatuh ke issue di bawah
    }
    ctx.addIssue({ code: "custom", message: "Cursor tidak valid" });
    return z.NEVER;
  });
export type IntegrationCatalogCursorDTO = z.infer<typeof IntegrationCatalogCursorSchema>;

// FG catalog cursor (S11 BR3): keyed by the item SKU. Its payload differs from the outlet cursor above
// (`m: "fg-full" | "fg-inc"`, `k`), so a cursor made before S11 and any other text answer "Cursor tidak valid".
const INTEGRATION_ITEM_SKU_MAX = 100; // items.sku width
export type IntegrationCatalogFgFullCursor = { mode: "full"; sku: string };
export type IntegrationCatalogFgIncrementalCursor = { mode: "incremental"; updated_at: Date; sku: string };

const FgCursorPayloadSchema = z.discriminatedUnion("m", [
  z.object({ m: z.literal("fg-full"), k: z.string().min(1).max(INTEGRATION_ITEM_SKU_MAX) }).strict(),
  z.object({ m: z.literal("fg-inc"), u: z.iso.datetime({ offset: true }), k: z.string().min(1).max(INTEGRATION_ITEM_SKU_MAX) }).strict(),
]);

export const encodeIntegrationCatalogFgCursor = (cursor: IntegrationCatalogFgFullCursor | IntegrationCatalogFgIncrementalCursor): string =>
  toBase64Url(encodeURIComponent(JSON.stringify(
    cursor.mode === "full"
      ? { m: "fg-full", k: cursor.sku }
      : { m: "fg-inc", u: cursor.updated_at.toISOString(), k: cursor.sku },
  )));

export const IntegrationCatalogFgCursorSchema = z.string().trim().min(1).max(512)
  .transform((raw, ctx): IntegrationCatalogFgFullCursor | IntegrationCatalogFgIncrementalCursor => {
    try {
      const decoded: unknown = JSON.parse(decodeURIComponent(fromBase64Url(raw)));
      const parsed = FgCursorPayloadSchema.safeParse(decoded);
      if (parsed.success) {
        return parsed.data.m === "fg-full"
          ? { mode: "full", sku: parsed.data.k }
          : { mode: "incremental", updated_at: new Date(parsed.data.u), sku: parsed.data.k };
      }
    } catch {
      // falls through to the issue below
    }
    ctx.addIssue({ code: "custom", message: "Cursor tidak valid" });
    return z.NEVER;
  });
export type IntegrationCatalogFgCursorDTO = z.infer<typeof IntegrationCatalogFgCursorSchema>;

// The integration key of an outlet is its code, the same bound as outlets.code (user decision 2026-10-26:
// no slug as an identifier). Used by the outlet stock path, stock documents, and the client outlets.
export const integrationOutletCode = (field: string) =>
  z.string().trim().min(1, `${field} wajib diisi`).max(50, `${field} maksimal 50 karakter`)
    .regex(/^[^\u0000-\u001f\u007f]*$/, `${field} tidak boleh berisi karakter kontrol`);

// Daftar code dipisah koma (1–100, unik), dipakai codes katalog dan fg_codes stok outlet.
// Total ≤ 1900 karakter: sanitizer global menolak query param > 2000 karakter dengan 400 tak terdokumentasi (review I1).
export const integrationCodeList = (field: string) =>
  z.string().max(1900, `${field} maksimal 1900 karakter total`)
    .transform((raw) => raw.split(",").map((code) => code.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(100)).min(1, `${field} minimal 1`).max(100, `${field} maksimal 100`)
      .refine((codes) => new Set(codes).size === codes.length, `${field} tidak boleh duplikat`));

export const QueryIntegrationCatalogSchema = z.object({
  updated_since: z.iso.datetime({ offset: true, message: "updated_since harus ISO-8601 date-time" })
    .transform((value) => new Date(value)).optional(),
  cursor: IntegrationCatalogCursorSchema.optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(100),
  // Kebutuhan Ecommerce: ambil beberapa SKU sekaligus.
  codes: integrationCodeList("codes").optional(),
  search: z.string().trim().min(1).max(100).optional(),
}).strict().superRefine((query, ctx) => {
  if (!query.cursor) return;
  const expected = query.updated_since ? "incremental" : "full";
  if (query.cursor.mode !== expected) {
    ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor tidak sesuai mode sync (full tanpa updated_since, incremental dengan updated_since)" });
  }
});
export type QueryIntegrationCatalogDTO = z.infer<typeof QueryIntegrationCatalogSchema>;

// The FG feed query: same fields as the outlet query, with the SKU cursor.
export const QueryIntegrationFGCatalogSchema = z.object({
  updated_since: z.iso.datetime({ offset: true, message: "updated_since harus ISO-8601 date-time" })
    .transform((value) => new Date(value)).optional(),
  cursor: IntegrationCatalogFgCursorSchema.optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(100),
  codes: integrationCodeList("codes").optional(),
  search: z.string().trim().min(1).max(100).optional(),
}).strict().superRefine((query, ctx) => {
  if (!query.cursor) return;
  const expected = query.updated_since ? "incremental" : "full";
  if (query.cursor.mode !== expected) {
    ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor tidak sesuai mode sync (full tanpa updated_since, incremental dengan updated_since)" });
  }
});
export type QueryIntegrationFGCatalogDTO = z.infer<typeof QueryIntegrationFGCatalogSchema>;

// server_time = jam server saat request diproses; consumer memakai server_time halaman pertama sebagai watermark (spec §7.6).
export type IntegrationCatalogPage<T> = { items: T[]; next_cursor: string | null; server_time: Date };

export const integrationCatalogPageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_cursor: z.string().nullable(), server_time: zDate }).strict();
