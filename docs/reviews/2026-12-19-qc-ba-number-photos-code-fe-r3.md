# CODE review fe r3: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only spec; Orca worker (Orca 1.4.313, dispatch `ctx_b9254f3143b0`) in the
detached review worktree `review-qc-ba-photos-fe` (transports.md §3, L274)
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `c647c34b4` (delta `git diff 0a916fd5c..c647c34b4` over apps/web, the FE security file, and the plan; fix commit
`d5db80300`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track fe)
Round: 3 of 5; previous record: docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r2.md
Verdict: APPROVED (2 low findings: F11, F12). The reviewer confirmed F4, F7, F9, and F10 of round 2 as fixed.
Worktree check: `git status --short` was empty in the run worktree and the review worktree before and after the review.

## Reply

Verdict: APPROVED
Summary: [Certain] F4, F7, F9, dan F10 sudah diperbaiki pada c647c34b4. Tidak ada temuan tinggi atau sedang. Dua temuan ringan menyangkut pengujian pesan cetak dan petunjuk serah terima.

Findings:
- id: F11
  severity: low
  rule: FQ01, L582
  path: apps/web/src/test/lib/print-report-photo-load.test.ts:60-69
  evidence: [Certain] Tes memeriksa teks dan aturan yang menyembunyikan isi BA. Jika aturan display:block di print-report.ts:366 hilang, .photo-note tetap tersembunyi oleh baris 361. Cetak manual saat menunggu menghasilkan halaman kosong, tetapi kedua asersi tetap lulus. Aturan tersebut ada pada commit ini.
  fix: Periksa melalui CSSOM bahwa aturan media print menyembunyikan isi BA dan menampilkan .photo-pending-note. Pastikan tes gagal bila aturan penampil pesan dihapus.
- id: F12
  severity: low
  rule: .agents/prompt-review.md §When the review starts
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:187-189,198-200
  evidence: [Certain] State baru menunjuk r3 sejak 0a916fd5c. Langkah kedua dalam “Next, in order” masih meminta r2 sejak 0664f7c9b. Penerus yang mengikuti langkah itu akan mengulang putaran sebelumnya dengan basis lama.
  fix: Tandai r2 selesai. Selaraskan langkah kedua dengan State dan gunakan SHA terakhir yang ditinjau untuk putaran berikutnya.

Coverage:
- [Certain] HEAD c647c34b4. Diff tersimpan identik dengan git diff 0a916fd5c..c647c34b4 untuk keenam berkas yang diminta. Saya membaca catatan r2, disposisi, dan konteks F4 serta F7 dari r1.
- Saya memeriksa AGENTS.md, CLAUDE.md, docs/product-context.md, BR52, AC65, AC69, AB26, dan ui.md:245 tentang BA (quality Hold).
- Saya memakai kedua checklist frontend, katalog FA/FT/FD/FF/FU/FS/FQ, aturan arsitektur dan konvensi, kebijakan tes, DS-O04, DS-M01, DS-M06, DS-M07, dan DS-P01.
- F4 teratasi di apps/web/src/lib/utils/print-report.ts:353-376,484-528. print-host.html menulis seluruh dokumen. print-report-photo-load.test.ts:26-44 menyalin atribut body dan menjalankan skrip pada frame. Dokumen tanpa bagian foto langsung memiliki tombol aktif dan body tanpa kelas. Kotak tempel kosong tetap bisa dicetak.
- F7 teratasi di use.incoming-decide.test.tsx:154-198. Kedua fixture penolakan memakai image/jpeg dengan awalan FF D8 FF E0 dan nama dalam isi berkas, sesuai photoFile. Tes memeriksa tiga byte yang dikenali document-file.ts:19, isi berbeda, posisi berkas, kode, dan kedua panggilan.
- F9 teratasi di incoming-decision-defects.test.tsx:331-349. Tes mengambil pesan melalui aria-describedby tombol “Tambah Foto issue 2” yang nonaktif. Tes memeriksa teks, kesamaan elemen fokus dengan toBe, dan tidak adanya pengiriman.
- F10 teratasi pada Ownership fe baris 142. FE menjadi penulis tunggal renderer bersama dan memiliki tesnya. Saya memeriksa Handoff dan Ledger, termasuk CODE fe r2 fixes pada baris 244.
- docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md:14-17,144-155 mencakup perubahan dan hasil pemindaian 3d16edca5. Commit berikutnya hanya memperbarui bukti. Hasil akhir penulis identik sesuai gate-protocol.md, security-quality: PASS (635 changed files, 2 security scope(s)).
- Bukti penulis mencatat check exit 0, tiga peringatan di luar delta, 1196 tes logika dan 1331 tes UI lulus, serta verify-greps tanpa temuan. Dua tes F4 gagal sebelum perbaikan. Penulis mencatat kegagalan yang diharapkan saat mengembalikan regresi F4, F7, dan F9.

### Coverage (owasp.md)
- Idempotency: not found — FS10 dan FS12 menjaga kunci, payload dan urutan berkas ketika jawaban hilang. incoming.decision.service.ts:186,192,216-219 membaca foto sebelum replay dan menerapkan aturan setelah replay terkunci. QC_HOLD_PHOTO_REQUIRED dan QC_DEFECT_PHOTO_LIMIT mengizinkan pembukaan kembali formulir. QC_DEFECT_PHOTO_INVALID mempertahankan status belum pasti.
- Race conditions: not found — sebelum load, photo-pending dan disabled melindungi cetak manual. Pemeriksaan complete dan naturalWidth serta perubahan kelas berjalan sinkron. Kegagalan mempertahankan tombol nonaktif dan hanya mencetak pesan. Sukses mengaktifkan tombol dan menjadwalkan satu cetak otomatis. inFlight dan slot per kunci tetap mencegah pengiriman ganda.
- N+1: not found — use.ba-hold-print.ts melakukan satu pembacaan tautan dengan retry:false, termasuk saat 502. Tanpa foto tidak ada pembacaan. Tes hook memeriksa tiga foto dan tes layanan memeriksa daftar panggilan apiFetch secara tepat. Skrip cetak tidak meminta tautan lagi.
- A01 Access control / API1 / API5 / API7: not found — incomingRead, incomingDecide, kategori PO, dan cakupan keputusan terhadap Incoming tetap diperiksa. Delta tidak mengubah akses UI atau pengalihan dan tidak menambah pengambilan URL oleh server. Isolasi tenant n/a sesuai S09.
- A02 Misconfiguration / API8: not found — batas multipart tetap berlaku. Tidak ada perubahan CORS, header, konfigurasi, atau debug. Ketiadaan CSP frontend tetap batasan FS08.
- A03 Supply chain: n/a — tidak ada perubahan dependensi atau lockfile.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi, rahasia, atau cookie.
- A05 Injection: not found — pesan dan kelas baru tetap. isSafeFileUrl, pemeriksaan HTTP(S), dan escapeHtml melindungi sumber gambar serta keterangan. Skrip tidak menerima nilai pengguna.
- A06 Insecure design / API6: not found — aturan foto tetap dijalankan server setelah pemeriksaan replay. Delta tidak mengalihkan kewenangan keputusan ke browser.
- A07 Authentication / API2: not found — pembacaan tautan memakai scopedRead dan isCurrent. Delta tidak mengubah token, login, atau refresh.
- A08 Data integrity: not found — isi BA tersembunyi pada media cetak selama pemeriksaan dan sesudah kegagalan. Tidak ada perubahan mutasi atau riwayat. Outbox n/a sesuai J02.
- A09 Logging and alerting: not found — tidak ada log baru yang memuat tautan, token, atau isi permintaan. Tidak ada perubahan peringatan operasional.
- A10 Exceptional conditions: not found — tautan gagal, hilang, berulang, atau tidak aman menghentikan pembuatan BA. Gambar gagal menghentikan cetak otomatis. F11 membahas cakupan tes pesan tunggu.
- API3 Object properties: not found — layanan memakai DTO bersama dan pemetaan multipart yang sama. Tidak ada properti otoritatif baru dari klien.
- API4 Resource consumption: not found — satu permintaan kumpulan tautan tanpa pengulangan Query. Pemeriksaan gambar hanya membaca DOM. Batas berkas dan jumlah foto tidak berubah.
- API9 Inventory: n/a — tidak ada perubahan rute atau endpoint dalam delta.
- API10 Third-party APIs: n/a — tidak ada integrasi baru. Tautan penyimpanan digunakan untuk menampilkan gambar.

Limitations: [Certain] Ulasan statis baca-saja. Saya tidak menjalankan tes, gate, browser, atau cetak fisik sesuai tugas. Bukti eksekusi berasal dari penulis. Tampilan pratinjau cetak tiap browser belum diverifikasi.

## Dispositions (builder)

Both findings accepted and fixed in `1a92a04f3` (2026-12-19). F11 changes a test after the approved commit, so CODE fe r4 reviews the
delta `c647c34b4..HEAD` (flow §7: only metadata commits may follow an approved commit).

- F11 (low): accept. Checked: the pending test matched the text of the hide rule only; with
  `body.photo-pending .photo-pending-note { display: block; }` removed, it still passed. Fix: `printView` renames `@media print` to
  `@media screen` (jsdom applies only screen media) and reads `getComputedStyle(...).display`. The pending test asserts the waiting
  note `block` and `.header`, `.signature-area`, and the missing note `none`. The missing test asserts the print button `none` on
  screen, then the missing note `block` and the rest `none` in print. Break-run, one rule removed at a time: the pending note
  rule fails 1 test, the hide rule fails 2, the missing note rule fails 1. Lesson L586.
- F12 (low): accept. Fix: the Handoff State and item 2 of the Next list name r2 and r3 as done and CODE fe r4 on the delta since
  `c647c34b4`. Lesson L587.

Candidate lessons: L586, L587, written in the fix commit (L032).

## Prompt (round 3)

````text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any command that writes to the repository
or to any other path. You may run read-only `git` commands (`git rev-parse`, `git log`, `git show`, `git diff` without `--output`)
and read several files per command.

Your first command is `git rev-parse --short HEAD`. It must print c647c34b4. On another SHA, answer `Verdict: BLOCKED`.

Review stage: CODE (track fe)
Reviewed commit: c647c34b4
Author or builder: Claude Code (claude-opus-5-5)

Target:
- Module docs: docs/modules/qc/final-decision/ (README.md BR52, AC65, AC69, AB26; ui.md → Prints, row "BA (quality Hold)")
- Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track fe; the Ownership row `fe`; ledger row `CODE fe r2 fixes`)
- Bug report: -
- Diff: - (round 3 reviews the delta below)
- Round: 3; earlier findings and their dispositions: docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r2.md (→ Reply and
  → Dispositions (builder)); round 1: docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md
- Delta: /private/tmp/claude-501/s/258942256096/scratchpad/review-fe-r3-c647c34b4.diff (the saved `git diff 0a916fd5c..c647c34b4 -- apps/web docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md
  docs/plans/2026-12-19-qc-ba-number-photos.md`; round 2 reviewed `0a916fd5c`; the fix commit is `d5db80300`)

Round 3: review the delta only. Check that each accepted finding of round 2 (F4, F7, F9, F10) is fixed and that the delta adds no
defect. Do not re-read the whole target. Report a new finding outside the delta only at high severity, and mark it `outside delta`.

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the round 2 record and the parts of the plan named above. Then open every file of the delta, including tests:
   - apps/web/src/lib/utils/print-report.ts
   - apps/web/src/test/lib/print-report-photo-load.test.ts
   - apps/web/src/test/qc/incoming/incoming-decision-defects.test.tsx
   - apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx
   - docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md
   - docs/plans/2026-12-19-qc-ba-number-photos.md (Ownership row `fe`, ledger, Handoff only)
   Read these references as the claims need them: apps/web/public/print-host.html (the print tab writes the whole page with
   `document.write`), apps/api/src/lib/document-file.ts (the content check of a file),
   apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts (the order of the file read and the replay lookup), and
   `.agents/skills/backend-code-review/references/gate-protocol.md` → "Security evidence file and scan loop".
3. Apply `.agents/skills/frontend-dev-flow/references/rules.md` and the files it points to, `docs/DESIGN.md` for the UI parts, and
   `docs/conventions/testing-policy.md`. Use the checklists of `frontend-code-review` and `frontend-security-review`.
4. CODE: look for bugs, regressions, violations of the module docs, the plan, or the rules; tests that only confirm the
   implementation. Always check the three integrity classes, with a scenario for each finding: idempotency (FS10, FS12; the AB26
   fixtures), race conditions (a print before, during, and after the photo check), and repeated calls (one link read per print).
   Then check every row of `.agents/skills/backend-dev-flow/references/rules/owasp.md` for the frontend. In Coverage, copy its
   report block and fill every line: found (as findings), not found (what you checked), or n/a (why).
   Points for this round:
   - F4: a document with a photo part starts as `photo-pending` with the print button `disabled`; the print CSS then shows only
     the waiting note "Foto belum termuat. Tunggu sebentar, lalu cetak lagi.". The load script removes `photo-pending`; it enables
     the button and prints, or it sets `photo-missing` and keeps the button off. A document without a photo part has no class and
     no disabled button. The test harness copies the attributes of `body`, because the print tab writes the whole page.
   - F7: each AB26 fixture file starts with FF D8 FF E0, and the file name makes each content differ, as the API fixture
     `photoFile` in apps/api/src/test/qc/incoming/incoming.decision-body.fixture.ts.
   - F9: the focus test takes the message through the `aria-describedby` of "Tambah Foto issue 2" and asserts `toBe`.
   - F10: the Ownership row `fe` names the shared renderer and its test.
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario (input → result). Do not invent findings. Zero
   findings is a valid result. Report ALL findings in this reply. Do not stop at the first finding, and do not keep a finding for a
   later round.
6. Do not run tests or gates. Evidence from the author on `d5db80300` and later: web `check` exit 0 (0 error; 3 warn in files the
   change did not touch); `test:logic src/test/qc src/test/lib src/test/warehouse` 1196 pass; `test:ui src/test/qc
   src/test/warehouse` 1331 pass; `verify-greps` no hit; RED for F4 (2 tests); break-runs fail as expected for F4 (the r1
   renderer), F7 (one-character files), and F9 (the old focus query `[aria-invalid=true]`); `bun run check:security`:
   `security-quality: PASS (635 changed files, 2 security scope(s))`. Browser checks: not requested.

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
