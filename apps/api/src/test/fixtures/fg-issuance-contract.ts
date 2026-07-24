import {
    FGIssuanceImportRowSchema,
    QueryFGIssuanceRekapSchema,
    QueryFGIssuanceSchema,
    RequestFGIssuanceLockSchema,
    RequestFGIssuanceSchema,
    ResponseFGIssuanceLockSchema,
    ResponseFGIssuanceRekapSchema,
    ResponseFGIssuanceSchema,
} from "@erp/shared/inventory/issuance/fg/issuance.schema";
import {
    ParamIssuanceChannelSchema,
    QueryIssuanceChannelSchema,
    RequestIssuanceChannelSchema,
    ResponseIssuanceChannelSchema,
} from "@erp/shared/inventory/issuance/channel/channel.schema";
import {
    ParamFGIssuanceImportSchema,
    RequestExecuteFGIssuanceImportSchema,
    ResponseEnqueueFGIssuanceImportSchema,
    ResponseFGIssuanceImportPreviewSchema,
    ResponseFGIssuanceImportStatusSchema,
} from "@erp/shared/inventory/issuance/fg/import/import.schema";

const IMPORT_ID = "00000000-0000-4000-8000-000000000000";

export const FG_ISSUANCE_CONTRACT_FIXTURES = {
    request: {
        bulk: { fg_slug: "fixture-fg", year: 2026, month: 7, channels: [{ channel_code: "ONLINE", qty: 12 }] },
        bulkInvalid: { fg_slug: "fixture-fg", year: 2026, month: 7, channels: [{ channel_code: "ONLINE", qty: -1 }] },
        query: { page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" },
        rekapQuery: { year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" },
        lock: { fg_slug: "fixture-fg", year: 2026, month: 7, action: "lock" },
        lockInvalid: { fg_slug: "fixture-fg", year: 2026, month: 7, action: "invalid" },
        channel: { code: "ONLINE", name: "Online" },
        channelInvalid: { code: "", name: "" },
        channelQuery: { is_active: true },
        channelParam: { id: 1 },
        importRow: { CODE: "FG-001", QTY: "12" },
        importExecute: { import_id: IMPORT_ID, year: 2026, month: 7, channel_code: "ONLINE" },
        importParam: { import_id: IMPORT_ID },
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
        importPreview: {
            import_id: IMPORT_ID,
            total: 1,
            valid: 1,
            invalid: 0,
            created_at: Date.now(),
            rows: [{ code: "FG-001", qty: 12, errors: [] as string[] }],
        },
        importEnqueue: { import_id: IMPORT_ID, jobId: IMPORT_ID, state: "queued" as const },
        importStatus: { import_id: IMPORT_ID, state: "completed" as const, progress: 100 },
        channelDeleted409: {
            error: {
                code: "CHANNEL_HAS_ISSUANCES",
                message: "Channel tidak dapat dihapus karena masih memiliki data pengeluaran",
            },
        },
    },
} as const;

export const fgIssuanceContractSchemas = [
    [RequestFGIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.bulk],
    [QueryFGIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.query],
    [QueryFGIssuanceRekapSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.rekapQuery],
    [RequestFGIssuanceLockSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.lock],
    [RequestIssuanceChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.channel],
    [QueryIssuanceChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.channelQuery],
    [ParamIssuanceChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.channelParam],
    [FGIssuanceImportRowSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.importRow],
    [RequestExecuteFGIssuanceImportSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.importExecute],
    [ParamFGIssuanceImportSchema, FG_ISSUANCE_CONTRACT_FIXTURES.request.importParam],
] as const;

export const fgIssuanceResponseExamples = [
    [ResponseFGIssuanceSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.issuance],
    [ResponseFGIssuanceRekapSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.rekap],
    [ResponseFGIssuanceLockSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.lock],
    [ResponseIssuanceChannelSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.channel],
    [ResponseFGIssuanceImportPreviewSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.importPreview],
    [ResponseEnqueueFGIssuanceImportSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.importEnqueue],
    [ResponseFGIssuanceImportStatusSchema, FG_ISSUANCE_CONTRACT_FIXTURES.response.importStatus],
] as const;
