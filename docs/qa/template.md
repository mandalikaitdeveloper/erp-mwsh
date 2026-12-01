# QA: <topic>

Date: YYYY-MM-DD · Branch: `<prefix>/<name>` · Plan: [<plan>](../plans/<plan>.md)
Modules: [<module>](../modules/<module>/README.md)
Head commit: `<sha>` · Team mode: solo | team · QA holder: <name>
Result: PASS | FAIL | PENDING (user black box sign-off; solo only) · Sign-off: <name, YYYY-MM-DD | pending>

<!-- Head commit: the last code commit that QA tested. The report commit is always a later commit (L384). -->

## Environment

- API: `<url or port>` · Web: `<url or port>` · Database: `<name>` (never the production database)
- Accounts per role: <role → account name; never a password>
- Tools: <browser and version, Postman collection, curl>

## Black box

Run black-box cases for the loading, error, and empty states that ui.md names, not only data cases (L192).

Cases from the AC rows (`docs/qa/README.md` → Black box testing).

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | <steps> | <expected> | <actual> | PASS | <screenshot path or response excerpt> |
| BB2 | AC1 | negative | <invalid input> | <error message or status> | <actual> | PASS | <evidence> |
| BB3 | AC2 | boundary | <edge value> | <expected> | <actual> | PASS | <evidence> |
| BB4 | AC3 | permission | <role without the permission> | 403 / action hidden | <actual> | PASS | <evidence> |

## White box

Rows from the BR rows and the changed functions (`docs/qa/README.md` → White box testing).

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `<path>:<line>` | <condition, both sides> | `<test file>` → `<test title>` | PASS | |
| WB2 | BR2 | `<path>:<line>` | <error path> | `<test file>` → `<test title>` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/<date>-<topic>-be-security.md` | 0 | PASS |
| fe | `docs/reviews/<date>-<topic>-fe-security.md` | 0 | PASS |

CODE review (another model family): `<agent:model>`, round <n>, verdict <APPROVED>, record
`docs/reviews/<file>.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB2 | <what failed> | BE | fixed in `<sha>` |

## Sign-off

- [ ] Every BB and WB row is PASS.
- [ ] No high or medium finding is open.
- [ ] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: <name>, YYYY-MM-DD. Black box sign-off (solo mode): <user, YYYY-MM-DD>.
