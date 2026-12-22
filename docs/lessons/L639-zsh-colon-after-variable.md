# L639 — zsh reads a colon after a variable as a modifier

Date: 2026-12-22 · Area: shell · Source: execution · Status: active
Keywords: zsh, push, refspec, modifier, colon

## Symptom

A push by SHA in zsh, `git push origin $SHA:refs/heads/feature/item-s12d-followups`, sent the wrong ref text. zsh expanded `$SHA:r` as a modifier and dropped the colon part.

## Cause

zsh applies history modifiers (`:r`, `:h`, `:t`, `:e`) to a parameter expansion without braces. The text after the colon became a modifier, not a literal part of the refspec.

## Rule

In zsh, brace each variable before a colon: write "${SHA}:refs/heads/<branch>" in a push refspec.

## Guard

None yet. The HANDOFF of this branch and this lesson carry the braced form `"${SHA}:refs/heads/<branch>"`. A guard line in `branch-finish` §5 is a follow-up for the next lessons fold.

## Evidence

Push of `22f029d0c` to `refs/heads/feature/item-s12d-followups` on 2026-12-22 (session transcript); the braced form worked at once.
