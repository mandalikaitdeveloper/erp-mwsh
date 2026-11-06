# Prodev FG from reference — PLAN review r5

Date: 2026-11-06
Stage: PLAN (last round of the cap 5)
Reviewed commit: 7107fe11 (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous rounds: [r1](2026-11-06-prodev-fg-from-reference-plan-r1.md) to [r4](2026-11-06-prodev-fg-from-reference-plan-r4.md)

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Perbaikan r1–r4 tercantum dalam plan, dan kriteria bisnis yang diminta memiliki verifikasi. Masih ada celah penanganan konflik slug saat dua Projection dibuat bersamaan, serta task T6 belum mencantumkan skill endpoint yang berlaku.

Findings:
- id: F1
  severity: medium
  rule: E03
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:49-50
  evidence: N3 mengambil slug yang tersedia melalui satu query lalu memilihnya di memori. Slug FG memiliki unique constraint (`apps/api/prisma/schema.prisma:381`), tetapi T5 hanya merencanakan pemetaan P2002 untuk `code` (baris 34). Dua grup berbeda yang namanya dinormalisasi menjadi slug dasar yang sama dapat memilih slug yang sama; salah satu transaksi lalu berisiko gagal sebagai error tak terpetakan.
  fix: Rencanakan retry alokasi slug saat P2002 pada `slug`, lalu verifikasi dua create paralel dengan nama grup berbeda yang menghasilkan slug dasar sama.

- id: F2
  severity: medium
  rule: feature-plan REQUIRED SKILL
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:35
  evidence: T6 mengubah service dan controller untuk endpoint edit, delete, serta detail Projection. Skill `backend-endpoint` berlaku untuk perubahan endpoint dalam modul yang ada, termasuk perubahan controller, service, dan response, tetapi tidak tercantum di REQUIRED SKILL T6.
  fix: Tambahkan `backend-endpoint` ke REQUIRED SKILL T6.

Coverage: AGENTS.md, CLAUDE.md, product-context, flow §6, plan lengkap, lima dokumen Prodev, feature-plan, prompt-review, testing policy, backend/frontend rule catalogs dan OWASP rows. Saya memetakan BR1, BR17, BR23–BR27; AC1, AC2, AC22–AC32; AB1, AB15–AB19; ownership, contract SHA, urutan dependensi, N1–N7, serta disposition r1–r4. Pemeriksaan fixture/caller menemukan file yang disebut r1–r4 dan caller slug/sheet yang direncanakan.

Coverage (owasp.md):
- Idempotency: n/a; perubahan ini tidak memposting stok, uang, atau dokumen; Work Order memakai kunci yang sudah ada.
- Race conditions: found — F1; plan mencakup race kode dan adopsi, tetapi belum race slug.
- N+1: not found; batch slug dan query per halaman tercantum pada T3–T4.
- A01 Access control / API1 / API5 / API7: not found; T4–T6 mencakup permission dan 401/403; tidak ada URL pengguna baru; tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found; body limit dan validasi tercantum; tidak ada perubahan CORS atau header.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; tidak ada perubahan autentikasi, rahasia, atau kriptografi.
- A05 Injection: not found; perubahan SQL/urutan lock tercatat memakai query terparameterisasi.
- A06 Insecure design / API6: not found; abuse cases dan batas anggota dipetakan ke verifikasi.
- A07 Authentication / API2: not found; autentikasi tidak berubah; uji akses endpoint direncanakan.
- A08 Data integrity: not found; log aktivitas dan enqueue setelah commit dengan pemulihan resync direncanakan.
- A09 Logging and alerting: not found; log aktivitas dan kegagalan enqueue diperiksa; alerting tidak berubah.
- A10 Exceptional conditions: found — F1; konflik slug belum memiliki perilaku pemulihan atau pemetaan yang direncanakan.
- API3 Object properties: not found; strict body dan atribut FG yang dihitung server tercakup.
- API4 Resource consumption: not found; batas anggota, pagination, batas string, dan body tercantum.
- API9 Inventory: not found; T11 memperbarui Postman.
- API10 Third-party APIs: n/a; tidak ada API pihak ketiga baru.

Limitations: Saya tidak menjalankan test, gate, atau git sesuai instruksi. Karena git tidak dijalankan, saya tidak dapat memastikan working tree sama dengan commit `7107fe11`.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted | `FinishGood.slug` is unique (`schema.prisma:381`); N3 picked free slugs from one read, so two parallel creates on one base can collide. N3 now lets the unique index decide: P2002 on `slug` reruns the transaction with a new slug read, at most 3 attempts, then 409; P2002 on `code` never retries. T5 verification adds two parallel creates whose group names give one slug base → both 201. |
| F2 (medium) | accepted | `backend-endpoint` added to T6 (edit, delete, and detail responses change). |

The cap is reached with accepted fixes, so a scope-limited verification round r6 runs on the fix diff (`review-loop.md` step 7).
