# L367 — Source the item type and its planning path before a scope option names a run

Date: 2026-11-30 · Area: process · Source: user correction · Status: active
Keywords: discovery, scope, option, FG, RM, FG_BOM, RM_ENGINE, unsourced, feature-discovery, question

## Symptom

In the forecast model-switch-margin discovery, a recommended option said "the sheet products are FG" without a
source. The user picked "Forecast FG only". The workbook later showed bibit in ml with MOQ and open PO, and the
user confirmed they are RM. Earlier, the agent also confirmed "FG Forecast inactive" with `[Certain]` when the
user meant "FG Forecast active". Two question rounds were spent on a wrong scope.

## Cause

The option text stated a domain fact that no code, doc, or user answer gave. The agent did not trace which run
feeds the planning number in the named mode (`rm-forecast.read.shared.ts:660`: `FG_BOM` while FG Forecast is
active).

## Rule

Before an option names a run or item type, cite its source and trace its planning path.

## Guard

`feature-discovery` step 6 rule 2 requires a source per option; this lesson is read before discovery starts
(`lessons-learned` find). Restate a yes/no scope question in the code's terms before you answer it.

## Evidence

`docs/modules/forecast/model-switch-margin/README.md` → Clarifications, session 2026-11-30 (replaced answers).
