# L689 — Name env flags in QA scenarios

Date: 2026-12-29 · Area: process · Source: browser · Status: active
Keywords: qa, env, flag, scenario, PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED, 503, blocked, section

## Symptom

Section 2.10 (PO approval setting off) was BLOCKED in live QA round 3. The setting save answered 503
`PURCHASE_APPROVAL_POLICY_WRITES_DISABLED`.

## Cause

The QA API ran with the default `PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED=false` (`env.ts:94`). The scenario sheet did
not name the flag, and the QA server start command did not set it.

## Rule

Name every env flag that the cases need in the QA scenario sheet; set it at server start.

## Guard

Scenarios section 0 lists every env flag of the cases. The QA server start command sets each of them.

## Evidence

Live QA round 3 of PU3 (2026-12-29), section 2.10.
