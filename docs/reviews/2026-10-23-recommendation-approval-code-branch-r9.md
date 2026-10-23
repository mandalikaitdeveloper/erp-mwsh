# CODE review r9 — race helper and service call assertions (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `48fef499` (round 8: `0cc0ebbe`). Round 9 runs past the cap of 3 by user decision. Diff: `/tmp/recommendation-approval/review-48fef499-fix.diff`.

Verdict: APPROVED
Summary: [Certain] F3 dan F4 closed secara statis pada fix `48fef499`. Tidak ditemukan masalah baru dalam scope review.

Findings:
- Tidak ada.

Coverage:
- Membaca rekaman ronde 8, seluruh fix diff, kedua test terkait, cleanup hooks, dan `toParams`.
- **F3 closed:** `buckets.routes.test.ts:625–642` meneruskan kegagalan `inside` ke `lockTaken`, menangani rejection holder, lalu menjalankan release dalam `finally`.
- Timeout `waitUntil` tetap mencapai test setelah holder dan request selesai. Handler rejection request terpasang sejak baris 637.
- Jalur sukses menunggu commit holder sebelum mengembalikan hasil request (`:640–645`).
- `return started` hanya tercapai setelah assignment berhasil. Jika call belum dimulai, exception diteruskan setelah `finally`; tidak mengembalikan `undefined`.
- Cleanup bulan 9 berjalan dalam `finally` (`:666–681`), setelah helper menunggu settlement. Hook `:486–488` membersihkan history/correction; `clean()` membersihkan WO/RM.
- **F4 closed:** `rm.service.test.ts:222–235` mereset mock lalu memeriksa tepat lima panggilan berurutan, termasuk empat nilai filter dan reset.
- Parameter lengkap sesuai `rm.service.ts:45–68`; reset menghasilkan `work_order_review: undefined`.

Limitations: Tidak menjalankan git, tes, gate, atau menulis file. Bukti 32 candidate routes pass, mutation check ronde 8, dan 20 service tests pass berasal dari author. Binding commit mengikuti diff yang diberikan.