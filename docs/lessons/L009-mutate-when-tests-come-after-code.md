# L009 — Mutate the code when a test was written after it

Date: 2026-10-20 · Area: process · Source: execution · Status: active
Keywords: RED, mutation, test after code, TDD, ledger

## Symptom

Tests written after the code passed at once. Nothing showed that they could fail.

## Cause

A test that never failed proves nothing. RED was skipped because the code already existed.

## Rule

When the test comes after the code, break the code once and see the test fail.

## Guard

`docs/conventions/testing-policy.md` RED → GREEN; `.agents/skills/feature-execute/SKILL.md` §3; the ledger row names the mutation.

## Evidence

Adopted on 2026-10-20 from an earlier project.
