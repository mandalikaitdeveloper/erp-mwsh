import { z } from "zod";

// 1:1 mirror of backend `activity-log/activity-log.schema.ts`. Diff vs BE: empty.
// `LogActivities` is module-local (NOT from @/shared/types) — values mirror the
// Prisma enum. `created_at` uses z.coerce.date() (BE z.date(); coerced from ISO).

export const LOG_ACTIVITIES = ["CREATE", "UPDATE", "DELETE", "CLEAN", "LOGIN", "LOGOUT"] as const;
export const LogActivitySchema = z.enum(LOG_ACTIVITIES);
export type LogActivity = (typeof LOG_ACTIVITIES)[number];

// ─── Query (list filters) ─────────────────────────────────────────
export const QueryActivityLogSchema = z.object({
    search: z.string().trim().optional(),
    email: z.string().trim().optional(),
    activity: LogActivitySchema.optional(),
    date_from: z.coerce.date().optional(),
    date_to: z.coerce.date().optional(),
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
});
export type QueryActivityLogDTO = z.infer<typeof QueryActivityLogSchema>;

// ─── Response (one log row) ───────────────────────────────────────
export const ResponseActivityLogSchema = z.object({
    id: z.number().int(),
    email: z.string(),
    activity: LogActivitySchema,
    description: z.string(),
    created_at: z.coerce.date(),
});
export type ResponseActivityLogDTO = z.infer<typeof ResponseActivityLogSchema>;

export const ResponseActivityLogListSchema = z.object({
    items: z.array(ResponseActivityLogSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});
export type ResponseActivityLogListDTO = z.infer<typeof ResponseActivityLogListSchema>;

// ─── Request (clean criteria) ─────────────────────────────────────
export const RequestActivityLogSchema = z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("olderThan"), days: z.number().int().min(1) }),
    z.object({ mode: z.literal("all") }),
]);
export type RequestActivityLogDTO = z.input<typeof RequestActivityLogSchema>;

// ─── Clean job status ─────────────────────────────────────────────
export const CLEAN_JOB_STATES = [
    "waiting",
    "active",
    "completed",
    "failed",
    "delayed",
] as const;
export type CleanJobState = (typeof CLEAN_JOB_STATES)[number];
