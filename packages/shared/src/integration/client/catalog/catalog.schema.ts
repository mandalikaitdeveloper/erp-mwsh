import { z } from "zod";
import { zDate } from "../../../lib/boundary.js";
import { ssoAccessKeyOf } from "../../../rbac/satellite.js";

// App permission catalog of one integration client (docs/modules/sso/api.md → "Manifest file", BR22–BR28).
export const SSO_CATALOG_FORMAT = 1;
export const MAX_SSO_CATALOG_KEYS = 200;
export const MAX_SSO_CATALOG_KEY_LENGTH = 100;
export const MAX_SSO_CATALOG_DEPENDS_ON = 20;
export const SSO_CATALOG_LEVELS = ["view", "manage", "full"] as const;

export const SsoCatalogLevelSchema = z.enum(SSO_CATALOG_LEVELS, { message: "Level harus view, manage, atau full" });
export type SsoCatalogLevelDTO = z.infer<typeof SsoCatalogLevelSchema>;

const catalogFields = {
  description: z.string().trim().min(1, "Deskripsi wajib diisi").max(100, "Deskripsi maksimal 100 karakter"),
  group: z.string().trim().min(1, "Grup wajib diisi").max(50, "Grup maksimal 50 karakter"),
  level: SsoCatalogLevelSchema,
};
// A label reaches logs and the UI, so a control character (C0, DEL, C1) is refused with the path of the field (N9).
const NO_CONTROL_CHARACTERS = /^[^\u0000-\u001f\u007f-\u009f]*$/;
const noControlCharacters = { message: "Tidak boleh berisi karakter kontrol" };
const manifestFields = {
  ...catalogFields,
  description: catalogFields.description.regex(NO_CONTROL_CHARACTERS, noControlCharacters),
  group: catalogFields.group.regex(NO_CONTROL_CHARACTERS, noControlCharacters),
};
const KeySchema = z.string().max(MAX_SSO_CATALOG_KEY_LENGTH, `Key maksimal ${MAX_SSO_CATALOG_KEY_LENGTH} karakter`);
const DependsOnSchema = z.array(KeySchema).max(MAX_SSO_CATALOG_DEPENDS_ON, `Maksimal ${MAX_SSO_CATALOG_DEPENDS_ON} dependensi per key`);

// The shape checks only. The checks that need the client code live in checkSsoCatalogManifest.
export const SsoCatalogManifestItemSchema = z.object({
  key: KeySchema,
  ...manifestFields,
  depends_on: DependsOnSchema.default([]),
});
export type SsoCatalogManifestItemDTO = z.input<typeof SsoCatalogManifestItemSchema>;

// The file of a satellite app. It is also the body of the preview route.
export const SsoCatalogManifestSchema = z.object({
  format: z.literal(SSO_CATALOG_FORMAT, { message: `Format harus ${SSO_CATALOG_FORMAT}` }),
  app: z.string().min(1, "App wajib diisi").max(40, "App maksimal 40 karakter"),
  permissions: z.array(SsoCatalogManifestItemSchema).max(MAX_SSO_CATALOG_KEYS, `Maksimal ${MAX_SSO_CATALOG_KEYS} key`),
});
export type SsoCatalogManifestDTO = z.input<typeof SsoCatalogManifestSchema>;

// Apply: the manifest and the catalog_version that the preview returned (BR28).
export const RequestSsoCatalogApplySchema = z.object({
  manifest: SsoCatalogManifestSchema,
  catalog_version: z.number().int("Versi harus bilangan bulat").min(0, "Versi tidak boleh negatif"),
});
export type RequestSsoCatalogApplyDTO = z.input<typeof RequestSsoCatalogApplySchema>;

// A key of the stored catalog. `group` is the wire name of the group_label column.
export const ResponseSsoCatalogItemSchema = z.object({
  key: z.string(),
  ...catalogFields,
  depends_on: z.array(z.string()),
  retired_at: zDate.nullable(),
}).strict();
export type ResponseSsoCatalogItemDTO = z.infer<typeof ResponseSsoCatalogItemSchema>;

export const ResponseSsoCatalogSchema = z.object({
  catalog_version: z.number().int().nonnegative(),
  catalog_updated_at: zDate.nullable(),
  permissions: z.array(ResponseSsoCatalogItemSchema),
}).strict();
export type ResponseSsoCatalogDTO = z.infer<typeof ResponseSsoCatalogSchema>;

const diffFields = z.object({
  description: z.string(),
  group: z.string(),
  level: SsoCatalogLevelSchema,
  depends_on: z.array(z.string()),
}).strict();
const diffItem = diffFields.extend({ key: z.string() }).strict();

// Preview: the same diff as the apply, without a write. `retired` = held by a Jabatan, `removed` = held by none (BR26).
export const ResponseSsoCatalogPreviewSchema = z.object({
  catalog_version: z.number().int().nonnegative(),
  unchanged: z.boolean(),
  added: z.array(diffItem),
  retired: z.array(diffItem),
  removed: z.array(diffItem),
  revived: z.array(diffItem),
  changed: z.array(z.object({ key: z.string(), old: diffFields, new: diffFields }).strict()),
}).strict();
export type ResponseSsoCatalogPreviewDTO = z.infer<typeof ResponseSsoCatalogPreviewSchema>;

const count = z.number().int().nonnegative();
export const ResponseSsoCatalogApplySchema = z.object({
  catalog_version: z.number().int().nonnegative(),
  unchanged: z.boolean(),
  added: count,
  retired: count,
  removed: count,
  revived: count,
  changed: count,
}).strict();
export type ResponseSsoCatalogApplyDTO = z.infer<typeof ResponseSsoCatalogApplySchema>;

/** One reason of a refused manifest: the key it is about (null for a file-level fault) and where it sits. */
export type SsoCatalogIssue = { key: string | null; path: Array<string | number>; message: string };

const KEY_TAIL = /^[a-z0-9_-]+(:[a-z0-9_-]+)*$/;

/**
 * The manifest checks that need the client code (BR24). It returns every reason, never only the first,
 * so the 422 can list each key (AC39, AC40, AC42). An empty list = the file passes.
 */
export function checkSsoCatalogManifest(manifest: SsoCatalogManifestDTO, clientCode: string): SsoCatalogIssue[] {
  const issues: SsoCatalogIssue[] = [];
  if (manifest.app !== clientCode) {
    issues.push({ key: null, path: ["app"], message: `App harus sama dengan kode client (${clientCode})` });
  }
  const prefix = `${clientCode}:`;
  const accessKey = ssoAccessKeyOf(clientCode);
  const allKeys = new Set(manifest.permissions.map((permission) => permission.key));
  const seen = new Set<string>();
  const edges = new Map<string, string[]>();

  manifest.permissions.forEach((permission, index) => {
    const { key } = permission;
    const at = (...tail: Array<string | number>): Array<string | number> => ["permissions", index, ...tail];
    if (key === accessKey) {
      issues.push({ key, path: at("key"), message: "Key akses aplikasi diatur oleh ERP, bukan oleh katalog" });
    } else if (!key.startsWith(prefix) || !KEY_TAIL.test(key.slice(prefix.length))) {
      issues.push({ key, path: at("key"), message: `Key harus diawali "${prefix}" dan memakai huruf kecil, angka, underscore, atau strip, dipisah titik dua` });
    }
    if (seen.has(key)) issues.push({ key, path: at("key"), message: "Key muncul lebih dari sekali" });
    seen.add(key);

    const dependencies = permission.depends_on ?? [];
    dependencies.forEach((dependency, dependencyIndex) => {
      if (dependency === key) {
        issues.push({ key, path: at("depends_on", dependencyIndex), message: "Key tidak boleh bergantung pada dirinya sendiri" });
      } else if (!allKeys.has(dependency)) {
        issues.push({ key, path: at("depends_on", dependencyIndex), message: `Dependensi "${dependency}" tidak ada di file ini` });
      }
    });
    edges.set(key, dependencies.filter((dependency) => dependency !== key && allKeys.has(dependency)));
  });

  // A key is on a cycle when it can reach itself through depends_on. At most 200 keys, so one walk per key is cheap.
  const reachesItself = (start: string): boolean => {
    const visited = new Set<string>();
    const stack = [...(edges.get(start) ?? [])];
    while (stack.length > 0) {
      const next = stack.pop() as string;
      if (next === start) return true;
      if (visited.has(next)) continue;
      visited.add(next);
      stack.push(...(edges.get(next) ?? []));
    }
    return false;
  };
  const reported = new Set<string>();
  manifest.permissions.forEach((permission, index) => {
    if (reported.has(permission.key) || !reachesItself(permission.key)) return;
    reported.add(permission.key);
    issues.push({ key: permission.key, path: ["permissions", index, "depends_on"], message: "Dependensi membentuk siklus" });
  });
  return issues;
}
