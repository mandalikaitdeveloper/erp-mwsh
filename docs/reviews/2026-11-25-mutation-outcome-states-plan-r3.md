# Review r3 — mutation-outcome-states (DESIGN+PLAN, fix-only)

- scope: fix-only (user-approved exception after the Standard cap; plan → Clarifications → Review r2 session)
- Reviewed SHA: 5f4ee9e42 (delta 06e15f2ea..5f4ee9e42)
- Reviewer: Codex CLI 0.172.0, model `gpt-6.1-sol`, effort `high`, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)

## Reply

Verdict: APPROVED
Summary: [Certain] F1, F3, dan F9 tertutup pada tingkat desain dan plan. Tidak ada temuan high atau medium terbuka; terdapat satu koreksi low pada Verification T10.

Findings:
- id: F10
  severity: low
  rule: "-"
  path: docs/plans/2026-11-25-mutation-outcome-states.md:312
  evidence: Verification menyatakan pencarian seluruh `apps/api/src` menunjukkan kode hanya dilempar melalui callee `command.run`. Namun, `tracking.service.ts:876,880` memanggil `notEditable()` dan `staleRevision()` dari `storeAndArrive`, sebelum `executeArrival`. Klaim tersebut terlalu luas, meskipun jalur create/update shipment memakai pemeriksaan setelah replay.
  fix: Batasi pembuktian eksklusivitas pada endpoint create/update shipment dalam pilot. Telusuri pemanggilan helper terhadap pemeriksaan replay; gunakan `rg` sebagai inventaris lokasi.

Coverage: Review r2 dibaca sebelum seluruh delta, dalam potongan maksimal 150 baris. Diperiksa: BR7, BR15, AC11, AC21, AC23, AC24, Verification T10/T12, N3–N5, ADR keputusan 7–8, serta bagian pending-save dan uncertain-save pada ui.md. Semua sumber wajib diperiksa, termasuk jalur replay, validator, kode error, dan kontrol pembukaan sheet. Ketentuan desain mempertahankan form terkunci dan key pertama setelah penolakan yang tidak membuktikan kegagalan attempt pertama.

Limitations: Review statis terhadap delta yang diberikan untuk commit `5f4ee9e42`. Implementasi dan perilaku runtime belum diverifikasi. Tidak ada berkas diubah, tes dijalankan, atau gate dijalankan.
## Dispositions (author)

| Finding | Disposition | Evidence and fix |
|---|---|---|
| F10 (low) | Accepted; no new round (review-loop step 6) | `tracking.service.ts:876,880` raise `notEditable()` and `staleRevision()` in `storeAndArrive` before the arrival replay. The exclusive-code list is per command, not per module. The T10 Verification text is narrowed in the start-bundle approval commit, and the T10 worker spec carries it: prove exclusivity for the shipment create and update commands by tracing each throw site against the replay check; `rg` is only the inventory |

Loop result: APPROVED at 5f4ee9e42, no open high or medium finding.
