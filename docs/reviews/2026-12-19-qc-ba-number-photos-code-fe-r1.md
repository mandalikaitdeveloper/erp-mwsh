# CODE review fe r1: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `0664f7c9b` (diff `6d587a21b..0664f7c9b -- apps/web`; fe commits `0d3e94821` T13, `ed4a5bba7` T14)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track fe)
Verdict: REVISE (8 findings: 3 medium, 5 low)

## Reply

Verdict: REVISE

Summary: **[Certain]** Implementasi telah menggunakan endpoint batch dan aturan foto bersama. Namun, konfigurasi retry produksi masih memungkinkan lebih dari satu permintaan tautan. Ada juga masalah validasi, fokus, dan bukti pengujian yang perlu diperbaiki.

Findings:
- id: F1
  severity: medium
  rule: BR52, AC69, T13, FQ07
  path: apps/web/src/features/qc/incoming/incoming.queries.ts:70-77
  evidence: **[Certain]** `decisionPhotos` tidak menetapkan `retry: false`. Klien produksi di `apps/web/src/lib/query.ts:8-13` mengulang kegagalan hingga dua kali, kecuali 401, 403, dan 429. Respons 502 karena tautan tidak aman dapat memicu tiga permintaan. Respons berikutnya yang valid bahkan dapat melanjutkan cetak. Tes memakai `retry: false` melalui `apps/web/src/test/qc/qc.render.tsx:8`, sehingga perbedaan ini tidak terdeteksi.
  fix: Tetapkan `retry: false` khusus pada `decisionPhotos`. Tambahkan tes dengan konfigurasi retry produksi yang memastikan kegagalan pertama menghentikan cetak setelah tepat satu panggilan layanan.

- id: F2
  severity: medium
  rule: AC65, FU05, DS-O04
  path: apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx:129-142
  evidence: **[Certain]** Baris pertama memiliki lima foto dan baris kedua belum memiliki foto. Saat Hold disimpan, tombol kedua mendapat `aria-invalid` sekaligus `disabled={preparing || atCap}`. `incoming-decision-dialog.tsx:92` mencoba memfokuskan tombol tersebut. Tombol yang dinonaktifkan tidak menerima fokus. Pesan kesalahan juga tidak memiliki target fokus alternatif. Ketentuan fokus pertama tercantum dalam `docs/modules/qc/lot-inspection/ui.md:322`.
  fix: Pertahankan semua tombol Tambah Foto dalam keadaan nonaktif pada batas lima. Sediakan target fokus pada pesan kesalahan baris dan gunakan target tersebut saat tombol tidak bisa menerima fokus. Tambahkan tes untuk distribusi foto `5 + 0`.

- id: F3
  severity: low
  rule: BR50, AC65, DS-M01, DS-M06
  path: apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx:99-109
  evidence: **[Certain]** Pengguna memilih foto yang tidak terbaca pada baris kosong, lalu menyimpan Hold. `problem ?? form.getFieldState(...).error?.message` mempertahankan pesan pembacaan berkas dan menutupi pesan wajib `Foto wajib untuk Hold` dari validasi bersama. Penyimpanan tetap ditolak.
  fix: Prioritaskan pesan validasi wajib setelah Simpan atau gabungkan kedua informasi dalam satu pesan. Uji urutan berkas rusak, Hold, lalu Simpan.

- id: F4
  severity: medium
  rule: BR52, AC69, ui.md:245
  path: apps/web/src/lib/utils/print-report.ts:503-505
  evidence: **[Certain]** Pemeriksaan baru berhenti pada keberadaan slug dan keamanan URL. Jika endpoint memberikan tautan HTTPS yang valid tetapi objek penyimpanan menjawab 404, elemen gambar gagal dimuat. Handler `load` tetap memanggil `window.print()` tanpa memeriksa keberhasilan gambar. BA dapat tercetak tanpa dokumentasi lengkap. Perilaku renderer ini sudah ada sebelum diff, tetapi bertentangan dengan ketentuan baru bahwa foto yang hilang menghentikan cetak.
  fix: Periksa keberhasilan pemuatan seluruh gambar BA sebelum mengaktifkan cetak otomatis dan manual. Tampilkan kesalahan jika satu gambar gagal. Pertahankan perilaku BA tanpa foto dan hindari permintaan tautan tambahan.

- id: F5
  severity: low
  rule: AC73, T13, FQ01
  path: apps/web/src/test/qc/incoming/use.ba-hold-print.test.tsx:57-66
  evidence: **[Certain]** AC73 menetapkan dua foto dari keputusan pertama. Tes menyediakan `linksOf("photo-1")`, satu `wireDefect` dengan satu foto, dan mengharapkan satu gambar. Tes membuktikan pemilihan slug, tetapi belum membuktikan kedua foto keputusan pertama tercetak bersama.
  fix: Gunakan dua foto berbeda pada keputusan pertama. Pastikan satu panggilan memakai slug keputusan pertama dan kedua gambar tercetak sesuai urutan. Sertakan baris `SORTING` milik Hold dengan foto berbeda untuk membuktikan sumber foto.

- id: F6
  severity: low
  rule: AC71, T14, FQ01
  path: apps/web/src/test/qc/incoming/incoming-decision-defects.test.tsx:311-326
  evidence: **[Certain]** Tes penghapusan saat penyalinan hanya memeriksa jumlah akhir lima foto. Implementasi yang mengembalikan foto terhapus dari salinan state lama dan menambahkan satu foto baru juga menghasilkan lima foto. Tes tersebut akan tetap lulus.
  fix: Periksa identitas lima foto akhir. Pastikan `f1.jpg` hilang, `f2.jpg` hingga `f4.jpg` tetap ada, serta `n1.jpg` dan `n2.jpg` masuk. Pastikan `n3.jpg` tidak masuk.

- id: F7
  severity: low
  rule: AB26, T14, FQ07, FQ08
  path: apps/web/src/test/qc/incoming/use.incoming-decide.test.tsx:103-109,151-167
  evidence: **[Certain]** Kedua tes penolakan baru memakai `decision` dengan `RELEASED`, total nol, tanpa baris cacat, tetapi membawa satu berkas tanpa referensi. Backend menolaknya sebagai `QC_DEFECT_PHOTO_INVALID` sebelum pemeriksaan replay. Payload tersebut tidak dapat menghasilkan kedua kode yang disimulasikan. Tes membuktikan klasifikasi kode, tetapi belum membuktikan pengiriman ulang bentuk permintaan lama yang relevan.
  fix: Gunakan fixture Hold dengan baris tanpa foto untuk `QC_HOLD_PHOTO_REQUIRED`. Gunakan enam foto yang direferensikan dengan benar dalam beberapa baris untuk `QC_DEFECT_PHOTO_LIMIT`. Pertahankan pemeriksaan kesamaan kunci, payload, dan berkas.

- id: F8
  severity: low
  rule: gate-protocol.md §Security evidence file and scan loop
  path: docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md:13-15
  evidence: **[Certain]** `Re-review:` hanya merujuk hasil pemeriksaan di ledger. `gate-protocol.md:88-91` mewajibkan hasil PASS aktual dicantumkan pada `Re-review:`. Ledger sudah mencatat `security-quality: PASS (624 changed files, 2 security scope(s))`. Bukti eksekusi tersedia, tetapi format rekamannya belum lengkap.
  fix: Cantumkan hasil pemindaian aktual pada `Re-review:` dan ikuti siklus pemeriksaan ulang setelah perbaikan.

Coverage:

- Commit `0664f7c9b`, diff `6d587a21b..0664f7c9b`, T13 `0d3e94821` dan T14 `ed4a5bba7`.
- Seluruh 15 berkas diff dibuka, meliputi tujuh berkas implementasi dan delapan berkas tes.
- Seluruh enam pemanggil yang diminta diperiksa, termasuk jalur cetak dari Penyerahan.
- `AGENTS.md`, `CLAUDE.md`, konteks produk, rencana lengkap, BR48–BR53, AC60–AC74, AB23–AB26, SOP halaman lama, perubahan UI, matriks izin, dan kontrak API.
- Katalog FA, FT, FD, FF, FU, FS, FQ, checklist review frontend, keamanan, autentikasi, aturan desain terkait, serta kebijakan pengujian.
- `GET /qc/incoming/:slug/decisions/:decisionSlug/defect-photos` cocok dengan `requirePerm(incomingRead)` dan `validate("param", ParamQCDecisionPhotosSchema)`. Layanan memeriksa kategori PO dan kepemilikan keputusan terhadap Incoming.
- `POST /qc/incoming/:slug/decisions` cocok dengan `requirePerm(incomingDecide)`, validasi parameter, batas multipart, dan `RequestQCIncomingDecisionSchema` dalam controller.
- Tidak ditemukan salinan baru schema wire. Layanan menggunakan DTO dan schema respons bersama. Form menggunakan `qcDecisionPhotoRuleIssues`.
- Pemilihan keputusan pertama untuk sisa lot yang ditahan sesuai dengan `holdSample`. Pemeriksaan slug hilang atau duplikat, urutan foto, nomor BA lama, dan BA tanpa foto sudah tersedia.
- Batas lima foto berlaku untuk semua hasil keputusan. Hint, alert, penonaktifan tombol, penghitungan ulang setelah penyalinan, penolakan enam foto lama, dan ketiadaan teks `opsional` pada bagian foto telah diperiksa.
- Bukti penulis mencatat T13 dengan 767 tes logika dan 1.003 tes UI lulus. T14 mencatat 774 tes logika dan 1.010 tes UI lulus, typecheck hijau, serta break-run penghitungan ulang berhasil mendeteksi regresi.

### Coverage (owasp.md)
- Idempotency: not found — FS10 dan FS12 mempertahankan kunci serta payload saat hasil belum pasti. Kunci berubah untuk payload berbeda. Kedua kode baru muncul setelah pemeriksaan replay terkunci. Penolakan struktural dan konflik saat pengiriman ulang tetap belum pasti. Kekurangan fixture dicatat pada F7.
- Race conditions: not found — `inFlight`, penguasaan slot percobaan, dan kunci backend melindungi submit ganda. Penghitungan ulang menggunakan `getValues` setelah setiap penyalinan. Penghapusan foto dan baris selama penyalinan diperiksa. Kekurangan pembuktian identitas foto dicatat pada F6.
- N+1: not found — satu permintaan batch per keputusan pada jalur berhasil. Tidak ada panggilan API per baris atau per foto. Tes layanan memeriksa daftar panggilan lengkap. Retry produksi pada F1 merupakan masalah terpisah.
- A01 Access control / API1 / API5 / API7: not found — guard rute, sidebar, `<Can>`, pemeriksaan izin cetak, `requirePerm`, kategori PO, dan cakupan Incoming diperiksa. Tes backend mencakup 401, 403, dan 404. Tidak ada URL pengguna yang diteruskan untuk diambil server. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found — batas multipart dan transport autentikasi tetap berlaku. Tidak ada perubahan CORS, header, konfigurasi publik, atau endpoint debug. Ketiadaan CSP frontend merupakan keterbatasan lama FS08.
- A03 Supply chain: n/a — tidak ada perubahan dependensi atau lockfile.
- A04 Cryptography: n/a — tidak ada perubahan pengelolaan kunci, token, cookie, atau mekanisme kriptografi.
- A05 Injection: not found — URL melewati `isSafeFileUrl`. Renderer menggunakan `escapeHtml` untuk sumber gambar dan keterangan. Tidak ada rendering HTML mentah baru.
- A06 Insecure design / API6: not found — aturan foto dijalankan kembali oleh server setelah replay. Nilai keputusan dan atribut otoritatif tetap diperiksa backend. AB23–AB26 diperiksa.
- A07 Authentication / API2: not found — `apiFetch`, pemeriksaan identitas sebelum dan sesudah pembacaan, pembatasan refresh 401, serta penghentian retry 403 dan 429 diperiksa.
- A08 Data integrity: found — F4. Integritas dokumentasi cetak belum dijamin ketika objek foto gagal dimuat. Pencatatan aktivitas, transaksi keputusan, dan keunikan kunci audit tetap tersedia. Outbox n/a untuk perubahan ini.
- A09 Logging and alerting: not found — tidak ada pencatatan token, URL bertanda tangan, atau payload baru pada frontend. Controller mencatat aktivitas penyimpanan pertama. Tidak ada perubahan mekanisme alerting.
- A10 Exceptional conditions: found — F1 dan F4. Kegagalan permintaan dapat diulang otomatis dan kegagalan pemuatan gambar belum menghentikan cetak. Slug hilang atau berulang sudah ditolak.
- API3 Object properties: not found — schema respons bersama bersifat strict. Permintaan tidak menambahkan pemilik, peran, nomor BA, atau nilai otoritatif dari klien.
- API4 Resource consumption: found — F1. Retry dapat meningkatkan permintaan tautan menjadi tiga kali. Batas bisnis lima foto, batas struktural 30 foto, batas ukuran, dan pembacaan backend terbatas sudah diperiksa.
- API9 Inventory: not found — endpoint internal tercantum di `api.md` dan memiliki konsumen nyata. Pembaruan Postman merupakan tugas T17.
- API10 Third-party APIs: n/a — tidak ada integrasi API pihak ketiga baru. Tautan penyimpanan diperiksa sebagai sumber gambar.

Limitations: **[Certain]** Ulasan dilakukan secara statis dan baca-saja. Saya tidak menjalankan tes, gate, browser, atau pencetakan fisik sesuai instruksi. Hasil eksekusi berasal dari bukti penulis. `team:whoami` tidak dapat mengakses `origin/main`. Dokumentasi lokal berubah selama ulasan, sehingga saya mempertahankan acuan persyaratan pada commit yang diminta. Tidak ada berkas yang saya ubah, buat, atau hapus.
## Dispositions (builder)

All 8 findings accepted and fixed test-first in `95604af64` (2026-12-19, on `feature/qc-receiving-final-decision`). Each line below
was the planned fix; the result follows it.

- F1 (medium): accept. Pass `retry: false` at the call site in `use.ba-hold-print.ts` (`client.query({ ...incomingQueries.decisionPhotos(...), retry: false })`), not in the shared factory (L165). Test with `MakeQueryClient()` from `@/lib/query`: one failed read, one service call, no print.
  Fixed: RED (a 502 and then a valid answer printed after the retry); GREEN with one call and a refusal.
- F2 (medium): accept. In `incoming-decision-dialog.tsx` the focus query skips a disabled control and keeps document order: `"[aria-invalid=true]:not(:disabled), [data-field-error]"`, then `[data-form-error]`. In `decision-defect-lines.tsx` the line message gets `tabIndex={-1}` and `data-field-error` while its "Tambah Foto" is disabled. Test: Hold with photos 5 + 0, Simpan, focus on the message of line 2.
  Fixed as planned; the messages of a line sit in one focus target (`tabIndex={-1}`). RED: the focus stayed off the message.
- F3 (low): accept. Show the required message of the form together with the file problem (field error first). Test: unreadable file, Hold, Simpan.
  Fixed: both messages show, the required one first, and "Tambah Foto" names both in `aria-describedby`. RED: the required
  message was hidden.
- F4 (medium): accept. In `renderDocumentPrintHtml` the load script prints only when every `.photo img` has `naturalWidth > 0`; else it adds `photo-missing` to the body, shows a hidden note ("Foto tidak termuat. Tutup halaman ini, lalu cetak lagi."), hides the print button, and prints only the note. Test in `src/test/lib/print-report.test.ts` with `new JSDOM(html, { runScripts: "dangerously", beforeParse })` (jsdom is a web dev dependency): a stubbed `naturalWidth` of 0 → no `print()`; of 100 → one `print()`.
  Fixed with one change to the plan: no `JSDOM` import (the web app has no `@types/jsdom`, and a new dependency is out of scope).
  The new `src/test/lib/print-report-photo-load.test.ts` runs the printed script in a frame of the Vitest jsdom environment
  (`runScripts: "dangerously"`). The note and its CSS are in a document with a photo part only. RED: `print()` ran with a photo of
  width 0.
- F5, F6, F7 (low): accept. Strengthen the tests as the reply says.
  Fixed. Break-runs: F5 fails when the BA prints the Hold's SORTING photo; F6 fails with the reviewer's mutant (a stale copy of the
  photos brings `f1.jpg` back at 5 photos). F7: each fixture parses with `RequestQCIncomingDecisionSchema`, names each file once,
  and gives its code through `qcDecisionPhotoRuleIssues`.
- F8 (low): accept. Write the actual scan result on the `Re-review:` line of `docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md`, and add a section for the r1 fixes.
  Fixed: section "CODE fe r1 fixes" and the scan output on `Re-review:`.

## Prompt (round 1)

````text
You are an independent reviewer. Do not change, create, or delete any file. Do not run any
command that writes to the repository.

Review stage: CODE
Reviewed commit: 0664f7c9b
Author or builder: Claude Code (claude-opus-5-5)

Target:
- Module docs: docs/modules/qc/final-decision/ (README.md BR48–BR53, AC60–AC74, AB23–AB26 and SOP "Old pages during the change"; ui.md → "Change 2026-12-19" rows and "Permission matrix (change 2026-12-19)"; api.md)
- Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track fe: T13, T14; notes N5, N6)
- Bug report: -
- Diff: /tmp/qc-ba-number-photos/review-fe.diff (git diff 6d587a21b..0664f7c9b -- apps/web; the fe track commits are 0d3e94821 T13 and ed4a5bba7 T14)
- Round: 1; earlier findings and their dispositions: -
- Delta: -

Required:
1. Read `AGENTS.md`, `CLAUDE.md`, and `docs/product-context.md`.
2. Read the module docs and the full plan. Then open every changed or new file of the diff, including tests, and the components
   that call the changed hooks (`hold-ba-button.tsx`, `lot-documents-menu.tsx`, `incoming-decision-dialog.tsx`,
   `incoming-decision-lot.tsx`, `use.incoming-decision-form.ts`, `penyerahan/use.penyerahan.ts`).
3. Apply `.agents/skills/frontend-dev-flow/references/rules.md` and the files it points to, `docs/DESIGN.md` for the UI parts,
   and `docs/conventions/testing-policy.md`. Use the checklists of `frontend-code-review`, `frontend-security-review`, and
   `frontend-auth`. Check the routes the frontend calls against the real backend routes on this branch
   (`apps/api/src/modules/application/qc/incoming/incoming.decision.route.ts`: method, path, `validate(...)`, `requirePerm(...)`).
4. CODE: look for bugs, regressions, violations of the module docs, the plan, or the rules; UI text and states against ui.md;
   contract drift (a local copy of a wire schema); tests that only confirm the implementation; changed files without tests.
   Always check the three integrity classes, with a scenario for each finding:
   - Idempotency (FS10, FS12): one key per dialog open, the uncertain state keeps the key and the body; only post-replay codes unlock.
   - Race conditions: double submit; two photo copies at once; a photo removed during a copy.
   - N+1 (FD06): an API call per row or per photo.
   Then check every row of `.agents/skills/backend-dev-flow/references/rules/owasp.md` for the frontend. In Coverage, copy its
   report block and fill every line: found (as findings), not found (what you checked), or n/a (why).
   Specific points for this change: the BA print reads every photo link of its decision in one call and refuses a duplicate or a
   missing link; the decision slug for a held rest (first decision) vs a Hold; the form runs the shared photo rule function; the
   cap hint and the alert below the lines; every "Tambah Foto" off at 5; the count checked again after each copy; an older entry
   set with 6 photos cannot be saved; the two new codes as post-replay codes; no "opsional" text in the photo part.
5. Every finding needs concrete evidence: `path:line`, a quote, or a scenario (input → result). Do not invent findings. Zero
   findings is a valid result. Report ALL findings in this reply. Do not stop at the first finding, and do not keep a finding for
   a later round. Each extra round costs a review cycle.
6. Do not run tests or gates. Evidence from the author: T13 `bun run --cwd apps/web test:logic src/test/qc` 767 pass and
   `test:ui src/test/qc` 1003 pass; T14 (ed4a5bba7) `test:logic src/test/qc` 774 pass, `test:ui src/test/qc` 1010 pass, web
   `check` exit 0 (3 warn in files T14 did not touch), typecheck green, `verify-greps` no hit; break-run: without the recount after
   the copy, the "two lines that copy at once" test fails; FE security evidence
   `docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md` PASS; `bun run check:security` PASS. Browser checks: not requested.

Reply in exactly this format:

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
