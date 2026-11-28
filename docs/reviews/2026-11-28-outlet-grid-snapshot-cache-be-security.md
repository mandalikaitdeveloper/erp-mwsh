# Fast security check — outlet snapshot cache per revision (#518)

Scope: apps/api (`apps/api/src/lib/outlet-json-storage.ts` `parseSnapshot`; callers: outlet grid, outlet safety stock, forecast outlet safety stock)
Skill: backend-security-review (Fast security check, `docs/ai-development-flow.md` §2.1)
Findings: none (no high, no medium, no low)
Remediation: none needed
Re-review: the T1 diff re-read after the commit; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS (4 changed files, 1 security scope), see below
Status: PASS

## Checklist on the diff

- Stale data (A08 integrity): the key is the period plus the SHA-256 of the bytes that the request just read, so changed content never hits an old entry; an upload that replaces the file changes the hash. Test: `other bytes parse again and get their own revision`.
- Validation bypass: a cache hit needs a key that only a successful validation of the same bytes for the same period stored; another period with the same bytes misses and is validated (test `cached bytes of one period never pass the check of another period`). Invalid bytes throw and are never stored (test `invalid bytes throw on every read and are not cached`).
- Shared mutable state: the snapshot, its rows array, and each row are frozen; a caller that tried to change them would throw in strict mode (test `a shared snapshot is frozen`). Callers only read (`view.service.ts`, `outlet-sales-window.ts`, safety stock).
- Resource consumption (S22, API4): at most 8 entries, about 4.2 MB each at 50,000 rows (probe, 2026-11-28), so about 34 MB at the cap; the file read keeps its 64 MiB bound (`readBoundedFile`). No unbounded growth: the least recently used entry leaves first (test `the cache keeps the most recently used entries up to its limit`).
- Authorization and scope (S01, S05): unchanged. Routes keep `requirePerm`; the cache holds data that every caller of the same period with the read key may already see. No per-user data is cached.
- Error leakage (E04): the same `StorageError` message as before.
- No new endpoint, input, query, job, dependency, or secret.

## check:security

`bun run check:security -- --base d0e15518c --head HEAD` (HEAD = the evidence commit): `security-quality: PASS (4 changed files, 1 security scope(s))`.
