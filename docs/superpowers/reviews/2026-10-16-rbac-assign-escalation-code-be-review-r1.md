# RBAC assign escalation (#108) — code review round 1

Reviewed commit: 768127b4 (diff 787097ed..768127b4)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Ringkasan: Perubahan mencegah eskalasi Position dan mengunci baris Account selama pemeriksaan serta perubahan. Tambahkan test service untuk aturan baru sebelum review disetujui.

Findings:
- id: F1
  severity: medium
  path: apps/api/src/test/rbac/position.service.test.ts:1
  evidence: Test service tidak mengimpor atau menguji `assignPositionToAccount`; test baru hanya ada di `account-position.route.test.ts`. Checklist `backend-code-review` mensyaratkan test service dan test route untuk perilaku yang berubah.
  fix: Tambahkan test service untuk penolakan self-assignment, Position terlindungi, dan transaksi perubahan Position serta pencabutan refresh token.

Coverage: Diff `787097ed..768127b4`; seluruh file yang berubah, termasuk controller, service, route test, dan security evidence; route RBAC, tipe `RequestUser`, helper proteksi di `user.service.ts`, test service Position, dokumen SOP dan testing, serta checklist review backend, keamanan, type safety, dan RBAC.  
Limitations: Saya tidak menjalankan test atau gate sesuai instruksi. Halaman issue GitHub #108 tidak dapat diakses; saya memakai ringkasan bug dan security evidence yang tersedia.
## Disposition (receiving-code-review)

| Finding | Decision | Evidence and change |
|---|---|---|
| F1 medium — no service test for `assignPositionToAccount` | Accepted | Verified: `.claude/skills/backend-code-review/SKILL.md:33` requires a unit service test and an integration route test for changed behavior. Added `describe("assignPositionToAccount")` (6 tests) to `apps/api/src/test/rbac/position.service.test.ts`. The behavior was already proven RED → GREEN by the route tests; the service tests pass on first run. `bun test --serial src/test/rbac/`: 75 pass, 0 fail. `bun run gate`: pass. |
