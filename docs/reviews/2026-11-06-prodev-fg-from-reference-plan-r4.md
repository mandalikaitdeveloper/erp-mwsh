# Prodev FG from reference — PLAN review r4

Date: 2026-11-06
Stage: PLAN
Reviewed commit: 8585adae (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous rounds: [r1](2026-11-06-prodev-fg-from-reference-plan-r1.md) to [r3](2026-11-06-prodev-fg-from-reference-plan-r3.md)

## Reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Verifikasi melewatkan satu fixture Projection lama yang akan terdampak perubahan kontrak. T5 dan T6 juga memakai enqueue sheet sync tanpa mencantumkan skill `backend-jobs`.

Findings:
- id: F1
  severity: medium
  rule: L055, feature-plan checklist
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:34-35
  evidence: T5 mengubah kontrak `projectionService.create`, tetapi Files tidak mencantumkan `apps/api/src/test/prodev/forecast/forecast.service.test.ts`. Fixture di baris 40–52 masih mengirim `group_name` dan `fg_slug`, lalu memanggil `projectionService.create`; verifikasi T6 menjalankan seluruh `src/test/prodev`.
  fix: Cantumkan file tersebut pada Files T5 dan ubah fixture agar memakai kontrak baru.
- id: F2
  severity: low
  rule: feature-plan task rules
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:34-35
  evidence: T5 dan T6 menjadwalkan enqueue FG sheet setelah commit, termasuk penanganan kegagalan enqueue sesuai N5 dan BR27. REQUIRED SKILL keduanya tidak mencantumkan `backend-jobs`.
  fix: Tambahkan `backend-jobs` ke REQUIRED SKILL T5 dan T6.

Coverage: Membaca AGENTS.md, CLAUDE.md, product-context, flow §6, plan, lima dokumen Prodev, feature-plan, prompt-review, laporan plan r1–r3, dan fix diff. Memetakan BR1, BR17, BR23–BR27; AC1, AC2, AC22–AC32; AB1, AB15–AB19; ownership, contract SHA, task order, skill, verification, caller slug/sheet queue, serta fixture Projection yang ditemukan lewat pencarian. Memeriksa katalog backend/frontend dan testing policy, termasuk catatan N1–N7 terhadap E03, D09, D12–D14, J02, A02, A08, dan H06.

- Idempotency: n/a; perubahan FG ini bukan posting stok, uang, atau dokumen. Upsert Work Order tetap memakai kunci idempotensi.
- Race conditions: not found; plan mencantumkan skenario kode paralel dan adopsi versus perubahan status FG.
- N+1: not found; plan mencantumkan slug batch, query per halaman, dan assertion panggilan API FE.
- A01 Access control / API1 / API5 / API7: not found; plan mencantumkan `prodev:manage`, tes 401/403, dan pemeriksaan kelayakan grup. Tenant n/a menurut S09; tidak ada URL pengguna baru.
- A02 Misconfiguration / API8: not found; plan mencantumkan validasi ketat dan batas body. Tidak ada perubahan CORS atau route debug yang direncanakan.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; tidak ada perubahan autentikasi atau kriptografi.
- A05 Injection: not found; rencana pemetaan P2002 dan query terparameterisasi tidak menunjukkan risiko injeksi baru.
- A06 Insecure design / API6: not found; abuse cases dan batas 20 FG dipetakan ke verifikasi.
- A07 Authentication / API2: not found; autentikasi tidak berubah dan tes akses tercantum.
- A08 Data integrity: not found; plan menetapkan enqueue setelah commit dan pemulihan melalui resync-all.
- A09 Logging and alerting: not found; log aktivitas dan kegagalan enqueue tercantum; tidak ada perubahan alerting.
- A10 Exceptional conditions: not found; konflik P2002 dan kegagalan enqueue tercakup.
- API3 Object properties: not found; plan memeriksa body ketat dan atribut FG yang disalin server.
- API4 Resource consumption: not found; batas 20 anggota, pagination, batas string, dan body tercakup.
- API9 Inventory: not found; T11 memperbarui koleksi Postman.
- API10 Third-party APIs: n/a; tidak ada konsumsi API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes, gate, atau Git sesuai instruksi. Saya tidak membaca setiap file implementasi yang disebut setiap task; pemeriksaan kode difokuskan pada pemanggil slug/queue dan fixture Projection. Tanpa Git, saya tidak dapat memastikan seluruh working tree identik dengan commit `8585adae`.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted, widened | `forecast.service.test.ts:40-52` builds a create body. A full search (`projectionService.create`, `projectionService.update`, `group_name:` in `apps/api/src/test`, `apps/web/src/test`, `packages/shared/src`) also moved `inventory/fg/prodev-guard.test.ts` and `purchase/po/candidates/prodev-source.fixture.ts` from T6 to T5, the task that changes the create body, so no commit leaves them red. T5 verification now runs all three suites. T7 adds the Projection response fixtures of `ui/list.test.tsx` and `ui/recommendation.test.tsx` (new `group_adopted`) and runs them with `typecheck`. The `group_name` hits under `forecast/` belong to other schemas. |
| F2 (low) | accepted | `backend-jobs` added to T5 and T6. |
