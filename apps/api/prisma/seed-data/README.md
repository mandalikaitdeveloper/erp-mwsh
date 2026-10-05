# Seed fixtures

`forecast-growth.json` is a read-only snapshot of the legacy database table
`public.forecasts_percentages`, retrieved on 2026-10-05. It includes all 24
monthly Growth values for 2026 and 2027, ordered by year and month.

The source stores fractions: `0.25` means +25%, and `-0.22` means -22%.
`prisma/seed.ts` converts these values to percentage points once using
`toPercentagePoints`. Explicit zeros remain configured flat-growth months.

Running `bun run db:seed` from `apps/api` reads the committed fixture without
connecting to the source database. It upserts the fixture's year/month pairs,
replaces existing values for those periods, and leaves other periods intact.
Credentials, source record IDs and audit history are not included.

The source snapshot can be reproduced with this read-only query using a
separately supplied connection:

```sql
SELECT year, month, value
FROM public.forecasts_percentages
ORDER BY year, month;
```
