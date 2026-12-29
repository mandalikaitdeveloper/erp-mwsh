# L678 — Pass zsh script arguments one by one

Date: 2026-12-29 · Area: shell · Source: execution · Status: active
Keywords: zsh, word splitting, unquoted, launch.sh, spec, stdin, orchestrator, arguments

## Symptom

The PU2 orchestrator script `launch.sh` started a worker with an empty spec. The worker then waited on stdin and did nothing.

## Cause

The script ran in zsh and passed the arguments as one unquoted variable `$p`. Bash splits an unquoted variable into words; zsh
does not, so the agent CLI got one argument and no spec.

## Rule

In a zsh orchestrator script, pass each argument as its own quoted word; never rely on word splitting.

## Guard

None yet. Fold candidate: `.agents/skills/orchestrator/references/transports.md` (the launch command line).

## Evidence

Orchestrator report in the T70 dispatch of 2026-12-29 (PU2 draft flexibility): "launch.sh got an empty spec and waited on stdin".
The script was a scratch file outside the repository.
