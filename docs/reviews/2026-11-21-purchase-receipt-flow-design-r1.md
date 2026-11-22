# Purchase Receipt Flow — DESIGN review r1

- Reviewed commit: `0593aac6e`; target `docs/modules/purchase/receipt-flow/` (discovery `dffb4259f` + design)
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Doc author: Claude Code `opus` (orchestrator)

## Reviewer reply

```text
Verdict: REVISE  
Summary: **[Certain]** Ada konflik cutover dan lifecycle tindak lanjut REJECT yang membuat perilaku lama dan koreksi REJECT belum konsisten. Desain juga perlu menyelaraskan separation of duties, batas `src/lib/`, dan ringkasan kontrak.

Findings:
- id: D1-F1
  severity: medium
  rule: BR12, Q9
  path: docs/modules/purchase/receipt-flow/api.md:55
  evidence: Q9 menyatakan QC boleh mengubah tujuan default PO lama (`README.md:206`), tetapi API mewajibkan lot pre-release tetap memakai tujuan lama. UI hanya menyebut tujuan itu sebagai nilai awal (`ui.md:130-131`).
  fix: Tetapkan perilaku lot lama secara tunggal. Jika QC boleh mengganti tujuan, ubah aturan API dan migrasi yang mempertahankan kendali atas handover yang sudah berjalan.

- id: D1-F2
  severity: medium
  rule: D11, D13, S13
  path: docs/modules/purchase/receipt-flow/flow.md:34
  evidence: Koreksi QC menghapus follow-up `PENDING`, padahal SOP menyatakan follow-up tidak pernah dihapus (`README.md:163`). Constraint data hanya mengizinkan status `PENDING` atau `DONE` (`data.md:43`), sehingga tidak ada status untuk mempertahankan histori follow-up yang dibatalkan.
  fix: Tentukan status pembatalan atau pembalikan yang mempertahankan histori, lalu selaraskan constraint dan aturan koreksi setelah follow-up `DONE`.

- id: D1-F3
  severity: medium
  rule: S14
  path: docs/modules/purchase/receipt-flow/api.md:21
  evidence: Follow-up memakai izin `purchase:po:<category>:order` dan tidak melarang pembuat keputusan QC melakukan follow-up atas keputusan REJECT sendiri. AC10 hanya menguji pengguna QC tanpa izin Purchasing (`README.md:135`).
  fix: Tetapkan izin khusus untuk follow-up dan larang pembuat keputusan QC memutuskan tindak lanjutnya sendiri. Tambahkan AC untuk kasus tersebut.

- id: D1-F4
  severity: medium
  rule: A08
  path: docs/modules/purchase/receipt-flow/flow.md:44
  evidence: Desain memindahkan validasi pasangan FG untuk “Kertas Tester” ke `apps/api/src/lib/warehouse-destination.ts`. Aturan tersebut bergantung pada kebijakan RM dan FG, sedangkan `A08` mewajibkan `src/lib` tetap business-agnostic.
  fix: Simpan validasi kebijakan pasangan FG di primitive bersama yang dimiliki domain. Pertahankan helper `src/lib` untuk klasifikasi warehouse yang generik.

- id: D1-F5
  severity: low
  rule: D13
  path: docs/modules/purchase/receipt-flow/data.md:24
  evidence: Dokumen menyebut “allow the kind `REJECT_REPLACE`”, tetapi model `PurchaseReceiptQuantityCorrection` saat ini tidak memiliki kolom `kind` (`apps/api/prisma/schema.prisma:2780-2800`). Perubahan kolom atau relasi yang membedakan koreksi REJECT dari koreksi lain belum dijelaskan.
  fix: Sebutkan kolom atau relasi baru yang menyimpan jenis dan sumber follow-up REJECT. Tambahkan constraint yang membatasi satu koreksi per follow-up.

- id: D1-F6
  severity: low
  rule: H06
  path: docs/modules/purchase/receipt-flow/api.md:5
  evidence: Ringkasan menyebut hanya dua perubahan bertanda **changed**, tetapi API juga menandai perubahan handover pada baris 53 dan perubahan kontrak PO pada baris 59. `ui.md:142` menyebut “No endpoint change”, sementara API menghapus field tujuan dari skema request PO.
  fix: Bedakan perubahan URL route dari perubahan wire contract, lalu cantumkan semua route dan skema yang berubah dalam ringkasan kompatibilitas.

- id: D1-F7
  severity: low
  rule: Module-documentation consumer rule
  path: docs/modules/purchase/receipt-flow/api.md:43
  evidence: `POST /api/app/qc/incoming` hanya menolak create baru. UI menghapus dialog create tersebut (`api.md:65`), dan tidak ada konsumen aktif yang disebut untuk endpoint penolakan ini.
  fix: Tandai endpoint sebagai jalur kompatibilitas untuk klien lama dan namai konsumennya, atau dokumentasikan endpoint itu sebagai endpoint yang dihentikan.

- id: D1-F8
  severity: low
  rule: Module-documentation checklist
  path: docs/modules/purchase/receipt-flow/data.md:23
  evidence: `purchase_reject_followups` adalah model baru, tetapi `data.md` tidak memiliki tabel `Normalization` dan `Reference check` yang diwajibkan checklist (`.agents/skills/module-documentation/SKILL.md:161`).
  fix: Tambahkan kedua bagian untuk menjelaskan referensi model dan alasan penyimpanan relasinya.

Coverage: Membaca penuh `README.md`, `ui.md`, `api.md`, `data.md`, dan `flow.md`; membaca seluruh diff yang diberikan; memeriksa AGENTS.md, CLAUDE.md, product context, katalog aturan backend/frontend, checklist dokumentasi, dan DESIGN.md. Mencocokkan klaim terkait coverage, receipt/count/decision/correction, tracking, handover, warehouse destination, PO approval, permission, kontrak bersama, dan schema Prisma.

Limitations: Tidak menjalankan test atau build karena ini review read-only. Tidak memverifikasi langsung laporan E2E atau sumber praktik vendor yang ditautkan.
```

## Dispositions

- D1-F1: Accepted. api.md and ui.md now follow Q9: a pre-release lot destination is a default QC may change; a handover created before the release keeps its own destination.
- D1-F2: Accepted. Added status `VOIDED` (with `voided_by`, `voided_at`, correction reference); a REPLACE follow-up gets one reversing quantity correction; nothing is deleted (flow.md, data.md).
- D1-F3: Partly accepted. Added BR16 / AC21: the user who made the QC decision cannot pick its follow-up (S14). Rejected the dedicated key: the user chose `purchase:po:<category>:order` in design question D3 (README Clarifications, design session).
- D1-F4: Accepted. The paired-FG rule moves to a domain-owned primitive under `qc/handover/internal/`; `src/lib/warehouse-destination.ts` keeps only the generic warehouse kind rule (A08).
- D1-F5: Accepted. data.md names `source_kind` and `reject_followup_id` on `purchase_receipt_quantity_corrections`, with partial unique indexes and a CHECK.
- D1-F6: Accepted. api.md lists new routes, changed wire contracts, changed semantics, and additive responses separately; ui.md names the PO request schema change.
- D1-F7: Accepted. `POST /api/app/qc/incoming` is documented as a discontinued create path with no consumer after the release; it stays only to refuse stale clients.
- D1-F8: Accepted. data.md has the Normalization table and the Reference check.

Candidate lessons: none new (findings are design gaps closed in this round).
