# CODE review r7 — Recommendation approval, track fe-purchase

- Reviewed commit: 830f38be26 (delta 0ad76d48e9..830f38be26, apps only)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_b7cabefe563f
- Verdict: REVISE (1 medium; no high)
- Round: 7
- Review checkout: detached scratch checkout at 830f38be26; `git status --short` empty before and after

## Slice R7

Verdict: REVISE
Summary: [Certain] Penolakan akses sebelum pengiriman pertama kini membuka kembali formulir, dan dialog tidak lagi mengulang invalidasi. Cache detail draf masih dapat dibaca setelah 404 domain memastikan draf sudah hilang.

Findings:
- id: R7-F1
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:56
  evidence: Saat 404 domain tiba dan dialog masih terpasang, hook menyimpan slug tetapi menunda penghapusan cache sampai unmount. Tes `use.po-delete-draft.test.tsx:112–119` mengunci perilaku ini. Jika pengguna kembali ke rute edit draf yang sama lewat riwayat browser, loader `$slug/edit.tsx:15–16` masih dapat membaca detail lama sebelum cleanup berjalan.
  fix: Hapus detail untuk slug yang dikonfirmasi saat mutation menerima 404 domain. Pertahankan tampilan hasil dengan data yang sudah dipegang dialog selama dialog terbuka.

Round 1 status:
- R6-F1: fixed — `use.candidates.ts:143–150` membedakan penolakan pengiriman pertama dari penolakan pengiriman ulang. Penolakan pertama menampilkan alasan akses dan melepas percobaan setelah pesan ditampilkan.
- R6-F2: partly fixed — `use.po-delete-draft.ts:48–56` menutup celah saat unmount, tetapi detail masih tertinggal selama dialog terpasang.
- R6-F3: fixed — `use.po-delete-draft.ts:53–56,68–71` menjadi satu-satunya jalur invalidasi untuk 404 domain saat pengiriman ulang.

Coverage: Ketujuh file dalam delta `830f38be26`, termasuk penolakan akses, pengiriman ulang, pembersihan cache, dan pemanggil hook bersama. Definisi hook bersama tetap sama dalam delta.

Limitations: Review statis tanpa Git, tes, atau gate. Reset cache Kandidat di `auth.cross-tab.ts` terlihat di checkout. File tersebut tidak tercantum dalam delta ronde 7.

## Dispositions (orchestrator, ARC)

- R7-F1 (medium): accepted. On a proving domain 404, evict the detail cache of the confirmed slug at once (not at unmount); the dialog shows its "Draft sudah dihapus" state from its own attempt state, not from the cache. Change the test that pins the deferred eviction; add the browser-back case to the edit route loader test.
