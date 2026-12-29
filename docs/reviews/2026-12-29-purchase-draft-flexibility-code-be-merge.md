# CODE review: purchase draft flexibility, track be-merge

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T27, T28, T29, T30)
- Track branch: `feature/purchase-draft-flexibility-be-merge`, base `d98af10130` (Fork SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `e02a137b11` (round 1)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `e02a137b11` | bm1-s1, bm1-s2 | APPROVED | – |

No findings in either slice. Integration items stay with the orchestrator: lift `lockDraftsOrStale` into the basis lock helper and make basis `recomputeDraft` sequential.

## Reviewer output (verbatim)

### bm1-s1

```text
Verdict: APPROVED  
Summary: Tidak ada temuan terbuka pada slice T27–T28. Implementasi merge, aturan penguncian, idempotensi, pencatatan riwayat, dan pengujian yang diperiksa selaras dengan cakupan yang diminta.

Findings:
- Tidak ada.

Coverage: Kode service merge, route, controller, schema, dan mount route; tes service, route, dan race; bagian diff slice ini; baris T27–T28 dan catatan terkait di plan; README, api.md, flow.md, dan data.md; bukti keamanan; aturan backend untuk arsitektur, transaksi, concurrency, scope, idempotensi, dan tes; kebijakan testing. Memeriksa skenario BR7–BR24 yang diminta, invariant total WO, kunci `differences[].field`, urutan lock, riwayat `DRAFT_MERGED`, unit events, replay, serta race merge dan submit.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku runtime terhadap database; penilaian berdasarkan sumber dan tes yang tersedia.
```

### bm1-s2

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka pada slice T29–T30. Rute, pemeriksaan scope, logging, batas request, urutan mount, dan cakupan tes cocok dengan kontrak yang diperiksa.

Findings:
- None.

Coverage: `merge.route.ts`, `merge.controller.ts`, `merge.schema.ts`, pemeriksaan `assertDraftsInWriteScope`, mount di `po.route.ts`, `merge.routes.test.ts`, baris T29–T30 pada plan, serta bagian relevan README, api.md, flow.md, data.md, dan bukti security. Memeriksa validasi dan izin sebelum handler, respons `sendSuccess`, logging mutasi/replay/refusal, kasus 401/403/AB2/AB4/AB9, batas reason 500, dan urutan rute. Cakupan OWASP pada bukti security diperiksa untuk A01–A10 dan API1–API10; juga menilai idempotensi, race, serta N+1 terhadap source dan tes.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa file di luar target slice atau mengonfirmasi hasil tes yang tercatat dalam bukti security.
```
