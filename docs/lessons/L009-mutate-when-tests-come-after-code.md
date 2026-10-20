# L009 — Mutate the code when a test was written after it

Date: 2026-10-20 · Area: process · Source: execution · Status: active
Keywords: RED, mutation, test after code, TDD, ledger

## Symptom

Tests written after the code passed at once. Nothing showed that they could fail.

## Cause

A test that never failed proves nothing. RED was skipped because the code already existed.

## Rule

When the test comes after the code, break the code on purpose once, see the test fail, then restore it, and say so in the ledger.

## Guard

`docs/conventions/testing-policy.md` RED → GREEN; `feature-execute` §3; the ledger row names the mutation.

## Evidence

Ported from RUST-TURBO L014 (2026-10-20).
