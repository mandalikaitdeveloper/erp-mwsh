# Review: forecast group top 6 — CODE branch round 1

Reviewed commit: `43b61463d` (diff `5cb886f1d..43b61463d`, five slices of at most five files)
Reviewers: be1, be2 = Codex CLI `codex exec -s read-only`, model `gpt-6-luna`, effort `medium`; fe1–fe3 = Claude Code `claude -p --tools Read,Grep,Glob`, model `sonnet` (split per track: builder families differ, user 2026-12-05)
Builders: contract + be = claude:haiku; fe = codex:gpt-6.1-terra

## Slice be1

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan high atau medium pada slice be1. Rank global memakai satu query SQL bertag, dan endpoint print tetap memakai `forecast:read`.

Findings:
- Tidak ada.

Coverage: `AGENTS.md`; dokumen modul `README.md`, `ui.md`, `api.md`; baris T4, T7, T8 pada rencana; katalog backend dan checklist `backend-code-review`; diff tersimpan; empat berkas kode yang ditentukan; tes schema, service, dan route terkait. Ditinjau BR1–BR9, AC1–AC9, kontrak, izin, query N+1, SQL mentah, kasus negatif, serta idempotensi dan race. Idempotensi dan race tidak berlaku karena perubahan ini hanya membaca data.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa renderer HTML print di frontend karena berada di luar slice ini; escaping HTML belum dapat dipastikan.
## Slice be2

Verdict: REVISE
Summary: [Certain] Tes service dan schema mencakup rank serta proyeksi print. Tes route belum membuktikan bahwa respons HTTP print benar-benar membawa ID, nama, dan rank grup sesuai T8.

Findings:
- id: F1
  severity: medium
  rule: T02 / T8
  path: apps/api/src/test/reports/forecast-reports.routes.test.ts:47
  evidence: Tes proyeksi grup hanya memeriksa status `200`; tidak membaca respons atau memverifikasi kolom dan nilai hasil. Pemeriksaan nilai di `forecast.service.test.ts:988-999` memanggil `reportRows` langsung, sehingga tidak mencakup serialisasi route dan envelope HTTP.
  fix: Tambahkan route integration test dengan fixture grup yang memeriksa respons sukses, kolom proyeksi, serta nilai ID, nama, dan rank.

Coverage: AGENTS.md; docs/modules/forecast/group-top6/README.md, ui.md, api.md; baris T4, T7, T8 pada plan; katalog backend; testing policy; skill backend-testing; empat berkas tes yang ditentukan. Memeriksa kasus rank dan pagination/search, kontrak proyeksi print, penolakan CSV/Others, serta autentikasi route yang sudah ada. Perubahan read-only; idempotensi dan race tidak berlaku.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Slice ini hanya memuat berkas tes, sehingga SQL produksi, escaping HTML print, dan middleware implementasi tidak dapat diverifikasi dari cakupan berkas ini.
## Slice fe1

Verdict: APPROVED
Summary: Slice fe1 ikuti ui.md, DS-C09, dan kontrak `@erp/shared`. Saya tidak menemukan temuan high atau medium. Ada satu temuan low soal kode duplikat.

Findings:
- id: F1
  severity: low
  rule: DRY (AGENTS.md → Coding guidelines 3)
  path: apps/web/src/features/forecast/components/forecast-group-colors.ts:7-9, :15; forecast-group-label.tsx:10; forecast-product-label.tsx:12-13
  evidence: Cek "rank 1–6" ditulis empat kali: `isTopRank`, closure `top`, `isTopRank` di label, dan `isTopGroup` di product label. Setiap salinan memakai literal `>= 1 && <= 6`.
  fix: Ekspor satu `isTopForecastRank(rank: number | null | undefined)` dari `forecast-group-colors.ts`, lalu pakai di keempat tempat. Hal ini juga mencegah kode print dan layar menyimpang.

Coverage:
- Saya baca seluruh diff fe1 dan `forecast-group-colors.ts` penuh.
- Saya cek `ui.md` untuk AC4–AC8 dan DS-C09/DS-C07/DS-C02 lewat grep di DESIGN.md.
- Token `highlight` di `styles.css` cocok dengan DESIGN.md:804-805: `#B8935A` dan `#6B4F1F`.
- Kelas tint (12, 20, 18 dan 45 persen) cocok dengan ui.md:50-51.
- `report()` di `forecast.service.ts` menambah tiga kolom `forecast_group_*`. Kolom itu ada di enum request (`forecast.schema.ts:276`) dan di respons print (`:316-318`). Tidak ada salinan lokal skema wire.
- Perubahan ini read-only, jadi race dan idempotency tidak berlaku. Tidak ada query per baris, dan tidak ada SQL mentah.
- Kolom pertama (`fg_code`) tidak bisa disembunyikan, jadi garis kiri `border-l-4` tetap tampil.
- Kunci peta warna `fg_slug` sudah sesuai kunci baris.

Limitations:
- Saya tidak membaca penuh `plan` T11–T14, `forecast-print.ts`, atau isi test. Test hanya saya lihat lewat grep nama saja.
- Saya tidak menjalankan test atau gate, sesuai instruksi.
- Saya tidak memeriksa tampilan `border-t-4` pada tabel secara visual. Itu butuh bukti dari QA live.
- Kontras WCAG saya ambil dari angka di ui.md. Saya tidak menghitung ulang.

## Slice fe2

Verdict: APPROVED
Summary: Slice fe2 escapes all rank and name values through `escape()`, so there is no FS03 gap. Tones come from the shared `forecastGroupTones`, and group columns stay out of the table. I found one low cosmetic specificity issue and no high or medium findings.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/features/forecast/components/forecast-print.ts:123 (against :91)
  evidence: The group tone selector `.fg-report table td.grp-c0{background:…}` has specificity (0,2,2). The existing selector `.fg-report td.forecast.safety-window{background:oklch(97.9% …/.6)}` at line 91 has (0,3,1) and wins. Safety-window cells in a grouped row therefore keep the green tint, not the group tone, so the group band breaks inside those rows. Cells with plain `td.forecast` (0,2,1) lose to the group tone, so the row is only partly consistent.
  fix: Raise the specificity of the group rules, for example `.fg-report table tbody td.grp-c0.grp-c0`. Or add `td.grp-*` variants after the safety-window rule. Add a test with a safety-window cell in a grouped row if the screen shows the group tone there.

Coverage:
- `forecast-print.ts` in full (lines 1–150 plus the diff hunks for `renderTable` and `renderForecastTableReport`).
- `forecast-group-colors.ts`, for the tone logic that the print code shares with the screen.
- The whole diff: the test, `palette.arch.test.ts`, the `DESIGN.md` DS-C09 and DS-P01 edits, and the `design.rules.json` entry.
- Escaping: `escape()` covers the rank badge (`#${rank} ${name}`) and the model label.
- Test assertions:
  - The top-light and top-strong tones.
  - The boundary on the first non-top row only.
  - The cycle colours.
  - No `grp-` class when there is no group.
  - The escaped `#1 &lt;b&gt;X&lt;/b&gt;`.
  - No `#7` shown for rank 7 and above.
  - The three group columns removed from the headers.
- Contract: no local copy of an `@erp/shared` schema.
- Read-only change: N+1, races, and idempotency are n/a. Group tones come from one `.map`, and there are no queries or writes.

Limitations:
- I did not read the module docs, the plan rows T11 and T15, `rules.md`, the `print-report` skill, or `styles.css`. I judged the rules from the diff and from `AGENTS.md`.
- I did not run tests or gates, as instructed.
- I did not check the printed look in a browser, so the F1 impact comes from the CSS specificity rules only.

## Slice fe3

Verdict: APPROVED
Summary: Slice fe3 adds tests only. They check observable behavior against the helpers and the service as they are. I found no high or medium findings, only low gaps in edge coverage.

Findings:
- id: F1
  severity: low
  rule: testing-policy (negative and edge cases)
  path: apps/web/src/test/forecast/components/forecast-group-colors.test.ts:57
  evidence: The test uses only 2 non-top groups ("z" and "a"). `forecast-group-colors.ts:21` uses `groups.size % 6` to cycle the tint. No case reaches the 7th group, where the cycle wraps back to `bg-primary/5`. Ranks 3 and 4 are also untested. They are the only odd/even ranks without a case, so they leave the parity rule at `forecast-group-colors.ts:19` partly covered.
  fix: Add a case with 7 or more distinct non-top groups. Assert that the 7th group gets the same tint as the 1st. Add rank 3 and rank 4 to the first `rows` array.

- id: F2
  severity: low
  rule: testing-policy (negative and edge cases)
  path: apps/web/src/test/forecast/components/forecast-components.test.tsx:124
  evidence: `ForecastProductLabel` shows the rank pill when `rank` is 1–6 (`forecast-product-label.tsx:12-13,28`). The test covers ranks 1, 5, 7, and null, always with `showGroup={false}`. It does not cover rank 6, the upper bound. It does not cover rank 0 or `showGroup={true}` with a top rank. In that last case the rank pill replaces the plain group label.
  fix: Add rank 6 (pill expected) and rank 0 (no pill). Add one `showGroup` case that asserts the pill shows "#N Name" and not a duplicate plain label.

- id: F3
  severity: low
  rule: -
  path: apps/web/src/test/reports/forecast-reports.service.test.ts:101
  evidence: The test covers the added columns for FG requests, the skip when `query.is_others` is set, and the skip when `fg_name` is absent. It does not test the RM print branch for group columns being absent. The RM branch at lines 120–122 still sets only `model_used`, but the new assertions do not check that the group columns are missing there.
  fix: Add an RM request assertion that the sent columns contain no `forecast_group_*` key. Do this only if the docs (`api.md`) say RM reports must not carry them.

Coverage:
- All 4 test files of the slice, read through the diff.
- Source under test: `forecast-group-colors.ts` in full, `forecast-product-label.tsx` in full, and `forecast.service.ts:127-138`.
- `styles.css` defines the `highlight` tokens, so the class strings in the tests are valid.
- No local copy of an `@erp/shared` schema in the slice. The tests import the DTO types from `@erp/shared`.
- The `as ResponseForecastDTO` and `as Cell` casts are narrow and have a reason comment. There is no `any`.
- No `.skip` or `.only`. No weakened assertion.
- N+1, raw SQL, idempotency, and races: n/a. The slice has only frontend tests, with no data access or writes.

Limitations:
- The plan rows T12–T14 and the module docs (BR1–BR9, AC1–AC9) were not read in full. The plan Grep returned only long truncated lines. I did not compare each test against the AC wording.
- `forecast-print.ts` (print HTML escaping of the group name at line 369) is outside this slice's files. I did not review it.
- I did not run tests or gates, as instructed. The plan ledger's green results are unverified here.
- `forecast-product-label.tsx:21` uses a `title` attribute tooltip, which DS-N04 forbids. The source is outside this slice, and I did not check whether this line is new in the branch. I flag it for the slice that owns that file.

## Dispositions

- be2 F1 (medium): accepted. Fix dispatch to BE (claude:haiku): route test asserts the projection columns and the id, name, and rank values.
- fe1 F1 (low): accepted. One exported `isTopForecastRank` replaces the four copies.
- fe2 F1 (low): rejected. The print safety-window tint carries data meaning (the safety stock window). On the screen the green chip also covers that cell (`apps/web/src/features/forecast/components/forecast-month-cell.tsx:34`). The group band stays on the other cells and the row-number cell.
- fe3 F1 (low): accepted. Tests for the cycle wrap at the 7th group and ranks 3 and 4.
- fe3 F2 (low): accepted. Tests for rank 6, rank 0, and `showGroup={true}` with a top rank.
- fe3 F3 (low): rejected. `apps/web/src/test/reports/forecast-reports.service.test.ts:106` asserts the exact RM column array `["rm_name", "model_used"]` with `toHaveBeenLastCalledWith`, so the group keys are proven absent.

Candidate lessons: a route test for a new response projection asserts the response values, not only the status (be2 F1).
