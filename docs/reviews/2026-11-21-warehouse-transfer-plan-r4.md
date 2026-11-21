# PLAN review r4 — warehouse-transfer

- Reviewed commit: `fe6469222` (delta `68eafd20b..fe6469222`, branch `feature/warehouse-transfer`)
- Author: `claude:claude-fable-5-2`, then `claude:claude-opus-5-5` (the user switched the session model on 2026-11-21)
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), effort high (roster of this run).
- Round: 4 of 5. Verdict: REVISE. Findings: 3 medium, 3 low. All accepted.
- Cause of the round: the user moved the send approval after prepare at the start bundle (2026-11-21).
- Fix commit: `e735cd014`. It also applies a user revision: the list page size is 1–500.
- Lessons: none new (L178).

## Reply with dispositions

Verdict: REVISE
Summary: AC/AB coverage (AC8–AC11, AC27, AC38, AB5, AB9), note N7, the 24-endpoint count, task ordering (T10 lock-race move to T11), and task file lists for `POST /:slug/request-send` are consistent. Three medium gaps remain from applying the 2026-11-21 send-approval move: the plan Change brief still states the old step order, T11's T08 idempotency matrix drops `approve`/`reject` and omits `request-send`, and `README.md` leaves superseded `ASSUMPTION A5` active while omitting `ASSUMPTION A15` from `Open questions`.

Findings:
- id: F1
  severity: medium
  rule: -
  path: /tmp/warehouse-transfer/plan-r4/plan.md:8-10
  evidence: Inside the edited Change brief paragraph (`delta.diff:5-11`), line 9 still reads "through the steps draft, approval, packing list, prepare, send, receive with a check, and the outcome of a difference". That is the pre-decision lifecycle order, contradicting `README.md:143` ("draft, packing list, prepare, approval, send"), `flow.md:8-17`, and Note N12 (`plan.md:108-111`).
  fix: Update `plan.md:9` to "through the steps draft, packing list, prepare, approval, send, receive with a check, and the outcome of a difference".

  disposition: accepted — fixed. The change brief lists the new step order.

- id: F2
  severity: medium
  rule: T08, S11
  path: /tmp/warehouse-transfer/plan-r4/plan.md:56
  evidence: Moving send `approve` and `reject` out of T9 (where T9 required "T08 matrix on every draft write") into T11 alongside the new `request-send` left T11's `Verification` unchanged at "T08 matrix on send, the receipt writes, and the outcome writes." Per `api.md:8` ("Every write carries an `idempotency_key` (S11)") and `flow.md:100`, `prepare`, `request-send`, `approve`, and `reject` are S11 writes, and `T08` (`.agents/skills/backend-dev-flow/references/rules.md:193`) requires the T08 idempotency matrix on every S11 endpoint.
  fix: Extend T11's T08 matrix clause to include `prepare`, `request-send`, and the send approval/reject writes (for example: "T08 matrix on prepare, request-send, send approval and reject, send, the receipt writes, and the outcome writes"), and reference `N12` alongside `N4` in T11.

  disposition: accepted — fixed. T11 names the T08 matrix on prepare, request-send (with and without `items`), the send approval and its reject, send, the receipts, and the outcomes; it references N4 and N12.

- id: F3
  severity: medium
  rule: -
  path: /tmp/warehouse-transfer/plan-r4/README.md:417,442-443
  evidence: `README.md:417` still states `ASSUMPTION A5: rejected draft → returns to draft with a reason; a rejected receipt check is entered again`, even though BR8 (`README.md:178`) replaced draft rejection with returning prepared quantities to the prepare step (`PREPARED`). Meanwhile `## Open questions` (`README.md:442-443`) still says "Open items are the ASSUMPTION rows A1–A12 and A14 in Clarifications. BR24–BR27 and the changes of BR5, BR6, BR13, BR17, BR21, and BR22 came from user answers after Ready; the start bundle confirms them", leaving superseded A5 active, omitting the newly added `ASSUMPTION A15` (`README.md:405`) from open items, and omitting `BR7, BR8` from the start-bundle confirmation list.
  fix: Mark the first clause of `ASSUMPTION A5` as superseded by BR8 (2026-11-21 start bundle), add `A15` to `Open questions` (`A1–A12, A14, and A15`), and include `BR7, BR8` in the start-bundle confirmation list at `README.md:443`.

  disposition: accepted — fixed in README (same fix as DESIGN r5 F4).

- id: F4
  severity: low
  rule: FQ02
  path: /tmp/warehouse-transfer/plan-r4/plan.md:65
  evidence: Under the 2026-11-21 change, `/warehouse/transfer/$slug/prepare` (`ui.md:150-167`) gained a primary `Simpan dan Ajukan` action (`POST /:slug/prepare`, then `POST /:slug/request-send`) and an `Alert` showing the rejected approval reason (`ui.md:153`). T20's UI `Verification` was not updated in the delta and still lists only `transfer-form.test.tsx (server errors on the fields, the free difference as the limit, submit state)` without mentioning `transfer-prepare.tsx`'s `Simpan dan Ajukan` (`request-send`) action or rejected-approval `Alert`. (T21's generic "the action per status and key, hidden when not allowed" already covers `PREPARED` → `Ajukan Persetujuan` and `READY_TO_SEND` → `Kirim` per `ui.md:135-139`.)
  fix: Add the prepare page's `Simpan dan Ajukan` (`prepare` then `request-send`) flow and rejected-approval `Alert` to T20's `test:ui` Verification criteria.

  disposition: accepted — fixed. T20 tests the one request-send of "Simpan dan Ajukan" and the reject reason `Alert`.

- id: F5
  severity: low
  rule: -
  path: /tmp/warehouse-transfer/plan-r4/ui.md:133
  evidence: `ui.md:133` still maps `Ubah (draft)` (`→ /warehouse/transfer/$slug/edit`) to `AC11`. After the 2026-11-21 decision, `AC11` (`README.md:216`) covers rejecting prepared quantities back to the prepare step and updating them on `/warehouse/transfer/$slug/prepare` (`ui.md:137` already maps `Ubah Persiapan` to `AC11, AC12`), not editing a draft.
  fix: Update the AC column of `Ubah (draft)` at `ui.md:133` to the draft-edit ACs (for example `AC1–AC3, AC26`) instead of `AC11`.

  disposition: accepted — fixed (same fix as DESIGN r5 F2).

- id: F6
  severity: low
  rule: -
  path: /tmp/warehouse-transfer/plan-r4/README.md:191,232
  evidence: `BR21` (`README.md:191`: "applies to documents submitted or checked after the change") and `AC27` (`README.md:232`: "a transfer submitted after the change needs none") still use the pre-decision verb "submitted" without specifying prepared quantities (`request-send`). In the updated lifecycle, `POST /:slug/submit` submits the draft (`DRAFT → PACKING_LIST`) without reading the send switch, whereas `POST /:slug/request-send` snapshots the switch (`flow.md:37`, `data.md:60`).
  fix: Clarify `BR21` (`README.md:191`), `AC27` (`README.md:232`), and `ASSUMPTION A4` (`README.md:415`) to refer to prepared quantities submitted for send approval (`request-send`) rather than a submitted draft.

  disposition: accepted — fixed (same fix as DESIGN r5 F3).

Coverage:
- Read in order: `/tmp/warehouse-transfer/plan-r4/delta.diff` (1–55), `/tmp/warehouse-transfer/plan-r4/plan.md` (1–200), `/tmp/warehouse-transfer/plan-r4/README.md` (1–444), `/tmp/warehouse-transfer/plan-r4/api.md` (1–91), `/tmp/warehouse-transfer/plan-r4/ui.md` (1–277), `/tmp/warehouse-transfer/plan-r4/flow.md` (1–158), `/tmp/warehouse-transfer/plan-r4/data.md` (1–149).
- Checked plan and backend rules and prior review context: `.agents/skills/feature-plan/SKILL.md` (1–244), `.agents/skills/backend-dev-flow/references/rules.md` (1–197), `docs/reviews/2026-11-21-warehouse-transfer-plan-r3.md` (1–43), and `apps/api/src/modules/application/qc/handover/handover.schema.ts` (1) to confirm BE schema re-export pattern for T9/T11.
- Verified: AC1–AC40 and AB1–AB9 mapping across task Verifications and Note N7 (`plan.md:125-128`), specifically AC8–AC11, AC27, AC38, AB5, AB9; task order for T9/T10/T11 and FE coverage in T17/T18/T20/T21; endpoint count (24 rows in `api.md:17-40`) and file lists for `POST /:slug/request-send` and `READY_TO_SEND` across T4, T9, T11, T12, T17, T18, T20, T21, T25.

Limitations:
- Round 4 scope reviewed the delta `68eafd20b..fe6469222` and cross-doc consistency for the 2026-11-21 send-approval decision only; unchanged sections outside the delta were not re-audited.
- No shell commands or git diffs on the module docs themselves were executed (NO-SHELL RULE); module docs were checked at their `/tmp/warehouse-transfer/plan-r4/` snapshots.

