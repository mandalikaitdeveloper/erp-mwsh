# L516 — List the fields of a renamed endpoint

Date: 2026-12-08 · Area: process · Source: execution · Status: active
Keywords: endpoint, rename, response, fields, design, contract

## Symptom

The S8 design renamed `/forecast/settings/fg-options` to `/item-options` and listed only `item_id`, `sku`, `name`, `status`. The FE worker found that a new group member then lost the stored ACUAN, EDAR, and safety percentages.

## Cause

The design listed the identity fields and missed the three stored percentages that the old option carried for the member card.

## Rule

When a design renames an endpoint, list every old response field and keep or drop each one.

## Guard

Contract fix 1 restored the fields. Guard: none yet in a skill; this lesson.

## Evidence

Contract fix 1 `1b7d61ba3`, plan ledger row T20–T22.
