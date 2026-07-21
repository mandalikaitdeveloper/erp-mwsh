import { z } from "zod";
import { LogActivities } from "@erp/shared";

export {
    QueryActivityLogSchema,
    type QueryActivityLogDTO,
    ResponseActivityLogSchema,
    type ResponseActivityLogDTO,
    RequestActivityLogSchema,
    type RequestActivityLogDTO,
    ResponseActivityLogListSchema,
    type ResponseActivityLogListDTO,
} from "@erp/shared/activity-log/activity-log.schema";

export const LOG_ACTIVITIES = LogActivities;
export const LogActivitySchema = z.enum(LogActivities);
export type LogActivity = (typeof LogActivities)[number];

export const CLEAN_JOB_STATES = [
    "waiting",
    "active",
    "completed",
    "failed",
    "delayed",
] as const;
export type CleanJobState = (typeof CLEAN_JOB_STATES)[number];
