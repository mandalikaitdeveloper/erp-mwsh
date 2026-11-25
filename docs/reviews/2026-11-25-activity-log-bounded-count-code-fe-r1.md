# CODE review fe r1 — activity log bounded list count (#441)

- Reviewed commit: `f15c0edcf` (diff `9082afb6d..f15c0edcf`, track fe)
- Reviewer: Codex CLI under Orca (dispatch `ctx_e8cc0ba7cb73`), model `gpt-6-luna`, effort `medium`
- Builder: Claude Code (`sonnet`). Review worktree `git status` clean before and after.

## Reply (as received)

Verdict: REVISE
Summary: [Certain] `total_capped: false` tidak menjadi otoritatif pada pagination; fallback lama masih menampilkan pesan window untuk total tepat 10.000 pada `take=30`. Kasus AC21, AC22, AC24, dan AC25 lainnya sesuai dengan hasil implementasi yang ditargetkan, tetapi kasus batas tersebut perlu diperbaiki sebelum persetujuan.

Findings:
- id: F1
  severity: medium
  rule: BR10, FD09
  path: apps/web/src/components/ui/table/data-table-pagination.tsx:36
  evidence: `capped = totalCapped || isListWindowCapped(total, take)` membuat `totalCapped: false` tetap memakai fallback. Untuk respons tepat 10.000 (`total_capped: false`) dengan `take=30`, `isListWindowCapped(10000, 30)` bernilai true, sehingga pesan “Hanya 10.000 data pertama...” tampil walau total respons tidak dicap. Modul menyatakan `total_capped` menentukan status untuk setiap `take`; tes exact-total hanya memakai `take=20` dan total 25.
  fix: Gunakan fallback hanya saat prop tidak diberikan, misalnya `totalCapped ?? isListWindowCapped(total, take)`, sehingga `false` dari Activity Log meniadakan heuristik lama. Tambahkan kasus exact 10.000, `take=30`, `total_capped: false` yang memastikan tidak ada pesan window.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, docs/DESIGN.md; docs/modules/activity-log/README.md dan ui.md; plan T10–T12, N3, AC21/22/24/25; seluruh berkas diff frontend termasuk DataTablePagination, DataTable, ActivityLogPage, kedua tes, dan security evidence. AC21: capped/take 20 menghasilkan 10.000+, info, halaman 500; AC24: take 30 menghasilkan halaman 333; AC25: take 500 menghasilkan halaman 20; AC22: exact 25/take 20 tanpa info. Nilai `total_capped` dibaca melalui schema bersama; tidak ada mirror kontrak lokal. Pemeriksaan caller DataTable: semua caller lain menghilangkan prop baru sehingga jalur fallback sebelumnya tetap berjalan. Integrity: idempotency n/a (tidak ada mutasi); race n/a (tidak ada write atau state bersama); N+1 tidak ditemukan (perubahan hanya display pagination, tanpa API call per row). OWASP: Idempotency n/a, tidak ada mutation; Race n/a, tidak ada write; N+1 tidak ditemukan pada diff UI. A01/API1/API5/API7 tidak ditemukan perubahan otorisasi, data objek, rute, atau URL user; tenant n/a (S09). A02/API8 n/a, tidak ada perubahan konfigurasi transport/headers. A03 n/a, tidak ada dependency. A04/API2 n/a, tidak ada kredensial atau autentikasi yang berubah. A05 n/a, tidak ada query, HTML, atau output user-controlled. A06/API6 n/a, tidak ada business flow baru. A07 n/a, tidak ada login/refresh. A08 n/a, tidak ada mutation, record, atau job. A09 n/a, tidak ada logging/alerting. A10 n/a, tidak ada error handling atau stack rendering yang berubah. API3 n/a, tidak ada body/field otoritatif baru; total hanya display. API4: pengendalian resource baru tidak ditemukan; UI hanya mengonsumsi `total_capped` dan paginasi existing. API9 n/a, tidak ada rute/API inventory. API10 n/a, tidak ada third-party API.

Limitations: Sesuai instruksi, saya tidak menjalankan tes atau gate. Hasil tes dan gate dalam laporan builder hanya dibaca, bukan dijalankan ulang. Saya memeriksa frontend dan dokumen target, bukan implementasi backend untuk BR7–BR9 atau seluruh perubahan lintas branch.

## Dispositions

- F1 (medium): **accepted**. Checked: `apps/web/src/components/ui/table/data-table-pagination.tsx:36` ORs the flag
  with `isListWindowCapped`; `isListWindowCapped(10000, 30)` is true (`maxListPage(30) = 333`), so an exact
  total of 10,000 with `total_capped: false` shows the info text. README BR10 says `total_capped` decides it for
  every `take`. Fix (fe fix dispatch): use the fallback only when the prop is absent
  (`totalCapped ?? isListWindowCapped(total, take)`), and add the case exact 10,000, `take=30`, `total_capped: false`
  → raw total "10.000" and no info text. The same dispatch adds `maxLength={100}` to both filter inputs (CODE be r1 F1, N4).
