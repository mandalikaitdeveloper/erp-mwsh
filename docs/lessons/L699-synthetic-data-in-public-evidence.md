# L699 — Real business data reached a public PR

Date: 2026-12-31 · Area: process · Source: user · Status: active
Keywords: screenshot, dummy, blur, public, PR, production copy, prodcopy, supplier, evidence

## Symptom

The PR text and the QA report of a public repository held totals and one PO number from a production copy. The agent also offered screenshots of the same data.

## Cause

The local QA database was a clone of the production copy. The agent did not check the repository visibility before it wrote the figures.

## Rule

Publish screenshots and figures from synthetic data only; blur each sensitive part when synthetic data is not possible.

## Guard

`docs/qa/README.md` → black box evidence names the rule. No machine check exists.

## Evidence

PR #1241. The user: "pake data dummy buat bikin screenshot atau blur aja gambar atau bagian yg sensitif". The figures are removed from the branch history; the images now show synthetic data.
