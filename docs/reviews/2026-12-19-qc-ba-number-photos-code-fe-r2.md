# CODE review fe r2: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only spec; Orca worker (Orca 1.4.313, dispatch `ctx_93c0106e7c1f`) in the
detached review worktree `review-qc-ba-photos-fe` (transports.md §3, L274)
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `0a916fd5c` (delta `git diff 0664f7c9b..0a916fd5c -- apps/web docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md`;
fix commit `95604af64`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track fe)
Round: 2 of 5; previous record: docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md
Verdict: REVISE (4 findings: 1 medium, 3 low). The reviewer confirmed F1, F2, F3, F5, F6, and F8 of round 1 as fixed.
Worktree check: `git status --short` was empty in the run worktree and the review worktree before and after the review.

## Reply

Verdict: REVISE
Summary: [Certain] F1, F2, F3, F5, F6, dan F8 sudah diperbaiki. F4 masih membuka cetak manual sebelum pemeriksaan foto selesai, dan kedua fixture F7 gagal sebelum replay. Ada dua temuan ringan tambahan pada tes fokus dan cakupan berkas.

Findings:
- id: F4
  severity: medium
  rule: BR52, AC69, ui.md:245, A08, A10
  path: apps/web/src/lib/utils/print-report.ts:361-362,490-495,514-520
  evidence: [Certain] Saat satu foto masih menunggu respons, tombol aktif langsung memanggil window.print(). CSS baru melindungi isi BA setelah handler load memasang photo-missing. Jika satu foto gagal dan foto lain lambat, permintaan cetak manual mendahului pemeriksaan. Handler tidak dapat membatalkan panggilan itu. Tes di print-report-photo-load.test.ts:27,56-64 selalu menetapkan complete=true dan tidak mencoba mencetak sebelum load.
  fix: Untuk BA berisi gambar, nonaktifkan tombol dan sembunyikan isi BA pada media cetak sejak HTML awal. Lepaskan keduanya hanya setelah semua gambar lolos pemeriksaan. Uji klik sebelum load, kegagalan satu foto, dan sukses satu kali. Pertahankan cetak tanpa gambar.
- id: F7
  severity: low
  rule: AB26, T14, FQ07, FQ08
  path: apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx:154-179
  evidence: [Certain] Posisi berkas sudah benar, tetapi jpeg() mengisi setiap File dengan satu karakter x. incoming.decision.service.ts:186 membaca isinya sebelum replay di baris 192 dan aturan foto di baris 219. apps/api/src/lib/document-file.ts:19 memerlukan FF D8 FF. incoming-decision-photos.shared.ts:62-67 menolak kedua fixture dengan DOCUMENT_FILE_INVALID. Mock tetap memberikan kedua kode pascareplay sehingga tes lulus.
  fix: Gunakan byte JPEG yang diterima server seperti apps/api/src/test/qc/incoming/incoming.decision-body.fixture.ts:14-16. Beri tiap foto isi berbeda. Pertahankan pemeriksaan posisi, kode, kunci, body, dan urutan berkas pada kedua panggilan.
- id: F9
  severity: low
  rule: AC65, DS-O04, FQ02
  path: apps/web/src/test/qc/incoming/incoming-decision-defects.test.tsx:341-344
  evidence: [Certain] document.activeElement?.contains(message) juga benar bila fokus jatuh ke body atau kontainer dialog. Regresi yang memindahkan fokus ke dialog alih-alih pesan baris kedua masih dapat lolos.
  fix: Ambil elemen pesan melalui aria-describedby tombol kedua. Pastikan elemen itu memuat pesan wajib dan document.activeElement sama persis dengan elemen tersebut.
- id: F10
  severity: low
  rule: docs/ai-development-flow.md §6.3, plan Ownership
  path: apps/web/src/lib/utils/print-report.ts:353-362, apps/web/src/test/lib/print-report-photo-load.test.ts:1
  evidence: [Certain] Commit 95604af64 mengubah renderer bersama dan menambahkan tes di test/lib. Daftar May write FE pada docs/plans/2026-12-19-qc-ba-number-photos.md:142 hanya mencantumkan features/qc, test/qc, dan bukti keamanan. Bagian §6.3 menetapkan satu penulis untuk src/lib. Ledger mencatat perbaikan, tetapi tabel kepemilikan belum mencakup kedua berkas.
  fix: Catat kedua jalur secara spesifik dalam cakupan perbaikan F4 dan tetapkan FE sebagai penulis renderer bersama pada rencana.

Coverage:
- [Certain] HEAD 0a916fd5c, track FE Full, putaran 2. Diff tersimpan identik dengan git diff 0664f7c9b..0a916fd5c untuk cakupan yang diminta. Saya membuka semua sembilan berkas.
- Implementasi mencakup use.ba-hold-print.ts, decision-defect-lines.tsx, incoming-decision-dialog.tsx, dan print-report.ts. Tes mencakup use.ba-hold-print.test.tsx, incoming-decision-defects.test.tsx, use.incoming-decide.test.tsx, dan print-report-photo-load.test.ts.
- Saya memeriksa AGENTS.md, CLAUDE.md, konteks produk, catatan putaran pertama, rencana T13–T16, N5–N6, ledger, BR48–BR53, AC60–AC74, AB23–AB26, dan baris UI terkait.
- Saya memakai katalog FA/FT/FD/FF/FU/FS/FQ, kedua checklist frontend, kebijakan tes, DS-O04, DS-M01, DS-M06, DS-P01, dan protokol bukti keamanan.
- F1 memakai retry:false di pemanggil dan MakeQueryClient() di tes 502. F2 melewati kontrol nonaktif sesuai urutan DOM, lalu memakai data-form-error. F3 mendahulukan pesan wajib dan menghubungkan kedua pesan melalui aria-describedby.
- F4 menghentikan cetak otomatis setelah kegagalan dan hanya membaca complete serta naturalWidth dari gambar. Frame jsdom memakai load sendiri sesuai L581. print-host.html menulis HTML melalui document.open/write/close.
- Dokumen tanpa bagian foto tetap mencetak tanpa CSS tambahan atau catatan kegagalan. HTML tidak identik karena skrip pemeriksaan selalu disisipkan. Selektor kosong tetap menjadwalkan cetak. BA dengan kotak tempel juga tetap mencetak.
- F5 memeriksa dua foto keputusan pertama dalam urutan cetak dan mengecualikan SORTING. F6 memeriksa tepat f2, f3, f4, n1, n2. Ledger mencatat kedua tes gagal saat regresi disisipkan.
- F8 pada docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md:14-15 mencatat security-quality: PASS (630 changed files, 2 security scope(s)) pada d806ec19d. Hasil penulis di 0a916fd5c identik sesuai protokol.
- Bukti penulis mencatat RED untuk F1–F4, check exit 0 dengan tiga peringatan di luar delta, 1195 tes logika dan 1331 tes UI lulus, serta verify-greps tanpa temuan.

### Coverage (owasp.md)
- Idempotency: found — F7 pada bukti AB26. FS10 dan FS12 mempertahankan kunci serta body selama hasil belum pasti. QC_HOLD_PHOTO_REQUIRED dan QC_DEFECT_PHOTO_LIMIT membuka formulir setelah replay. QC_DEFECT_PHOTO_INVALID dan IDEMPOTENCY_CONFLICT tidak masuk daftar itu.
- Race conditions: found — F4 pada cetak manual sebelum load. inFlight dan slot mencegah submit ganda. Penyalinan membaca ulang jumlah dan isi setelah await. Simpan menunggu penyalinan. Target pesan tersedia saat tombol nonaktif. F9 menyangkut ketepatan tes fokus.
- N+1: not found — satu panggilan batch untuk semua tautan, termasuk saat 502, tanpa retry Query. Tanpa foto tidak ada panggilan. Tes layanan memeriksa daftar apiFetch lengkap.
- A01 Access control / API1 / API5 / API7: not found — guard, sidebar, Can, requirePerm incomingRead dan incomingDecide, kategori PO, serta cakupan keputusan terhadap Incoming diperiksa. Tidak ada pengambilan URL pengguna oleh server. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found — batas multipart tetap berlaku. Tidak ada perubahan CORS, header, env, atau debug. Ketiadaan CSP frontend tetap batasan FS08.
- A03 Supply chain: n/a — tidak ada perubahan dependensi atau lockfile.
- A04 Cryptography: n/a — tidak ada perubahan kunci, cookie, token, atau kriptografi.
- A05 Injection: not found — isSafeFileUrl, escapeHtml untuk src dan keterangan, serta pesan tetap diperiksa. Skrip baru tidak menyisipkan data pengguna.
- A06 Insecure design / API6: not found — server tetap memeriksa aturan foto sesudah replay terkunci. Delta tidak mengubah otoritas atau alur penomoran.
- A07 Authentication / API2: not found — scopedRead memeriksa identitas sebelum dan sesudah pembacaan. Perubahan retry lokal mempertahankan transport apiFetch.
- A08 Data integrity: found — F4 menyisakan jalur cetak manual sebelum foto terverifikasi. Delta tidak mengubah mutasi, riwayat, atau transaksi. Outbox n/a menurut J02.
- A09 Logging and alerting: not found — tidak ada pencatatan token, tautan bertanda tangan, atau isi permintaan. Tidak ada perubahan alerting.
- A10 Exceptional conditions: found — F4. Kegagalan pembacaan tautan, slug hilang atau berulang, dan kegagalan gambar setelah load sudah ditangani.
- API3 Object properties: not found — DTO strict bersama dan pemetaan multipart tetap berlaku. Tidak ada properti otoritatif baru dari klien.
- API4 Resource consumption: not found — retry lokal mati, satu batch, batas bisnis lima foto dan batas struktural 30 tetap berlaku.
- API9 Inventory: n/a — delta tidak menambah rute atau endpoint. Pemanggil memakai endpoint keputusan yang sudah tercatat.
- API10 Third-party APIs: n/a — tidak ada integrasi API eksternal baru. Tautan penyimpanan digunakan sebagai sumber gambar.

Limitations: [Certain] Ulasan statis dan baca-saja. Saya tidak menjalankan tes, gate, browser, atau cetak fisik. Bukti eksekusi berasal dari penulis. Panggilan cetak sebelum load terlihat dalam kode. Hasil pratinjau tiap browser belum diverifikasi.

## Dispositions (builder)

All 4 findings accepted and fixed test-first in `d5db80300` (2026-12-19). Each finding was checked against the code first.

- F4 (medium): accept. Checked: the r1 HTML had `onclick="window.print()"` on an enabled button and no print rule before the load
  script ran. Fix: a document with a photo part starts as `photo-pending` with the print button `disabled`. A manual print then
  shows only the note "Foto belum termuat. Tunggu sebentar, lalu cetak lagi." The load script removes `photo-pending`. It prints and
  enables the button, or sets `photo-missing` and keeps the button off. A document without a photo part keeps no class and no
  disabled button. Test: a click before the check prints nothing; after the check, one automatic print and one manual print. The
  test harness now copies the attributes of `body` (the print tab writes the whole page). Break-run with the r1 renderer: 2 tests
  fail. Lesson L582.
- F7 (low): accept. Checked: `readDecisionPhotos` (`incoming.decision.service.ts:186`) reads the files before `storedReplay` (192),
  and `assertDocumentFile` (`apps/api/src/lib/document-file.ts`) needs FF D8 FF for a JPEG. Fix: each fixture file starts with
  FF D8 FF E0 and its name makes the content differ, as the API fixture `photoFile`. The test asserts both. Break-run with
  one-character files: both AB26 cases fail. Lesson L584.
- F9 (low): accept. Checked: `document.activeElement?.contains(message)` is true when the body has the focus. Fix: the test takes the
  message through the `aria-describedby` of "Tambah Foto issue 2" and asserts `toBe`. Break-run with the old focus query
  `[aria-invalid=true]`: the test fails. Lesson L583.
- F10 (low): accept. Fix: the plan's Ownership row for `fe` names `apps/web/src/lib/utils/print-report.ts` and
  `apps/web/src/test/lib/print-report-photo-load.test.ts`. Lesson L585.

Candidate lessons: L582, L583, L584, L585, written in the fix commit (L032).

## Prompt (round 2)

````text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any command that writes to the repository
or to any other path. You may run read-only `git` commands (`git rev-parse`, `git log`, `git show`, `git diff` without `--output`)
and read several files per command.

Your first command is `git rev-parse --short HEAD`. It must print 0a916fd5c. On another SHA, answer `Verdict: BLOCKED`.

Review stage: CODE (track fe)
Reviewed commit: 0a916fd5c
Author or builder: Claude Code (claude-opus-5-5)

Target:
- Module docs: docs/modules/qc/final-decision/ (README.md BR48–BR53, AC60–AC74, AB23–AB26; ui.md → Prints, "Change 2026-12-19" rows)
- Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track fe: T13–T16, notes N5 and N6; ledger row `CODE fe r1 fixes`)
- Bug report: -
- Diff: - (round 2 reviews the delta below)
- Round: 2; earlier findings and their dispositions: docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md (→ Findings and
  → Dispositions (builder))
- Delta: /private/tmp/claude-501/s/258942256096/scratchpad/review-fe-r2-0a916fd5c.diff (the saved `git diff 0664f7c9b..0a916fd5c -- apps/web docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md`;
  round 1 reviewed `0664f7c9b`; the fix commit is `95604af64`)

Round 2: review the delta only. Check that each accepted finding of round 1 (F1–F8) is fixed and that the delta adds no defect.
Do not re-read the whole target. Report a new finding outside the delta only at high severity, and mark it `outside delta`.

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the round 1 record and the plan. Then open every file of the delta, including tests:
   - apps/web/src/features/qc/incoming/use.ba-hold-print.ts
   - apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx
   - apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx
   - apps/web/src/lib/utils/print-report.ts
   - apps/web/src/test/qc/incoming/use.ba-hold-print.test.tsx
   - apps/web/src/test/qc/incoming/incoming-decision-defects.test.tsx
   - apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx
   - apps/web/src/test/lib/print-report-photo-load.test.ts (new)
   - docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md
   Read these references as the claims need them: apps/web/src/lib/query.ts (the retry rule of the app),
   apps/web/src/features/qc/incoming/incoming.queries.ts (`decisionPhotos`), apps/web/public/print-host.html (how the print tab
   writes the HTML), and `.agents/skills/backend-code-review/references/gate-protocol.md` → "Security evidence file and scan loop".
3. Apply `.agents/skills/frontend-dev-flow/references/rules.md` and the files it points to, `docs/DESIGN.md` for the UI parts
   (DS-O04, DS-M01), and `docs/conventions/testing-policy.md`. Use the checklists of `frontend-code-review` and
   `frontend-security-review`.
4. CODE: look for bugs, regressions, violations of the module docs, the plan, or the rules; UI text and states against ui.md; tests
   that only confirm the implementation; changed files without tests. Always check the three integrity classes, with a scenario
   for each finding:
   - Idempotency (FS10, FS12): the decision key and body; the two post-replay codes; the AB26 fixtures of F7.
   - Race conditions: a photo removed during a copy; two copies at once; the focus target while a copy runs.
   - N+1 and repeated calls (FD06, FQ07): one link read per print, also after a failure.
   Then check every row of `.agents/skills/backend-dev-flow/references/rules/owasp.md` for the frontend. In Coverage, copy its
   report block and fill every line: found (as findings), not found (what you checked), or n/a (why).
   Points for this round:
   - F1: `retry: false` is at the call site in `use.ba-hold-print.ts`, not in the shared query factory (lesson L165). The test uses
     `MakeQueryClient()`.
   - F2: the focus query is `[aria-invalid=true]:not(:disabled), [data-field-error]`, then `[data-form-error]`, in document order.
     `data-field-error` is set only while the line's "Tambah Foto" is disabled.
   - F3: the required message shows first and the file problem second; "Tambah Foto" names both through `aria-describedby`.
   - F4: `renderDocumentPrintHtml` is shared by every document print (QC prints, Penyerahan, warehouse transfer). Check that a
     document without a photo part keeps its HTML and its print, that the CSS and the note exist only in a document with a photo
     part, and that the load script reads only `complete` and `naturalWidth`. One change to the planned fix: the test imports no
     `JSDOM` (the web app has no `@types/jsdom`). It runs the printed script in a frame of the Vitest jsdom environment and relies on
     the frame's own load event (lesson L581).
   - F5, F6, F7: the tests can fail for the cases that the round 1 reply named (break-run evidence in the record and the ledger).
   - F8: the `Re-review:` line holds the actual scan output, as gate-protocol.md asks.
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario (input → result). Do not invent findings. Zero
   findings is a valid result. Report ALL findings in this reply. Do not stop at the first finding, and do not keep a finding for a
   later round.
6. Do not run tests or gates. Evidence from the author on `95604af64` and later: web `check` exit 0 (0 error; 3 warn in files the
   change did not touch); `test:logic src/test/qc src/test/lib src/test/warehouse` 1195 pass; `test:ui src/test/qc
   src/test/warehouse` 1331 pass; `verify-greps` no hit; RED before each fix of F1–F4; break-runs: F5 fails when the BA prints the
   Hold's SORTING photo, F6 fails for a stale copy that brings `f1.jpg` back at 5 photos; `bun run check:security` on `0a916fd5c`:
   `security-quality: PASS (630 changed files, 2 security scope(s))`. Browser checks: not requested.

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
