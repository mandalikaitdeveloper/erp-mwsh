# L051 — DB-read authorization breaks fake test actors

Date: 2026-10-26 · Area: backend · Source: execution · Status: active
Keywords: authorization, actor, email, fixture, approver, legacy tests, is_system, RequestUser

## Symptom

TB4 added the Position hierarchy check to PO approve and request correction. The full `src/test/purchase` run went from all green to `404 pass, 133 fail`. Each failure said `Posisi Anda tidak berwenang memutuskan PO ini` (403 `PURCHASE_APPROVAL_HIERARCHY`).

## Cause

The old purchase tests build a `RequestUser` in memory. Its approver email has no `accounts` row, for example `approver@example.test` or `kepala@example.com`. The old check read only the token fields. The new check reads the approver's Position from the database. Every fake actor became "no account" and was refused (BR4).

## Rule

Before adding a database-read authorization check, grep the tests for fake actor emails and seed them first.

## Guard

`backend-auth` SKILL.md → Auth tests (checklist C) line. `apps/api/src/test/setup.ts` seeds `LEGACY_PO_APPROVER_EMAILS` with the system Role. The legacy tests keep their scope, and ranked accounts test the hierarchy.

## Evidence

Task TB4 of `docs/plans/2026-10-26-open-issues-batch-2.md`; `src/test/purchase` 537 pass after the seed; `src/test/purchase/po/po.approval-hierarchy.test.ts`.
