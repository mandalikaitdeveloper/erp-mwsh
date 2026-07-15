# Frontend Integration: Exchange Rate (Master)

**Status:** `🚧 TBD` (FE belum diimplementasi)
**Diff vs BE:** N/A

## 1. Schema Mirror

```ts
import { z } from "zod";

export const RequestExchangeRateSchema = z.object({});
export type RequestExchangeRateDTO = z.input<typeof RequestExchangeRateSchema>;

export const ResponseExchangeRateSchema = z.object({
    id: z.string().guid(),
    base: z.string(),
    rates: z.object({
        USD: z.number(),
        CNY: z.number(),
        EUR: z.number(),
    }),
    fetched_at: z.coerce.date(),
    stale: z.boolean(),
});
export type ResponseExchangeRateDTO = z.infer<
    typeof ResponseExchangeRateSchema
>;
```

## 2. Endpoints

| Method | Path                                     | Res. Code | Response DTO              | Action/Note                          |
| ------ | ---------------------------------------- | --------- | ------------------------- | ------------------------------------ |
| GET    | `/api/app/master/exchange-rates`         | 200       | `ResponseExchangeRateDTO` | Read latest rate                     |
| POST   | `/api/app/master/exchange-rates/refresh` | 200       | `ResponseExchangeRateDTO` | Force fetch (membutuhkan permission) |

## 3. Service

```ts
export const getLatestExchangeRate =
    async (): Promise<ResponseExchangeRateDTO> => {
        const { data } = await api.get<{ data: ResponseExchangeRateDTO }>(
            "/api/app/master/exchange-rates",
        );
        return data.data;
    };

export const refreshExchangeRate =
    async (): Promise<ResponseExchangeRateDTO> => {
        const { data } = await api.post<{ data: ResponseExchangeRateDTO }>(
            "/api/app/master/exchange-rates/refresh",
        );
        return data.data;
    };
```

## 4. Hooks

```ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export const FX_QUERY_KEY = ["master", "exchange-rate"];

// READ
export const useExchangeRate = () => {
    return useQuery({
        queryKey: FX_QUERY_KEY,
        queryFn: getLatestExchangeRate,
        staleTime: 1000 * 60 * 15, // 15 mins
    });
};

// ACTION
export const useRefreshExchangeRate = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: refreshExchangeRate,
        onSuccess: (newData) => {
            queryClient.setQueryData(FX_QUERY_KEY, newData);
        },
    });
};

// N/A for WRITE, TABLE STATE, QUERY WRAPPER
```

## 5. Edge Cases

- Jika `stale` true, munculkan warning icon kuning di UI bahwa kurs mungkin tidak akurat dan perlu di-refresh.
- Refresh butuh waktu (karena request ke SOAP BI), jadi pastikan menggunakan `isPending` state di button refresh.
