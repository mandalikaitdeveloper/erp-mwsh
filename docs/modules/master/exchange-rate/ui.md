# Master exchange rate — UI

| Screen or control | Route or file | Gate | Calls | Status |
|---|---|---|---|---|
| **Kurs Valuta Asing** screen (overview of four rate cards) | `/master/exchange-rate` (`apps/web/src/app/(application)/master/exchange-rate/index.tsx`) | none: the list has no read key (S01 global lookup read); sidebar entry without `perm:` | list | implemented |
| Empty state "Data kurs belum tersedia" (`Alert`, page status) | `features/master/exchange-rate/components/exchange-rate-unavailable.tsx` | shown on a 503; **Perbarui kurs** inside `<Can perm="master:exchange_rate:refresh">` | refresh | implemented ([plan](../../../plans/2026-11-14-sop-review-findings.md)) |
| Rate conversion in purchase screens and the RM supplier table | `useConvertToIdr` callers (README → Codebase findings) | the screen's own key | list | implemented |

States: loading shows skeletons; a 503 shows the empty state and "—" in each card, without
retries; another error opens the route error component. A failed refresh shows the backend
message as an error toast; a successful refresh shows "Kurs diperbarui dari Bank Indonesia".

```wireframe
+------------------------------------------------------------+
| KURS VALUTA ASING                                          |
| Kurs transaksi BI · refresh otomatis 08:15 WIB hari kerja  |
| +--------------------------------------------------------+ |
| | (!) Data kurs belum tersedia                           | |
| |     Kurs Bank Indonesia diambil otomatis pukul 08:15   | |
| |     WIB pada hari kerja.   [ Perbarui kurs ]           | |
| +--------------------------------------------------------+ |
| [ USD — ] [ CNY — ] [ EUR — ] [ JPY — ]                    |
| Tentang data kurs ini                                      |
+------------------------------------------------------------+
```

UIT: [master-exchange-rate-fe-uit.md](../../../testing/master-exchange-rate-fe-uit.md).
