import { z } from "zod";
import { ApiClientError } from "@/lib/api";

// A response that fails the shared schema is a server contract fault: report it as 502, not as data.
export function parseQCResponse<S extends z.ZodType>(schema: S, value: unknown, message: string): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiClientError(502, message);
  return parsed.data;
}

// Page envelope of the QC list endpoints; the shape is PaginatedResponse from @erp/shared.
export const qcPageSchema = <I extends z.ZodType, Q extends z.ZodType>(item: I, query: Q) =>
  z.object({
    items: z.array(item),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
    query,
  });
