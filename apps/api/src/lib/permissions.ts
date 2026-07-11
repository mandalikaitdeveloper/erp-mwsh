// src/lib/permissions.ts

const _PERMISSIONS = {
  HR: {
    EMPLOYEE_VIEW:   { key: 'hr:employee:view',    description: 'Lihat data karyawan' },
    EMPLOYEE_CREATE: { key: 'hr:employee:create',  description: 'Tambah karyawan' },
    EMPLOYEE_UPDATE: { key: 'hr:employee:update',  description: 'Edit data karyawan' },
    LEAVE_APPROVE:   { key: 'hr:leave:approve',    description: 'Approve permohonan cuti' },
    PAYROLL_VIEW:    { key: 'hr:payroll:view',      description: 'Lihat data payroll' },
  },
  SYSTEM: {
    DIVISION_MANAGE: { key: 'system:division:manage', description: 'Kelola divisi' },
    POSITION_MANAGE: { key: 'system:position:manage', description: 'Kelola posisi & permissions' },
    ACCOUNT_ASSIGN:  { key: 'system:account:assign',  description: 'Assign posisi ke akun' },
  },
  MASTER: {
    EXCHANGE_RATE_REFRESH: {
      key: 'master:exchange_rate:refresh',
      description: 'Force refresh kurs dari Bank Indonesia',
    },
    USER_READ: {
      key: 'master:user:read',
      description: 'Lihat daftar user (thin selector untuk form)',
    },
  },
  ACTIVITY_LOG: {
    READ:  { key: 'activity_log:read',  description: 'Lihat log aktivitas' },
    CLEAN: { key: 'activity_log:clean', description: 'Bersihkan / hapus log aktivitas' },
  },
  SUPPLIER: {
    READ:             { key: 'supplier:read',             description: 'Lihat data supplier' },
    CREATE:           { key: 'supplier:create',           description: 'Tambah supplier baru' },
    UPDATE:           { key: 'supplier:update',           description: 'Edit data supplier' },
    DELETE:           { key: 'supplier:delete',           description: 'Hapus/soft-delete supplier' },
    RESTORE:          { key: 'supplier:restore',          description: 'Restore supplier dari trash' },
    FRAGRANCE_READ:   { key: 'supplier:fragrance:read',   description: 'Lihat data supplier fragrance' },
    FRAGRANCE_CREATE: { key: 'supplier:fragrance:create', description: 'Tambah supplier fragrance' },
    FRAGRANCE_UPDATE: { key: 'supplier:fragrance:update', description: 'Edit supplier fragrance' },
    FRAGRANCE_DELETE: { key: 'supplier:fragrance:delete', description: 'Hapus supplier fragrance' },
    FRAGRANCE_RESTORE:{ key: 'supplier:fragrance:restore',description: 'Restore supplier fragrance dari trash' },
  },
  INVENTORY: {
    FG_READ:           { key: 'inventory:fg:read',            description: 'Lihat data Finish Good' },
    FG_WRITE:          { key: 'inventory:fg:write',           description: 'Tambah/edit Finish Good' },
    FG_DELETE:         { key: 'inventory:fg:delete',          description: 'Hapus/restore Finish Good' },
    FG_FORECAST_READ:  { key: 'inventory:fg-forecast:read',   description: 'Lihat parameter forecast FG' },
    FG_FORECAST_WRITE: { key: 'inventory:fg-forecast:write',  description: 'Edit parameter forecast FG' },
    RM_READ:           { key: 'inventory:rm:read',   description: 'Lihat data Raw Material' },
    RM_WRITE:          { key: 'inventory:rm:write',  description: 'Tambah/edit Raw Material' },
    RM_DELETE:         { key: 'inventory:rm:delete', description: 'Hapus/restore Raw Material' },
  },
  WAREHOUSE: {
    READ:    { key: 'warehouse:read',    description: 'Lihat data gudang' },
    CREATE:  { key: 'warehouse:create',  description: 'Tambah gudang' },
    UPDATE:  { key: 'warehouse:update',  description: 'Edit gudang' },
    DELETE:  { key: 'warehouse:delete',  description: 'Soft-delete / clean gudang' },
    RESTORE: { key: 'warehouse:restore', description: 'Restore gudang dari trash' },
  },
  OUTLET: {
    READ:    { key: 'outlet:read',    description: 'Lihat data outlet' },
    CREATE:  { key: 'outlet:create',  description: 'Tambah outlet' },
    UPDATE:  { key: 'outlet:update',  description: 'Edit outlet' },
    DELETE:  { key: 'outlet:delete',  description: 'Soft-delete / clean outlet' },
    RESTORE: { key: 'outlet:restore', description: 'Restore outlet dari trash' },
  },
} as const;

export const PERMISSIONS = _PERMISSIONS;

export type PermissionKey =
  (typeof _PERMISSIONS)[keyof typeof _PERMISSIONS][keyof (typeof _PERMISSIONS)[keyof typeof _PERMISSIONS]]['key'];

export function getAllPermissions(): Array<{ key: string; description: string; module: string }> {
  return Object.entries(_PERMISSIONS).flatMap(([module, perms]) =>
    Object.values(perms).map((p) => ({ key: p.key, description: p.description, module })),
  );
}

export function isValidPermissionKey(key: string): boolean {
  return getAllPermissions().some((p) => p.key === key);
}
