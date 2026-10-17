# Browser verification — integration docs page (outlet stock)

- Commit under test: `9f42ae50` (branch `feature/outlet-stock-integration`)
- Date: 2026-10-16. Runner: coordinator (Claude), Playwright (Chromium, headless), skills `frontend-testing` + `webapp-testing`.
- Approval: user answered yes to "Perlu menjalankan verifikasi browser (webapp-testing) untuk scope ini?" (read-only, dev DB). Credentials: seeded dev account from `apps/api/prisma/seed.ts` (`developer`, `is_system`), stored only in a local 600 file, never printed.
- Servers: API `bun src/server.ts` on :3000 (dev DB `flamboyan`, Redis db 1, **no** BullMQ worker), web `vite dev --port 3001`. Both stopped after the run.
- Fixture: existing client `dev_pos` (ACTIVE, scopes: `integration:catalog:read` only). No data created or changed.

## Result: 9/9 PASS, 0 page errors, 0 write requests to `/integration-clients`

| ID | Check | Result | Screenshot |
|---|---|---|---|
| B01 | `/integration-client` list shows `dev_pos` | PASS | `assets/2026-10-16-integration-outlet-stock/B01-list.png` |
| B02 | Tab Mulai: catalog test command + stock command `…/outlets/<code-outlet>/stock?fg_codes=<code-fg>`; hint about 403 without catalog scope | PASS | `B02-mulai.png` |
| B03 | Tab Endpoint: stock card has pill "Stok outlet (baca)" and "Client ini belum punya izin" (client lacks the scope); catalog cards have no such warning | PASS | `B03-endpoints.png` (top of page only) |
| B04 | Stock card details: params `code` (pill `path`), `fg_codes`, `take`, `cursor`; envelope `outlet`, `last_updated_at`; item fields | PASS | `B04-stock-fields.png` |
| B05 | Section "Aturan stok outlet" with 5 rules | PASS | `B05-rules.png` |
| B06 | "Parameter katalog" shown once; catalog card has no own param table; stock response example expands | PASS | `B06-catalog-params-and-examples.png` |
| B07 | Mobile 390 px: no horizontal page overflow on Endpoint tab | PASS | `B07-mobile-endpoint.png` |
| B08 | Sinkronisasi note "bukan untuk sync"; Error row 404; cURL sample for stock | PASS | `B08-error.png`, `B08-code.png` |
| B09 | Edit dialog lists scope "Stok outlet (baca)"; Cancel closes without a request | PASS | `B09-scope-form.png` |

Console: one `401` on `POST /api/auth/refresh` on the login page before sign-in (no session yet; expected).

## Harness notes

- The skill helper `browser-session.py` waits for `networkidle` on `/login`; the Vite dev page did not reach it in 30 s, so the script used the same login steps with a visible-form readiness check (skill rule: app-specific readiness when the page cannot go idle). The helper file was not changed.
- First full run: B03/B04/B06 failed on a harness selector (strict-mode match of an outer wrapper). After narrowing the endpoint-card selector, the full matrix was run again: 9/9 PASS.
- `with_server.py` left the child server processes alive after the first attempt; they were identified (cwd in this worktree) and stopped before the rerun.
