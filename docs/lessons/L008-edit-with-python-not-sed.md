# L008 — Edit files with Python, not sed, on macOS

Date: 2026-10-20 · Area: shell · Source: execution · Status: active
Keywords: sed, macOS, heredoc, backtick, python, edit

## Symptom

`sed -i` on macOS rejected the GNU option form, and a heredoc broke on a backtick in the replacement text.

## Cause

BSD sed differs from GNU sed. Shell quoting breaks on backticks and dollar signs in Markdown text.

## Rule

For a multi-line or quoted edit, write a small Python script with an exact-match assert instead of sed.

## Guard

None yet. This lesson is the only guard. The pattern: `python3 - <<'EOF'` with `s.count(old) == 1` asserted before `replace`.

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson. The source incident came from an earlier project; its records are not in this repo.
