# DESIGN review r5 — warehouse-transfer

- Reviewed commit: `fe6469222` (delta `b81105d39..fe6469222`, branch `feature/warehouse-transfer`)
- Author: `claude:claude-fable-5-2`, then `claude:claude-opus-5-5` (the user switched the session model on 2026-11-21)
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), effort high (roster of this run).
- Round: 5 of 5. Verdict: REVISE. Findings: 1 medium, 3 low. All accepted.
- Cause of the round: the user moved the send approval after prepare at the start bundle (2026-11-21).
- Fix commit: `e735cd014`. It also applies a user revision: the list page size is 1–500.
- Lessons: none new. The findings are stale text after a late decision; L178 covers the grep.

## Reply with dispositions

Verdict: REVISE
Summary: The moved send approval is consistent across the state machine, enum, `status_group`, list tabs, BR6 preparer guard, and policy-lock timing, with no sequence that lets a preparer self-approve or alter prepared quantities after approval. One medium finding is open: the chained `Simpan dan Ajukan` action on `/prepare` mutates status and logs a `prepare` event before failing `request-send` with 400 when all prepared quantities are 0, contradicting AC14. Three low consistency findings remain in stale AC/assumption cross-references.

Findings:
- id: F1
  severity: medium
  rule: BR10, BR6, AC14
  path: docs/modules/warehouse/transfer/ui.md:166 (with flow.md:36-37, README.md:219)
  evidence: `ui.md:166` defines `Simpan dan Ajukan (prepare page)` as `save, then POST …/:slug/request-send` and maps it to `AC14`, while `README.md:219` (`AC14`) specifies `Given every line prepared 0, when the staff submits the prepared quantities, then 400 and no status or stock changes` on screen `/warehouse/transfer/$slug/prepare`. Scenario: transfer T1 is in `PACKING_LIST` (version 2); staff U4 enters `prepared_qty = 0` on every line and clicks `Simpan dan Ajukan`. Call 1 (`POST /:slug/prepare`, `flow.md:36`) checks only `0 ≤ prepared ≤ requested per line`, so it returns 200, changes status `PACKING_LIST → PREPARED`, increments `version` to 3, and writes a `prepare` event (permanently adding U4 to the BR6 preparer set). Call 2 (`POST /:slug/request-send`, `flow.md:37`) then fails with 400 `STOCK_TRANSFER_QUANTITY_INVALID` (`prepared total > 0`). Status changed despite the 400 failure, a `prepare` event was persisted, and retrying without refreshing `expected_version` from call 1 hits 409 `STALE_VERSION`.
  fix: Either require `prepared total > 0` in `POST /:slug/prepare` as well (keeping per-line 0 allowed by BR9 when at least one line is positive, and keeping the check on `request-send` as defense in depth), or make `POST /:slug/prepare` support an atomic submit option / guard `Simpan dan Ajukan` before calling `prepare` and update AC14's screen and precondition to match.

  disposition: accepted — fixed. "Simpan dan Ajukan" is one `POST /:slug/request-send` with optional `items`: the save and the submit commit together (api.md, flow.md, ui.md). AC14 states that a refused request changes nothing.

- id: F2
  severity: low
  rule: AC11, BR8
  path: docs/modules/warehouse/transfer/ui.md:133 (with ui.md:153, ui.md:162-166, README.md:216)
  evidence: `ui.md:133` still maps `| Ubah (draft) | – | → /warehouse/transfer/$slug/edit | warehouse:transfer:write | AC11 |`, left over from the old `AC11` where a reject returned to `DRAFT`. The rewritten `AC11` (`README.md:216`) returns a rejected transfer to the prepare step and asserts `the lines and the requested quantity 40 are unchanged`. Meanwhile, `AC11` lists only `/warehouse/transfer/$slug` as its screen, and the Prepare Elements table (`ui.md:162-166`) omits both `AC11` and the reject-reason `Alert` described at `ui.md:153`.
  fix: Remap `Ubah (draft)` at `ui.md:133` to a draft-edit AC (e.g., `AC1` / `AC26`), add `/warehouse/transfer/$slug/prepare` to `AC11`'s Screen column in `README.md:216`, and add the reject-reason `Alert` (and `AC11`) to the Prepare Elements table in `ui.md:162-166`.

  disposition: accepted — fixed. `Ubah (draft)` maps to AC1–AC3, AC26; AC11 names the prepare screen; the prepare page has the reject reason `Alert` row.

- id: F3
  severity: low
  rule: BR21, AC27
  path: docs/modules/warehouse/transfer/README.md:232 (with README.md:191, README.md:415)
  evidence: `README.md:191` (`BR21`) says `applies to documents submitted or checked after the change`, `README.md:232` (`AC27`) says `a transfer submitted after the change needs none`, and `README.md:415` (`ASSUMPTION A4`) repeats `documents submitted or checked`. After the delta, `POST /:slug/submit` (`api.md:26`, `flow.md:35`) always transitions `DRAFT → PACKING_LIST` without reading the switch, whereas `POST /:slug/request-send` (`api.md:27`, `flow.md:37`, `data.md:60`) reads the switch. A transfer whose draft was submitted before the switch turned off and whose prepared quantities are requested to send after the change needs no approval, which the bare word `submitted` obscures.
  fix: Reword `BR21`, `AC27`, and `A4` to say `prepared quantities submitted for send (request-send) or receipt checks saved after the change` (while keeping the waiting-approval check on T2 unchanged).

  disposition: accepted — fixed. BR21, AC27, and A4 name the request-send and the saved receipt check.

- id: F4
  severity: low
  rule: -
  path: docs/modules/warehouse/transfer/README.md:442-444 (with README.md:405-406, README.md:417)
  evidence: The delta added `ASSUMPTION A15` (`README.md:405-406`) and rewrote `BR7` and `BR8` (`README.md:177-178`), but `Open questions` (`README.md:442-444`) still lists only `A1–A12 and A14` (omitting `A15`) and `BR5, BR6, BR13, BR17, BR21, and BR22` (omitting `BR7` and `BR8`). In addition, `ASSUMPTION A5` (`README.md:417`) still states `rejected draft → returns to draft with a reason`, which contradicts the new `BR8` without being marked superseded.
  fix: Add `A15`, `BR7`, and `BR8` to `Open questions` (`README.md:442-444`), and note on `A5` (or in the 2026-11-21 start-bundle note at `README.md:402`) that `BR8` replaces the rejected-draft clause of `A5`.

  disposition: accepted — fixed. Open questions list A15 and BR5–BR8; A5 marks its first clause as superseded by BR8.

Coverage:
- Read full delta `/tmp/warehouse-transfer/design-r5/delta.diff` (lines 1–390).
- Read full post-delta module docs at commit `fe6469222`: `/tmp/warehouse-transfer/design-r5/README.md` (1–444), `ui.md` (1–277), `api.md` (1–91), `data.md` (1–149), `flow.md` (1–158), plus `docs/architecture/0009-in-transit-warehouse.md` (1–77).
- Checked state-machine reachability, pre-`IN_TRANSIT` cancel coverage, enum/`status_group`/UI tab/action alignment for `PENDING_SEND_APPROVAL` and `READY_TO_SEND`, BR6 preparer self-approval and post-approval quantity-mutation paths, policy-switch read point and AC27 waiting-approval behavior, and AC1–AC40 plus `ui.md` AC cross-references.

Limitations:
- Read-only review with no shell access; did not run git commands, convention checks, or verify commit `fe6469222` metadata beyond the provided `/tmp/warehouse-transfer/design-r5/` snapshots.
- Per round 5 scope, did not audit unchanged pre-delta sections for medium/low issues outside the delta.

