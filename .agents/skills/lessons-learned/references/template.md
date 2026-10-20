# Lesson template

`scripts/lessons.ts new` writes this shape. Each section has one job.

```markdown
# L0NN — <Title: the rule in five words or fewer>

Date: YYYY-MM-DD · Area: <area> · Source: <source> · Status: active
Keywords: <words an agent would grep for: the tool, the error text, the rule id>

## Symptom

What was seen, as the agent saw it: the command, the error text, or the reviewer finding.
One to three sentences. Quote the error; do not describe it.

## Cause

The root cause, not the place where the symptom appeared. If the cause is a wrong assumption,
write the assumption.

## Rule

One sentence, command form, at most 20 words. This is the line that goes into a skill or a
rule table. It must stand alone without the story above.

## Guard

What now stops a repeat, with its location: a test name, a lint, a `verify-greps` pattern, a
skill step, a rule row. "none yet" is allowed and means the guard is a follow-up.

## Evidence

The commit that fixed it, the review file that found it, or the test that proves it.
```

## Worked example

```markdown
# L002 — Keep one review slice under 30 files

Date: 2026-10-20 · Area: review · Source: review · Status: active
Keywords: codex, BLOCKED, truncated, slice, review prompt

## Symptom

A Codex review of a 114-file change answered `BLOCKED: I did not open every file`. Two more
rounds answered the same for 46-file slices, with "output truncated" in Limitations.

## Cause

The reviewer reads files through a shell whose output is cut after about 150 lines. A batch
read of several files loses content. The reviewer must then refuse to approve.

## Rule

Split a cross-model review into slices of at most 30 files, read in parts of 150 lines.

## Guard

`.agents/skills/lessons-learned/references/review-lessons.md` → "Slices and reads";
`.agents/prompt-review.md` rule 8.

## Evidence

In the RUST-TURBO repo: `docs/reviews/2026-10-20-admin-auth-code-r1.md`,
`docs/reviews/2026-10-20-admin-auth-code-r2.md`, `docs/reviews/2026-10-20-admin-auth-code-r3.md`,
and `docs/reviews/2026-10-20-admin-auth-code-r4.md`.
```

## Writing rules

- Simplified technical English (`docs/conventions/writing-standard.md`): short sentences, one
  instruction per sentence, the same word for the same thing.
- No private paths (`/Users/...`), no secrets, no person names. Use repo-relative paths and
  roles ("the reviewer", "the user").
- The title is the rule, not the incident: "Quote heredoc delimiters", not "Heredoc broke".
- One lesson, one rule. Two rules are two lessons.
