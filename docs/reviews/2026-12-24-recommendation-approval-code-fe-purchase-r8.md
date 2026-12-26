# CODE review r8 — Recommendation approval, track fe-purchase

- Reviewed commit: ebfcdfd0b2 (delta 830f38be26..ebfcdfd0b2, apps only)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_b7cabefe563f
- Verdict: APPROVED (0 high, 0 medium, 3 low)
- Round: 8
- Review checkout: detached scratch checkout at ebfcdfd0b2; `git status --short` empty before and after

## Slice R8

Verdict: APPROVED
Summary: [Certain] Setelah 404 domain, loader detail dan edit menolak slug yang sudah ditandai terhapus sebelum membaca cache. Dialog tetap menampilkan hasil sampai ditutup. Tiga temuan severity low terbuka.

Findings:
- id: R8-F1
  severity: low
  rule: FA06
  path: apps/web/src/features/purchase/po/po.queries.ts:35
  evidence: `goneDetails` menyimpan status penghapusan di luar TanStack Query selama `QueryClient` hidup. Tombol “Coba lagi” mereset kueri dan memuat ulang rute, tetapi penanda di `WeakMap` tetap memicu 404 lokal tanpa GET.
  fix: Simpan penanda di TanStack Query. Buang penanda bersama detail lama saat dialog dilepas.
- id: R8-F2
  severity: low
  rule: FD05
  path: apps/web/src/app/(application)/purchase/po/$slug/index.tsx:18
  evidence: Loader yang diubah masih memanggil `ensureQueryData`. FD05 mewajibkan `query` pada baris loader yang disentuh.
  fix: Gunakan `query({ ...poQueries.detail(slug), staleTime: "static" })` setelah pemeriksaan slug.
- id: R8-F3
  severity: low
  rule: "-"
  path: apps/web/src/test/purchase/po/use.po-delete-draft.test.tsx:158
  evidence: Tes berlabel “a browser back” memanggil `route.options.loader` langsung. Assertion membuktikan 404 dari loader, sementara navigasi kembali dengan riwayat yang sudah terisi belum tercakup.
  fix: Tambahkan satu tes dengan memory history yang kembali dari detail ke edit dan memastikan formulir draf lama tidak tampil.

Round 1 status: R7-F1: fixed. `use.po-delete-draft.ts:55` menandai slug saat menerima bukti penghapusan. `$slug/edit.tsx:19` dan `$slug/index.tsx:17` memeriksa penanda sebelum membaca detail. Detail lama dibuang saat hook dilepas.

Coverage: Enam file dalam delta `ebfcdfd0b2`, jalur bukti penghapusan, pemanggil hook bersama, dan reset cache sesi. Definisi `useCommandOutcome` tidak berubah dalam delta. Hook hapus dipanggil oleh dialog di `po-delete-draft-dialog.tsx:54`. Reset pada `auth.cross-tab.ts:44` mencakup daftar Kandidat, supplier, dan approver melalui root query yang sama.

Cek ronde 3: P1-R3-F1 dan P2-R3-F2 **fixed** melalui pengikatan slug dan versi pada konfirmasi (`po-delete-draft-dialog.tsx:105`). P1-R3-F2 dan P2-R3-F5 **fixed** melalui guard saat kirim dan penolakan baca yang bertahan sampai pembacaan sukses (`use.candidates.ts:73`, `use.candidates.ts:138`). P1-R3-F3 dan P2-R3-F3 **fixed** melalui pembacaan langsung dan dialog per slug (`use.po-delete-draft.ts:88`, `po-detail-actions.tsx:185`). P2-R3-F1 **fixed** melalui pembedaan 404 rute dan domain (`po-command-outcome.ts:63`). P2-R3-F7 **fixed** melalui derivasi skema dan batas alasan (`delete-draft-form.schema.ts:9`). P1-R3-F4, P1-R3-F5, P1-R3-F6, P2-R3-F4, dan P2-R3-F6 **fixed** sesuai disposisi ronde 3 yang membatasi pemulihan pada masa hidup dialog.

Limitations: Review statis. Tes, gate, dan browser tidak dijalankan. `auth.cross-tab.ts` tidak tercantum dalam delta, sehingga reset diperiksa dari sumber lokal. Saya menjalankan `bun run team:whoami`, yang memanggil Git secara tidak langsung. Fetch `origin/staging` gagal. SHA checkout tidak diverifikasi secara independen.

## Dispositions (orchestrator, ARC)

APPROVED. Per the user decision of 2026-12-25 ("Lewati ronde low-only"), the lows are fixed without another per-track round; the whole-branch CODE review (O7) covers the head.

- R8-F1 to R8-F3 (low): accepted as their fix lines say ("Coba lagi" clears the gone mark of its slug before the reload; the touched loaders use `query` per FD05; the browser-back test navigates through a router history).
