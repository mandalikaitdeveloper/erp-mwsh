# L359 — Prove a new protected route with an authenticated request

Date: 2026-11-30 · Area: backend · Source: execution · Status: active
Keywords: 401, authenticate, route, TDD, red, permission

## Symptom

The model-history endpoint plan expected its anonymous request to fail before implementation. It already returned HTTP 401.

## Cause

The application mounts authentication before its feature routers. An anonymous request cannot distinguish this new handler from a missing handler.

## Rule

Keep the anonymous 401 check and use an authenticated request to prove a new handler fails first.

## Guard

Keep the anonymous request in the route suite. Use the reader success and denied-permission cases to demonstrate the route change.

## Evidence

T10 recorded eight failures and one passing anonymous request before implementation. All nine passed at `97e938bac`. See the [plan ledger](../plans/2026-11-30-forecast-model-switch-margin.md#ledger).
