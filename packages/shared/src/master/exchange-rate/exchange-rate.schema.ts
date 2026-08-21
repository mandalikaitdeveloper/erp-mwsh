import { z } from "zod";
import { zDate } from "../../lib/boundary.js";

export const ResponseExchangeRateSchema = z.object({
  id: z.string({ message: "ID harus berupa teks" }).guid("ID tidak valid"),
  base: z.literal("IDR", { message: "Base harus berupa IDR" }),
  rates: z.object(
    {
      USD: z.number({ message: "Rate USD harus berupa angka" }),
      CNY: z.number({ message: "Rate CNY harus berupa angka" }),
      EUR: z.number({ message: "Rate EUR harus berupa angka" }),
      JPY: z.number({ message: "Rate JPY harus berupa angka" }),
    },
    { message: "Rates harus berupa objek" },
  ),
  fetched_at: zDate,
  stale: z.boolean({ message: "Stale harus berupa boolean" }),
});
export type ResponseExchangeRateDTO = z.infer<
  typeof ResponseExchangeRateSchema
>;
