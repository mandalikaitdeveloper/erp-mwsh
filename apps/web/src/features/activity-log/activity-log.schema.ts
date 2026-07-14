import { z } from "zod";
import { LogActivities } from "@erp/shared";
import { ResponseActivityLogSchema } from "@erp/shared/activity-log/activity-log.schema";

export {
    QueryActivityLogSchema,
    type QueryActivityLogDTO,
    ResponseActivityLogSchema,
    type ResponseActivityLogDTO,
    RequestActivityLogSchema,
    type RequestActivityLogDTO,
} from "@erp/shared/activity-log/activity-log.schema";

export const LOG_ACTIVITIES = LogActivities;
export const LogActivitySchema = z.enum(LogActivities);
export type LogActivity = (typeof LogActivities)[number];

export const ResponseActivityLogListSchema = z.object({
    items: z.array(ResponseActivityLogSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});
export type ResponseActivityLogListDTO = z.infer<typeof ResponseActivityLogListSchema>;

export const CLEAN_JOB_STATES = [
    "waiting",
    "active",
    "completed",
    "failed",
    "delayed",
] as const;
export type CleanJobState = (typeof CLEAN_JOB_STATES)[number];
