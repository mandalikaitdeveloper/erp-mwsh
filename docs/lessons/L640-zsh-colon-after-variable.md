# L640 — zsh reads a colon after a variable as a modifier

Date: 2026-12-22 · Area: shell · Source: execution · Status: active
Keywords: zsh, push, refspec, modifier, colon

## Symptom

A push by SHA in zsh, `git push origin $SHA:refs/heads/feature/item-s12d-followups`, sent the wrong ref text. zsh expanded `$SHA:r` as a modifier and dropped the colon part.

## Cause

zsh applies history modifiers (`:r`, `:h`, `:t`, `:e`) to a parameter expansion without braces. The text after the colon became a modifier, not a literal part of the refspec.

## Rule

In zsh, brace each variable before a colon: write "${SHA}:refs/heads/<branch>" in a push refspec.

## Guard

`branch-finish` §5 shows the braced form `"${SHA}:refs/heads/<branch>"` and names the zsh modifier (added 2026-12-23, after the repeat below).

## Evidence

Push of `22f029d0c` to `refs/heads/feature/item-s12d-followups` on 2026-12-22 (session transcript); the braced form worked at once.

Repeated on 2026-12-23 on `chore/ci-shard-timings`: `git push origin $H:refs/heads/chore/ci-shard-timings` failed with "src refspec c88e77c416…efs/heads/chore/ci-shard-timings does not match any". The same session also hit `$T:a` in `git show "$T:apps/..."`. The braced form worked at once.
