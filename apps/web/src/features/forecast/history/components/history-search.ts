import { z } from "zod";
import { QueryForecastHistorySchema } from "@erp/shared/forecast/history/history.schema";

export const ForecastHistorySearchSchema = QueryForecastHistorySchema.extend({
    archive_id: z.guid().optional(),
});
