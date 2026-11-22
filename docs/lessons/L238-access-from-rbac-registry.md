# L238 — Design access from the RBAC registry

Date: 2026-11-22 · Area: process · Source: user · Status: active
Keywords: rbac, permission, level, access, approve, discovery, permission-levels, permission-dependencies, Cakupan

## Symptom

In the stock opname discovery the agent asked access questions with new Warehouse levels. The
levels were "Stock opname" and "Approve SO" (Q8, Q17), plus a level choice for the tolerance (Q22).
The user answered Q22 with "Gunakan RBAC". Then the user wrote: "tidak memanfaatkan RBAC yang
sudah saya siapkan". The user added: "kenapa selalu ter-skip RBAC module ini".

## Cause

Discovery read only the neighbor doc `docs/modules/warehouse/access-scope/README.md`. It never read
`docs/modules/rbac/README.md`. There, every registry key already gets a level (Lihat, Kelola, Penuh)
from `packages/shared/src/rbac/permission-levels.ts` (BR1). Its prerequisites come from
`permission-dependencies.ts` (BR3). The approval standard is a key holder who is not the creator or
submitter (`docs/modules/purchase/receipt-flow/README.md` BR11; `qc:handover:approve-*`). The
coverage row C2 names actors and keys but no RBAC source. So the agent built access from scratch.

## Rule

Before an access question, read docs/modules/rbac/README.md and propose registry keys with levels; never invent a level ladder.

## Guard

`docs/conventions/discovery.md` §1 item 3: for access, read `docs/modules/rbac/README.md`, the level
and dependency maps, and the latest approval rule; propose registry keys first.

## Evidence

Session 2026-11-22, branch `feature/stock-opname-gudang`: questions Q8, Q17, Q22 in
`docs/modules/warehouse/stock-opname/README.md` → Clarifications, and the user's words above. The
README access model is reworked from the registry in the same branch before the Ready stop.
