import {
    FGIssuanceImportRowSchema,
    ItemSchema,
    LockIssuanceSchema,
    QueryIssuanceRekapSchema,
    QueryIssuanceSchema,
    RekapItemSchema,
    RequestIssuanceBulkSchema,
    ResponseFGIssuanceSchema,
    ResponseLockIssuanceSchema,
} from "@erp/shared/inventory/fg/issuance/issuance.schema";
import {
    ParamChannelSchema,
    QueryChannelSchema,
    RequestChannelSchema,
    ResponseChannelSchema,
} from "@erp/shared/inventory/fg/issuance/channel/channel.schema";

export const FG_ISSUANCE_CONTRACT_FIXTURES = {
    request: {
        bulk: { fg_slug: "fixture-fg", year: 2026, month: 7, items: [{ channel_code: "ONLINE", qty: 12 }] },
        bulkInvalid: { fg_slug: "fixture-fg", year: 2026, month: 7, items: [{ channel_code: "ONLINE", qty: -1 }] },
        query: { page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" },
        rekapQuery: { year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" },
        lock: { fg_slug: "fixture-fg", year: 2026, month: 7, action: "lock" },
        lockInvalid: { fg_slug: "fixture-fg", year: 2026, month: 7, action: "invalid" },
        channel: { code: "ONLINE", name: "Online" },
        channelInvalid: { code: "", name: "" },
        channelQuery: { is_active: true },
        channelParam: { id: 1 },
        importRow: { CODE: "FG-001", QTY: "12" },
    },
    response: {
        issuance: {
            fg_slug: "fixture-fg", fg_code: "FG-001", fg_name: "Fixture FG", fg_size: null,
            period_qtys: [{ year: 2026, month: 7, qty: 12 }],
            channels: [{ code: "ONLINE", name: "Online" }], total_qty: 12,
            locked_at: null, locked_by: null, updated_at: new Date("2026-07-01T00:00:00.000Z"),
        },
        rekap: {
            fg_slug: "fixture-fg", fg_code: "FG-001", fg_name: "Fixture FG", fg_size: null,
            channels: [{ channel_code: "ONLINE", channel_name: "Online", qty: 12 }],
            total_qty: 12, locked_at: null, locked_by: null,
        },
        lock: { affected: 1 },
        channel: { id: 1, code: "ONLINE", name: "Online", is_active: true, created_at: new Date("2026-07-01T00:00:00.000Z") },
        deletedChannel: { deleted: true },
    },
} as const;

export const fgIssuanceContractSchemas = [
    [RequestIssuanceBulkSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.bulk],
    [QueryIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.query],
    [QueryIssuanceRekapSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.rekapQuery],
    [LockIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.lock],
    [RequestChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.channel],
    [QueryChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.channelQuery],
    [ParamChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.channelParam],
    [ItemSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.bulk.items[0]],
    [FGIssuanceImportRowSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.importRow],
] as const;

export const fgIssuanceResponseExamples = [
    [ResponseFGIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.issuance],
    [RekapItemSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.rekap],
    [ResponseLockIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.lock],
    [ResponseChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.channel],
] as const;
