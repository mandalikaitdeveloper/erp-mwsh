# Review — integration purchase order — DESIGN round 2

Reviewed commit: `3c583455`
Reviewer: Codex CLI 0.164.0, model `gpt-6.1-sol`, effort `high`, `codex exec -s read-only` (user roster choice, 2026-11-05)
Author: Claude Code, `claude-opus-5-5`
Target: `docs/modules/integration/purchase-order/`; round 1 record and fix diff `78ecbc7c..3c583455`
Result: REVISE — 2 medium, 2 low. All accepted. Round 1 F2 and F3 closed; round 1 F1 partly fixed (this round's F1).

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] F2 dan F3 ronde 1 sudah diperbaiki; F1 baru diperbaiki sebagian. Masih ada dua celah runbook dan dua ketidakjelasan kecil. Desain state grup sebagai field khusus form sesuai FD01.

Findings:
- id: F1
  severity: medium
  rule: module-documentation §11
  path: docs/modules/integration/purchase-order/flow.md:57
  evidence: Hitungan memakai `kategori` tersimpan QC, sedangkan BR3 memakai kategori supplier terkini. Contoh: empat PO tersimpan sebagai LOCAL di QC. Supplier berubah menjadi IMPORT ketika client masih memiliki semua scope. Sebelum sinkronisasi berikutnya, admin mencabut IMPORT. Hitungan QC untuk IMPORT menghasilkan nol, tetapi empat detail mendapat 404 dan memicu `SYNC_GUARD`. QC memperbarui `kategori` hanya saat menyimpan payload (`iqc-mandalika/apps/qc-api/src/modules/erp/po/erp-po-sync.service.ts:148`).
  fix: Rekonsiliasi dahulu seluruh PO yang masih terbuka di QC terhadap kategori ERP terkini. Hitung seluruh calon 404 dalam run berikutnya. Tambahkan pemeriksaan keberhasilan sinkronisasi sebelum perubahan berikutnya.

- id: F2
  severity: medium
  rule: module-documentation §11
  path: docs/modules/integration/purchase-order/flow.md:76
  evidence: Langkah 7 menyuruh mengikuti langkah 1–4 untuk perubahan supplier. Client dengan scope PO LOCAL saja dan dua PO memenuhi langkah 2. Menghapus centang LOCAL membuat grup aktif kosong, sehingga BR11 menolak Simpan (`README.md:68`, `ui.md:34`). Pemulihannya juga tidak sesuai: mencentang kembali LOCAL tidak memulihkan akses setelah supplier berubah menjadi IMPORT.
  fix: Tulis prosedur khusus perubahan supplier. Pisahkan pemeriksaan dampak, perubahan `source`, pemeriksaan hasil, dan pemulihan. Pemulihan dapat mengembalikan `source` sebelumnya atau memberikan scope kategori tujuan sesuai keputusan admin.

- id: F3
  severity: low
  rule: "-"
  path: docs/modules/integration/purchase-order/flow.md:43
  evidence: Tabel menyatakan client yang memiliki hanya satu dari Import dan Local kehilangan PO. Untuk perubahan LOCAL → IMPORT, client IMPORT justru memperoleh akses. BR3 dan BR5 menghasilkan detail 200 untuk client tersebut.
  fix: Bedakan client yang memegang kategori asal, kategori tujuan, keduanya, dan tidak keduanya.

- id: F4
  severity: low
  rule: FF02, module-documentation §11
  path: docs/modules/integration/purchase-order/README.md:82
  evidence: AC8 menjanjikan penyimpanan setelah grup dihapus centangnya, tanpa mensyaratkan scope lain. Client yang hanya memiliki dua scope PO menghasilkan `scopes: []`. Validator menolaknya melalui `.min(1)` (`packages/shared/src/integration/client/client.schema.ts:22`), sesuai `ui.md:37`.
  fix: Tambahkan scope non-PO sebagai prasyarat keberhasilan AC8. Tambahkan kasus client tanpa scope lain: penyimpanan ditolak dan data tersimpan tetap sama.

Coverage: Kelima file target dibaca lengkap. Catatan ronde 1 dan seluruh fix diff diperiksa. Kontrak consumer v1 serta README dan flow QC diperiksa terhadap keputusan pengguna. Pemeriksaan mencakup Codebase findings, BR1–BR12, AC1–AC8, AB1–AB6, SOP decisions, runbook, Forms, dan seluruh wireframe. Rujukan kode diperiksa untuk auth/scope, cursor, coverage, kategori supplier, approval, Prisma, validator client, form/converter, dialog, labels, parser, dan panel OpenAPI. Katalog backend/frontend, checklist keamanan/auth, discovery §5, module-documentation, aturan wireframe, dan docs/DESIGN.md diterapkan.

Limitations: Review DESIGN untuk commit `3c583455` berdasarkan berkas yang diberikan. Tidak ada file diubah atau command penulisan dijalankan. Test, gate, browser, dan pemeriksaan data produksi tidak dijalankan.
## Dispositions

| Finding | Disposition | Evidence | Change |
|---|---|---|---|
| F1 (medium) | Accepted | QC updates `kategori` only on upsert of a PO seen on a list page (`iqc-mandalika` `apps/qc-api/src/modules/erp/po/erp-po-sync.service.ts:148`). A stored category can be stale. | `flow.md` "Remove one or two PO categories": step 1 runs a passing QC sync first, step 2 counts in the fresh QC copy, step 5 checks the next run and reverts on `SYNC_GUARD`. README findings cite `:148`. |
| F2 (medium) | Accepted | Runbook step 7 pointed a supplier change at the category steps; unticking the only category is refused by BR11, and ticking it again does not restore access after the move. | `flow.md` has its own "Change a supplier `source`" runbook (steps 8–11): impact check per client, count after a passing sync, change, check, and recovery by reverting the `source` or ticking the target category. |
| F3 (low) | Accepted | A client that holds only the target category gains the POs. | `flow.md` supplier table lists four cases: A and B, A not B, B not A, neither. |
| F4 (low) | Accepted | `client.schema.ts:22` `.min(1)` refuses `scopes: []`. | README AC8 adds the catalog scope as a precondition; new AC9 covers a client with only PO scopes (refused, nothing sent, scopes kept). `flow.md` step 7 states the same rule. |
