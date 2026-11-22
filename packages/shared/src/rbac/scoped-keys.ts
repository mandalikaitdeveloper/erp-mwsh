// ADR 0008: a scoped key is `<static read key>:<record slug>`. It grants one record, the static
// key grants every record. `PermissionKey` stays the union of static registry keys: only these
// helpers build and parse a scoped key, so no code writes the pattern by hand. No wildcard exists.

/** Static keys that have scoped keys. Today only `warehouse:read`. */
export const SCOPED_KEY_BASES = ["warehouse:read"] as const;
export type ScopedKeyBase = (typeof SCOPED_KEY_BASES)[number];

/** The Warehouse `slug` column is `VARCHAR(255)`. */
export const SCOPED_SLUG_MAX_LENGTH = 255;

export const WAREHOUSE_READ_BASE = "warehouse:read" as const satisfies ScopedKeyBase;
export const WAREHOUSE_READ_SCOPED_PREFIX = `${WAREHOUSE_READ_BASE}:` as const;

/** Longest valid key: the longest prefix plus a 255-character slug. Used by the Role request and the permission item. */
export const SCOPED_KEY_MAX_LENGTH =
  Math.max(...SCOPED_KEY_BASES.map((base) => base.length + 1)) + SCOPED_SLUG_MAX_LENGTH;

// Slug alphabet of `normalizeSlug`: lowercase letters, digits, hyphen. No `*`, no `:`, no space.
const SLUG_PATTERN = /^[a-z0-9-]+$/;

function isValidSlug(slug: string): boolean {
  return slug.length >= 1 && slug.length <= SCOPED_SLUG_MAX_LENGTH && SLUG_PATTERN.test(slug);
}

export type ParsedScopedKey = { base: ScopedKeyBase; slug: string };

/** Builds `<base>:<slug>`. Throws for an empty, wildcard, or malformed slug (AC21). */
export function buildScopedKey(base: ScopedKeyBase, slug: string): string {
  if (!isValidSlug(slug)) throw new Error(`Invalid scoped key slug for ${base}`);
  return `${base}:${slug}`;
}

/** Builds `warehouse:read:<slug>`. */
export function buildWarehouseReadKey(slug: string): string {
  return buildScopedKey(WAREHOUSE_READ_BASE, slug);
}

/** Pure prefix test: true for any key that starts with a scoped prefix, valid or not. */
export function hasScopedKeyPrefix(key: string): boolean {
  return SCOPED_KEY_BASES.some((base) => key.startsWith(`${base}:`));
}

/** Parses a valid scoped key, or returns null (static key, wildcard, empty slug, other prefix). */
export function parseScopedKey(key: string): ParsedScopedKey | null {
  for (const base of SCOPED_KEY_BASES) {
    const prefix = `${base}:`;
    if (!key.startsWith(prefix)) continue;
    const slug = key.slice(prefix.length);
    return isValidSlug(slug) ? { base, slug } : null;
  }
  return null;
}

/** The slug of a `warehouse:read:<slug>` key, or null. */
export function parseWarehouseReadKey(key: string): string | null {
  const parsed = parseScopedKey(key);
  return parsed?.base === WAREHOUSE_READ_BASE ? parsed.slug : null;
}

/** True only for a valid scoped key. */
export function isScopedKey(key: string): boolean {
  return parseScopedKey(key) !== null;
}
