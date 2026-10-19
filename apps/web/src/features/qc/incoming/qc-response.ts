import { z } from "zod";
import { ApiClientError } from "@/lib/api";

// A response that fails the shared schema is a server contract fault: report it as 502, not as data.
export function parseQCResponse<S extends z.ZodType>(schema: S, value: unknown, message: string): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiClientError(502, message);
  return parsed.data;
}
