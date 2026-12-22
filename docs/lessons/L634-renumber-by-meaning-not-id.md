# L634 — Renumber an incoming lesson citation by its meaning, not by its id

Date: 2026-12-22 · Area: process · Source: execution · Status: active
Keywords: back-merge, lesson, renumber, citation, historical, migration, id

## Symptom

After the T1 merge of the QC back-merge, the citation check found L624–L626 in the special test review records. Those records meant the special test lessons, which are now L631–L633.

## Cause

One script mapped L598–L607 to L624–L633 in every `main` file. On `main`, L598–L600 had two meanings. Records written before PR #1027 merged into the special test branch use its own IDs. Later records use the PR #1027 IDs. The `main` lessons index recorded this in its ID migration section, but the script ignored it.

## Rule

Before a back-merge renumbers lesson ids, read the incoming ID migration section; map each historical id by its meaning.

## Guard

None yet. The `lessons-learned` merge steps rename by ID only. Read the incoming ID migration section before you run a renumber script.

## Evidence

Merge commit `a1ff0ebb2`, the T1 fix commit, and the ledger row T1 of `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md`.
