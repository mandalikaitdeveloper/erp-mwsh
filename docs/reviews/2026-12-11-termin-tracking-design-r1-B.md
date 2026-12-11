# DESIGN review r1 — slice B — termin-tracking S1

- Reviewed SHA: 270e80046
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Author: claude-opus-5-5
- Spec: /tmp/purchase-termin-tracking/spec-design-B-r1.txt

## Reply

```text
Verdict: REVISE
Summary: Desain S1 belum konsisten dengan kontrak dan implementasi saat ini. Ada kekurangan pada sumber field response dan masih ada kontrak/caller lama yang dinyatakan dihapus.

Findings:
- id: F1
  severity: high
  rule: H06
  path: docs/modules/purchase/termin-tracking/api.md:20-35; packages/shared/src/purchase/po/po.schema.ts:390-395, 580-595; apps/web/src/features/purchase/po/use.po.ts:580-586
  evidence: Desain menjanjikan skema request baru, payment_summary, payments, planned_amount, paid_amount, serta menghapus skema pay/unpay. Shared schema saat ini hanya mengembalikan term amount/status/paid_at/documents dan payment_terms; hook masih mengimpor kedua DTO lama dan memanggil endpoint pay/unpay lama. Dokumen menyebutnya sebagai kontrak “after the lock” tetapi desain api belum merinci file data source lengkap.
  fix: Pastikan status desain tidak mengklaim perubahan selesai; catat eksplisit kontrak yang perlu ditambah pada shared/detail dan seluruh caller web lama yang harus diganti sebelum menyatakan skema lama dihapus.
- id: F2
  severity: high
  rule: Consumer rule / Elements provenance
  path: docs/modules/purchase/termin-tracking/ui.md:47-55, 77-85; docs/modules/purchase/termin-tracking/api.md:14-31
  evidence: Elemen memakai , , , dan , tetapi API hanya mendefinisikan  sebagian dan tidak menjelaskan field payment_summary/term dalam schema response secara lengkap. Di schema aktual,  dan  ledger memang tidak muncul pada PO response; riwayat tidak punya endpoint read khusus.
  fix: Lengkapi API/data contract dengan tipe dan sumber setiap field, termasuk user display identifier, dan pastikan endpoint detail menyediakannya.
- id: F3
  severity: medium
  rule: DS-W01 / UX writing
  path: docs/modules/purchase/termin-tracking/ui.md:88-90; .agents/skills/frontend-design/references/ux-writing.md:32-54
  evidence: Label retry “Kirim Ulang” sesuai DS-M07, tetapi pesan uncertain outcome hanya menyebut status belum pasti tanpa menyatakan jawaban server hilang dan risiko duplikasi/hasil tersimpan; standar pesan DS-M07 meminta instruksi mengirim ulang dengan key/payload sama dan penegasan tidak tersimpan dua kali.
  fix: Tulis pesan uncertain outcome lengkap sesuai pola DS-M07 dan tambahkan perilaku saat dialog ditutup ketika status belum dipastikan.
- id: F4
  severity: medium
  rule: -
  path: docs/modules/purchase/termin-tracking/ui.md:49, 54, 80, 85
  evidence: Tombol pembayaran memakai , tetapi source permission hanya mendefinisikan , ,  (permissions.ts:149-170), sementara endpoint existing membatasi  ke tiga key tersebut (payment-term.route.ts:8-11). Matriks juga belum menjelaskan pasangan read + category pay pada user, meski endpoint mengandalkan any pay dan kategori service.
  fix: Tuliskan pemetaan key konkret per kategori dan kondisi gabungan permission read/pay yang sama dengan route/service.
- id: F5
  severity: low
  rule: -
  path: docs/modules/purchase/termin-tracking/README.md:220; docs/modules/purchase/termin-tracking/ui.md:67-72
  evidence: Contoh AC7 menggunakan total termin 3.000 dengan 600 sudah dibayar, sehingga remaining 2.400; Bayar Lunas mengisi 2.400. UI wireframe memperlihatkan nominal 2.000 dan alokasi 1.400 + 600, yang meninggalkan sisa Rp400 meskipun tombol aksi final bernama Catat Pembayaran dan tidak menjelaskan nominal itu hanya preview parsial. Alokasi masuk akal secara aritmetika hanya jika basis awal Rp600 term pertama telah dibayar; namun row contoh summary menampilkan dibayar 600 dan term 1 lunas, sementara planned Rp1.000.
  fix: Jelaskan bahwa angka dialog adalah contoh pembayaran parsial dan preview menunjukkan saldo term setelah pembayaran, atau selaraskan nominal dengan Bayar Lunas.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md vocabulary, docs/modules/purchase/termin-tracking/{README.md,ui.md,api.md,flow.md}, docs/DESIGN.md DS-B/DS-M/DS-W/DS-F04, frontend-design ux-writing.md, backend-dev-flow rules, payment-term.route.ts, payment-term.controller.ts, po.route.ts, po.schema.ts requested ranges and detail response, rbac/permissions.ts, po-payment-terms-card.tsx, po-payment-term-row.tsx, pay-term-dialog.tsx, unpay-term-dialog.tsx, amend-payment-terms.tsx, use.po.ts.
Limitations: Tidak menjalankan tes/gate sesuai instruksi. Saya tidak memverifikasi service implementation atau data.md karena keduanya di luar daftar sumber yang diwajibkan.```

## Dispositions

- F1 (high) — accepted. `api.md` now lists every caller of the old `pay` and `unpay` contract that S1
  replaces or deletes (shared schema and tests, the three web components, `use.po.ts`, `po.service.ts`,
  the web tests, the API route tests, Postman), and states that the frozen compat schemas under
  `packages/shared/src/purchase/po/compat-*` stay unchanged.
- F2 (high) — accepted. `api.md` gains a response field table with the source of each field
  (table.column or computation). `created_by` and `cancelled_by` show the actor email, as every PO actor
  field does (README Codebase findings of `docs/modules/purchase/README.md`).
- F3 (medium) — accepted. `ui.md` states the DS-M07 message in full and the close-while-uncertain
  question.
- F4 (medium) — accepted. `ui.md` names the three concrete keys per category and the read + pay pair;
  `api.md` names the route gate and the service check.
- F5 (low) — accepted (cheap). The wireframe caption says the dialog example is a partial payment of
  2.000 out of the 2.400 remaining.
