# Item S12d follow-ups — CODE review fe-1026 r1

- Reviewed SHA: `3bd7deeca1` (track `feature/item-s12d-followups-fe-1026`), diff `ed3861075..3bd7deeca1` (23 files, 711 diff lines).
- Reviewer: `codex:gpt-6-luna`, effort medium, Orca worker `ctx_41a829c194f0`, detached review worktree `item-s12d-review`;
  `git status --short` empty after.
- Result: **REVISE** (1 medium).

## Reviewer reply

Verdict: REVISE
Summary: Ada satu temuan medium: gate Batal Incoming tidak memeriksa key kategori QC. Beberapa tes N4 juga masih memberi
key Purchase read, tetapi relevansinya bergantung kontrol yang mereka uji.

Findings:
- id: F1026-R1
  severity: medium
  rule: FS01
  path: apps/web/src/features/qc/incoming/components/incoming-detail.tsx:88
  evidence: canCancel hanya memeriksa qc:incoming:cancel, meski BR2/BR7 menetapkan key kategori QC untuk kontrol QC;
  pengecualian akses detail tidak membuktikan gate kontrolnya sendiri benar.
  fix: Sertakan categoryRead dalam canCancel atau gate Batal memakai keduanya.

Coverage: Plan T12/T13/N4, README BR1-BR9 dan AC1-AC12, diff 711 baris, kategori helper, permission scopes, gate Incoming,
tes QC dan security evidence.
Limitations: tests not run; expected TS2741 of track fe-1028 excluded.

## Disposition (orchestrator)

F1026-R1 — **accepted**, and widened. The orchestrator's earlier rejection of the worker's F2 is withdrawn. The server
cancel runs `assertReceiveCategory` (`apps/api/src/modules/application/qc/incoming/incoming.service.ts`, "receive":
QC category read + Purchase receive), and `docs/modules/qc/category-scope/ui.md` → Permission matrix allows cancel only to
the QC receiver. Fix: Batal needs `qc:incoming:cancel`, the QC category read key, and the Purchase receive key, with a
failing test first. The summary remark on N4 grants names no failing assertion; no change.
