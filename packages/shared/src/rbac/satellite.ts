import { getAllPermissionKeys } from "./permissions.js";

// The client code format of INTEGRATION_CLIENT_CODE_REGEX: lowercase letters, digits, underscore (BR6).
const ACCESS_KEY = /^sso:([a-z0-9_]+):access$/;

/** Key prefix of a satellite app, from its access key: `sso:drp:access` → `drp:`. Null for any other key. */
export function appPrefixOf(accessKey: string | null | undefined): string | null {
  const app = ACCESS_KEY.exec(accessKey ?? "")?.[1];
  return app ? `${app}:` : null;
}

/** Access key of a client code: `drp` → `sso:drp:access`. The server sets it once (BR6). */
export function ssoAccessKeyOf(clientCode: string): string {
  return `sso:${clientCode}:access`;
}

// `sso` names the access keys themselves, so it stays reserved when no static key starts with it.
const ALWAYS_RESERVED_CODES: ReadonlySet<string> = new Set(["sso"]);

/**
 * True when a client code cannot name a satellite app (BR23): it equals the first segment of a static
 * registry key (purchase, system, ...), or it is `sso`. Apply it when a client binds its access key,
 * never to a client whose access key is already set (BR6).
 */
export function isReservedSsoClientCode(code: string): boolean {
  return ALWAYS_RESERVED_CODES.has(code) || getAllPermissionKeys().some((key) => key.split(":")[0] === code);
}

/** Registry keys that start with the prefix. An empty prefix matches nothing. */
export function registryKeysWithPrefix(prefix: string): string[] {
  if (!prefix) return [];
  return getAllPermissionKeys().filter((key) => key.startsWith(prefix));
}
