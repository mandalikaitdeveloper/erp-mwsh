import { z } from 'zod';

export const ResponseExchangeRateSchema = z.object({
  id: z.string({ message: 'ID harus berupa teks' }).uuid('ID tidak valid'),
  base: z.literal("IDR", { message: 'Base harus berupa IDR' }),
  rates: z.object({
    USD: z.number({ message: 'Rate USD harus berupa angka' }),
    CNY: z.number({ message: 'Rate CNY harus berupa angka' }),
    EUR: z.number({ message: 'Rate EUR harus berupa angka' }),
  }, { message: 'Rates harus berupa objek' }),
  fetched_at: z.coerce.date({ message: 'Tanggal fetched_at tidak valid' }),
  stale: z.boolean({ message: 'Stale harus berupa boolean' }),
});

export type ResponseExchangeRateDTO = z.infer<typeof ResponseExchangeRateSchema>;

// Shared type for BI SOAP fetch result — used by service + worker
export type BiRates = {
  usd_sell: number;
  cny_sell: number;
  eur_sell: number;
  fetched_at: Date;
};
