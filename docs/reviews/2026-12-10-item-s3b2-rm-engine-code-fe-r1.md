# CODE review fe r1 — item S3b-2 RM engine

- Reviewed commit: 7e0d5a7fc (fe, diff 48310b0e8..7e0d5a7fc)
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`

## Reply

Verdict: REVISE  
Summary: [Certain] Perubahan daftar dan alur dialog hasil sesuai perilaku yang diminta, dan tes baru memeriksa baris item serta daftar SKU yang dilewati. Bukti keamanan mencatat commit yang berbeda dari commit tinjauan ini, dan baris SKU memakai key yang mungkin tidak unik.

Findings:
- id: F1
  severity: medium
  rule: T17 Verification
  path: docs/reviews/2026-12-10-item-s3b2-rm-engine-fe-security.md:7
  evidence: Bukti mencatat “first review ... `a13b8f352`”, sedangkan commit yang ditinjau adalah `7e0d5a7fc`. Plan T17 meminta tes terdampak dan typecheck lulus; ledger yang dibaca tidak memuat hasil T16 atau T17.
  fix: Perbarui bukti dengan commit yang ditinjau dan catat hasil verifikasi T16/T17 untuk commit tersebut.
- id: F2
  severity: low
  rule: FT08
  path: apps/web/src/features/forecast/rm/components/run-dialog.tsx:170-171
  evidence: Daftar memakai `key={sku}`. Jika respons berisi SKU duplikat, React menerima key duplikat; bukti keamanan juga mencatat risiko ini sebagai N1.
  fix: Gunakan key stabil dari ID item pada respons. Jika kontrak hanya menyediakan SKU, pastikan keunikannya dijamin atau tangani duplikat sebelum merender.

Coverage: Diff, file daftar dan dialog, tes identitas dan dialog, aturan frontend, DS-M01, T16 Verification, AC32, dan bukti keamanan. Saya menilai jalur dialog untuk hasil dengan dan tanpa item terlewati serta penutupan manual dan timer otomatis.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak dapat memverifikasi klaim RED/GREEN, typecheck, parity, atau tampilan visual dari artefak yang dibaca.
## Dispositions

- F1 (medium): rejected. `git diff --stat a13b8f352..7e0d5a7fc` touches only `docs/reviews/2026-12-10-item-s3b2-rm-engine-fe-security.md` (the evidence file itself), so the security review of `a13b8f352` covers every code line of `7e0d5a7fc`. The T16 and T17 results are in the plan ledger on `feature/item-s3b2-rm-engine` (rows "launch | T16, T17 security" and "security disposition | T17"); only the orchestrator writes the ledger, and the fe worktree holds the plan at the Fork SHA. The O7 baseline compares the evidence `Re-review:` line with the final `check:security` output (orchestrator O7 step 1).
- F2 (low): rejected. `skipped_items` holds item SKUs, and `Item.sku` is `@unique` (`apps/api/prisma/schema.prisma`, model Item); the engine adds one entry per skipped item. React keys stay unique.
