# CODE review fe r2 — issuance-mode (delta)

- Reviewed commit: 516db3d87 (delta 685c17362..516db3d87: fix r1 f5b9a3885 + T28), 4 parallel slices
- Reviewer: Codex CLI 0.172.0 `codex exec -s read-only`, `gpt-6-luna`, effort `medium`
- Review worktree `git status --short` before and after: empty

| Slice | Verdict |
|---|---|
| d-auth | REVISE |
| d-hook-tests | REVISE |
| d-rbac | APPROVED |
| d-t28 | APPROVED |

Previous findings: FE-AUTHCO-1 fixed, FE-RMTEST-1 fixed, FE-RBACSR-1 fixed; FE-RMHOOK-1 not fixed (→ FE2-DAUTH-1).

## Findings and dispositions

### Slice d-auth

- id: FE2-DAUTH-1
  severity: medium
  rule: FE-RMHOOK-1
  path: apps/web/src/features/inventory/issuance/rm/import/use.import.ts:72
  evidence: Worker status handling now runs only inside `queryFn`. If the status query already has fresh cached data for a failed import, TanStack Query can return that data without running `queryFn`; the prior effect handled an already available `query.data`. In that case, `RM_ISSUANCE_DISABLED` does not update the authoritative flag.
  fix: Ensure an already-cached failed status is handled for the current session as well as newly fetched status, while keeping status fetching out of an effect.

### Slice d-hook-tests

- id: FE2-DHOOKT-1
  severity: medium
  rule: FQ02
  path: apps/web/src/test/inventory/issuance/rm/use.issuance.test.tsx:281
  evidence: Uji menyebut respons sesi A tiba setelah sesi B aktif, tetapi hanya menunda penolakan service. Setelah memasang sesi B, uji membuat tiket baru lewat `store.set(startMeRequestAtom)` tepat sebelum `applyMeAnswerAtom`; ini tidak mensimulasikan permintaan `/me` sesi A yang dimulai sebelum pergantian sesi lalu dijawab sesudahnya. Uji status di `import/use.import.test.tsx` memakai pola tiket baru yang sama.
  fix: Tangkap tiket permintaan `/me` milik sesi A sebelum pergantian sesi, lalu terapkan jawaban bertiket lama setelah sesi B aktif. Pastikan flag dan cache B tidak berubah, serta `/me` tidak dipanggil akibat respons terlambat.

  - Disposition FE2-DAUTH-1: **accepted** — the status query always runs its queryFn on mount (`staleTime: 0`, `refetchOnMount: "always"`), so the queryFn stays the only handler (FT05); test for a cached failed status.
  - Disposition FE2-DHOOKT-1: **accepted** — the tests take session A's `/me` ticket before the switch.
