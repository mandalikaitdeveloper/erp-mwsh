# DESIGN+PLAN review r2 — warehouse access scope revision 2026-11-21

- Reviewed commit: `a0b19c161` (delta `ebf7f75e1..a0b19c161`)
- Reviewer: Codex CLI 0.169.0, `gpt-6-luna`, effort `high`, `codex exec -s read-only`, new session
- Author: Claude Code (`claude:opus-5-5`)

## Reply

Verdict: REVISE  
Summary: [Certain] Temuan F1 r1 sudah diperbaiki. Namun verifikasi AC24 belum memastikan editor menampilkan cakupan “Semua gudang” dan kunci tambahan setelah memilih izin PO.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-20-warehouse-access-scope.md:193
  evidence: AC24 mensyaratkan hasil yang terlihat di editor: cakupan berubah menjadi “Semua gudang” dan `warehouse:read` tercantum sebagai kunci tambahan (`README.md:224`). Verifikasi T36 menyebut AC24 dalam pemetaan, tetapi uraian tes UI hanya menyebut AC26 dan AC34–AC36. Tes logika T28 memeriksa resolver, bukan tampilan editor; T41 juga tidak mencantumkan rerun AC24.
  fix: Tambahkan verifikasi UI T36 untuk memilih `purchase:po:local:write` saat cakupan “Tidak ada akses”, lalu memastikan cakupan “Semua gudang” dan kunci `warehouse:read` terlihat. Petakan verifikasi tersebut secara eksplisit ke AC24.

Coverage: Delta r2 pada README AC24 dan plan T28, T36, N11, Execution Context; r1 dan disposisi F1; dokumen modul warehouse access-scope; kode route, middleware, layanan Warehouse dan Role, shared RBAC, editor serta layar Warehouse; katalog aturan backend/frontend, `DESIGN.md`, testing policy, konfigurasi Vitest, SOP decisions, serta revisi T25–T44 dan dua baris ledger terakhir.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Indeks CodeGraph tidak tersedia di checkout; verifikasi tampilan langsung tidak dilakukan.
## Dispositions (author)

- F1: accepted. T36 now names the AC24 UI case in `permissions-dialog.test.tsx`: Cakupan "Tidak ada akses", select `purchase:po:local:write`, the editor shows "Semua gudang" and lists `warehouse:read` as an added key. AC24 stays a logic and UI test, not a QA black box case. Lesson: no lesson (same root as r1 F1).
