# Candidate correction code review — round 3

Reviewed commit: `e55bccacce0423a28be57648fec7755623cbd063`
Base commit: `fe95bfc26d6ec9f815a70d0b1dc4af5f673c398d`
Author/builder: Claude Code
Reviewer: Codex CLI, gpt-6.1-sol, fresh ephemeral session `01a12a7e-72b7-7de1-9287-8e67e50b797c`, sandbox read-only
Review date: 2026-10-11

## Commit binding

The reviewer inspected the staged snapshot before the author committed it.
After commit, the delivery coordinator verified that the source and test content
match the reviewed snapshot exactly:

- `rm-work-order.shared.ts` SHA256: `3fd08bf8ac748f6082101c211989ca354307c07aa76bc703ddcb6b73cbbf90d9`.
- `rm-forecast.work-order-correction.service.test.ts` SHA256: `31b18a296b1447a0698e28ac66b7ddeae71668a4dfef0060865d97e7a5138435`.

The five-file commit diff matches the reviewed change. This supplies the commit
binding missing when the staged review was issued. Production code was not
changed by the coordinator.

## Full reviewer response

Verdict: APPROVED
Ringkasan: F1 tertutup: recreate memakai maksimum `before.version`/`after.version` seluruh history correction RM/periode, lalu +1. F2 tetap tertutup: PUT/DELETE mengunci WO dan mensyaratkan DRAFT. Tidak ditemukan high/medium; satu temuan low pada determinisme test.

Findings:

- id: F3
  severity: low
  path: apps/api/src/test/forecast/rm/rm-forecast.work-order-correction.service.test.ts:99
  evidence: Row versi 1 dipilih lewat `orderBy: { created_at: "asc" }`, kemudian `rows[0]` diberi timestamp terbaru. Jika timestamp awal tie dan `rows[0]` ternyata row versi 2, implementasi lama `findFirst(created_at DESC)` juga menghasilkan versi 3; test dapat lolos tanpa membuktikan regresi timestamp.
  fix: Pilih row berdasarkan snapshot `after.version === 1`; assert identitas tersebut sebelum mengubah timestamp. Beri kedua row versi 2 timestamp lebih lama yang sama.

Coverage: Seluruh lima file berubah: `rm-work-order.shared.ts`, `rm-forecast.work-order-correction.service.test.ts`, `CHANGELOG.md`, README Purchase PO, dan security-evidence. Diperiksa juga caller Candidates, route/controller, shared schema, permission kategori, indeks/history, SQL parameterized, urutan lock RM → WO, atomicity mutation/history, narrowing JSON, stale PUT/DELETE, dan guard DRAFT. Kedua SHA256 cocok expected.

Limitations: Pemeriksaan terakhir: HEAD masih `fe95bfc26d6ec9f815a70d0b1dc4af5f673c398d`; lima file masih staged. Approval berlaku untuk snapshot diff HEAD tersebut; binding formal ke commit fix belum tersedia. Angka 33/33 dan 320/320 berasal dari evidence author; reviewer tidak menjalankan test, gate, atau request API.

## Finding dispositions

- F1, high, rounds 1 and 2: accepted and fixed by Claude. The committed create
  path computes the maximum version across every correction history snapshot,
  independent of timestamp order, under the existing transaction/locks.
- F2, medium, round 1: accepted and fixed by Claude. Both correction writers
  lock the period's Work Order and require DRAFT before mutation.
- F3, low, round 3: valid optional test improvement, deferred. This delivery
  commits the reviewed author changes without another code edit. Production
  version selection is independent of timestamp ordering; the test fixture's
  row selection remains the stated limitation. No high/medium finding remains.

Final code-review disposition for the named commit: APPROVED.
