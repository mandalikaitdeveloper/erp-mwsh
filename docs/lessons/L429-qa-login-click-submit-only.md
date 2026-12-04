# L429 — QA login clicks the submit button only

Date: 2026-12-04 · Area: security · Source: browser · Status: active
Keywords: login, password, show-password, qa, browser, credential, snapshot

## Symptom

S7c1 live QA run 3: the QA executor (claude:haiku) clicked "Tampilkan password" instead of the login button. The password of account A appeared in the local agent transcript.

## Cause

The executor picked a button by position in the snapshot, not by role and name. The login form has a show-password toggle next to the submit button.

## Rule

On a login page, click only the submit button by role and name; never a show-password toggle.

## Guard

The run 4 spec has a login safety rule: click only the `button` named "Masuk", fill the password from the file in a subshell, and cut the output to 60 characters. Move this rule into the browser step of `frontend-testing` in the next fold (`docs/` branch).

## Evidence

QA report `docs/qa/2026-12-04-item-stock-s7c1.md` finding Q9; the transcript copy was redacted. The value was the development seed password that `docs/superpowers/plans/2026-10-16-rbac-org-structure.md:1826` already holds.
