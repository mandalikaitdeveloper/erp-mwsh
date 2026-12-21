# CODE branch review r2: QC BA number and defect photos

Date: 2026-12-19
Stage: CODE whole-branch review (Full), round 2, both slices in one reviewer (the delta touches both, L006)
Reviewer: codex `gpt-6.3-astra`, effort high, read-only spec; Orca worker (Orca 1.4.313, dispatch `ctx_631aeac6e05d`) in the
detached review worktree `review-qc-ba-photos-branch-s1`
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `49bebf7ac` (delta `git diff 8c197f7d3..49bebf7ac`; fix commit `bbf887ec8`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md
Round: 2 of 5; previous record: docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md
Verdict: REVISE (R2-01 high, R2-02 and R2-03 low). The reviewer confirmed all 11 fixes of round 1. The reply is in Indonesian and is
kept as received.
Worktree check: `git status --short` was empty in the run worktree and the review worktree before and after the review. The
reviewer ran `bun run team:whoami`, which runs `git fetch` (Git metadata only, no working file); lesson L597.

## Reply

Verdict: REVISE
Summary: [Certain] Kesebelas perbaikan putaran pertama ada pada 49bebf7ac. Atribut baru data-photos melanggar aturan wajib FS03, meskipun nilainya berupa panjang array dan saya tidak menemukan jalur injeksi. Dua temuan rendah menyangkut cakupan dan bukti tes.

Findings:
- id: R2-01
  severity: high
  rule: FS03, backend-code-review/references/gate-protocol.md §Severity
  path: apps/web/src/lib/utils/print-report.ts:377
  evidence: [Certain] Renderer menyisipkan data-photos="${items.length}" langsung ke HTML. FS03 mewajibkan escapeHtml untuk setiap nilai interpolasi. .agents/skills/print-report/SKILL.md:127 secara eksplisit mencakup angka. Tingkat high mengikuti klasifikasi pelanggaran MUST pada gate. Panjang array ini sendiri tidak memungkinkan pengguna menyisipkan markup.
  fix: Gunakan data-photos="${escapeHtml(items.length)}". Fungsi pada baris 21 menerima number. Periksa kembali kasus nol foto, semua foto termuat, dan gambar yang hilang.

- id: R2-02
  severity: low
  rule: BR52, AC69, AC73, docs/conventions/testing-policy.md:26-28
  path: apps/web/src/test/qc/incoming/use.ba-hold-print.test.tsx:100-103
  evidence: [Certain] Pemeriksaan jumlah yang baru menutupi pemeriksaan keanggotaan slug pada kasus “a missing photo”. Untuk dua foto, ketiga respons gagal sudah ditolak karena ukuran atau duplikasi. Menghapus slugs.some di use.ba-hold-print.ts:26 tetap meloloskan ketiga tes. Permintaan [photo-1, photo-2] dengan jawaban [photo-1, photo-9] kemudian menghasilkan HTML alih-alih penolakan dari hook.
  fix: Tambahkan kasus dua slug unik dengan satu slug pengganti. Pastikan hook menolak dengan “Foto BA tidak lengkap”. Buktikan kasus gagal saat hanya pemeriksaan keanggotaan dihapus.

- id: R2-03
  severity: low
  rule: L009, FQ07, docs/conventions/testing-policy.md:24-28
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:255
  evidence: [Certain] S2-04 menambah tes satu dan tiga foto valid setelah layanan sudah memakai satu permintaan. Tes di incoming-decision.service.test.ts:97-110 memeriksa seluruh panggilan. Ledger hanya mencatat uji mutasi S1-02 dan S1-04. Bukti pembuat juga belum mencantumkan mutasi S2-04.
  fix: Simulasikan panggilan apiFetch tambahan hanya untuk beberapa foto valid. Pastikan tes tiga foto gagal pada daftar panggilan. Pulihkan kode, jalankan ulang tes, lalu catat hasilnya di ledger.

Coverage: [Certain] Saya memeriksa SHA, diff tersimpan 8c197f7d3..49bebf7ac, dan bagian terkait di semua 18 berkas delta. Saya membaca kedua jawaban dan disposisi putaran pertama, AGENTS.md, CLAUDE.md, product-context, katalog aturan BE dan FE, empat checklist tinjauan, DESIGN, testing-policy, dan protokol pemindaian.
- Saya mencocokkan BR48–BR53, AC63, AC69, AC70, AC73, AB24, AB25, tabel Cek Kualitas, Prints, Handoff, dan Ledger.
- S1-01–S1-04. incoming.ba-number.test.ts menetapkan pukul 12 WIB, membandingkan awalan, dan menguji 999 serta 1000 bersama sebelum 1001. incoming.decision-photos.routes.test.ts memakai enam baris masing-masing lima foto. Tes memeriksa tiga pasangan 403/FORBIDDEN dan tiga 404/QC_DOCUMENT_NOT_FOUND tanpa presign.
- S1-05–S1-06. Kedua deskripsi Postman dan contoh Hold sesuai aturan baru. Kedua catatan keamanan memuat PASS pada 9e223747f untuk 647 berkas dan dua cakupan. Bukti pembuat pada HEAD sama, sesuai langkah 7–11.
- S2-01. incoming.decision.service.ts:245-254 dan createDefects menetapkan satu sumber untuk seluruh baris keputusan. holdSample dan baHoldPhotoDecisionSlug memilih SAMPLE milik Hold atau keputusan pertama untuk sisa Hold. Detail memetakan semua foto dan Prisma menjamin slug unik. decisionPhotoLinks membaca seluruh keputusan itu. use.ba-hold-print.ts memeriksa jumlah, duplikasi respons, dan keanggotaan. Mock incoming-decision-hold, lot-documents-menu, dan penyerahan-ready sesuai satu foto wireHold.
- S2-02–S2-05. Saya memeriksa incoming-decision.service.ts, file-url.ts, print-report.ts, print-host.html, decision-defect-lines.tsx, InputForm, use.lot-print.ts, dan tes terkait. URL satu garis miring ditolak. Tes renderer mencakup satu foto, daftar campuran, kotak tempel, dan dokumen tanpa bagian foto. Kedua galat tautan memberi langkah untuk menghubungi admin.

### Coverage (owasp.md)
- Idempotency: not found — GET cetak tidak mengubah data. S11, FS10, FS12 tetap memakai kunci per percobaan, cakupan aktor, hash, pemeriksaan replay dalam transaksi, dan pengiriman ulang dengan kunci serta isi yang sama.
- Race conditions: not found — Sebelum dan selama pemuatan, tombol nonaktif dan cetak manual hanya menampilkan catatan tunggu. Sesudah pemeriksaan, gambar hilang memblokir cetak. Semua gambar valid mengaktifkannya. Efek sesudah render memindahkan fokus ke Tambah Foto pada 5→4, foto tersisa pada 6→5, atau Keterangan jika baris kosong dan tombol nonaktif. Dua Hold paralel memakai kunci transaksi per awalan dan nomor unik.
- N+1: not found — Satu permintaan tautan per BA berfoto dengan retry false, nol tanpa foto. Tes membandingkan panggilan persis untuk satu dan tiga foto. API memakai satu kueri foto, count hanya saat kosong, dan presign lokal. Tes membandingkan jumlah pernyataan untuk satu dan 30 foto. R2-03 menyangkut bukti tes.
- A01 Access control / API1 / API5 / API7: not found — requirePerm mendahului validasi. Layanan memeriksa kategori PO serta pasangan Incoming dan keputusan. Server tidak mengambil URL pengguna. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found — Batas multipart, izin rute, konfigurasi header, dan pemisahan sesi tetap. Kedua catatan keamanan sesuai hasil pemindaian terakhir.
- A03 Supply chain: n/a — Tidak ada perubahan dependensi atau lockfile.
- A04 Cryptography: n/a — Tidak ada perubahan kredensial, algoritme, atau penandatanganan tautan.
- A05 Injection: found — R2-01 merupakan pelanggaran aturan interpolasi angka. URL dan keterangan melewati escapeHtml. SQL penomoran memakai parameter terikat.
- A06 Insecure design / API6: not found — Server menentukan nomor dan sumber baris. Pemeriksaan foto mengikuti replay. AB24 dan AB25 mencakup akses lintas Incoming dan penyimpanan paralel.
- A07 Authentication / API2: not found — Tes mencakup 401 tanpa token dan 403 untuk staf non-sistem. Pembacaan memeriksa identitas sesi melalui isCurrent.
- A08 Data integrity: not found — Pada data tersimpan dengan slug unik, pencocokan tautan dan jumlah gambar mencegah BA tidak lengkap. R2-02 menyangkut perlindungan regresi.
- A09 Logging and alerting: not found — Mutasi pertama memanggil logActivity. Replay dan GET tautan tidak menambah aktivitas. Delta tidak mencatat URL atau mengubah peringatan.
- A10 Exceptional conditions: not found — ApiClientError diteruskan ke pengguna. Presign gagal tidak mengembalikan hasil parsial. Tautan tidak aman, gambar gagal, dan gambar tanpa elemen menghentikan cetak.
- API3 Object properties: not found — DTO dari @erp/shared membatasi hasil tautan ke slug, url, expires_at. Tidak ada salinan skema baru di web.
- API4 Resource consumption: not found — Batas lima foto baru dan 30 foto lama tetap berlaku. Kueri mengambil maksimal 31 baris dan menolak kelebihan sebelum presign.
- API9 Inventory: not found — Kedua deskripsi POST menjelaskan batas replay, batas baru, kewajiban Hold, serta kedua kode 422 dan jalurnya. Tidak ada rute baru.
- API10 Third-party APIs: n/a — Tidak ada konsumsi API pihak ketiga baru. Tautan ditandatangani secara lokal.

Limitations: [Certain] Saya tidak menjalankan tes, gate, build, atau browser. Bukti pembuat mencakup API gate, 18 tes API, validasi Postman, web check, 1.201 tes logika, 1.331 tes UI, verify-greps, security PASS, dan workflow tanpa galat. QA T19–T22 masih menunggu. Saya menjalankan bun run team:whoami setelah pemeriksaan SHA. Skrip itu menjalankan git fetch dan dapat menulis metadata Git, melanggar batas baca-saja tugas. Saya tidak mengedit berkas kerja.

## Dispositions (builder)

All 3 findings accepted and fixed in `2caf7e5c8` (2026-12-19). Each finding was checked against the rule or the code first.

- R2-01 (high, a MUST rule): accept. FS03 (`frontend-dev-flow/references/rules.md`) asks `escapeHtml` for every interpolated value of
  a print builder, and `print-report/SKILL.md` names numbers. Fix: `data-photos="${escapeHtml(items.length)}"`. The output is the
  same, so the renderer and print tests stay green. Lesson L595.
- R2-02 (low): accept. Checked: `[photo-1, photo-2]` with the answer `[photo-1, photo-9]` passes the size checks; only the slug check
  refuses it, and no case had that shape. New case "a link of another photo". Break-run without the slug check: that case fails.
  Lesson L596.
- R2-03 (low): accept. Break-run of the S2-04 case: an extra `apiFetch` call for more than one photo makes the 3-photo case fail on
  the call list. L009 covers the rule.

## Prompt (round 2)

````text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any command that writes to the repository
or to any other path. You may run read-only `git` commands (`git rev-parse`, `git log`, `git show`, `git diff` without `--output`)
and read several files per command.

Your first command is `git rev-parse --short HEAD`. It must print 49bebf7ac. On another SHA, answer `Verdict: BLOCKED`.

Review stage: CODE (whole-branch review, both slices)
Reviewed commit: 49bebf7ac
Author or builder: Claude Code (claude-opus-5-5)

Target:
- Module docs: docs/modules/qc/final-decision/ (README.md BR48–BR53, AC63, AC69, AC70, AC73, AB24, AB25; ui.md → Prints, row
  "BA (quality Hold)", and the Cek Kualitas change table)
- Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (Handoff and Ledger only)
- Bug report: -
- Diff: - (round 2 reviews the delta below)
- Round: 2; earlier findings and their dispositions: docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md (→ both Replies
  and → Dispositions (builder))
- Delta: /private/tmp/claude-501/s/258942256096/scratchpad/review-branch-r2-49bebf7ac.diff (the saved `git diff 8c197f7d3..49bebf7ac -- apps packages docs/modules docs/reviews/2026-12-19-qc-ba-number-photos-be-security.md
  docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md docs/plans/2026-12-19-qc-ba-number-photos.md`; round 1 reviewed
  `8c197f7d3`; the fix commit is `bbf887ec8`)

Round 2: review the delta only. Check that each accepted finding of round 1 (S1-01 to S1-06, S2-01 to S2-05) is fixed and that the
delta adds no defect. Do not re-read the whole target. Report a new finding outside the delta only at high severity, and mark it
`outside delta`.

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the round 1 record. Then open every file of the delta, including tests. Read these references as the claims need them:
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
   - S2-01: the BA print stops when the answer, its link map, and the printed set differ in size or a printed photo has no link. The
     builder checked that the asked decision has exactly the printed photos: every line of one decision has one source, and the BA
     asks the decision whose lines are all `SAMPLE`. Check that claim. Three UI mocks now answer the one photo of `wireHold`.
   - S2-02: the service refuses a link that `isPrintableImage` refuses; the renderer writes `data-photos` on the photo grid, and the
     load script treats fewer images than photos as missing. Paste boxes and a document without a photo part print as before.
   - S2-03: an effect after the render focuses "Tambah Foto" when it is on, else the photo that took the place, else Keterangan.
   - S2-04, S2-05, S1-01 to S1-06 as the dispositions describe them. ui.md names the two new stops of the print.
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario (input → result). Do not invent findings. Zero
   findings is a valid result. Report ALL findings in this reply. Do not stop at the first finding, and do not keep a finding for a
   later round.
6. Do not run tests or gates. Evidence from the author on `bbf887ec8` and later:
   - api gate exit 0 (conventions 0 error, arch 74 pass, tsc); `bun run --cwd apps/api test src/test/qc/incoming/incoming.ba-number.test.ts
     src/test/qc/incoming/incoming.decision-photos.routes.test.ts` 18 pass, 0 fail; no backend production file changed after
     `1de6ac25f`; `postman:validate` valid.
   - web `check` exit 0 (0 error; 3 warn in files the change did not touch); `test:logic src/test/qc src/test/lib src/test/warehouse`
     1201 pass; `test:ui src/test/qc src/test/warehouse` 1331 pass; `verify-greps` no hit.
   - RED before each fix: S2-01 (1 case), S2-02 (2 renderer cases, 1 service case), S2-03 (2 focus checks), S2-05 (2 message
     checks). Break-runs fail as expected: S1-02 without the order by `char_length`, S1-04 with a plain `NotFoundError` for the
     decision. The three UI tests whose mock answered 3 links failed after the S2-01 fix and pass with the one photo of `wireHold`.
   - `bun run check:security -- --base 3a20e5205 --head HEAD`: `security-quality: PASS (647 changed files, 2 security scope(s))`;
     `check:workflow` 0 error. Browser checks: not requested.

When you finish, report with `worker_done`. Put your complete reply, in exactly the format below and with every line, in the
`worker_done` body. Do not shorten it to a summary.

Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: R2-01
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
