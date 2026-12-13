# L552 — Count the accounts that hold a key before a rule targets its holders

Date: 2026-12-11 · Area: process · Source: browser · Status: active
Keywords: permission, recipient, notification, rollout, rbac, discovery, holders

## Symptom

Live QA of termin-tracking S4 needed a recipient account. No active account of the development data held both `purchase:tracking:write` and `purchase:tracking:read`. After the release nobody gets the bell notification, and the S2 banner shows to nobody, until an administrator grants the keys.

## Cause

Discovery and design named the recipient keys (BR29, BR31, A15) from the permission registry. Nobody counted the accounts that hold them in real data.

## Rule

Before a design targets holders of a permission key, count the active accounts holding it in the development data.

## Guard

The QA report records it as a rollout prerequisite (Q1) and the PR body carries the rollout note. Guard: none yet. Add the count to `feature-discovery` when a rule targets key holders.

## Evidence

`docs/qa/2026-12-12-termin-tracking-s4.md` → Findings Q1; query on `flamboyan_ptt2_s4` (accounts joined to roles, keys `purchase:tracking:write` and `purchase:tracking:read`): 0 active holders.
