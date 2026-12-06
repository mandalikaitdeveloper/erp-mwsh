import { Worker } from 'bullmq';
import type { Processor } from 'bullmq';
import { logger } from './lib/logger.js';
import { bullConnection, QUEUES } from './config/queue.js';
import { exampleProcessor } from './queues/example.processor.js';
import { exchangeRateProcessor, bootstrapExchangeRate } from './queues/exchange-rate.processor.js';
import { redisClient } from './config/redis.js';
import { activityLogProcessor, bootstrapActivityLogCleanup } from './queues/activity-log.processor.js';
import { ACTIVITY_LOG_QUEUE, releaseCleanLock } from './queues/activity-log.queue.js';
import { bootstrapSheetFailureCleanup, sheetFailureCleanupProcessor } from './queues/sheet-failure-cleanup.processor.js';
import { createFGSheetSyncWorker } from './modules/application/inventory/fg/sheet/sheet.worker.js';
import { createFGImportWorker } from './modules/application/inventory/fg/import/queue/import.worker.js';
import { createItemImportWorker } from './modules/application/item/import/queue/item-import.worker.js';
import { createItemIssuanceImportWorker } from './modules/application/item/issuance/import/queue/issuance-import.worker.js';
import { createItemStockImportWorker } from './modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js';
import { createItemStockSalesImportWorker } from './modules/application/warehouse/item-stock/outlet-sales/queue/outlet-sales.worker.js';
import { createItemRetentionWorker } from './modules/application/item/retention/item-retention.worker.js';
import { bootstrapItemRetention } from './modules/application/item/retention/item-retention.queue.js';
import { createRMImportWorker } from './modules/application/inventory/rm/import/queue/rm-import.worker.js';
import { createSupplierImportWorker } from './modules/application/suppliers/import/queue/supplier-import.worker.js';
import { createSupplierFragranceImportWorker } from './modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.js';
import { createSupplierSheetSyncWorker } from './modules/application/suppliers/sheet/sheet.worker.js';
import { createSupplierFragranceSheetSyncWorker } from './modules/application/suppliers/fragrance/sheet/sheet.worker.js';
import { createRMSheetSyncWorker } from './modules/application/inventory/rm/sheet/sheet.worker.js';
import { createFGIssuanceImportWorker } from './modules/application/inventory/issuance/fg/import/queue/issuance-import.worker.js';
import { createRMIssuanceImportWorker } from './modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.js';
import { createForecastRunWorker } from './modules/application/forecast/run/queue/run.worker.js';
import { createForecastRmRunWorker } from './modules/application/forecast/rm/run/queue/run.worker.js';
import { createFGRecipeImportWorker } from './modules/application/forecast/recipe/import/queue/recipe-import.worker.js';
import { createProductionRecipeImportWorker } from './modules/application/production/recipe/import/queue/recipe-import.worker.js';
import { createStockAttachmentPurgeWorker } from './modules/application/inventory/fg/stock/reject/purge/purge.worker.js';
import { bootstrapStockAttachmentPurge } from './modules/application/inventory/fg/stock/reject/purge/purge.queue.js';
import { createSsoEndWorker } from './modules/oidc/queue/sso-end.worker.js';
import { createSsoLogoutWorker } from './modules/oidc/queue/sso-logout.worker.js';
import { createSsoCleanupWorker } from './modules/oidc/queue/sso-cleanup.worker.js';
import { createSsoReconcileWorker } from './modules/oidc/queue/sso-reconcile.worker.js';
import { bootstrapSsoSessionCleanup, bootstrapSsoSessionReconcile } from './queues/sso-session.queue.js';
import { createRefreshTokenCleanupWorker } from './modules/auth/cleanup/cleanup.worker.js';
import { bootstrapRefreshTokenCleanup } from './modules/auth/cleanup/cleanup.queue.js';
import { createTransferCarryWorker } from './modules/application/warehouse/transfer/carry/queue/carry.worker.js';
import { bootstrapTransferCarry } from './modules/application/warehouse/transfer/carry/queue/carry.queue.js';

const workers: Worker[] = [];

// `error` fires for worker/connection-level faults (rare). `failed` fires per job
// whose processor threw — this was previously unlistened for every queue except
// activityLog (and there only to release a lock, not to log), so job failures were
// silently swallowed by BullMQ instead of reaching the console/log file.
function attachWorkerLogging(name: string, worker: Worker) {
  worker.on('error', (err) => {
    logger.error(`Worker error on queue '${name}'`, { error: err.message, stack: err.stack });
  });
  worker.on('failed', (job, err) => {
    logger.error(`Job failed on queue '${name}'`, {
      jobId: job?.id,
      jobName: job?.name,
      attemptsMade: job?.attemptsMade,
      error: err.message,
      stack: err.stack,
    });
  });
  workers.push(worker);
  logger.info(`Registered worker for queue: ${name}`);
}

function registerQueue(name: string, processor: Processor) {
  const worker = new Worker(name, processor, { connection: bullConnection });
  attachWorkerLogging(name, worker);
}

registerQueue(QUEUES.EXAMPLE, exampleProcessor);
registerQueue(QUEUES.FX_RATE, exchangeRateProcessor);
bootstrapExchangeRate().catch((error: unknown) =>
  logger.error('Exchange rate bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  })
);
// registerQueue('export-csv', exportCsvProcessor);

const activityLogWorker = new Worker(ACTIVITY_LOG_QUEUE, activityLogProcessor, { connection: bullConnection });
activityLogWorker.on('completed', async (job) => {
  if (job.name === 'clean' && job.id) await releaseCleanLock(job.id);
});
activityLogWorker.on('failed', async (job) => {
  if (job?.name === 'clean' && job.id) await releaseCleanLock(job.id);
});
attachWorkerLogging(ACTIVITY_LOG_QUEUE, activityLogWorker);
registerQueue(QUEUES.SHEET_FAILURE_CLEANUP, sheetFailureCleanupProcessor);

attachWorkerLogging(QUEUES.FG_SHEET_SYNC, createFGSheetSyncWorker());
attachWorkerLogging(QUEUES.FG_IMPORT, createFGImportWorker());
attachWorkerLogging(QUEUES.RM_IMPORT, createRMImportWorker());
attachWorkerLogging(QUEUES.ITEM_IMPORT, createItemImportWorker());
attachWorkerLogging(QUEUES.ITEM_ISSUANCE_IMPORT, createItemIssuanceImportWorker());
attachWorkerLogging(QUEUES.ITEM_STOCK_IMPORT, createItemStockImportWorker());
attachWorkerLogging(QUEUES.ITEM_STOCK_SALES_IMPORT, createItemStockSalesImportWorker());
attachWorkerLogging(QUEUES.ITEM_RETENTION, createItemRetentionWorker());
bootstrapItemRetention().catch((error: unknown) =>
  logger.error('Item retention bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  }),
);
attachWorkerLogging(QUEUES.RM_SHEET_SYNC, createRMSheetSyncWorker());
attachWorkerLogging(QUEUES.FG_ISSUANCE_IMPORT, createFGIssuanceImportWorker());
attachWorkerLogging(QUEUES.RM_ISSUANCE_IMPORT, createRMIssuanceImportWorker());
attachWorkerLogging(QUEUES.SUPPLIER_IMPORT, createSupplierImportWorker());
attachWorkerLogging(QUEUES.SUPPLIER_FRAGRANCE_IMPORT, createSupplierFragranceImportWorker());
attachWorkerLogging(QUEUES.SUPPLIER_SHEET_SYNC, createSupplierSheetSyncWorker());
attachWorkerLogging(QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC, createSupplierFragranceSheetSyncWorker());
attachWorkerLogging(QUEUES.FORECAST_RUN, createForecastRunWorker());
attachWorkerLogging(QUEUES.RM_FORECAST_RUN, createForecastRmRunWorker());
attachWorkerLogging(QUEUES.RECIPE_IMPORT, createFGRecipeImportWorker());
attachWorkerLogging(QUEUES.PRODUCTION_RECIPE_IMPORT, createProductionRecipeImportWorker());
attachWorkerLogging(QUEUES.STOCK_ATTACHMENT_PURGE, createStockAttachmentPurgeWorker());
bootstrapStockAttachmentPurge().catch((error: unknown) =>
  logger.error('Stock attachment purge bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  }),
);

attachWorkerLogging(QUEUES.REFRESH_TOKEN_CLEANUP, createRefreshTokenCleanupWorker());
bootstrapRefreshTokenCleanup().catch((error: unknown) =>
  logger.error('Refresh token cleanup bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  }),
);

attachWorkerLogging(QUEUES.WAREHOUSE_TRANSFER_CARRY, createTransferCarryWorker());
bootstrapTransferCarry().catch((error: unknown) =>
  logger.error('Warehouse transfer month carry bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  }),
);

attachWorkerLogging(QUEUES.SSO_SESSION_END, createSsoEndWorker());
attachWorkerLogging(QUEUES.SSO_BACKCHANNEL_LOGOUT, createSsoLogoutWorker());
attachWorkerLogging(QUEUES.SSO_SESSION_CLEANUP, createSsoCleanupWorker());
attachWorkerLogging(QUEUES.SSO_SESSION_RECONCILE, createSsoReconcileWorker());
bootstrapSsoSessionCleanup().catch((error: unknown) =>
  logger.error('SSO session cleanup bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  }),
);
bootstrapSsoSessionReconcile().catch((error: unknown) =>
  logger.error('SSO session reconciler bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  }),
);

bootstrapActivityLogCleanup().catch((error: unknown) =>
  logger.error('Activity log cleanup bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  }),
);

bootstrapSheetFailureCleanup().catch((error: unknown) =>
  logger.error('Sheet failure cleanup bootstrap failed', {
    error: error instanceof Error ? error.message : String(error),
  }),
);

const shutdown = async () => {
  logger.info('Shutting down worker process...');
  // close() without force=true waits for the active job to finish before closing
  await Promise.all(workers.map((w) => w.close()));
  logger.info('Workers shutdown complete.');
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

logger.info('BullMQ Worker registry started and listening for jobs.');
