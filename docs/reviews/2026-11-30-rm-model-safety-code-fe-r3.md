# CODE review fe r3 — rm-model-safety

- Reviewed commit: `fb47b176f` (track `bugfix/rm-model-safety-line-fe`); delta `506e62c91..fb47b176f`
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 `worker-start` (dispatch `ctx_a8d47f7950d9`), model `gpt-6.2-sol`, effort `high`
- Review worktree: `mackerel-review`, detached at `fb47b176f`; `git status --short` empty before and after
- Verdict: REVISE (1 medium, 1 low)

Summary (verbatim): [Certain] T6 memperbaiki contoh AC6, tetapi kalimat untuk bulan berikutnya masih keliru bagi FG Model yang dibaca sebagai anggota anchor. Tes FFO kini membuka T2 lewat ForecastRmList, tetapi stub ResizeObserver tertinggal setelah tes.

## Dispositions

| ID | Sev | Finding (short) | Disposition and fix |
|---|---|---|---|
| C2 | medium | "Pada bulan lain, FG Model memakai Safety Stock FC" also names a Model FG read as an anchor member, which uses the group % (`rm-planning.source.shared.ts:128-136`, `:204-209`) | Accepted. ui.md T6: "FG Model biasa"; follow-up `ctx_3ebd987d6bee` changes the text and its test |
| C7 | low | The `ResizeObserver` stub in `rm/components/index.test.tsx:239` stays for later tests | Accepted (cheap, same follow-up): restore it in a cleanup that also runs on a failure |

Fixed from round 2 (reviewer): C1, C3, C4, C5, C6 fixed; C2 partly fixed (closed by this batch).
