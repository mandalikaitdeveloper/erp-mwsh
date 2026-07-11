import { z } from "zod";

// 1:1 mirror of mandalika master/exchange-rate `ResponseExchangeRateSchema`.
// rates are USD/CNY/EUR only (BE sources usd_sell/cny_sell/eur_sell) — no JPY.
export const ResponseExchangeRateSchema = z.object({
    id: z.string().uuid(),
    base: z.literal("IDR"),
    rates: z.object({
        USD: z.number(),
        CNY: z.number(),
        EUR: z.number(),
    }),
    fetched_at: z.coerce.date(),
    stale: z.boolean(),
});
export type ResponseExchangeRateDTO = z.infer<typeof ResponseExchangeRateSchema>;
