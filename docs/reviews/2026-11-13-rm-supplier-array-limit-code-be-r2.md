# rm-supplier-array-limit — CODE review, track be, r2

Reviewed commit: f253ccb7 (`git diff 16d28b4b..f253ccb7 -- packages apps/api`; scope-limited verification of the r1 fix)
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, new session (user choice, 2026-11-13)
Builder: Claude Code (claude-fable-5-2)

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] F1/H01 tertutup: schema update turunan tidak lagi diekspor; route membentuk schema update secara inline. Batas 50 baris pada request dan batas layanan `max(5, stored links)` tetap berlaku, dan validasi field update tetap berasal dari `RequestRMSchema.partial()`.

Findings:
- None.

Coverage: Membaca review putaran 1, diff, schema bersama dan blok tes terakhirnya, route, controller, blok tes route terakhir, aturan H01, lesson L152, service update, serta README dan api.md modul. Memeriksa penutupan F1, BR4/BR5, validasi field update, dan perubahan skema inline pada route.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Hasil verifikasi yang dilaporkan author tidak dijalankan ulang.

## Dispositions

No finding. The CODE review of the `be` track is closed at round 2 (review cap 2).

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| be (packages/shared, apps/api) | 2 | f253ccb7 | none in `packages/` or `apps/api/`; later commits change `apps/web` (T5) and docs |

Note (2026-11-13, merge of `main`): "lesson L152" in the reviewer reply is this branch's lesson `docs/lessons/L155-update-bound-needs-base-pair.md`. It was renumbered at each merge of `main`, which gained its own L152 to L154 (L118).
