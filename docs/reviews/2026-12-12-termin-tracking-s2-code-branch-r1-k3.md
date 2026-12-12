# CODE review r1 — branch S2, slice k3 — termin-tracking S2

- Reviewed SHA: 230199830 (base 861dfa368)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s2-r1/spec-k3.txt; diff /tmp/purchase-termin-tracking-s2s4/code/branch-s2-r1/k3.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE
Summary: [Likely] Perhitungan finish, penanganan baris legacy, dan pemetaan `AUTO_START` sesuai dokumen. Tes belum membuktikan perilaku race untuk perubahan tahap produksi, padahal tahap adalah state yang ditulis di bawah lock.

Findings:
- id: F1
  severity: medium
  rule: T07, D12, D14
  path: apps/api/src/modules/application/purchase/tracking/tracking.service.ts:566
  evidence: `runSetProduction` memeriksa revisi lalu mengubah tahap produksi. Eksekusi memakai lock PO, tetapi tes produksi yang dibuka hanya menjalankan penyimpanan berurutan; tidak ada skenario dua penulis paralel yang membuktikan satu pemenang dan respons `STALE_VERSION` bagi penulis lain.
  fix: Tambahkan tes race dengan dua permintaan revisi sama yang mencoba mengubah tahap. Pastikan satu perubahan tersimpan, satu menjawab `STALE_VERSION`, dan hanya satu baris jurnal tercatat.

Coverage: `/tmp/purchase-termin-tracking-s2s4/code/branch-s2-r1/k3.diff`; `apps/api/src/modules/application/purchase/tracking/tracking.service.ts`; `apps/api/src/modules/application/purchase/tracking/tracking.shared.ts`; `apps/api/src/modules/application/purchase/internal/tracking-auto-start.shared.ts`; `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`; `apps/api/src/test/purchase/tracking/tracking.fixture.ts`; `apps/api/src/test/purchase/tracking/tracking.routes.test.ts`; `apps/api/src/test/purchase/tracking/tracking.write.test.ts`; `packages/shared/src/purchase/tracking/tracking.schema.ts`; `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts`; `docs/modules/purchase/termin-tracking/{README.md,api.md,data.md,flow.md,ui.md}`; `docs/conventions/testing-policy.md`; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-code-review/SKILL.md`; `.agents/skills/backend-security-review/SKILL.md`; `docs/reviews/2026-12-11-termin-tracking-s2-{be,fe}-security.md`.

Limitations: Tidak menjalankan tes atau perintah jaringan sesuai instruksi. `bun run team:whoami` gagal karena `origin/main` tidak terjangkau; pemeriksaan posisi tim tidak dapat dipastikan.
```

## Dispositions

- F1 (medium) accepted: a race test with two parallel production saves at the same revision: one is stored, the other answers 409 STALE_VERSION, and one journal row exists.
