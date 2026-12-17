# Item S12a — CODE review be r1

Reviewed SHA: 04467e1f1 (track feature/item-s12-release-be) · Reviewer: codex exec -s read-only, gpt-6-luna, effort high · Diff: git diff 08477a87e..04467e1f1 (item-migration scripts and tests), chunks of at most 140 lines · 5 slices · Verdict: REVISE (s1 APPROVED)

## Slice s1

Verdict: APPROVED  
Summary: **[Likely]** Tidak ditemukan cacat pada slice ini. Apply mengunci proses migrasi dan tabel sumber, membatasi lock wait, serta membandingkan control totals sebelum commit; report dibuka sebelum transaksi dengan mode `0600`.

Findings:
- None.

Coverage: AGENTS.md bagian Backend rules dan Testing policy; README BR1–BR13, AC34–AC35, AB1–AB3, Clarifications Q1–Q22; data.md §1–§4; flow.md §2; ADR 0031; plan T6–T11 dan N1–N6; security evidence; seluruh chunk `s1-part-00` sampai `s1-part-04`. Menilai skenario idempotency: apply kedua ditolak setelah apply pertama; race: advisory lock dan lock tabel membatasi apply bersamaan serta penulis sumber; N+1: orchestration menjalankan tahap berurutan, bukan query per baris.

Limitations: Tidak menjalankan tes sesuai instruksi. Review dibatasi pada slice s1; file yang ditangani slice lain tidak diperiksa.

## Slice s2

Verdict: REVISE  
Summary: [Certain] Saya menemukan dua celah: pemetaan supplier alias dapat menimpa nilai secara diam-diam, dan transaksi apply tidak mengunci tabel supplier. Keduanya dapat membuat hasil migrasi berbeda dari blocker atau mapping yang disetujui operator.

Findings:
- id: F1
  severity: medium
  rule: AB3
  path: apps/api/scripts/item-migration/mapping-file.ts:81
  evidence: Parser menganggap dua baris berbeda bila `SOURCE_TYPE` atau `SOURCE_CODE` berbeda. Namun RM pasangan dan FG-nya menunjuk ke `item.ref` yang sama; `resolveMapping` lalu menyimpan keduanya ke kunci `leadTimeKey(item.ref, supplier_code)` atau pilihan supplier yang sama. Contoh: mapping `LEAD_TIME` untuk FG dengan nilai 14 dan RM pasangannya dengan nilai 30 sama-sama diterima; baris terakhir menang. Hasil juga bergantung urutan baris.
  fix: Setelah sumber dipetakan ke item, tolak mapping yang bertabrakan pada kunci efektif item, jenis mapping, dan supplier; sertakan nomor baris konflik.
- id: F2
  severity: medium
  rule: D14
  path: apps/api/scripts/item-migration/apply.ts:29
  evidence: `LEGACY_SOURCE_TABLES` tidak menyertakan tabel `suppliers`, walau pembacaan snapshot dan tahap penulisan membaca `supplier.code` melalui relasi. Jika kode supplier berubah setelah `readPlan` tetapi sebelum tahap penulisan, mapping `PREFERRED_SUPPLIER` dapat tidak cocok lagi. Contohnya, mapping memilih `SUP-1`, lalu kode berubah menjadi `SUP-2`; tahap menulis baris tanpa preferensi, dan total kontrol tidak memeriksa jumlah baris preferred.
  fix: Sertakan `suppliers` dalam kunci tabel sebelum precondition dan `readPlan`; tambahkan skenario uji perubahan supplier bersamaan.

Coverage: Membaca AGENTS.md (aturan backend dan kebijakan tes), katalog aturan backend, checklist backend-code-review dan backend-security-review, README item release (BR1–BR3, Q18–Q20), data.md §1–§4, flow.md §2, ADR 0031, tugas T6–T11 dan catatan N1–N6 di plan, serta security evidence. Membaca semua chunk berurutan: `s2-part-00` sampai `s2-part-05`. Memeriksa juga implementasi terkait di `blockers.ts`, `identity-map.ts`, `mapping-file.ts`, `snapshot*.ts`, `plan.ts`, `preconditions.ts`, `apply.ts`, `index.ts`, tahap supplier dan item, skema item, migrasi item, serta tes parser dan blocker. Integritas: idempotency terlindungi oleh precondition item dan advisory lock; race condition tercakup F2; pemeriksaan N+1 tidak menemukan query dalam loop atas baris.
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak meninjau file di luar fokus slice ini atau diff slice lain.

## Slice s3

Verdict: REVISE  
Summary: [Certain] Ada dua celah yang dapat menggagalkan cutover atau membuat hasil pemetaan supplier menyimpang. Saya tidak menjalankan tes, sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: apps/api/scripts/item-migration/apply.ts:29-35
  evidence: Daftar tabel yang dikunci tidak memuat `suppliers` atau tabel target item. Jika kode supplier berubah setelah rencana dibuat, `stage-suppliers-recipes.ts:17-30` membaca kode baru dan pemetaan `PREFERRED_SUPPLIER` dapat terlewat tanpa menggagalkan total kontrol. Penulisan item bersamaan juga dapat lolos dari precondition yang memeriksa tabel target.
  fix: Kunci tabel supplier dan tabel target yang diperiksa atau ditulis sebelum precondition, dengan urutan kunci tetap. Alternatifnya, tegakkan penghentian penulisan aplikasi selama cutover dan uji penolakan terhadap penulis bersamaan.
- id: F2
  severity: medium
  rule: BR3
  path: apps/api/scripts/item-migration/stage-items.ts:121-131
  evidence: Nama kategori lama dapat mencapai 255 karakter (`schema.prisma:1028`), sedangkan `item_categories.name` dibatasi 100 karakter (`schema.prisma:4672`). Kode menyalin nama tanpa validasi; dry run dapat lolos, lalu `createMany` gagal saat apply dan membatalkan transaksi.
  fix: Validasi panjang nama dan slug kategori dalam perencanaan, tampilkan sebagai blocker saat dry run, lalu minta perbaikan data sumber sebelum apply.

Coverage: README BR4–BR11, Q19, Q21–Q22, AC terkait, AB1–AB3, AB5; `data.md` §1–§4; `flow.md` §2; ADR 0031; plan T6–T11 dan N1–N6; security evidence; checklist `backend-dev-flow`, `backend-code-review`, `backend-security-review`; semua chunk `s3-part-00` sampai `s3-part-04`; `apply.ts`, `blockers.ts`, `snapshot.ts`, `stage-suppliers-recipes.ts`, `stage-items.ts`, `schema.prisma`, migrasi PO/QC, dan `item-stock-ledger.ts`.  
Limitations: Tes tidak dijalankan sesuai instruksi. Saya tidak memeriksa data produksi aktual atau menjalankan query terhadap database.

## Slice s4

Verdict: REVISE
Summary: **[Certain]** Dua celah tes melemahkan bukti integritas: tes memakai mock Prisma, dan belum ada tes dua `--apply` berjalan bersamaan. Satu assertion juga menerima kegagalan apa pun, bukan memastikan constraint yang dimaksud.

Findings:
- id: F1
  severity: medium
  rule: T04
  path: apps/api/src/test/scripts/item-migration/hardening.test.ts:204
  evidence: Tes mengganti `$transaction` Prisma dengan objek tiruan untuk memicu error pada `main`. Aturan T04 melarang mock Prisma karena tes hanya memvalidasi tiruan, bukan perilaku batas database. Pola serupa muncul pada `preconditions.test.ts:111-114`.
  fix: Uji formatter pesan aman sebagai fungsi murni dengan error yang berisi URL, lalu gunakan database nyata untuk jalur kegagalan `main`. Hapus stub Prisma pada tes dokumen kondisi, atau pisahkan pemformatan refusal menjadi fungsi murni yang dapat diuji tanpa mengganti query Prisma.
- id: F2
  severity: medium
  rule: T07
  path: apps/api/src/test/scripts/item-migration/hardening.test.ts:45
  evidence: Tes lock menahan lock tabel dan advisory lock satu per satu, tetapi tidak menjalankan dua `runApply` secara bersamaan. Karena itu, belum dibuktikan bahwa apply kedua menolak setelah apply pertama commit tanpa membuat efek duplikat. Security evidence juga mencatat skenario parallel apply belum diuji.
  fix: Jalankan dua apply paralel pada fixture yang sama. Pastikan tepat satu berhasil, yang lain ditolak oleh precondition, dan jumlah baris serta efek samping tetap tunggal.
- id: F3
  severity: low
  rule: T06
  path: apps/api/src/test/scripts/item-migration/preconditions.test.ts:135
  evidence: `rejects.toThrow()` menerima error apa pun. Tes tidak membuktikan bahwa penolakan saldo RM negatif berasal dari CHECK constraint yang disebut.
  fix: Cocokkan kode error atau nama constraint `rm_stocks_qty_nonnegative_check`.

Coverage: AGENTS.md bagian Backend rules dan Testing policy; `.agents/skills/backend-dev-flow/references/rules.md`; `backend-code-review/SKILL.md`; `backend-security-review/SKILL.md`; `rules/testing.md`; `README.md` item release (bagian yang dibaca); `data.md` §1–§4; `flow.md` §2; plan T6–T11 dan N1–N6; security evidence; `args.ts`, `apply.ts`, `blockers.ts`, `identity-map.ts`, `mapping-file.ts`, `preconditions.ts`; `preconditions.test.ts`, `hardening.test.ts`, `rehearsal-blockers.test.ts`; semua chunk `s4-part-00` sampai `s4-part-09`.

Limitations: Saya tidak menjalankan tes sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; saya tidak menjalankan Git. Saya tidak memeriksa database aktif atau hasil gate.

## Slice s5

Verdict: REVISE
Summary: [Certain] Tes menerapkan nilai penting untuk AC yang ditinjau, termasuk rollback, pemetaan, saldo, dan idempotensi berurutan. Fixture cleanup melanggar T06 karena menghapus seluruh data item-world pada database tes.

Findings:
- id: F1
  severity: low
  rule: T06
  path: apps/api/src/test/scripts/item-migration/legacy-fixture.ts:138
  evidence: `cleanupItemWorld()` menjalankan `deleteMany({})` pada tabel item-world, lalu menghapus semua item dan kategori. Pemanggilan sebelum dan sesudah tes dapat menghapus data yang dibuat tes lain pada database bersama.
  fix: Batasi cleanup ke ID atau SKU fixture yang dibuat tes ini; catat ID hasil migrasi agar cleanup tetap terarah.

Coverage: AGENTS.md bagian Backend rules dan Testing policy; backend-dev-flow rules dan backend testing rules; backend-code-review dan backend-security-review checklist; README.md, data.md §§1–4, flow.md §2, ADR 0031, plan T6–T11 dan N1–N6, security evidence; seluruh chunk s5-part-00 sampai s5-part-11 dibaca berurutan.
Limitations: Tidak menjalankan test sesuai instruksi. Tidak menjalankan git. Review dibatasi pada slice s5 dan file sumber yang diperlukan untuk menilai temuan.

## Dispositions

- s2-F1 accepted: refuse mapping rows that collide on the effective item key.
- s2-F2, s3-F1 accepted: lock `suppliers` and the item target tables before the preconditions.
- s3-F2 accepted: blocker for category names over 100 characters.
- s4-F1 accepted: no Prisma stubs; the condition-document precondition is dead code (enum ConditionDocumentStatus holds only POSTED and REVERSED) and is removed.
- s4-F2 accepted: parallel apply test.
- s4-F3 accepted (low): assert the constraint name.
- s5-F1 rejected (low): BR12 refuses an apply while any item-world row exists (`data.md` §4), so the apply tests need an empty item world; a cleanup scoped to fixture SKUs would leave rows that make the next apply refuse. Each test file runs serially in its own worker database (ADR 0011). Accepted risk.
