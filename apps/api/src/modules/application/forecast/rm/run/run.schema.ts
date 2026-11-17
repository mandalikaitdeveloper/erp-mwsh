import { z } from "zod";
import {
    RequestForecastRmSchema,
    ResponseForecastRmRunSchema,
    type ResponseForecastRmRunDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";

export const ForecastRmRunJobPayloadSchema = z.object({
    request: RequestForecastRmSchema,
    actorEmail: z.string().email(),
    // The real actor in an act-as session; `actorEmail` then names the target (flow.md → Activity log identity).
    actAsActorEmail: z.string().email().optional(),
    lockToken: z.string().optional(),
});
export type ForecastRmRunJobPayloadDTO = z.infer<
    typeof ForecastRmRunJobPayloadSchema
>;

export const ForecastRmRunJobResultSchema = ResponseForecastRmRunSchema;
export type ForecastRmRunJobResultDTO = ResponseForecastRmRunDTO;