# L175 — No semicolon inside a Mermaid line

Date: 2026-11-14 · Area: docs · Source: user · Status: active
Keywords: mermaid, semicolon, sequenceDiagram, syntax, design-board, flow.md

## Symptom

The user opened the item master plan board (`.design-board/item-master-plan.html`) and reported a Mermaid syntax error. Eight `sequenceDiagram` messages in `docs/modules/inventory/item-master/flow.md` held semicolons, for example `A->>A: guards; set removed_at`.

## Cause

The author wrote prose with semicolons inside diagram messages. Mermaid treats a semicolon as the end of a statement, so the rest of the line became invalid syntax. No check ran the Mermaid parser before the board was shown; Bun cannot run the vendored bundle inside jsdom (`Proxy is not allowed in the global prototype chain`).

## Rule

Never write a semicolon inside a Mermaid statement; use a comma, because Mermaid ends the statement there.

## Guard

`module-documentation` rule 4 now holds the rule. A parser check in `design-board/scripts/render-board.ts` is a follow-up (none yet).

## Evidence

The commit that replaces the eight semicolons in `docs/modules/inventory/item-master/flow.md` on branch `feature/item-master`.
