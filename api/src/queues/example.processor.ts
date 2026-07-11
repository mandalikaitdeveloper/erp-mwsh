import { Job } from 'bullmq';
import { logger } from '../lib/logger.js';

export const exampleProcessor = async (job: Job) => {
  logger.info(`Processing job ${job.id} in queue 'example'`, { data: job.data });
  
  try {
    // Blueprint for processor logic
    await new Promise((resolve) => setTimeout(resolve, 1000));
    
    logger.info(`Successfully processed job ${job.id}`);
    return { success: true, processedAt: new Date().toISOString() };
  } catch (error) {
    logger.error(`Failed to process job ${job.id}`, { error });
    throw error;
  }
};
