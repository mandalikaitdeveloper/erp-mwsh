# DESIGN review r3 — QC batch per box line and internal batch number

- Reviewed commit: `cb2400900` (delta `d63e84c90..cb2400900`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-5)
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-design-r2.md`

## Reply

Verdict: APPROVED
Summary: [Certain] The delta resolves F1, F3, F6 and F11 and specifies the correct race outcomes for F9. One low finding remains about the current receive dialog.

Findings:
- id: F9
  severity: low
  rule: BR59, D12
  path: docs/modules/qc/final-decision/README.md:500
  evidence: AB28 says the dialog refreshes before a new send “as today”. In incoming-receive-dialog.tsx:209-214, a confirmed 409 only releases the attempt and displays the error. Only the uncertain notice calls reload at lines 271-278. An immediate new submission still uses incoming.po.version at line 241 and can repeat STALE_VERSION.
  fix: Remove “as today”. Treat the detail refresh as planned UI work. Add an FE test that waits for fresh detail and sends its PO version after STALE_VERSION.

Coverage: Checked d63e84c90..cb2400900 across README.md, api.md, data.md, flow.md and ui.md against both review records. Checked exact suffix arithmetic and overflow, both rollback refusals, checkbox mapping by slug, duplicate precedence, PO locking and version order, and immutable resend payloads with display data. Traced the shared schema, both API services, the form mapper, receive dialog, use.incoming.ts and use-command-outcome.ts.
Limitations: Static DESIGN review of the delta only. No tests or gates ran. No files changed.

## Dispositions (author, 2026-12-21)

- Verdict APPROVED; the DESIGN loop closes at `cb2400900`.
- F9 (low) accepted and fixed in the plan commit: AB28 no longer says "as today"; ui.md "Terima ke Gudang QC" plans the refresh after a
  sure `STALE_VERSION`, and T16 tests it. The PLAN review covers this edit, because it reviews the module docs and the plan at its commit.
