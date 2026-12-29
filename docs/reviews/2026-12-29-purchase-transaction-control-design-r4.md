# DESIGN review r4 — Purchase transaction control (PU3)

- Reviewed commit: 90c495cff3
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (design draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/modules/purchase/transaction-control/` (README, ui, api, data, flow) and the module index row
- Slices: d4-s2a2
- Result: APPROVED: delta closes d3-s2a2-F1; no finding

## Slice d4-s2a2

Verdict: APPROVED  
Summary: [Certain] Delta menetapkan hash approve sebagai `{ expected_version, document_sha256 }` dan konsisten memperbarui tabel idempotency di `api.md`. Finding sebelumnya tertutup pada tingkat desain; implementasi belum menjadi objek review.

Findings:
- None.

Coverage: Delta “Replay key of the approve”, cabang `IDEMPOTENCY_CONFLICT` pada sequence diagram di `flow.md`, dan baris approve pada tabel Idempotency `api.md`; dibandingkan dengan pemanggilan `decisionRequestKey` di `approval.service.ts:424` serta bentuk hash pada `purchase-request-replay.shared.ts`.

Limitations: Review dibatasi pada delta yang disebutkan. Implementasi hash file belum diperiksa karena perubahan kode bukan bagian dari target review ini.
