# L703 — A small reviewer model stops before it reads its slice

Date: 2026-12-31 · Area: review · Source: review · Status: active
Keywords: codex, gpt-6-luna, BLOCKED, slice, embed, prompt, stdin, review

## Symptom

gpt-6-luna answered `BLOCKED` for all three slices of a frontend review. It did the same for five of the six smaller slices of
5 to 14 files. Each reply said that the files were only partly read. No reply named a missing file.

## Cause

The reviewer ends its turn after about 50,000 tokens of shell reads. L444 sets two files per slice for this model. The author did
not apply it. An instruction to go on reading did not help.

## Rule

For a gpt-6-luna CODE slice of more than two files, embed every required file with line numbers in the prompt.

## Guard

None yet. Prompts of 190 to 270 KB on stdin gave five complete reviews at the first try, with one real finding. Each prompt held
the docs, the plan, the rule catalog, and the slice files.

## Evidence

`docs/reviews/2026-12-31-draft-move-panel-fe-code-r1.md`, attempts 1 to 3.
