import { z } from "zod";
import {
    RequestForecastSchema,
    ResponseForecastRunSchema,
    type ResponseForecastRunDTO,
} from "@erp/shared/forecast/forecast.schema";

export const ForecastRunJobPayloadSchema = z.object({
    request: RequestForecastSchema,
    actorEmail: z.string().email(),
    lockToken: z.string().optional(),
});
export type ForecastRunJobPayloadDTO = z.infer<typeof ForecastRunJobPayloadSchema>;

export const ForecastRunJobResultSchema = ResponseForecastRunSchema;
export type ForecastRunJobResultDTO = ResponseForecastRunDTO;
