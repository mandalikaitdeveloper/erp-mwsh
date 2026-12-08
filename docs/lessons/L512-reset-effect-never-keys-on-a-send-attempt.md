# L512 — A form reset effect never keys on a send attempt

Date: 2026-12-07 · Area: frontend · Source: QA · Status: active
Keywords: form.reset, useEffect, attempt, useCommandOutcome, server field error, 409, batched render, deferred promise, regression

## Symptom

A review fix (`f6dcc8c4a`) seeded the unit panel field from the outcome attempt.
Live QA then found a fault (Q4). A 409 on a first send cleared the typed name and the message "Nama unit sudah ada".
The UI tests stayed green.

## Cause

The reset effect depended on a value derived from `outcome.attempt`.
A first send claims an attempt, and the 409 releases it. The effect then ran again, and `form.reset` cleared the value and the server field error.
The tests rejected the mock inside one batched render, so the intermediate "sending" state never rendered.

## Rule

Seed a form from an attempt once at mount; keep a send attempt out of the reset effect dependencies.

## Guard

UI tests of a server field error resolve the send through a deferred promise, flush, and then reject. They assert the value and the message.

## Evidence

QA Q4 (live BB13, BB14 at `735daa0c2`), fixed in `a8b80dee7`; review `docs/reviews/2026-12-07-item-master-data-guards-code-merge-r3.md`.
