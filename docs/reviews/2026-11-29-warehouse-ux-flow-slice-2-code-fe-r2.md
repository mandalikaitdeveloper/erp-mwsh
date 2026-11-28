# CODE review r2 — warehouse ux-flow slice 2, track fe (fe-4 delta, fe-3b retry)

- Reviewer: codex:gpt-6-luna, effort medium, cli row `codex exec -s read-only`; exit 0 for both; both review worktrees
  `git status --short` empty after
- fe-4 r2: reviewed commit 08f2c0e87, delta `git diff a8a6fb37d..08f2c0e87`, review worktree `warehouse-ux-flow-s2-review2`
- fe-3b r1b: reviewed commit a8a6fb37d (same files as r1, which did not read them), review worktree `warehouse-ux-flow-s2-review`
- Previous: `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-fe-r1.md`

## fe-4 r2 — reply (verbatim)

Verdict: APPROVED
Summary: [Certain] F1 telah diperbaiki: pathname menjadi bagian query key, tanpa `useEffect`, dan `keepPreviousData` mempertahankan badge selama query baru dimuat. Penolakan F2 didukung tes service yang memeriksa pemanggilan persis; F3 berada di luar delta dan berseverity rendah.

Findings:
- none

Coverage: Memeriksa SHA, seluruh delta, berkas query dan hook, tes query dan hook, tes service sebagai bukti F2, serta aturan FT05 dan FQ. Memverifikasi key dan invalidasi melalui prefix `["warehouse.my-tasks"]`, placeholder data, request tanpa parameter, serta pengujian perilaku terkait.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku runtime di browser.
## fe-3b r1b — reply (verbatim)

Verdict: REVISE  
Summary: [Certain] Ada dua temuan: kegagalan query detail opname aktif tidak ditampilkan, dan halaman riwayat memakai state lokal untuk paging. Keduanya perlu diperbaiki sebelum disetujui.

Findings:
- id: F1
  severity: medium
  rule: FU04
  path: apps/web/src/features/warehouse/stock-opname/components/warehouse-opname-section.tsx:43
  evidence: `activeDetail` memuat detail opname aktif, tetapi tampilan hanya menangani `active.isError` dan `history.isError`. Jika daftar aktif berhasil lalu query detail gagal, kartu “Menunggu” hilang tanpa pesan atau tombol coba lagi.
  fix: Tangani `activeDetail.isError` dengan pesan dan aksi retry; tambahkan uji untuk skenario daftar berhasil tetapi detail gagal.

- id: F2
  severity: medium
  rule: FD04, DS-G01
  path: apps/web/src/features/warehouse/stock-opname/components/warehouse-opname-section.tsx:39
  evidence: `const [page, setPage] = useState(1)` menyimpan halaman riwayat di state lokal, lalu mengirimnya ke query. Saat pengguna membuka ulang URL atau memakai tombol Back, halaman riwayat tidak dipulihkan dari URL.
  fix: Simpan parameter halaman riwayat pada search URL, lalu gunakan nilai itu untuk query dan navigasi halaman.

Coverage: SHA cocok (`a8a6fb37d`). Saya membaca AGENTS.md, katalog aturan frontend, checklist frontend-code-review, frontend-security-review, frontend-auth, docs/DESIGN.md, README.md dan ui.md modul, rencana, bukti keamanan, seluruh berkas sumber yang disebutkan, serta tiga berkas tes yang disebutkan. Saya memeriksa izin UI, kontrak `@erp/shared`, alur mutasi dan idempotensi, query, teks UI, serta skenario N+1.

Limitations: Saya tidak menjalankan tes, browser, atau gate sesuai instruksi. Saya tidak memeriksa implementasi route backend secara langsung; pemeriksaan sisi backend mengacu pada bukti keamanan yang diberikan.
## Dispositions

- fe-4: APPROVED; the slice closes.
- fe-3b F1 (medium, FU04): **accepted** → fix dispatch (error branch and retry for the active opname detail).
- fe-3b F2 (medium, FD04): **accepted** → fix dispatch (`opname_page` in the Detail Gudang URL). The T18 report had named this
  deviation; the rule wins. The tab Transfer Stok keeps its older local paging (outside this slice).
