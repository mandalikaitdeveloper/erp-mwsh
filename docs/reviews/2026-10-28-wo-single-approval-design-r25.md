# Design review r25 — wo-single-approval

Reviewed commit: 4bb2f713 · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Lima temuan medium dan lima low terbuka pada `4bb2f713`. Perbaikan r24 sudah tercantum, tetapi urutan gate belum konsisten; keputusan pengguna dan penolakan r6 tetap dihormati.

Findings:

- id: F1
  severity: medium
  rule: H06
  path: docs/modules/purchase/wo-single-approval/api.md:100
  evidence: `wo_open_qty` ditambahkan dalam item. Namun schema item memakai `.strict()` (`packages/shared/src/purchase/po/po.schema.ts:285–322`). Klien existing mem-parse detail dan hasil simpan melalui schema tersebut (`apps/web/src/features/purchase/po/po.service.ts:117–127`). Field baru membuat parsing gagal, bertentangan dengan klaim kompatibilitas api.md:112–115. Parent response yang tidak strict tidak melonggarkan nested item.
  fix: Letakkan data pembanding pada field top-level yang kompatibel, misalnya pemetaan berdasarkan item slug. Tambahkan pemeriksaan kompatibilitas memakai schema klien lama.

- id: F2
  severity: medium
  rule: H01, E01
  path: docs/modules/purchase/wo-single-approval/flow.md:93
  evidence: Baris ini masih memerintahkan `assertCommitmentPreconditions` sebelum gate ketika flag on. Baris 70–80 menetapkan lock step → gate → commitment check. Helper existing masih melempar error supplier, RM, dan WO (`po.service.ts:1127–1155`). Instruksi lama memungkinkan implementasi kembali menghentikan pemeriksaan sebelum `PO_INCOMPLETE` terkumpul. Perbaikan r24 F1 belum konsisten.
  fix: Nyatakan urutan lock step → gate → commitment check untuk kedua nilai flag dan approve. Hapus instruksi pemanggilan assertion lama sebelum gate.

- id: F3
  severity: medium
  rule: H01, T02
  path: docs/modules/purchase/wo-single-approval/api.md:30
  evidence: AC26 mewajibkan financials dengan hanya `vat_exempt=true` mencapai service dan menghasilkan 422. Schema lokal yang dipindahkan menolak request tanpa `charges` atau `payment_terms` (`po.route.ts:71–75`), sehingga menghasilkan 400. Amend juga mempunyai predicate `touched` yang belum mengenal kedua flag (`packages/shared/src/purchase/po/amend/amend.schema.ts:48–50`). Service amend menolak perubahan flag saja melalui guard tanpa perubahan (`amend.service.ts:178–179`).
  fix: Tetapkan flag sebagai perubahan mandiri yang sah. Perluas predicate financials, predicate amend, dan deteksi perubahan service. Tambahkan AC untuk flag-only yang valid serta konflik tersimpan.

- id: F4
  severity: medium
  rule: S02, S14, H06
  path: docs/modules/purchase/wo-single-approval/README.md:96
  evidence: BR14 memperbolehkan amend kedua flag, tetapi desain belum menentukan rekaman sebelum/sesudahnya. `PurchaseOrderAmendAuditSchema` tidak mempunyai flag dan memakai `.strict()` (`po.schema.ts:351–371`). `auditChanged` serta pembentuk audit existing juga mengabaikannya (`amend.service.ts:255–288`). Amend flag bersama perubahan lain dapat tersimpan tanpa jejak perubahan pilihan tersebut.
  fix: Tentukan rekaman audit kedua flag dan bentuk wire yang kompatibel. Sertakan perubahan flag dalam deteksi audit serta activity summary. Tambahkan AC before/after.

- id: F5
  severity: medium
  rule: H01, FF06
  path: docs/modules/purchase/wo-single-approval/ui.md:49
  evidence: Error `items[i].manual_reason` harus dipetakan ke baris form. Detail memuat items tanpa `orderBy` (`po.service.ts:107–130`); form mempertahankan urutan tersebut (`po-editor-defaults.ts:36–55`). Submit mengunci items dengan `ORDER BY id` (`purchase-order.shared.ts:560–569`). Jika urutan detail B,A dan urutan lock A,B, error `items[0]` dapat menandai baris yang salah. Desain belum mengunci korelasinya.
  fix: Gunakan item slug sebagai jangkar error, atau tetapkan urutan identik untuk detail, gate, dan form. Tambahkan AC dua baris dengan urutan ID berbeda.

- id: F6
  severity: low
  rule: H01, T02
  path: docs/modules/purchase/wo-single-approval/api.md:16
  evidence: Inventaris response berubah melewatkan `GET /po/approvals`. Endpoint itu juga menghasilkan `ResponsePurchaseOrderSchema` melalui jalur mapping tersendiri (`po.service.ts:672–675,774–820`), lalu frontend mem-parse schema tersebut (`po.service.ts` frontend:110–114). Field PO baru dinyatakan selalu tersedia, tetapi endpoint ini tidak tercantum dalam API atau AC20.
  fix: Catat response inbox sebagai terdampak. Tambahkan pemeriksaan field baru dan parsing schema pada jalur tersebut.

- id: F7
  severity: low
  rule: T01
  path: docs/modules/purchase/wo-single-approval/README.md:133
  evidence: AC31 memberi kondisi awal DRAFT untuk alternatif “submitted with the flag off or approved”. Approve hanya menerima `PENDING_APPROVAL` (`approval.service.ts:180`). Alternatif approve pada kondisi awal tersebut menghasilkan konflik status, bukan ORDERED.
  fix: Pisahkan AC31: DRAFT untuk flag-off submit; PENDING_APPROVAL untuk approve.

- id: F8
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/README.md:71
  evidence: Scope membandingkan jumlah PO dengan “approved WO allocation”, sedangkan BR6 membandingkannya dengan open WO quantity. WO 100, alokasi 80, ordered 80 tidak berbeda dari alokasi, tetapi BR6 tetap mewajibkan alasan. Ringkasan scope masih dapat dibaca berbeda dari keputusan pengguna.
  fix: Gunakan istilah dan formula open WO quantity yang sama dengan BR6.

- id: F9
  severity: low
  rule: H01, E01
  path: docs/modules/purchase/wo-single-approval/api.md:36
  evidence: Kontrak error belum sepenuhnya cocok. Flow:79–80 menempatkan pemeriksaan FG dalam urutan bersama, tetapi tabel hanya mencantumkannya untuk submit. Error existing 422 `VALIDATION_ERROR` untuk WO belum approved (`po.service.ts:1155`) juga belum tercantum bagi submit/approve. Penomoran approve dapat melempar 409 `CONFLICT` (`purchase-order.shared.ts:596–599`), termasuk pada jalur publish baru. Ringkasan api.md:21–22 menyebut hanya satu pengecualian error lama, padahal baris 46 turut mengganti kode error kurs.
  fix: Selaraskan tabel dengan urutan flow dan seluruh helper yang dipanggil. Bedakan error existing dari perubahan planned. Sebutkan seluruh penggantian kode pada ringkasan.

- id: F10
  severity: low
  rule: S11, T08
  path: docs/modules/purchase/wo-single-approval/README.md:95
  evidence: BR13 mendefinisikan scope sebagai PO dan action. Namun data.md:12 menetapkan PO, action, dan actor; SOP T08 serta AC16 juga mewajibkan pemisahan actor. Ringkasan business rule belum mengikuti perbaikan r8.
  fix: Tambahkan actor secara eksplisit dalam definisi scope BR13.

Coverage: Kelima dokumen target dibaca penuh. Diperiksa: AGENTS.md, CLAUDE.md, product context, purchase approval hierarchy, legacy business-flow §§2/4/5/6, seluruh laporan r1–r24 dan disposisinya, katalog BE/FE, checklist review/security/auth, serta aturan UI relevan. Semua klaim Codebase findings dicocokkan dengan source yang dirujuk. Seluruh endpoint tabel API dicocokkan dengan AC20 dan tabel error. Istilah flag, permission, status, error, rollout, dan field baru dicari lintas lima dokumen.

- Idempotency: diperiksa scope actor, unique constraint, hash, respons tersimpan, replay, dan siklus key.
- Race conditions: diperiksa BR12, lock order, trigger, dan AC14–AC16; tanpa temuan tambahan.
- N+1: diperiksa bulk set-based dan pembacaan reservasi batch; tanpa temuan tambahan.
- A01 Access control / API1 / API5 / API7: permission, scope, dan keputusan SoD diperiksa; tanpa outbound URL baru.
- A02 Misconfiguration / API8: env flag dan rollout stop-start diperiksa; perbaikan r23 tertutup.
- A03 Supply chain: n/a, tanpa perubahan dependency.
- A04 Cryptography: n/a, tanpa perubahan kriptografi.
- A05 Injection: pola SQL dan escaping print diperiksa; tanpa temuan desain tambahan.
- A06 Insecure design / API6: F2–F5; risiko self-publish tetap keputusan pengguna.
- A07 Authentication / API2: n/a, autentikasi tidak berubah.
- A08 Data integrity: F4; transaksi dan history diperiksa.
- A09 Logging and alerting: F4; pengecualian log replay diperiksa; alerting tidak berubah.
- A10 Exceptional conditions: F2, F3, F5, F9.
- API3 Object properties: F1, F3–F5.
- API4 Resource consumption: batas 100 dan query batch diperiksa.
- API9 Inventory: F6; inventaris endpoint dan catatan Postman diperiksa.
- API10 Third-party APIs: n/a, tanpa integrasi eksternal baru.

Limitations: Implementasi rancangan dan topologi deployment belum diverifikasi. CodeGraph MCP serta RTK.md tidak tersedia; bukti diperiksa langsung melalui source. Tidak mengubah file atau menjalankan tes/gate. HEAD cocok dengan target; working tree bersih.


## Dispositions

All 10 checked against the code; all accepted.
- F1 (H06): the item, approval, and amend-audit schemas are `.strict()`; new fields move to the PO level (`item_extras` keyed by item slug); AC32 parses new responses with the schema of `main`.
- F2: one order (lock step → gate → commitment check) for flag-on submit, flag-off submit, and approve; the old pre-gate sentence removed.
- F3: financials refine, amend `touched`, and the amend no-change guard accept a flag-only change; AC33.
- F4 (S02, S14): BR17 writes flag before/after into the `AMENDED` change row and activity log; detail `amend_choice_changes`; AC34.
- F5: item errors keyed by item slug, not index; AC35.
- F6: `GET /po/approvals` listed and in AC20.
- F7: AC31 split by start status.
- F8: scope text uses the open WO quantity of BR6.
- F9: error table adds FG for approve, unapproved WO, number overflow; summary lists every changed code.
- F10: BR13 scope includes the actor.
Self-check: grep for `items[i]`, "its item adds", "approved WO allocation", "with one exception", "detail item payload" after the edit; AC7 and two `manual_reason` lines fixed by that grep.
