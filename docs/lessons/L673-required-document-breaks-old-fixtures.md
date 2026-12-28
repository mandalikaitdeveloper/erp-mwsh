# L673 — A new required document breaks old test fixtures

Date: 2026-12-28 · Area: backend · Source: verify · Status: active
Keywords: required document, fixture, packing list, full suite, BR10

## Symptom

The PU4 O7 baseline API suite had 13 real failures. Old QC incoming and tracking tests saved a shipment arrival without a Packing List, or deleted the last one.

## Cause

PU4 BR10 and BR11 made the Packing List required. The track runs tested only their own files, so the old fixtures in other folders were not run.

## Rule

When a rule makes a document required, grep every test that saves that record and run those files before hand-off.

## Guard

This lesson. The full suite of the O7 baseline also catches it, but late.

## Evidence

Fix commits d63b7caad7, 0743bf235c, ea03dc9dc2, c875f8e378; merge 321433c8de; logs in the PU4 plan ledger (O7 baseline row).
