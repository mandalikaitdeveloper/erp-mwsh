import { z } from "zod";
import {
    RequestForecastSchema,
    ResponseForecastRunSchema,
    type ResponseForecastRunDTO,
} from "@erp/shared/forecast/forecast.schema";

export const ForecastRunJobPayloadSchema = z.object({
    request: RequestForecastSchema,
    actorEmail: z.string().email(),
    // The real actor in an act-as session; `actorEmail` then names the target (flow.md → Activity log identity).
    actAsActorEmail: z.string().email().optional(),
    lockToken: z.string().optional(),
});
export type ForecastRunJobPayloadDTO = z.infer<typeof ForecastRunJobPayloadSchema>;

export const ForecastRunJobResultSchema = ResponseForecastRunSchema;
export type ForecastRunJobResultDTO = ResponseForecastRunDTO;
