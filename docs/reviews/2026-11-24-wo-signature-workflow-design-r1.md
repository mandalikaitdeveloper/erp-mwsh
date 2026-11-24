# Design review workflow r1 — wo-signature

- Reviewed SHA: a36e5cb78b721c90d72354a9a67af0a0e6f08672 (delta from c5576c830, docs/modules)
- Reviewer: codex:gpt-6-luna, effort high, read-only
- Date: 2026-11-24

## Reply

Verdict: REVISE  
Summary: [Certain] Desain mengatur alur dasar sesuai permintaan, tetapi batas data legacy, akses endpoint kandidat, dan keputusan kompatibilitas kontrak belum tuntas. Aturan penguncian juga belum selaras dengan urutan lock D14 dan jalur tulis PO yang ada.

Findings:
- id: F1
  severity: high
  rule: BR30, D12–D14
  path: docs/modules/forecast/wo-signature/data.md:101
  evidence: BR21 menghitung stage hanya dari sign-off aktif, sedangkan BR30 menyebut unit legacy DIRILIS. Data.md menentukan legacy per WO: hanya WO yang disetujui atau dialokasikan sebelum `released_at` dianggap released. Flow.md:20 dan AC48 di README:194 juga menerapkan aturan per-WO. Untuk unit yang setengah jalan saat migrasi—sebagian WO APPROVED dan sisanya DRAFT—desain tidak menentukan stage unit, visibilitas semua WO, atau apakah WO DRAFT dapat disetujui seperti aturan lama.
  fix: Tetapkan satu aturan cutover yang mencakup unit setengah jalan. Jelaskan cara stage, visibilitas, approval, dan alokasi dihitung untuk unit tersebut di README, data, API, dan flow.
- id: F2
  severity: high
  rule: S05, BR24
  path: docs/modules/forecast/wo-signature/api.md:72
  evidence: Perubahan menyaring WO DRAFT dari endpoint candidates, tetapi tidak menetapkan penyaringan untuk endpoint `.../approvers`. Endpoint itu tetap mengembalikan `approvers[]`, sementara implementasi saat ini memuat approver dari seluruh `openWorkOrders` di [candidates.approvers.service.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/WO-Draft-with-signature-s/apps/api/src/modules/application/purchase/po/candidates/candidates.approvers.service.ts:26). Akibatnya, pembaca Purchase dapat memperoleh nama dan tanda tangan approver WO sebelum maker mengajukan unit.
  fix: Definisikan penyaringan DRAFT untuk `approvers[]` dan semua data unit pada endpoint tersebut. Tambahkan kriteria yang memastikan respons tidak membocorkan data WO DRAFT.
- id: F3
  severity: medium
  rule: D14
  path: docs/modules/forecast/wo-signature/flow.md:28
  evidence: Flow mensyaratkan lock unit sebelum semua row lock, tetapi jalur pembuatan draft PO saat ini mengunci WO lebih dulu di [po.service.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/WO-Draft-with-signature-s/apps/api/src/modules/application/purchase/po/po.service.ts:1451), lalu menjalankan `candidateHooks.assert` pada baris berikutnya. D14 di [README wo-single-approval](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/WO-Draft-with-signature-s/docs/modules/purchase/wo-single-approval/README.md:216) mensyaratkan urutan PO → RM → warehouse → periode → WO untuk penulis alokasi yang sudah ada. Desain belum menyelaraskan kedua urutan ini atau menjelaskan semua jalur yang harus mengikuti urutan baru.
  fix: Tetapkan urutan global yang kompatibel dengan D14 untuk sign-off, approval, pembuatan dan perubahan alokasi. Sebutkan jalur yang terdampak, lalu pastikan lock unit diperoleh sebelum pemeriksaan stage dan penulisan alokasi.
- id: F4
  severity: medium
  rule: H06
  path: docs/modules/forecast/wo-signature/api.md:80
  evidence: Desain menambahkan kode kegagalan `RECOMMENDATION_NOT_SUBMITTED` ke enum respons bulk approval yang sudah ada, dan secara eksplisit merujuk ke narrowing web pada plan yang belum tersedia. SOP H06 di README:228 menjanjikan kompatibilitas untuk web build yang telah dirilis, tetapi belum memutuskan dampak nilai enum baru atau strategi deploy API dan web. Perubahan perilaku daftar candidates juga belum dibahas dalam keputusan kompatibilitas.
  fix: Catat keputusan kompatibilitas H06 untuk enum dan daftar candidates. Tentukan cara web lama menangani kode baru dan urutan deploy yang diperlukan.
- id: F5
  severity: medium
  rule: BR15
  path: docs/modules/forecast/wo-signature/README.md:198
  evidence: AC33 masih mengharapkan “Diketahui Oleh” menampilkan approver dari WO terakhir yang disetujui. BR15 pada baris 129 dan AC49 pada baris 195 menetapkan bahwa kotak itu menampilkan approver sign-off unit. UI lama juga masih mengaitkan kotak dengan `approvers[]` di [ui.md](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/WO-Draft-with-signature-s/apps/api/src/modules/application/forecast/internal/sign-off/sign-off.shared.ts:1); bagian workflow baru di ui.md:216 menyatakan sumber yang berbeda.
  fix: Perbarui AC33 dan tabel elemen UI lama agar semuanya menguji dan menjelaskan approver sign-off unit. Pertahankan `approvers[]` hanya untuk riwayat audit.

Coverage: Membaca AGENTS.md, CLAUDE.md, product-context.md, README/data/api/flow/ui, diff yang diberikan, D14, permission registry, locks, period-lock helper, bulk approve schema, serta jalur WO RM, Prodev, Discontinue, candidates, dan pembuatan alokasi PO. Tidak menemukan penulis `create` alokasi produksi lain selain `po.service.ts:1399`; jalur perubahan alokasi di amend dan pembatalan PO juga ditinjau untuk konteks urutan lock.  
Limitations: Plan addendum belum tersedia pada tahap DESIGN. Saya tidak menjalankan tes sesuai instruksi.

## Dispositions

- F1 (high): accepted. BR30 is one per-WO cutover rule: a legacy WO (approved or allocated before `released_at`) is always listed and allocatable; the other WOs of the unit follow BR21-BR29; a changed legacy WO is no longer legacy. flow.md stage table updated.
- F2 (high): accepted. BR24 and flow.md: the candidates list and the approvers response carry WOs, approvers, names, and signatures of DIAJUKAN or DIRILIS units and legacy WOs only; a DRAFT unit gives label, stage, and count only. AC50 added.
- F3 (medium): accepted. flow.md and SOP D14 (workflow change): SUPPLIER_CATEGORY, then unit locks, then the existing D14 order; draft create moves its unit locks before its WO lock; only paths that add an allocation get the gate.
- F4 (medium): accepted. SOP H06 (workflow change): breaking for a deployed web build because of the bulk code enum; API and web deploy together; the candidates list keeps its shape.
- F5 (medium): accepted. AC33 and the old ui.md rows now use the approver sign-off; A5 marked superseded.
