# DESIGN+PLAN review r2 — qc BA number and defect photos

- Reviewed commit: `cb35b40c8` (delta `c8ec1ca21..cb35b40c8`)
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:opus-5.5)

## Reply

Verdict: REVISE

Summary: [Certain] Sebagian besar perbaikan sudah sesuai dengan kode. Namun, rencana masih menyisakan celah pada replay lintas versi, kontrak penolakan foto, dan cakupan QA terintegrasi. Delapan temuan berikut perlu ditindaklanjuti.

Findings:
- id: R2-F1
  severity: high
  rule: S11, T08, AB26
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:94-105
  evidence: N2 menurunkan batas bisnis menjadi 5. N3 mempertahankan pemeriksaan struktural sebelum replay. `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-photos.shared.ts:43` masih membandingkan `named.size` dengan `QC_DECISION_MAX_PHOTOS`. `incoming.decision.service.ts:155,168` menjalankan pemeriksaan tersebut sebelum `storedReplay`. Jika konstanta menjadi 5, replay enam foto ditolak sebelum pencarian hasil lama.
  fix: Nyatakan secara eksplisit bahwa pemeriksaan sebelum replay menggunakan batas lama 30. Terapkan batas bisnis 5 hanya setelah replay. Uji AB26 melalui HTTP dan service.

- id: R2-F2
  severity: medium
  rule: FS12, S11, T08
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:52-57
  evidence: AB26 hanya menguji permintaan yang sudah tersimpan. Jika permintaan lama kehilangan respons tanpa tersimpan, pengiriman ulang dapat menerima 422 aturan baru. `apps/web/src/features/qc/incoming/use.incoming-decide.ts:15-20` tidak mencantumkan `QC_DEFECT_PHOTO_INVALID`. `apps/web/src/hooks/use-command-outcome.ts:246-255` mempertahankan status `uncertain` untuk kode tersebut. Kode yang sama juga digunakan sebelum replay pada `incoming-decision-photos.shared.ts:38-45`.
  fix: Bedakan penolakan yang pasti terjadi setelah replay dari penolakan struktural. Tetapkan pemulihan frontend untuk keduanya. Tambahkan pengujian kehilangan respons, replay berhasil, penolakan pasti, dan konflik payload.

- id: R2-F3
  severity: medium
  rule: BR53, H06, AC71
  path: docs/modules/qc/final-decision/api.md:22
  evidence: Kontrak menjanjikan `QC_DEFECT_PHOTO_INVALID` pada `decision_items.0.defects` untuk keputusan dengan lebih dari lima foto. Enam foto dalam satu baris melanggar `.max(QC_DECISION_MAX_PHOTOS_PER_DEFECT)` di `packages/shared/src/qc/incoming/incoming-decision.schema.ts:44`. Parser `incoming-multipart.shared.ts:79-81` menghasilkan `VALIDATION_ERROR` pada `decision_items.0.defects.0.photos`. T9 belum menguji bentuk tersebut secara eksplisit.
  fix: Tentukan prioritas pemeriksaan batas per baris dan batas keputusan. Selaraskan kedua dokumen API, schema, dan pengujian HTTP enam foto dalam satu baris.

- id: R2-F4
  severity: medium
  rule: -
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:122-124
  evidence: N8 menyatakan laporan sebelumnya tetap berlaku tanpa menyebut laporan, commit, atau pemetaan bukti. `docs/qa/2026-12-19-qc-supplier-batch.md:3-8` mencatat cabang berbeda dengan commit `ccfb0a603`. Commit tersebut merupakan leluhur `cb35b40c8`. `docs/modules/qc/final-decision/README.md:371` masih menetapkan AC1–AC59 dan BR1–BR47. `docs/qa/README.md:3-5` mewajibkan laporan akhir seluruh pekerjaan cabang.
  fix: Cantumkan laporan sumber dan commit `ccfb0a603` dalam N8. Petakan cakupan lama yang digunakan kembali serta baris yang diuji ulang. Selaraskan README, T19, T20, dan Execution Context.

- id: R2-F5
  severity: low
  rule: D09, T09
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:53
  evidence: T10 meminta pencatatan D09 dan keterbatasan T09 dalam bukti keamanan. `.agents/skills/backend-dev-flow/references/rules/testing.md:149-152` juga mewajibkan `EXPLAIN ANALYZE` untuk query baru dan pencatatan `T09 helper missing` dalam rencana.
  fix: Tambahkan kedua persyaratan tersebut pada T10 atau N4. Tentukan bukti hasil pemeriksaan query.

- id: R2-F6
  severity: low
  rule: BR52, FS03, FQ07
  path: docs/plans/2026-12-19-qc-ba-number-photos.md:56
  evidence: T10 menguji respons 30 tautan pada backend. T13 hanya menetapkan pengujian cetak tiga foto dan kasus tanpa foto. `apps/web/src/test/qc/incoming/use.ba-hold-print.test.tsx:31-40` saat ini memeriksa dua foto. Belum ada pengujian frontend yang membuktikan BA lama dengan lebih dari lima foto tetap tercetak lengkap.
  fix: Tambahkan pengujian frontend BA lama dengan enam atau 30 foto. Pastikan hanya satu permintaan dikirim dan seluruh foto tercetak sesuai urutan.

- id: R2-F7
  severity: low
  rule: BR52, BR44
  path: docs/modules/qc/final-decision/README.md:171-172
  evidence: Temuan kode dan BR52 pada baris 264 merujuk `lot-inspection BR57` untuk sumber sampel sisa lot. `docs/modules/qc/lot-inspection/README.md:288` menetapkan aturan tersebut pada BR44. BR57 pada baris 303 mengatur koreksi HOLD dan tanda pembatalan.
  fix: Gunakan BR44 untuk sumber sampel keputusan pertama. Pertahankan BR57 hanya untuk perilaku koreksi dan cetakan yang dibatalkan.

- id: R2-F8
  severity: low
  rule: T01, T11
  path: docs/modules/qc/final-decision/README.md:167-168
  evidence: README masih menyatakan bahwa HOLD selalu memiliki minimal satu baris cacat. Delta `api.md:118` dan rencana N3 baris 104–105 mengizinkan HOLD sisa lot tanpa baris melalui service. `apps/api/src/test/qc/incoming/incoming.decision-hold.test.ts:150-155` membuktikan pengecualian tersebut.
  fix: Batasi klaim README pada HOLD yang melewati validasi schema permintaan. Nyatakan pengecualian service untuk sisa lot lama.

Round 1 check:
F1: not fixed
F2: fixed
F3: fixed
F4: not fixed
F5: fixed
F6: fixed
F7: not fixed
F8: not fixed
F9: fixed
F10: fixed
F11: fixed
F12: fixed
F13: fixed
F14: not fixed
F15: not fixed
F16: fixed
F17: fixed
F18: fixed

Limitations: [Certain] Reviu statis terbatas pada delta `c8ec1ca21..cb35b40c8`, disposisi putaran pertama, dan referensi yang diperlukan. HEAD lokal adalah `eef200433`. Pemeriksaan kode menggunakan objek Git `cb35b40c8`. Posisi tim belum terverifikasi karena `origin/main` tidak terjangkau. Tidak ada berkas yang diubah, dibuat, atau dihapus. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

All 8 findings were checked and accepted.

- R2-F1: accepted. `checkDecisionPhotos` and the parse keep the structural limit of 30 before the replay; the cap of 5 runs only after it (plan N3). AB26 runs through the route and the service.
- R2-F2: accepted. The two new refusals get their own codes, `QC_HOLD_PHOTO_REQUIRED` and `QC_DEFECT_PHOTO_LIMIT`, listed as post-replay codes in `use.incoming-decide.ts` (T14, FS12).
- R2-F3: accepted. Six photos in one line stay a parse error (`VALIDATION_ERROR` at the line); the decision cap answers `QC_DEFECT_PHOTO_LIMIT` (api.md, AC71, T9).
- R2-F4: accepted. N8 and the README QA scope name `docs/qa/2026-12-19-qc-supplier-batch.md` at `ccfb0a603`.
- R2-F5: accepted. T10 and N4 require `EXPLAIN ANALYZE` and `T09 helper missing` in the BE evidence.
- R2-F6: accepted. T13 adds an older Hold with 6 photos.
- R2-F7: accepted. BR57 replaced by lot-inspection BR44.
- R2-F8: accepted. The README claim is limited to the route; the service exception for a held rest is named.

Round 1 items F1, F4, F7, F8, F14, F15 marked not fixed: F1 and F4 close with R2-F1 to R2-F3; F7 with R2-F5; F8 with R2-F6; F14 with R2-F4; F15 with R2-F8.
