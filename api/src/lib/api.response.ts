import type { Context } from "hono";

export function sendSuccess<T>(c: Context, data: T, status: 200 | 201 | 202 = 200): Response {
    return c.json({ status: "success", data }, status);
}
