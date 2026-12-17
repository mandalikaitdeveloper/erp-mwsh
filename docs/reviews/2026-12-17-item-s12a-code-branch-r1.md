# Item S12a — CODE review branch r1

Reviewed SHA: 0e8060e30 (feature/item-s12-release) · Reviewer: codex exec -s read-only, gpt-6-luna, effort high · Diff: git diff 2e12429b6..0e8060e30 -- apps/, chunks of at most 140 lines · 8 slices · Verdict: REVISE (7 APPROVED, g2 REVISE)

## Slice b1

Verdict: APPROVED  
Summary: [Certain] Alur apply mengunci tabel, mengulang prasyarat dan rencana, menjalankan tahapan dalam satu transaksi, lalu memeriksa total sebelum commit. Guard `--confirm-db` memeriksa nama database dari `DATABASE_URL` sebelum menjalankan transaksi.

Findings:
- Tidak ada.

Coverage: `AGENTS.md` (Backend rules dan Testing policy); `backend-dev-flow` rules index; checklist `backend-code-review` dan `backend-security-review`; `docs/modules/item/release/README.md`; `flow.md` §2; hasil pencarian fokus pada `data.md`, ADR 0031, dan plan S12a; chunk `b1-part-00` sampai `b1-part-04` secara berurutan.  
Limitations: Tidak membaca implementasi tahapan lain di luar slice ini atau menjalankan tes, sesuai instruksi. Tinjauan integritas dibatasi pada apply dan `--confirm-db` dalam cakupan ini.

## Slice b2

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan cacat pada identity map, mapping file, blocker §4, atau integritas data dalam berkas yang ditinjau. Pemeriksaan skenario menunjukkan pemanggilan ulang ditolak oleh precondition, collision mapping efektif dicegah, dan kueri tidak berjalan di dalam loop baris.

Findings:
- Tidak ada.

Coverage: AGENTS.md (Backend rules, Testing policy), `data.md` §1–§4, `flow.md` §2 dan §4, ADR 0031, aturan backend-dev-flow, checklist backend-code-review; diff `b2-part-00` sampai `b2-part-06` dibaca berurutan. `b2-part-06` kosong.
Limitations: Tidak menjalankan tes sesuai instruksi. Kode gate tool tidak tampak pada potongan diff yang diberikan, jadi integrasi script dengan gate tool tidak dapat dinilai langsung.

## Slice b3

Verdict: APPROVED
Summary: [Likely] Tidak ditemukan bug integritas pada integrasi stage SQL yang tercakup. Mapping kategori, kunci lama, issuance, supplier, resep, dan saldo stok konsisten dengan aturan yang dibaca.

Findings:
- id: none
  severity: low
  rule: -
  path: -
  evidence: -
  fix: -

Coverage: AGENTS.md (Backend rules, Testing policy); `backend-dev-flow` rules index; `backend-code-review` and `backend-security-review` checklists; `docs/modules/item/release/README.md` (BR1–BR6, Codebase findings); `data.md` §§1–4; `flow.md` §§2, 4; `docs/architecture/0031-item-release-migration.md`; `docs/plans/2026-12-17-item-s12a-migration-script.md`; chunks `b3-part-00` through `b3-part-04`, read in order. Checked idempotency via rerun refusal and transaction lock, race handling via serialized apply, and N+1 risks in row processing; bounded warehouse locks are called out in the code.
Limitations: Tidak menjalankan tes sesuai instruksi. Review hanya mencakup slice b3; tidak memeriksa slice lain atau seluruh implementasi helper dan test di luar diff yang disediakan.

## Slice b4

Verdict: APPROVED  
Summary: **[Likely]** Tes unit dan guard yang tercakup memakai database nyata dan memeriksa kasus negatif, refusal, serta efek pada data. Tidak ditemukan cacat integrasi pada cakupan chunk ini.

Findings:
- Tidak ada.

Coverage: AGENTS.md (Backend rules, Testing policy); `.agents/skills/backend-dev-flow/references/rules.md`; backend-code-review dan backend-security-review checklist; `docs/modules/item/release/README.md` (bagian yang terbaca); seluruh chunk `b4-part-00` hingga `b4-part-10`.  
Limitations: Tidak membaca `data.md`, `flow.md`, dokumen arsitektur, atau rencana. Tidak memeriksa file di luar diff tersimpan, tidak menjalankan tes, dan tidak memakai Git.

## Slice b5

Verdict: APPROVED  
Summary: [Likely] Asersi pada slice ini mencakup pemetaan data, total kontrol, rollback, dan penolakan apply kedua. Pemeriksaan paralel sesuai mekanisme advisory lock dan penguncian tabel di `runApply`; saya tidak menemukan temuan pada cakupan ini.

Findings:
- Tidak ada.

Coverage: [Certain] README, `data.md`, `flow.md` §2 dan §4, plan, `apply.ts`; semua chunk `b5-part-00` sampai `b5-part-11` dibaca berurutan.

Limitations: [Certain] Tidak menjalankan tes sesuai instruksi. Review mencakup slice b5 dan integrasinya dengan `runApply`; tidak memeriksa ulang seluruh branch atau menjalankan checklist keamanan di luar konteks CLI dan pengujian ini.

## Slice g1

Verdict: APPROVED
Summary: [Likely] Potongan yang ditinjau mengikat setiap sisi ke database dan port API clone yang sesuai, menolak redirect, serta menjalankan ekspor SQL dalam transaksi read-only. Saya tidak menemukan cacat pada integrasi gate dan pemetaan SKU RM berpasangan di sisi A.

Findings:
- Tidak ada.

Coverage: AGENTS.md (aturan backend dan kebijakan tes), katalog aturan backend, checklist backend-code-review dan backend-security-review, `data.md` §1–§4, `flow.md` §4, ADR 0031 bagian Gate endpoints, serta seluruh chunk `g1-part-00` sampai `g1-part-04`. Pemeriksaan integritas: ekspor dapat diulang tanpa menulis lewat SQL; transaksi read-only mencegah penulisan melalui koneksi ekspor; kueri per grup tidak menjalankan kueri per baris.

Limitations: Tidak menjalankan tes sesuai instruksi. Tidak meninjau berkas di luar slice g1 atau hasil gate sebelumnya.

## Slice g2

Verdict: REVISE  
Summary: [Certain] Filter intended ID1 menghapus semua GAP `rm_recommendation` untuk FG berpasangan, tanpa memastikan field atau nilai yang berbeda sesuai ID1. Ini dapat menyamarkan perbedaan hasil yang seharusnya memblokir rilis.

Findings:
- id: F1
  severity: high
  rule: -
  path: apps/api/scripts/item-gate/intended-s12.json:8
  evidence: Aturan ID1 hanya membatasi grup ke `rm_recommendation` dan `paired_fg: true`. Di [intended.ts](apps/api/scripts/item-gate/intended.ts), `matches` menerima aturan itu untuk setiap GAP pada SKU berpasangan, termasuk perbedaan field, nilai, atau jenis GAP yang tidak terkait efek penghapusan hitung stok RM berpasangan. Akibatnya, anomali rekomendasi lain untuk SKU tersebut hilang dari laporan dan tidak memblokir rilis.
  fix: Batasi ID1 ke field, jenis GAP, dan kondisi nilai yang secara spesifik diharapkan berubah akibat penghapusan hitung stok RM berpasangan. Tambahkan uji yang memastikan perbedaan rekomendasi lain untuk SKU yang sama tetap menjadi GAP.

Coverage: AGENTS.md (Backend rules, Testing policy); backend-dev-flow rules; backend-code-review dan backend-security-review checklist; docs/modules/item/release/README.md, data.md §1–§8, flow.md §2 dan §4; docs/architecture/0031-item-release-migration.md; seluruh chunk diff g2-part-00, g2-part-01, g2-part-02; apps/api/scripts/item-gate/export-data.ts.
Limitations: Tidak menjalankan tes sesuai permintaan. Tidak membaca atau membandingkan slice lain, dan tidak memeriksa hasil tes atau gerbang review track sebelumnya.

## Slice g3

Verdict: APPROVED
Summary: [Certain] Tes gate memeriksa nilai ekspor, hasil perbandingan, dan penolakan untuk kombinasi database/API yang tidak diizinkan. Saya tidak menemukan temuan pada cakupan slice ini.

Findings:
- Tidak ada.

Coverage: AGENTS.md (Backend rules, Testing policy); docs/conventions/testing-policy.md; README item release (BR20–BR21, AC30–AC31, AB6); docs/modules/item/release/data.md; docs/modules/item/release/flow.md; docs/architecture/0031-item-release-migration.md; docs/plans/2026-12-17-item-s12a-migration-script.md; g3-part-00 sampai g3-part-06.
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak memeriksa file di luar slice g3.

## Dispositions

- g2-F1 (high): accepted. data.md §8 ID1 covers only an FG whose `count_fg_stock_in_rm_planning` is on (5 in dev), and only the stock-driven result values. Fix: side A exports the SKUs with that flag; ID1 matches only those SKUs and only `recommendation_quantity` differences of `rm_recommendation`. Every other difference of a paired FG stays a GAP; the S12c gate run shows them to the user.
