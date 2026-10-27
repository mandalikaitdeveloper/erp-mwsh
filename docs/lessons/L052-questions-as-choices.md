# L052 — Ask questions as choices

Date: 2026-10-27 · Area: process · Source: user · Status: active
Keywords: question, choice, AskUserQuestion, roster, batch, options, start-feature

## Symptom

The `start-feature` step 4 roster went to the user as a numbered prose list with free-text defaults.
The user asked for clickable choices: "jangan ditampilkan begini tapi seperti pilihan".

## Cause

The question rules said "one message, each with a default" but named no answer format.
The agent copied the text block from `roster.md` §2 and ignored the CLI choice tool.

## Rule

Ask every user question as a choice with a recommended first option; use the CLI choice tool when present.

## Guard

A rule line in `docs/ai-development-flow.md` §1 principle 4, `start-feature` step 4, `orchestrator/references/roster.md` §2, `feature-design` §2, and `.agents/prompt-brainstorming.md` → Agent response contract. No machine check: none yet.

## Evidence

Branch `refactor/purchase-simplify`, the commit that adds this lesson. The roster was asked again with `AskUserQuestion` in the same session.
