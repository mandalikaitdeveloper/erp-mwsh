# Prodev FG from reference — PLAN review r1

Date: 2026-11-06
Stage: PLAN
Reviewed commit: 077007f8 (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Plan ini belum mencantumkan dua test yang memakai kontrak Projection lama. Plan juga belum menetapkan perubahan log aktivitas yang diminta flow modul.

Findings:
- id: F1
  severity: medium
  rule: L055, feature-plan checklist
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:35-36
  evidence: Test `finish.service.test.ts:131-138` membentuk body edit dengan `group_name` dan `fg_slug`; test `use.projection.test.tsx:157-165` membentuk body create dengan `group_name`. Keduanya tidak tercantum di Files T6 atau T7, meski verifikasi menjalankan seluruh test Prodev.
  fix: Cantumkan kedua file pada task pemiliknya dan sesuaikan fixture dengan kontrak baru.

- id: F2
  severity: medium
  rule: S02
  path: docs/modules/prodev/flow.md:18
  evidence: Flow mensyaratkan log aktivitas create memuat kode FG yang dibuat. T5 tidak mencantumkan `projection.controller.ts` atau verifikasi log tersebut. Controller saat ini hanya mencatat jumlah member di `apps/api/src/modules/application/prodev/projection/projection.controller.ts:40`.
  fix: Tambahkan controller ke Files T5 dan verifikasi log memuat kode FG yang dibuat.

- id: F3
  severity: low
  rule: feature-plan task rules
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:32
  evidence: `apps/api/src/test/lib/fg-slug.test.ts` belum ada, tetapi path-nya tidak ditandai sebagai file baru.
  fix: Tandai path test tersebut sebagai `(new)`.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, flow §6, seluruh plan, lima dokumen Prodev, feature-plan skill, prompt-review, backend/frontend rule catalogs, testing policy, dan referensi arsitektur/data/security/API/jobs yang terkait. Saya memetakan BR1, BR17, BR23–BR27, AC1–AC2, AC22–AC32, serta AB1 dan AB15–AB19 ke verifikasi task; memeriksa ownership, urutan kontrak, skenario idempotensi/race/N+1, caller slug dan sheet queue, serta fixture Projection di test terkait. OWASP: Idempotency—tidak ditemukan kebutuhan S11 baru pada perubahan ini; race—skenario paralel kode dan adopsi tercantum; N+1—batch slug dan query per halaman tercantum; A01/API1/API5/API7—permission dan akses tanpa URL pengguna tercakup; A02/API8—batas body tercatat, konfigurasi lain tidak berubah; A03—n/a, tanpa dependensi baru; A04—n/a, tanpa perubahan rahasia atau autentikasi; A05—tidak ditemukan risiko injeksi baru dalam rencana; A06/API6—skenario penyalahgunaan utama dipetakan, dengan gap test F1; A07/API2—route test 401/403 tercantum; A08—gap log aktivitas F2; A09—tidak ada perubahan alerting; A10—pemetaan error dan enqueue yang gagal tercakup; API3—body strict dan atribut server-side tercakup; API4—cap 20 dan batas body tercatat; API9—Postman diperbarui pada T11; API10—n/a, tidak ada perubahan konsumsi API pihak ketiga.  
Limitations: Saya tidak menjalankan test, gate, atau git sesuai instruksi. Saya tidak dapat memverifikasi bahwa isi working tree identik dengan commit `077007f8`.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted | `apps/api/src/test/prodev/projection/finish.service.test.ts` now in T6 Files; `apps/web/src/test/prodev/logic/use.projection.test.tsx` now in T7 Files (L055). |
| F2 (medium) | accepted | `projection.controller.ts:40` logs only the member count. T5 now owns the controller and checks that the create log names the created FG codes; T6 checks that the edit and delete logs name the soft-deleted FG codes (S02). |
| F3 (low) | accepted | `apps/api/src/test/lib/fg-slug.test.ts` marked new in T3. |
