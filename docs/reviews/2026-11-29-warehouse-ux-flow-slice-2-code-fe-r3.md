# CODE review r3 — warehouse ux-flow slice 2, track fe, slice fe-3b (delta)

- Reviewed commit: cd7b222b0 (delta `git diff 08f2c0e87..cd7b222b0`)
- Reviewer: codex:gpt-6-luna, effort medium, cli row `codex exec -s read-only`; exit 0; review worktree clean after
- Round: fe-3b r2 (delta); previous `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-fe-r2.md`

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] F1 sudah diperbaiki dengan pesan error dan retry untuk detail opname aktif. F2 menyimpan halaman di URL, tetapi perpindahan halaman mengganti entri riwayat sehingga tombol Back tidak memulihkan halaman sebelumnya; tes belum menangkap perilaku navigasi URL itu.

Findings:
- id: F2
  severity: medium
  rule: FD04
  path: apps/web/src/app/(application)/warehouse/$slug/index.tsx:69
  evidence: `onOpnamePageChange` memanggil `go(..., replace: true)`. Setelah pengguna berpindah dari halaman riwayat 1 ke 2, tombol Back tidak kembali ke halaman 1. Tes hanya memeriksa callback halaman berikutnya, bukan perubahan URL atau perilaku Back.
  fix: Jangan mengganti entri riwayat saat pengguna berpindah halaman. Tambahkan tes yang membuktikan `opname_page` berubah di URL dan parameter pencarian stok tetap dipertahankan.

Coverage: [Certain] Memeriksa SHA, seluruh delta, disposisi F1/F2 ronde sebelumnya, serta aturan FD04, FU04, dan FF04. Tes menutup fallback halaman, penerusan halaman ke query, retry error detail, dan prop callback pager.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku runtime di browser.
## Dispositions

- F1 of r1b: fixed (the reviewer confirms).
- F2 (medium, FD04): **accepted**. The spec had allowed `replace: true`; FD04 and the Stok section of the same route push. Fix dispatch: push, plus a route test with Back.
