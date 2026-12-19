# CODE branch review r3: QC BA number and defect photos

Date: 2026-12-19
Stage: CODE whole-branch review (Full), round 3, both slices in one reviewer
Reviewer: codex `gpt-6.3-astra`, effort high, read-only spec that forbids `bun run team:whoami` (L597); Orca worker (Orca 1.4.313,
dispatch `ctx_4f9105691cf0`) in the detached review worktree `review-qc-ba-photos-branch-s1`
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `157edd8f3` (delta `git diff 49bebf7ac..157edd8f3`; fix commit `2caf7e5c8`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md
Round: 3 of 5; previous record: docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r2.md
Verdict: APPROVED (no findings). The reviewer confirmed R2-01, R2-02, and R2-03. The CODE branch review closes on `157edd8f3`; later
commits follow POLICY.md → Manual merge rule, item 3. The reply is in Indonesian and is kept as received.
Worktree check: `git status --short` was empty in the run worktree and the review worktree before and after the review. The
reviewer ran no script.

## Reply

Verdict: APPROVED
Summary: [Certain] Ketiga temuan putaran kedua sudah ditangani pada 157edd8f3. Saya tidak menemukan cacat baru dalam delta 49bebf7ac..157edd8f3.

Findings:
- Tidak ada temuan.

Coverage: [Certain] HEAD sesuai dan diff tersimpan identik dengan git diff pada cakupan yang diminta. Saya membuka kelima berkas delta, catatan putaran kedua beserta disposisi, Handoff, dan Ledger.
- R2-01. apps/web/src/lib/utils/print-report.ts:21–29,370–377,519–531 memakai escapeHtml(items.length). Konversi String mempertahankan digit, termasuk nol. Skrip membaca jumlah yang sama dari dataset.photos. Saya memeriksa tes gambar lengkap, hilang, tanpa elemen, kotak tempel, dan dokumen tanpa bagian foto.
- R2-02. use.ba-hold-print.test.tsx:28–35,104–109 meminta photo-1 dan photo-2. Respons berisi photo-1 dan photo-9. Kedua ukuran tetap dua dan hanya slugs.some di use.ba-hold-print.ts:26 menolak dengan “Foto BA tidak lengkap”. Pembuat melaporkan kasus ini gagal saat pemeriksaan slug dihapus.
- R2-03. incoming-decision.service.test.ts:97–110 memeriksa seluruh daftar panggilan untuk satu dan tiga foto. Disposisi putaran kedua baris 81–82 dan Ledger baris 257 mencatat uji mutasi S2-04. Menambah apiFetch untuk beberapa foto membuat kasus tiga foto gagal pada daftar panggilan.
- Saya mencocokkan BR48–BR53, AC63, AC69, AC70, AC73, AB24, AB25, tabel Cek Kualitas dan Prints dengan jalur terkait. Saya memakai AGENTS.md, CLAUDE.md, product-context, kedua katalog aturan, empat checklist kode dan keamanan, DESIGN DS-A02, DS-M01, DS-P01, serta testing-policy.
- Bukti keamanan BE dan FE berstatus PASS. Filter ACMRT menghasilkan 650 berkas pada 2caf7e5c8, lalu 651 pada 8710b7818 dan HEAD. Hasil pembuat untuk HEAD sama dengan kedua Re-review, yaitu PASS untuk 651 berkas dan dua cakupan. Ini sesuai gate-protocol langkah 7–11.

### Coverage (owasp.md)
- Idempotency: not found — GET cetak tidak mengubah data. S11, T08, FS10, FS12 mempertahankan kunci per percobaan, cakupan aktor, hash, batas unik dan pemeriksaan replay dalam transaksi. Kirim ulang saat hasil belum pasti memakai kunci dan isi yang sama.
- Race conditions: not found — Sebelum dan selama pemuatan foto, tombol nonaktif dan cetak manual hanya menampilkan pesan tunggu. Pemeriksaan saat load berjalan sinkron. Gambar gagal atau kurang memblokir BA, sedangkan gambar lengkap mengaktifkan cetak. Setelah render, fokus berpindah ke Tambah Foto pada 5→4, foto tersisa pada 6→5, atau Keterangan bila perlu. Dua Hold serentak memakai kunci transaksi per awalan dan nomor unik. Tes AB25 memeriksa dua nomor berurutan.
- N+1: not found — Satu permintaan tautan per BA berfoto dengan retry false, nol tanpa foto. Saya memeriksa daftar panggilan FQ07 dan kueri D09 secara manual. API membaca foto sekaligus, menghitung keputusan hanya saat kosong, dan menandatangani tautan secara lokal. Tes T09 membandingkan satu dan 30 foto.
- A01 Access control / API1 / API5 / API7: not found — requirePerm mendahului validasi. Layanan memeriksa kategori PO dan pasangan Incoming dengan keputusan. AB24 memeriksa 403 dan 404 tanpa penerbitan tautan. Server tidak mengambil URL pengguna. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found — Batas multipart, CORS, header dan konfigurasi sesi tidak berubah. Delta tidak menambah rute debug.
- A03 Supply chain: n/a — Tidak ada perubahan dependensi atau lockfile.
- A04 Cryptography: n/a — Tidak ada perubahan kredensial atau mekanisme penandatanganan.
- A05 Injection: not found — Jumlah foto, judul, URL dan keterangan melewati escapeHtml. Layanan memeriksa isSafeFileUrl dan isPrintableImage. SQL penomoran memakai parameter terikat.
- A06 Insecure design / API6: not found — Server menentukan nomor dan sumber baris. Aturan foto berlaku setelah pemeriksaan replay. Saya memeriksa skenario AB24 dan AB25.
- A07 Authentication / API2: not found — Tes rute memeriksa 401 tanpa token. scopedRead memeriksa sesi sebelum dan sesudah permintaan. Delta tidak mengubah autentikasi.
- A08 Data integrity: not found — incoming.decision.service.ts:245–254 menetapkan satu sumber per keputusan. holdSample dan baHoldPhotoDecisionSlug memilih SAMPLE milik Hold atau keputusan pertama untuk sisa Hold. Slug unik, jumlah tautan, keanggotaan slug, dan jumlah gambar diperiksa.
- A09 Logging and alerting: not found — Penyimpanan pertama memanggil logActivity. Replay dan GET tidak menambah aktivitas. Delta tidak mencatat tautan atau mengubah peringatan.
- A10 Exceptional conditions: not found — Kegagalan penerbitan tautan tidak mengembalikan hasil parsial. Tautan tidak aman, slug pengganti dan gambar gagal menghentikan cetak. Pengguna menerima pesan tanpa stack trace.
- API3 Object properties: not found — Skema ketat dari @erp/shared membatasi setiap tautan ke slug, url dan expires_at. Tidak ada properti otoritas baru dari klien.
- API4 Resource consumption: not found — Batas lima foto baru dan 30 foto lama tetap. Kueri mengambil maksimal 31 baris dan menolak kelebihan sebelum menandatangani tautan.
- API9 Inventory: n/a — Delta tidak mengubah rute atau kontrak API.
- API10 Third-party APIs: n/a — Delta tidak menambah konsumsi API pihak ketiga.

Limitations: [Certain] Saya tidak menjalankan skrip, tes, gate, build, atau browser sesuai mandat baca-saja. Bukti pembuat mencakup dua uji mutasi, web check tanpa galat dengan tiga peringatan di luar perubahan, 1.014 tes logika dan 53 tes UI lulus. Pembuat juga melaporkan verify-greps tanpa temuan, security PASS dan workflow tanpa galat. Bukti API sebelumnya mencakup gate dan 18 tes lulus. Tidak ada perubahan backend sejak bbf887ec8. QA T19–T22 masih menunggu.

## Dispositions (builder)

No findings; nothing to dispose. Both review worktrees are removed (ledger row `CODE branch r3`).

## Prompt (round 3)

````text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any command that writes to the repository
or to any other path. You may run read-only `git` commands (`git rev-parse`, `git log`, `git show`, `git diff` without `--output`)
and read several files per command. Do not run `bun run team:whoami` or any other script: it runs `git fetch`, which writes Git
metadata (L597). The positions of this repo do not apply to a read-only review.

Your first command is `git rev-parse --short HEAD`. It must print 157edd8f3. On another SHA, answer `Verdict: BLOCKED`.

Review stage: CODE (whole-branch review, both slices)
Reviewed commit: 157edd8f3
Author or builder: Claude Code (claude-opus-5-5)

Target:
- Module docs: docs/modules/qc/final-decision/ (README.md BR48–BR53, AC63, AC69, AC70, AC73, AB24, AB25; ui.md → Prints, row
  "BA (quality Hold)", and the Cek Kualitas change table)
- Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (Handoff and Ledger only)
- Bug report: -
- Diff: - (round 2 reviews the delta below)
- Round: 3; earlier findings and their dispositions: docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r2.md (→ Reply and
  → Dispositions (builder)); round 1: docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md
- Delta: /private/tmp/claude-501/s/258942256096/scratchpad/review-branch-r3-157edd8f3.diff (the saved `git diff 49bebf7ac..157edd8f3 -- apps packages docs/modules docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md
  docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md docs/plans/2026-12-19-qc-ba-number-photos.md`; round 2 reviewed
  `49bebf7ac`; the fix commit is `2caf7e5c8`)

Round 3: review the delta only. Check that each accepted finding of round 2 (R2-01, R2-02, R2-03) is fixed and that the delta adds
no defect. Do not re-read the whole target. Report a new finding outside the delta only at high severity, and mark it
`outside delta`.

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the round 2 record. Then open every file of the delta, including tests. Read these references as the claims need them:
   apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts (`decisionPhotoLinks`, the source of the lines at
   line 254), apps/web/src/features/qc/incoming/prints/ba-hold-print.ts and incoming-decision-forms.ts (`holdSample`: which lines
   the BA prints), apps/web/src/lib/file-url.ts, apps/web/public/print-host.html, and
   `.agents/skills/backend-code-review/references/gate-protocol.md` → "Security evidence file and scan loop".
3. Apply `.agents/skills/backend-dev-flow/references/rules.md` and `.agents/skills/frontend-dev-flow/references/rules.md` with the
   files they point to, `docs/DESIGN.md` for the UI parts, and `docs/conventions/testing-policy.md`. Use the checklists of
   `backend-code-review`, `backend-security-review`, `frontend-code-review`, and `frontend-security-review`.
4. CODE: look for bugs, regressions, violations of the module docs, the plan, or the rules; tests that only confirm the
   implementation. Always check the three integrity classes, with a scenario for each finding: idempotency (S11, FS10), race
   conditions (a print before, during, and after the photo check; a focus move after a removal; two Holds at one time), and N+1 (one
   link read per print). Then check every row of `.agents/skills/backend-dev-flow/references/rules/owasp.md`. In Coverage, copy its
   report block and fill every line: found (as findings), not found (what you checked), or n/a (why).
   Points for this round:
   - R2-01: `data-photos` of the photo grid passes through `escapeHtml` (FS03); the output is the same.
   - R2-02: a case "a link of another photo" (one size, one replaced slug) that only the slug check refuses.
   - R2-03: the break-run of the S2-04 case, recorded in the ledger and the round 2 dispositions.
   - The round 2 record, the ledger row `CODE branch r2 fixes`, the Handoff, and both security evidence files.
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario (input → result). Do not invent findings. Zero
   findings is a valid result. Report ALL findings in this reply. Do not stop at the first finding, and do not keep a finding for a
   later round.
6. Do not run tests or gates. Evidence from the author on `2caf7e5c8` and later:
   - web `check` exit 0 (0 error; 3 warn in files the change did not touch); `test:logic src/test/qc src/test/lib` 1014 pass;
     `test:ui src/test/qc/incoming/lot-documents-menu.test.tsx src/test/qc/incoming/incoming-decision-hold.test.tsx
     src/test/qc/penyerahan/penyerahan-ready.test.tsx` (the BA print) 53 pass; `verify-greps` no hit. No backend file changed after
     `bbf887ec8` (round 1 evidence: api gate exit 0; the two changed API test files 18 pass).
   - Break-runs fail as expected: without the slug check, "a link of another photo" fails; with an extra `apiFetch` call for more
     than one photo, the 3-photo service case fails on the call list.
   - `bun run check:security -- --base 3a20e5205 --head HEAD`: `security-quality: PASS (651 changed files, 2 security scope(s))`;
     `check:workflow` 0 error. Browser checks: not requested.

When you finish, report with `worker_done`. Put your complete reply, in exactly the format below and with every line, in the
`worker_done` body. Do not shorten it to a summary.

Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: R3-01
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
