import type { ReactNode } from "react";
import { vi } from "vitest";
import {
  ResponseItemIssuanceItemSchema,
  ResponseItemIssuanceRekapItemSchema,
  type ResponseItemIssuanceDTO,
  type ResponseItemIssuanceRekapDTO,
} from "@erp/shared/item/issuance/issuance.schema";
import { getDefaultStore } from "jotai";
import { seedRmIssuance } from "../../../inventory/issuance/rm/rm-issuance-flag";
import { queryStub } from "../../fixtures";

export const GOR_ID = "5f3c1a2e-9b7d-4c1e-8a2b-0d9e8f7a6b51";
export const MYS_ID = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

/** The mutable state of the mocked router and permissions. */
export const env = {
  search: {} as Record<string, unknown>,
  permissions: [] as string[],
  navigate: vi.fn(),
  canGoBack: true,
  back: vi.fn(),
};

export function routerMock(validate: (raw: Record<string, unknown>) => unknown) {
  return {
    useSearch: () => validate(env.search),
    useNavigate: () => env.navigate,
    useBlocker: () => ({ status: "idle" }),
    useRouter: () => ({ history: { canGoBack: () => env.canGoBack, back: env.back } }),
    Link: ({ to, children, search: _search, ...rest }: { to: string; children: ReactNode; search?: unknown }) => (
      <a href={to} {...rest}>{children}</a>
    ),
  };
}

export const permissionsMock = () => ({
  usePermissions: () => ({
    has: (key: string) => env.permissions.includes(key),
    hasAny: (keys: string[]) => keys.some((key) => env.permissions.includes(key)),
    hasAll: (keys: string[]) => keys.every((key) => env.permissions.includes(key)),
  }),
});

const CHANNELS = [{ code: "SHOPEE", name: "Shopee" }, { code: "TOKOPEDIA", name: "Tokopedia" }];

export function periodRow(overrides: Record<string, unknown> = {}) {
  return ResponseItemIssuanceItemSchema.parse({
    item_id: GOR_ID,
    sku: "GOR-30",
    name: "GORGEOUS TUBEROSE 30ML",
    unit: "PCS",
    size: 30,
    period_qtys: [{ year: 2026, month: 9, qty: 10 }, { year: 2026, month: 10, qty: 17 }],
    channels: CHANNELS,
    total_qty: 27,
    locked_at: null,
    locked_by: null,
    updated_at: "2026-11-20T03:00:00.000Z",
    ...overrides,
  });
}

export function rekapRow(sku: string, overrides: Record<string, unknown> = {}) {
  return ResponseItemIssuanceRekapItemSchema.parse({
    item_id: sku === "GOR-30" ? GOR_ID : crypto.randomUUID(),
    sku,
    name: `NAMA ${sku}`,
    unit: "PCS",
    channels: [
      { channel_code: "SHOPEE", channel_name: "Shopee", qty: 12 },
      { channel_code: "TOKOPEDIA", channel_name: "Tokopedia", qty: 5 },
    ],
    total_qty: 17,
    locked_at: null,
    locked_by: null,
    ...overrides,
  });
}

export function periodResult(items: ResponseItemIssuanceDTO["items"], total = items.length, page = 1) {
  return queryStub<ResponseItemIssuanceDTO>({ items, total, page, take: 25 });
}

export function rekapResult(items: ResponseItemIssuanceRekapDTO["items"], total = items.length, page = 1) {
  return queryStub<ResponseItemIssuanceRekapDTO>({ items, total, page, take: 25, year: 2026, month: 10 });
}

export const mutation = <Result,>(result: Result) => ({ mutateAsync: vi.fn(async () => result), isPending: false });

/** Sets `account.features.rm_issuance_enabled` in the default jotai store, which the pages read without a Provider (BR4, N7). */
export const setRmIssuanceFlag = (enabled: boolean | undefined) => seedRmIssuance(getDefaultStore(), enabled);
