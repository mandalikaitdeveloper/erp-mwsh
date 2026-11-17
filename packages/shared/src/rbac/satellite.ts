import { getAllPermissionKeys } from "./permissions.js";

const ACCESS_KEY = /^sso:([a-z0-9-]+):access$/;

/** Key prefix of a satellite app, from its access key: `sso:drp:access` → `drp:`. Null for any other key. */
export function appPrefixOf(accessKey: string | null | undefined): string | null {
  const app = ACCESS_KEY.exec(accessKey ?? "")?.[1];
  return app ? `${app}:` : null;
}

/** Registry keys that start with the prefix. An empty prefix matches nothing. */
export function registryKeysWithPrefix(prefix: string): string[] {
  if (!prefix) return [];
  return getAllPermissionKeys().filter((key) => key.startsWith(prefix));
}
