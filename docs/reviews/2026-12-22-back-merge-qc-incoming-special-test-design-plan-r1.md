# Back-merge QC Incoming and special test — DESIGN+PLAN review r1

- Reviewed SHA: `44f3e1247` (branch `feature/qc-back-merge-incoming-special`), `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md`.
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only (`codex exec -s read-only`), two parallel slices: A DESIGN, B PLAN.
- Result: **REVISE** (both slices).

## Dispositions

| Slice | Finding | Disposition |
|---|---|---|
| A | medium BR5: `20261222090000` sorts before `20261221150100` | Rejected. `20261222…` (22 December) sorts after `20261221…` (21 December) as a string and as a date; BR5 places the folders after S12f. |
| A | medium AC8 tests only an empty database | Accepted. AC8 and T2 now also deploy on the dev database at the base head (S12f applied) and expect exactly the 5 new folders. |
| B | high: not every main path has a task | Accepted. N2 maps all 376 paths by prefix to T1, T2, T5, T6, T7, T11, T14; T1 checks 0 unmapped. |
| B | medium: T1 positive control does not prove the marker check | Accepted. T1 runs the same `rg` on `/tmp/qc-back-merge-1027/marker.txt` with one marker line. |
| B | medium: T2 contract path check | No change. T2 lists only `apps/api/prisma/**` and `packages/shared/src/**`; T5, T6, T11 depend on T4 after T2. |
| B | medium: T1 names 62 paths, main changes 376 | Accepted with the N2 map (same fix as the high finding). |
| B | medium: T0 has no measurable base condition | Accepted. T0 checks `git merge-base --is-ancestor origin/staging HEAD` and the dev database `migrate status`. |

## Reviewer reply, slice A

Verdict: REVISE
Summary: **[Certain]** BR5 menetapkan nama migrasi setelah migrasi S12f, tetapi urutan deploy bertabrakan dengan perilaku staging yang ditemukan sendiri oleh rencana.

Findings:
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md:BR5` Lima migrasi baru dijadwalkan pada `20261222090000`–`20261222090400`, sedangkan rencana menyatakan `20261221150100_item_s12f_english_names` sudah menjadi migrasi terbaru staging. Timestamp baru itu lebih awal, sehingga migrasi akan dijalankan sebelum S12f pada database fresh meskipun rencana mensyaratkan sesudahnya. Pakai timestamp setelah `20261221150100`, lalu pastikan migration deploy fresh dan staging berjalan dalam urutan yang sama.
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md:AC8` AC8 hanya membuktikan deploy pada database kosong; itu tidak menguji risiko urutan migration yang disebut BR5. Tambahkan verifikasi migrasi pada salinan database staging yang telah menerapkan migrasi sampai S12f, termasuk pemeriksaan status migrasi setelah deploy.

- None

## Reviewer reply, slice B

Verdict: REVISE

Summary: **[Certain]** Cakupan task belum menutup diff main secara lengkap dan beberapa verifikasi belum membuktikan kriteria secara langsung.

Findings:

- high `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md: T1–T15` Daftar file task yang tersedia tidak menunjukkan cakupan eksplisit untuk setiap path dari `git diff --name-only ed062d6ff 63743280d`; klaim bahwa AC5/AC6 memeriksa semua file tidak menggantikan owner dan scope task. Tambahkan setiap path main ke satu task dan pastikan tidak ada path dipakai dua track.
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md: T1` Positive control `rg -c '^#' AGENTS.md` hanya membuktikan pola cocok, bukan bahwa pemeriksaan konflik akan gagal saat marker konflik ada. Tambahkan fixture positif yang sengaja berisi marker, lalu pastikan pemeriksaan konflik mendeteksinya.
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md: T2` Verifikasi kontrak perlu diperiksa terhadap teks task lengkap untuk memastikan tidak memuat path `apps/api/src`; kontrak juga harus mendahului task yang mengonsumsi SHA kontrak.
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md: T1` Task merge menyebut 62 path, tetapi diff yang diminta berisi ratusan path. Pastikan scope task mengikuti semua path yang berubah di main, termasuk perubahan tanpa konflik.
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md: T0` Verifikasi referensi `staging moved → merge it first` tidak menetapkan hasil terukur yang bisa gagal; tulis kondisi branch/base yang harus benar sebelum merge.
