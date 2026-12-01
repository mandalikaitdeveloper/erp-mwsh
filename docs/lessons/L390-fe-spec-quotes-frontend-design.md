# L390 — Quote the Fiori checklist in every fe worker spec

Date: 2026-12-01 · Area: frontend · Source: user · Status: active
Keywords: fiori, frontend-design, worker, spec, checklist, ui, floorplan

## Symptom

At the start bundle of `feature/live-stock`, the user asked that the UI follow the SAP Fiori behavior of the design system. The user said that the skill holds it, but agents sometimes do not read it. The S7a item stock screen shipped a broken filter row (L388).

## Cause

`frontend-design` holds the Fiori-based rules, but a worker loads only the skills its spec names. The spec named the skill without its checklist or reference files, so the worker never opened them.

## Rule

Quote the frontend-design checklist and its reference paths in every fe worker spec before UI work.

## Guard

`.agents/skills/orchestrator/references/worker-spec.md` (L390). The `feature/live-stock` fe specs quoted the checklist (N6), and each fe report held it per screen.

## Evidence

The user's answer at the start bundle, 2026-12-01: "Untuk UI pastikan refrences design system behavior dari SAP fiori ... kadang tidak terbaca".
