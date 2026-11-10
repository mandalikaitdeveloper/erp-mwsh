# Forecast FG safety stock follow-up (PR #233) — CODE review r1 (whole branch, two slices)

Date: 2026-11-10
Stage: CODE
Reviewed commit: 19b48f46 (branch `feature/forecast-fg-safety-followup`, base `d196f743`; merged to `main` as `6aaaa9cc` before this review)
Author: Claude Code (`claude-fable-5-2`), inline build without a plan (user instruction 2026-11-10)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only`

Reviewer choice: AGY (`gemini-3.8-flash-high`, the roster choice) is out of quota until about
2026-11-17 (`RESOURCE_EXHAUSTED`, see the r1 record of PR #227). Codex `gpt-6-luna` is another
model family than the author. Effort high: the change holds a new permission key and a grant migration.

Order: the user merged PR #233 before this review ran. The review is a post-merge check.

Slices (saved diffs of `git diff d196f743 19b48f46`): `prod` = `packages/shared/src`, `apps/api/prisma`,
`apps/api/src/modules`, `apps/api/src/lib`, `apps/web/src/features`, `apps/web/src/app` without tests
(24 files); `tests` = `apps/api/src/test`, `apps/web/src/test`, shared tests (15 files).

## Slice prod — reply (verbatim)

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka. Kode yang diperiksa memenuhi aturan horizon bersama, tampilan RM, pembulatan Safety Stock BOM, otorisasi, dan batas kandidat sort.

Findings:
- none

Coverage: Diff production slice per 180 baris; migration dan riwayat skema; kontrak `@erp/shared` dan registri izin; route, controller, service, loader, hook, dan komponen terkait; pemanggil `useForecastTableState`; pembaca `sales_history` termasuk RM reports dan exports; preflight `sortBy=need_produce`; tes route dan migration yang relevan. Aturan: backend D09, D10, D13, S01, S05, S10, T02; frontend FA02, FA04, FD04–FD07, FS01, FQ01, FU01–FU05; checklist backend-auth, backend-security-review, frontend-auth, dan frontend-security-review.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Eksekusi migration pada database `_test` juga tidak dilakukan.
```

## Slice tests — reply (verbatim)

```text
Verdict: REVISE  
Summary: **[Certain]** Ada satu temuan medium: loader dapat memakai horizon lama dari cache settings yang masih dianggap segar. Saya tidak menjalankan tes atau gate, sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: FD05
  path: apps/web/src/app/(application)/forecast/index.tsx:15
  evidence: QueryClient memiliki `staleTime` default 15 menit di `apps/web/src/lib/query.ts:9`. Pemanggilan `.query(settingsQueries.global())` tidak menentukan `staleTime`, sehingga dapat mengembalikan cache segar. Skenario: pengguna A mengubah horizon dari 4 menjadi 6; pengguna B yang memiliki cache settings berumur kurang dari 15 menit membuka kembali Forecast FG dan tetap melihat horizon 4.
  fix: Beri query settings `staleTime: 0` pada loader agar loader mengambil nilai terbaru sebelum memuat Forecast FG.

Coverage: `AGENTS.md`; backend dan frontend rule catalogs; checklist `backend-security-review`, `backend-auth`, `frontend-security-review`, dan `frontend-auth`; `docs/DESIGN.md`; `docs/conventions/testing-policy.md`; seluruh 636 baris diff tes; implementasi loader, pengaturan horizon, permission, migration, pembacaan Sales History RM, dan pemanggil laporan/ekspor terkait.  
Limitations: Tes, gate, dan pemeriksaan browser tidak dijalankan karena instruksi review melarangnya.
```

## Dispositions

- Slice `prod`: APPROVED, no finding.
- Slice `tests`, F1 (medium, FD05, `apps/web/src/app/(application)/forecast/index.tsx:15`): **accepted**.
  Checked: `apps/web/src/lib/query.ts` sets a default `staleTime` of 15 minutes, and
  `settingsQueries.global()` set none, so `queryClient.query(settingsQueries.global())` in the loader and
  `useGlobalSettings()` in the page both served a cached horizon for up to 15 minutes after another user
  saved a new one. The shared horizon rule ("one value for every viewer") did not hold inside that window.
  Fix on `bugfix/forecast-horizon-stale-settings`: `settingsQueries.global()` gets `staleTime: 0`, the same
  form as `forecastRmQueries.recommendationSettings()` (`apps/web/src/features/forecast/rm/rm.queries.ts`),
  so the loader and every mount re-read the settings. The fix sits in the query options, not only in the
  loader, so the page hook follows it too. Test first by mutation: "global is always stale: a page load
  re-reads the shared horizon another user saved, not a 15-minute cache"
  (`apps/web/src/test/forecast/settings/settings.queries.test.ts`) fails without the fix and passes with it.
  Left as it is: a viewer who keeps the page open without a reload sees the new horizon on the next
  mount or navigation (`refetchOnWindowFocus` is off app-wide); the Recommendation horizons behave the same.

Verdict of the round: REVISE (0 high, 1 medium, fixed as above). Round 2 covers the fix diff only.
