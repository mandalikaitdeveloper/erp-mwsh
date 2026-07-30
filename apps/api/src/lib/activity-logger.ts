import type { Context } from "hono";
import prisma from "../config/prisma.js";
import { logger } from "./logger.js";
import type { LogActivities, Prisma } from "@prisma/client";

const truncateDescription = (description: string): string =>
    description.length > 255
        ? description.substring(0, 252) + "..."
        : description;

export async function logActivityForTransaction(
    tx: Prisma.TransactionClient,
    email: string,
    activity: LogActivities,
    description: string,
): Promise<void> {
    await tx.loggingActivity.create({
        data: {
            email,
            activity,
            description: truncateDescription(description),
        },
    });
}

/**
 * Log activity to database with explicit email.
 * Fail-safe: swallows errors so it doesn't break the main request.
 */
export async function logActivityFor(
    email: string,
    activity: LogActivities,
    description: string,
): Promise<void> {
    try {
        await prisma.loggingActivity.create({
            data: {
                email,
                activity,
                description: truncateDescription(description),
            },
        });
    } catch (error) {
        logger.error("Failed to write activity log", { error, email, activity, description });
    }
}

/**
 * Log activity to database using email from Context.
 * Fail-safe: swallows errors so it doesn't break the main request.
 */
export async function logActivity(
    c: Context,
    activity: LogActivities,
    description: string,
): Promise<void> {
    const user = c.get("user");
    const email = user?.email ?? "system@system.local";
    await logActivityFor(email, activity, description);
}
