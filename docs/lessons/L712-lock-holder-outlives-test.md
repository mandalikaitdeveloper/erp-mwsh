# L712 — Keep a test lock holder open for its whole test

Date: 2027-01-02 · Area: backend · Source: verify · Status: active
Keywords: holder, transaction, timeout, lock, holdRows, flaky, full-suite, 422, M74-4

## Symptom

The full API suite at 237da4e9d failed M74-4 of `recommendation-cross-track.approve-races.test.ts`. The approve returned 422 after 33163 ms. `waiters()` returned an empty list at line 400.

## Cause

`holdRows` in `recommendation-approval.fixtures.ts` held its row locks in a transaction with a 30 s timeout. M74-4 runs 20 saves while the approve waits, under a test timeout of 120 s. Under full-suite load the saves took longer than 30 s. Prisma rolled back the holder, the locks went away, and the approve ran to its own refusal before the test released it.

## Rule

Give a lock holder a timeout longer than its test only when cleanup releases every holder.

## Guard

`backend-testing/references/integrity.md`: the held-lock line names the holder timeout rule. `holdRows` keeps a 30 s default. Only a file whose `afterEach` releases every tracked holder passes a longer `timeout`. CODE r3 F1 showed why: a long default keeps the locks of a failed test for 180 s. No machine check: the test timeout and the holder timeout live in different files.

## Evidence

`docs/plans/2027-01-02-flaky-races-focus.md` (Design 6, T1); `/tmp/flaky-races-focus/final-gate-api2.log`; fix commits 6cc721099 and 0de710ba8 (CODE r3 F1, `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r3.md`); RED with a 1 s holder timeout (`t1b-red.log`), GREEN 2/0 (`t1b-green.log`).
