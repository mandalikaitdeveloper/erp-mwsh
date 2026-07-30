import { z } from "zod";
import {
    ResponseForecastRunSchema,
    type ResponseForecastRunDTO,
} from "@erp/shared/forecast/forecast.schema";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";

export const ForecastRunJobPayloadSchema = z.object({
    request: RequestForecastSchema,
    actorEmail: z.string().email(),
});
export type ForecastRunJobPayloadDTO = z.infer<typeof ForecastRunJobPayloadSchema>;

export const ForecastRunJobResultSchema = ResponseForecastRunSchema;
export type ForecastRunJobResultDTO = ResponseForecastRunDTO;
