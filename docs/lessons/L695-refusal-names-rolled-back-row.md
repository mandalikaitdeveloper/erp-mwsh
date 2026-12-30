# L695 — A refusal names a row that the rollback removed

Date: 2026-12-30 · Area: backend · Source: user · Status: active
Keywords: split, rollback, transaction, slug, message, phantom, draft, refusal

## Symptom

A split of an old Work Order line answered "sudah masuk PO aktif po-…; hapus draft PO tersebut dulu". The user searched for that PO, and it did not exist.

## Cause

`runSplit` created the new draft and then ran the one-active-PO rule in the same transaction. The rule found the new draft, the refusal rolled the transaction back, and the message kept the lost slug.

## Rule

Refuse a conflict inside one request before the write; never name a row that the rollback removes.

## Guard

`split.service.test.ts` "an old Work Order line divided over two drafts …" asserts the exact text and the same blocker in the preview.

## Evidence

Plan `docs/plans/2026-12-30-po-draft-split.md`, commit `519b7a9529`.
