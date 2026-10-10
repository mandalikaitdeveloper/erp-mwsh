# Candidate approve flow tweaks (correction visibility)

Scope: apps/web (features/purchase/po/candidates/components/candidate-work-order-panel.tsx; features/forecast/rm/components/recommendation-columns.tsx and work-order-dialog.tsx; matching tests). No apps/api or packages/shared changes.
Skills: frontend-security-review (backend-security-review not applicable: no backend files changed).
Review basis: working tree of bugfix/candidate-approve-flow against main (cc9d2462).

## Checklist results

Authorization: no new routes, hooks or permission keys. The correction form in the candidate sheet remains behind `<Can perm={poPermission(scope, "candidate-correction")}>` and is now also hidden once the Work Order is APPROVED. Forecast RM renders the correction read-only (marker text and dialog reference) from data the user already receives in the Forecast RM list; no edit action is exposed there.
Input handling: no new inputs. The marker `title` and the dialog reason text render the stored correction reason through React escaping (no `dangerouslySetInnerHTML`).
Data exposure: the correction quantity and reason were already part of `ResponseForecastRmDTO.recommendation_correction` for Forecast RM readers; the change only displays them.
Frontend: no token or Web Storage changes, no redirects, no new `VITE_*` vars, no new network calls.

Findings: 0 findings.
Remediation: none required.
Re-review: re-read the three components after the edits; the only interactive control added is none (marker and reference are static text), and the APPROVED branch of the panel no longer mounts the correction form or mutation triggers.
Status: PASS

Verification: apps/web candidates + forecast RM UI suites 126 pass; `bun run check` (conventions, arch, tsc) 0 error; browser check on dev DB shows the marker, the dialog reference and the DRAFT-only correction form.
