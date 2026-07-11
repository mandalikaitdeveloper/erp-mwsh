import { Worker } from 'bullmq';
import type { Processor } from 'bullmq';
import { logger } from './lib/logger.js';
import { bullConnection, QUEUES } from './config/queue.js';
import { exampleProcessor } from './queues/example.processor.js';
import { exchangeRateProcessor, bootstrapExchangeRate } from './queues/exchange-rate.processor.js';
import { redisClient } from './config/redis.js';
import { activityLogProcessor, bootstrapActivityLogCleanup } from './queues/activity-log.processor.js';
import { ACTIVITY_LOG_QUEUE, CLEAN_LOCK_KEY } from './queues/activity-log.queue.js';
import { createFGSheetSyncWorker } from './modules/application/inventory/fg/sheet/sheet.worker.js';
import { createFGImportWorker } from './modules/application/inventory/fg/import/queue/import.worker.js';
import { createRMImportWorker } from './modules/application/inventory/rm/import/queue/rm-import.worker.js';
import { createSupplierImportWorker } from './modules/application/suppliers/import/queue/supplier-import.worker.js';
import { createSupplierFragranceImportWorker } from './modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.js';
import { createSupplierSheetSyncWorker } from './modules/application/suppliers/sheet/sheet.worker.js';
import { createSupplierFragranceSheetSyncWorker } from './modules/application/suppliers/fragrance/sheet/sheet.worker.js';
import { createRMSheetSyncWorker } from './modules/application/inventory/rm/sheet/sheet.worker.js';

const workers: Worker[] = [];

function registerQueue(name: string, processor: Processor) {
  const worker = new Worker(name, processor, { connection: bullConnection });

  worker.on('error', (err) => {
    logger.error(`Worker error on queue '${name}'`, { error: err.message });
  });

  workers.push(worker);
  logger.info(`Registered worker for queue: ${name}`);
}

registerQueue(QUEUES.EXAMPLE, exampleProcessor);
registerQueue(QUEUES.FX_RATE, exchangeRateProcessor);
bootstrapExchangeRate().catch((err) =>
  logger.error('Exchange rate bootstrap failed', { error: err.message })
);
// registerQueue('export-csv', exportCsvProcessor);

const activityLogWorker = new Worker(ACTIVITY_LOG_QUEUE, activityLogProcessor, { connection: bullConnection });
activityLogWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${ACTIVITY_LOG_QUEUE}'`, { error: err.message }),
);
activityLogWorker.on('completed', async (job) => {
  if (job.name === 'clean') await redisClient.del(CLEAN_LOCK_KEY);
});
activityLogWorker.on('failed', async (job) => {
  if (job?.name === 'clean') await redisClient.del(CLEAN_LOCK_KEY);
});
workers.push(activityLogWorker);
logger.info(`Registered worker for queue: ${ACTIVITY_LOG_QUEUE}`);

const fgSheetWorker = createFGSheetSyncWorker();
fgSheetWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.FG_SHEET_SYNC}'`, { error: err.message }),
);
workers.push(fgSheetWorker);
logger.info(`Registered worker for queue: ${QUEUES.FG_SHEET_SYNC}`);

const fgImportWorker = createFGImportWorker();
fgImportWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.FG_IMPORT}'`, { error: err.message }),
);
workers.push(fgImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.FG_IMPORT}`);

const rmImportWorker = createRMImportWorker();
rmImportWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.RM_IMPORT}'`, { error: err.message }),
);
workers.push(rmImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.RM_IMPORT}`);

const rmSheetSyncWorker = createRMSheetSyncWorker();
rmSheetSyncWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.RM_SHEET_SYNC}'`, { error: err.message }),
);
workers.push(rmSheetSyncWorker);
logger.info(`Registered worker for queue: ${QUEUES.RM_SHEET_SYNC}`);

const supplierImportWorker = createSupplierImportWorker();
supplierImportWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.SUPPLIER_IMPORT}'`, { error: err.message }),
);
workers.push(supplierImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_IMPORT}`);

const supplierFragranceImportWorker = createSupplierFragranceImportWorker();
supplierFragranceImportWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}'`, { error: err.message }),
);
workers.push(supplierFragranceImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}`);

const supplierSheetSyncWorker = createSupplierSheetSyncWorker();
supplierSheetSyncWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.SUPPLIER_SHEET_SYNC}'`, { error: err.message }),
);
workers.push(supplierSheetSyncWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_SHEET_SYNC}`);

const supplierFragranceSheetSyncWorker = createSupplierFragranceSheetSyncWorker();
supplierFragranceSheetSyncWorker.on('error', (err) =>
  logger.error(`Worker error on queue '${QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC}'`, { error: err.message }),
);
workers.push(supplierFragranceSheetSyncWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC}`);

bootstrapActivityLogCleanup().catch((err) =>
  logger.error('Activity log cleanup bootstrap failed', { error: err.message }),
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
