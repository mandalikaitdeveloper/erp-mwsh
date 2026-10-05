# Forecast FG / Settings remediation — UIT

## Scope and environment

General FG, Others, MODEL/PERCENTAGE, Settings groups/global/Growth/history, CSV/PDF and queued runs. Use dedicated test fixtures and active accounts with explicit read/run/adjust/finalize/settings/ACUAN/EDAR/history-clear permissions; include a role lacking each write permission. Do not mutate shared development data to verify tests.

Browser execution: **SKIPPED — user answered no for this scope.** This checklist records unexecuted browser coverage. Automated service/hook/component results are separate and recorded in remediation evidence.

## Authentication and RBAC

- Read-only role sees allowed data and cannot invoke write actions; direct API rejects unauthorized writes.
- Settings, ACUAN and EDAR controls follow separate permission keys; null ACUAN initialization follows existing permission policy.
- Other actor's run job status remains 404; rejected mutations create no business/history/activity write.

## Main flows and state

- Open Groups and History via page-3 URL; reload preserves page and filters.
- Type search/actor: debounce updates request once and resets page; back/forward restores input/request/render without stale URL rewrite.
- Edit group v1 while another actor saves v2: refresh then Save must submit draft v1 and display 409, preserving edits. Explicit reload loads complete v2; own successful save advances the draft baseline.
- Edit global settings then background refresh: dirty inputs survive; explicit reload replaces them; own save resets the baseline. Engine explanation reflects current draft.
- Run forecast: progress, completion/skip details and failure remain distinct. Failed status GET shows retry/dismiss; retry sends GET only. Dismissal does not claim cancellation or submit another run.
- Growth accepts 0, null and two-decimal values; rejects 1.234, near-cent and tiny excess decimals with Indonesian feedback. Repeated same value does not add business history.
- December 2100 plus two-month horizon rejected before enqueue; one month accepted. Others February 2100 manual propagation rejected before writes; General single-month edit keeps its own boundary.
- CSV pending blocks duplicate clicks; rejection displays error and permits later retry. Selected headers/filename preserved; downloaded untrusted formula-leading text neutralized while numeric negatives remain numbers.
- Others PDF first row without monthly values still includes later rows' period columns; sparse cells align by year/month. General PDF has no FG/Total Selisih M1 cards and uses current user's escaped signature data.

## Endpoint and rendered proof

For each executed flow record URL, Network request method/params, response status/body and rendered result. Expected statuses follow existing 422 schema validation, 400 domain errors, 401/403 permission, 404 actor-owned lookup and 409 conflict policies. Curl/JSON/build alone cannot establish rendered correctness.

## Responsive and accessibility

Check narrow/wide layout in the supported light theme, keyboard/focus on retry/reload/dismiss controls, meaningful loading/error/empty states, readable formula explanations and PDF print preview. No browser proof currently recorded.

## Sign-off

| Check | Status |
| --- | --- |
| Browser/Network/rendered interaction | SKIPPED — user declined |
| Responsive/keyboard/focus/contrast | NOT VERIFIED in browser |
| CSV Excel macOS opening | NOT RUN |
| Automated regression/gates | See remediation evidence for fresh exact results |
| Business acceptance | NOT CLAIMED |
