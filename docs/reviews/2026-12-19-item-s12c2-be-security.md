# Backend security review — item S12c-2 be (T24)

Scope: apps/api/scripts/item-gate (export-results.ts, intended-relations.ts, intended-s12.json, intended-slices.json) and its tests under apps/api/src/test/scripts/item-gate (diff `0af75e63a..97b5201cf`). The change adds no route, no permission key, no migration, no dependency, no env variable, no SQL, and no shared contract change. The gate is a CLI tool that the operator runs by hand on the two local clones.
Skill: backend-security-review (checklist sections 1 to 9 walked on the non-test diff; owasp.md coverage below)
Findings: no 🔴, no 🟡. Two 🟢 notes on gate result trust.
1. 🟢 API10 (gate result trust), `apps/api/scripts/item-gate/intended-relations.ts` `wholeUnitRelation`. Side A may obey the recommendation relation with the side B stock as its cover (rm-items ID4: `main` covers with the QC stock apart; items count it in the stock). The check is an exact equality of the rebuilt value, so it removes only a difference that the QC stock gives in full. A different cause with the same value would also leave; the risk is low because the side B stock and the rebuilt total must both match. Kept; the relation comment names ID4.
2. 🟢 API10, `flaggedNet`. Rule P takes the side A paired FG list as the side B "Rencanakan Pembelian" set (BR6: the script sets the flag for an FG with a paired RM). An item that a user flagged after the script is not in the set; its components then stay a GAP (the safe direction). Kept; the function comment names BR6.
Walk-through:
- Authorization (S01, S05, S20): not found. No `.route.ts`, controller, middleware, or permission key changed. The new read `GET /forecast/settings` goes through the existing gate client with the same token file, host allow list, side binding, redirect `error`, and timeout (`api-client.ts`, `allow-list.ts` unchanged).
- SQL (D04, D05, D09, BSEC003): not found. No new SQL. The new relation code reads only the two export files in memory; no query in a loop.
- Input (H02, H03, S06): not found. The settings answer is checked by `settingsFacts`: a field of another type leaves the whole object out, so the M1 read and rule S refuse (fail closed). The intended files stay strict Zod objects; the four new relations are enum values.
- Data exposure (H04, E04, S03): not found. The export JSON gains four forecast fields per FG month and the forecast settings: planning numbers of the clone, no secret, no token. The report prints no new field.
- Configuration (S04, S07, S08): not found. No env variable, dependency, or secret. `check:audit` not needed.
- Jobs and integrations (J04, J06, C04): not found. No queue or worker change. The only writes of the tool stay the two forecast runs on the clone builds.
- Organization scope (S09): not found.
- Fraud and integrity (S10–S19, D12–D14): n/a for writes (the tool writes no record). Gate integrity: every new relation removes a GAP only when both side values equal a rebuilt value (N2); each has a kept case in `intended-slices.test.ts` (P: a month that the netting does not give, no open PO export; R: unexplained value, different safety; S: unexplained safety, ACTIVE FG; ID3: other name; X1-MODEL: unexplained M1, FG with stock).
- Process (rehearsal, outside the diff): production was read once with `pg_dump` in a `default_transaction_read_only` session through the user's SSH master; the master was closed after the dump. Dumps, mapping files, and tokens are mode 0600 under `/tmp/item-s12c2/`. The clone builds run with empty Google credentials, sheet sync off, and dummy S3 values after the incident of lesson L575. No env line, token, or password was printed.
- Coverage (owasp.md):
  - Idempotency: n/a (no stock, money, or document POST).
  - Race conditions: n/a (no shared state written).
  - N+1: not found (no query added; one extra GET per export).
  - A01 / API1 / API5 / API7: not found (no route or permission change; allow list unchanged and first).
  - A02 / API8: not found.
  - A03: not found (no dependency).
  - A04: not found (no crypto change).
  - A05: not found (no SQL; the report escapes cells as before).
  - A06 / API6: not found (settings fail closed).
  - A07 / API2: n/a.
  - A08: not found.
  - A09: not found (no secret in output).
  - A10: not found.
  - API3: not found (no response DTO change).
  - API4: not found (one GET per export; page caps unchanged).
  - API9: n/a.
  - API10: found low, notes 1 and 2.
- Commands (head 97b5201cf, test DB flamboyan_s12c2_test, Redis port 6382 index 3): `bun test src/test/scripts/item-gate/` exit 0, 215 pass, 0 fail; `bun run --cwd apps/api typecheck:heap` exit 0; `bun run --cwd apps/api check:conventions` 0 error (1 warn in `item-forecast.service.ts`, not in this diff). Gate end to end on the three production clones with the final code: 0 GAP in both modes for each.
Status: PASS
