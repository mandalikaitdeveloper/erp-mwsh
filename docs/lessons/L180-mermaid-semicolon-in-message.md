# L180 — Semicolon in a Mermaid message breaks the diagram

Date: 2026-11-17 · Area: docs · Source: user · Status: active
Keywords: mermaid, semicolon, sequenceDiagram, syntax-error, design-board, flow.md

## Symptom

The design board of `docs/modules/act-as/flow.md` showed "Syntax error in text" (Mermaid 12.2.0). The parse error pointed at line 18 of the sequence diagram. The user reported it as a repeat ("kenapa kena terus?").

## Cause

Mermaid ends a statement at a semicolon, also inside message text. The message `requirePerm with Sari's keys; forbidActAs ...` became two statements, and the second was not valid. The author wrote prose punctuation into diagram text. The render script does not parse the diagrams. The board checklist line (`design-board/SKILL.md:112`) is a manual look, and the author skipped it.

## Rule

Never write a semicolon in Mermaid diagram text; use a comma or the word then.

## Guard

None yet. Follow-up on a `docs/` branch with a reviewer of another model family. There, `render-board.ts` fails on a semicolon inside a Mermaid block. `module-documentation` also gets this rule. Until then, scan each Mermaid block for `;` before the commit.

## Evidence

User screenshot, 2026-11-17 15:30, of `.design-board/act-as.html`. Design commit `73baba370`; the fix is in the commit of this lesson.
