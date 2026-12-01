# L375 — A QA report names the tested code commit

Date: 2026-11-30 · Area: review · Source: review · Status: active
Keywords: qa

## Symptom

QA final review r1 answered BLOCKED: the QA report named head 1928bb7ad, while the reviewed commit was the report commit d6ef775fb.

## Cause

A report cannot name its own commit. The reviewer read the older head as a mismatch.

## Rule

Name the last code commit a QA report tested; the report commit is always a later commit.

## Guard

The report names the tested code commit and the empty `git diff --stat <tested>..HEAD -- apps packages`. Fold target: `docs/qa/template.md` header line.

## Evidence

`docs/reviews/2026-11-30-item-issuance-mode-qa-final-r1.md`; fix commit 2491fc8f8.
