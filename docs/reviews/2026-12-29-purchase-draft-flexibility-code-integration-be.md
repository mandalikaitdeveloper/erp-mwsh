# CODE review: purchase draft flexibility, track integration-be

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks BE integration fixes (ledger decisions lock and basis))
- Branch: `feature/purchase-draft-flexibility`, base `fbc5f844db`
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `6d69a7e11f` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `2ca12fc7e6` | ib1-s1 | REVISE | ib1-s1-F1 medium: the slug precheck ran before the shared domain lock (D14) |
| 2 | `6d69a7e11f` | ib2-s1 (delta) | APPROVED | – |

The BE integration fixes on the feature branch (base `fbc5f844db`): 409 stale for a draft that vanishes during the action lock (all actions), sequential recomputeDraft reads, a recomputeDraft option without the version bump, and the shared batch line join writer. ib1-s1-F1 was fixed in `6d69a7e11f`. The pg "client already executing a query" warning stays: its source is a Prisma nested relation load, outside PU2.

## Reviewer output (verbatim)

### ib1-s1

```text
Verdict: REVISE  
Summary: **[Certain]** Perubahan pemetaan stale draft dan kenaikan versi konsisten dengan aturan yang diperiksa. Namun, precheck slug baru berjalan sebelum shared lock, padahal flow mensyaratkan lock itu sebagai statement pertama.

Findings:
- id: ib1-s1-F1
  severity: medium
  rule: D14
  path: apps/api/src/modules/application/purchase/po/draft-action/draft-action.locks.shared.ts:127
  evidence: `existingSlugs()` menjalankan query `purchaseOrder.findMany` sebelum `takeSharedDomainLock` di baris 146. Ini melanggar urutan flow langkah 1, yang menetapkan `SUPPLIER_CATEGORY` sebagai statement pertama dalam helper lock; akibatnya transaksi bisa membaca state draft sebelum memperoleh lock global.
  fix: Ambil shared lock sebagai statement pertama, lalu pertahankan pembedaan 404 slug yang tidak ada dan 409 draft yang hilang saat menunggu lock dengan precheck yang sesuai urutan terkunci.

Coverage: Membaca seluruh diff `../int-be.diff` dalam dua bagian 200 dan 186 baris; memeriksa `draft-action` lock/line helpers, pemanggil merge/split/supplier-change, tes terkait, aturan D14/D12/D09, AB4, serta langkah lock 1–7 di flow.
Limitations: Tidak menjalankan tes atau gate karena lingkupnya review baca-saja; tidak memeriksa hasil security review maupun output gate yang dijalankan penulis.
```

### ib2-s1

```text
Verdict: APPROVED
Summary: [Certain] D14 is closed: the shared domain lock now runs before the initial slug read. The lock order and existing 404/409 handling remain intact; no assertions were removed.

Findings:
- None.

Earlier findings: [ib1-s1-F1: closed — the shared lock is the first database statement in the helper, before `purchaseOrder.findMany`. The new tests check that ordering and the unknown-slug 404.]
```
