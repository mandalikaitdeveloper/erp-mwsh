# CODE review fe r4: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only spec; Orca worker (Orca 1.4.313, dispatch `ctx_76daccc70c16`) in the
detached review worktree `review-qc-ba-photos-fe` (transports.md §3, L274)
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `737161535` (delta `git diff c647c34b4..737161535` over apps/web, the FE security file, and the plan; fix commit
`1a92a04f3`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track fe)
Round: 4 of 5; previous record: docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r3.md
Verdict: APPROVED (no findings). The reviewer confirmed F11 and F12 of round 3 as fixed. The fe CODE review loop is closed.
Worktree check: `git status --short` was empty in the run worktree and the review worktree before and after the review.

## Reply

Verdict: APPROVED
Summary: [Certain] F11 dan F12 sudah diperbaiki pada 737161535. Delta sejak c647c34b4 memperkuat tes cetak dan menyelaraskan petunjuk serah terima tanpa mengubah kode produksi.

Findings:
- Tidak ada temuan.

Coverage:
- [Certain] HEAD 737161535 sesuai penugasan. Diff tersimpan identik dengan git diff c647c34b4..737161535 untuk tiga berkas yang diminta. Saya memeriksa catatan r3 beserta disposisi kedua temuan.
- Saya membaca AGENTS.md, CLAUDE.md, docs/product-context.md, docs/modules/qc/final-decision/README.md:265,365,407 (BR52, AC69, AB26) dan ui.md:245 (BA quality Hold).
- Saya menerapkan kedua checklist frontend, katalog FA/FT/FD/FF/FU/FS/FQ, konvensi, aturan arsitektur, testing-policy.md serta DS-M01, DS-M04, DS-M07 dan DS-P01.
- F11 teratasi di apps/web/src/test/lib/print-report-photo-load.test.ts:47-54,68-102. Tes membaca display hasil perhitungan pada dokumen iframe. Saat menunggu, pesan tunggu tampil sebagai block. Header, area tanda tangan dan pesan gagal bernilai none. Saat foto gagal, tes memeriksa tombol tersembunyi di layar sebelum mengubah media. Dalam simulasi cetak, pesan gagal tampil dan ketiga elemen lainnya tersembunyi.
- apps/web/package.json:88 dan bun.lock:1257 menunjuk jsdom 28.1.0. Implementasi jsdom di helpers/style-rules.js:184-223 menerapkan media screen dan aturan umum. apps/web/src/lib/utils/print-report.ts:360-367,442-529 tidak memuat blok khusus screen. Penggantian kedua blok print mempertahankan urutan dan aturan umum, termasuk tampilan pesan gagal. Model ini sesuai untuk properti display yang diperiksa.
- F12 teratasi di docs/plans/2026-12-19-qc-ba-number-photos.md:186-190,199-202,247. State, Next nomor 2 dan ledger konsisten. R2 dan r3 selesai, perbaikan ada di 1a92a04f3, dan r4 memakai dasar c647c34b4.
- docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md:11-18,158-166 sesuai gate-protocol.md bagian Security evidence file and scan loop. Filter ACMRT menghasilkan 637 berkas pada 1a92a04f3 dan 638 pada 8fc2aaca2 serta HEAD. Commit terakhir hanya memperbarui bukti. Penulis melaporkan security-quality: PASS (638 changed files, 2 security scope(s)).
- Bukti penulis mencatat check exit 0, tiga peringatan di luar delta, 637 tes logika lulus, dan verify-greps tanpa temuan. Penghapusan terpisah aturan pesan tunggu, penyembunyi BA dan pesan gagal menggagalkan masing-masing 1, 2 dan 1 tes.

### Coverage (owasp.md)
- Idempotency: not found — FS10 dan FS12. use.incoming-decide.test.tsx:154-211 memeriksa posisi dan isi JPEG, kunci serta payload yang sama saat pengiriman ulang AB26. Dua penolakan setelah pemeriksaan replay mengizinkan formulir dibuka kembali. QC_DEFECT_PHOTO_INVALID mempertahankan status belum pasti. incoming.decision.service.ts:186-219 memeriksa replay sebelum aturan foto.
- Race conditions: not found — Sebelum load, tombol nonaktif dan cetak manual hanya menampilkan pesan tunggu. Pemeriksaan gambar dan perubahan kelas berjalan sinkron. Kegagalan mempertahankan tombol nonaktif. Sukses mengaktifkannya dan menjadwalkan satu cetak otomatis. inFlight dan slot percobaan pada use-command-outcome.ts tetap mencegah pengiriman ganda.
- N+1: not found — use.ba-hold-print.ts:17-30 meminta semua tautan sekali dengan retry false. Tes hook memeriksa tiga foto, enam foto lama, tanpa foto dan kegagalan 502. incoming-decision.service.test.ts:75-83 memeriksa daftar panggilan apiFetch secara tepat.
- A01 Access control / API1 / API5 / API7: not found — incomingRead dan incomingDecide tetap berlaku. Pembacaan memeriksa kategori PO dan cakupan keputusan pada Incoming. Delta tidak menambah pengalihan atau pengambilan URL oleh server. Isolasi tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a — Tidak ada perubahan konfigurasi, header, CORS atau batas permintaan. Ketiadaan CSP frontend tetap tercatat di FS08.
- A03 Supply chain: n/a — Dependensi dan lockfile tidak berubah.
- A04 Cryptography: n/a — Tidak ada perubahan rahasia, cookie atau kriptografi.
- A05 Injection: not found — printView hanya mengganti teks media tetap dalam iframe tes. Renderer memeriksa HTTP(S) dan memakai escapeHtml untuk sumber foto serta keterangan.
- A06 Insecure design / API6: not found — Server tetap memeriksa aturan foto setelah pemeriksaan replay di bawah kunci. Delta tidak mengubah kewenangan klien.
- A07 Authentication / API2: n/a — Tidak ada perubahan login, token, autentikasi atau penyegaran sesi.
- A08 Data integrity: not found — Aturan cetak menyembunyikan isi BA selama pemeriksaan dan setelah foto gagal dimuat. Tes memeriksa pesan yang sesuai. Tidak ada perubahan riwayat atau mutasi. Outbox n/a sesuai J02.
- A09 Logging and alerting: n/a — Delta tidak menambah log atau mengubah peringatan operasional.
- A10 Exceptional conditions: not found — Tautan gagal, hilang, ganda atau tidak aman menghentikan pembuatan BA. Gambar gagal menghentikan cetak otomatis. Tes memeriksa pesan pada cetak manual.
- API3 Object properties: n/a — DTO, properti permintaan dan pemetaan respons tidak berubah.
- API4 Resource consumption: not found — Pemeriksaan gaya hanya membaca DOM lokal. Tidak ada panggilan per foto untuk meminta tautan atau pengulangan setelah kegagalan.
- API9 Inventory: n/a — Delta tidak mengubah rute atau endpoint.
- API10 Third-party APIs: n/a — Tidak ada integrasi baru atau perubahan pemrosesan respons eksternal.

Limitations: [Certain] Review statis baca-saja. Sesuai penugasan, saya tidak menjalankan tes, gate, browser atau cetak fisik. Bukti eksekusi berasal dari penulis. Penulis tidak mengulang test:ui karena delta tidak mengubah komponen atau tes UI. Simulasi jsdom tidak memverifikasi tata letak pratinjau cetak tiap browser.

## Dispositions (builder)

No findings; nothing to dispose. The loop closes on `737161535` (ledger rows `CODE fe r4` and `T16 / hand-off FE`).

## Prompt (round 4)

````text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any command that writes to the repository
or to any other path. You may run read-only `git` commands (`git rev-parse`, `git log`, `git show`, `git diff` without `--output`)
and read several files per command.

Your first command is `git rev-parse --short HEAD`. It must print 737161535. On another SHA, answer `Verdict: BLOCKED`.

Review stage: CODE (track fe)
Reviewed commit: 737161535
Author or builder: Claude Code (claude-opus-5-5)

Target:
- Module docs: docs/modules/qc/final-decision/ (README.md BR52, AC69; ui.md → Prints, row "BA (quality Hold)")
- Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track fe; Handoff State and Next item 2; ledger row `CODE fe r3 fixes`)
- Bug report: -
- Diff: - (round 3 reviews the delta below)
- Round: 4; earlier findings and their dispositions: docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r3.md (→ Reply and
  → Dispositions (builder)); rounds 1 and 2: docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md and -r2.md
- Delta: /private/tmp/claude-501/s/258942256096/scratchpad/review-fe-r4-737161535.diff (the saved `git diff c647c34b4..737161535 -- apps/web docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md
  docs/plans/2026-12-19-qc-ba-number-photos.md`; round 3 reviewed `c647c34b4` and answered APPROVED with 2 low findings; the fix
  commit is `1a92a04f3`. A test changed after the approved commit, so this round reviews that delta)

Round 4: review the delta only. Check that each accepted finding of round 3 (F11, F12) is fixed and that the delta adds no
defect. Do not re-read the whole target. Report a new finding outside the delta only at high severity, and mark it `outside delta`.

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the round 3 record and the parts of the plan named above. Then open every file of the delta, including tests:
   - apps/web/src/test/lib/print-report-photo-load.test.ts
   - docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md
   - docs/plans/2026-12-19-qc-ba-number-photos.md (Handoff, ledger only)
   Read these references as the claims need them: apps/web/src/lib/utils/print-report.ts (PHOTO_CHECK_CSS and the document
   renderer; unchanged in this delta), the jsdom version in apps/web/package.json, and
   `.agents/skills/backend-code-review/references/gate-protocol.md` → "Security evidence file and scan loop".
3. Apply `.agents/skills/frontend-dev-flow/references/rules.md` and the files it points to, `docs/DESIGN.md` for the UI parts, and
   `docs/conventions/testing-policy.md`. Use the checklists of `frontend-code-review` and `frontend-security-review`.
4. CODE: look for bugs, regressions, violations of the module docs, the plan, or the rules; tests that only confirm the
   implementation. Always check the three integrity classes, with a scenario for each finding: idempotency (FS10, FS12; the AB26
   fixtures), race conditions (a print before, during, and after the photo check), and repeated calls (one link read per print).
   Then check every row of `.agents/skills/backend-dev-flow/references/rules/owasp.md` for the frontend. In Coverage, copy its
   report block and fill every line: found (as findings), not found (what you checked), or n/a (why).
   Points for this round:
   - F11: `printView` renames `@media print` to `@media screen` in the page's style elements, because jsdom applies only screen
     media, and reads `getComputedStyle(...).display`. The pending test asserts the waiting note `block` and `.header`,
     `.signature-area`, and the missing note `none`. The missing test asserts the print button `none` on screen, then the missing
     note `block` and the rest `none` in print. Check that the print view is a faithful model: the renderer has no `@media screen`
     block, and the rules without a media query apply to print too.
   - F12: the Handoff State and item 2 of the Next list name r2 and r3 as done and CODE fe r4 on the delta since `c647c34b4`.
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario (input → result). Do not invent findings. Zero
   findings is a valid result. Report ALL findings in this reply. Do not stop at the first finding, and do not keep a finding for a
   later round.
6. Do not run tests or gates. Evidence from the author on `1a92a04f3` and later: web `check` exit 0 (0 error; 3 warn in files the
   change did not touch); `test:logic src/test/lib src/test/qc/incoming` 637 pass; `verify-greps` no hit; break-runs with one CSS
   rule removed at a time: `body.photo-pending .photo-pending-note { display: block; }` fails 1 test, the hide rule
   `body.photo-pending > :not(.photo-pending-note), body.photo-missing > :not(.photo-missing-note)` fails 2,
   `body.photo-missing .photo-missing-note { display: block; }` fails 1; `bun run check:security`:
   `security-quality: PASS (638 changed files, 2 security scope(s))`. No production code changed after `c647c34b4`. The test:ui
   suite did not run again: the delta touches no UI test and no component. Browser checks: not requested.

When you finish, report with `worker_done`. Put your complete reply, in exactly the format below and with every line, in the
`worker_done` body. Do not shorten it to a summary.

Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: F1
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [files, requirements, and sections that you actually checked]
Limitations: [what you could not check, and why]

Answer APPROVED only when no high or medium finding is open.
Answer BLOCKED when evidence you need is not available.
````
