# L258 — Cite Bun store paths in reviews

Date: 2026-11-23 · Area: review · Source: review · Status: active
Keywords: review, BLOCKED, node_modules, bun, dependency, types, path

## Symptom

CODE review r7 answered `BLOCKED`: "node_modules/react-hook-form/dist/types/form.d.ts" not found. The prompt asked the reviewer to check the `subscribe` signature at that path.

## Cause

The author assumed an npm-style `node_modules/<pkg>` folder. Bun installs packages under `node_modules/.bun/<pkg>@<version>+<hash>/node_modules/<pkg>/`, so the cited path did not exist.

## Rule

Cite a dependency file in a review prompt by its real node_modules/.bun path; Bun keeps no top-level copy.

## Guard

none yet. Before a review prompt cites a dependency file, run `find node_modules/.bun -path "*<pkg>*" -name <file>` and paste the result. Fold target: `.agents/skills/lessons-learned/references/review-lessons.md`.

## Evidence

`docs/reviews/2026-11-23-po-list-infinite-autoload-code-branch-r7.md` (BLOCKED, then APPROVED with the real path).
