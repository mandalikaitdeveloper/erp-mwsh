import { z } from "zod";
import { QuerySizeSchema, ResponseSizeSchema } from "@erp/shared/master/size/size.schema";

export { ResponseSizeSchema };
export type ResponseSizeDTO = z.infer<typeof ResponseSizeSchema>;

// QuerySizeDTO: use z.infer for proper coercion types (shared uses z.input → unknown).
export { QuerySizeSchema };
export type QuerySizeDTO = z.infer<typeof QuerySizeSchema>;
