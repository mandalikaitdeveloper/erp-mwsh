---
name: executing-plans
description: Use when you have a written implementation plan to execute in a separate session with review checkpoints
---

# Executing Plans

## Overview

Load plan, review critically, execute all tasks, report when complete.

Before execution, require the plan's `Execution Context` to contain an explicit
`FULL EXECUTION` or `STEP-BY-STEP` choice. Missing or `PENDING` mode blocks
execution; do not infer it from prior chat, CLI, model, or executor. Apply
`docs/conventions/testing-policy.md` so logic layers use RED/GREEN evidence and
presentation-only UI uses browser/visual evidence.

**Announce at start:** "I'm using the executing-plans skill to implement this plan."

**Note:** Tell your human partner that Superpowers works much better with access to subagents. The quality of its work will be significantly higher if run on a platform with subagent support (such as Claude Code or Codex). If subagents are available, use superpowers:subagent-driven-development instead of this skill.

## The Process

### Step 1: Load and Review Plan
1. Read plan file
2. Review critically - identify any questions or concerns about the plan
3. If concerns: Raise them with your human partner before starting
4. If no concerns: Create TodoWrite and proceed
5. Extract every task's required skills, file ownership, dependency gate, and
   verification command before changing a file. If a code-writing task lacks a
   `REQUIRED SKILL` or `Verification` annotation, STOP and repair the plan
   before writing or delegating any implementation.

### Step 2: Execute Tasks

For each task:
1. Mark as in_progress
2. Load every required skill named by that task before acting.
3. Follow each step exactly (plan has bite-sized steps)
4. In STEP-BY-STEP mode, stop at the next phase/layer checkpoint and wait for
   explicit user approval; FULL mode continues unless a real blocker or fixed
   review gate requires a pause.
5. Run verifications as specified and record fresh/cache evidence.
6. Mark as completed

### Step 3: Complete Development

After all tasks complete and verified:
- Announce: "I'm using the finishing-a-development-branch skill to complete this work."
- **REQUIRED SUB-SKILL:** Use superpowers:finishing-a-development-branch
- Follow that skill to verify tests, present options, execute choice

## When to Stop and Ask for Help

**STOP executing immediately when:**
- Hit a blocker (missing dependency, test fails, instruction unclear)
- Plan has critical gaps preventing starting
- You don't understand an instruction
- Verification fails repeatedly

**Ask for clarification rather than guessing.**

## When to Revisit Earlier Steps

**Return to Review (Step 1) when:**
- Partner updates the plan based on your feedback
- Fundamental approach needs rethinking

**Don't force through blockers** - stop and ask.

## Remember
- Review plan critically first
- Follow plan steps exactly
- Don't skip verifications
- Reference skills when plan says to
- Stop when blocked, don't guess
- Never start implementation on main/master branch without explicit user consent

## Integration

**Required workflow skills:**
- **superpowers:using-git-worktrees** - Ensures isolated workspace (creates one or verifies existing)
- **superpowers:writing-plans** - Creates the plan this skill executes
- **superpowers:finishing-a-development-branch** - Complete development after all tasks
