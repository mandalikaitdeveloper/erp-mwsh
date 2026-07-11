export * from "@erp/shared/auth/auth.schema";

export type AccessClaims = { sub: string; role: string; perms: string[]; type: "access" };
export type RefreshClaims = { sub: string; jti: string; fid: string; type: "refresh" };
export type DeviceMeta = { ip: string; userAgent: string };
