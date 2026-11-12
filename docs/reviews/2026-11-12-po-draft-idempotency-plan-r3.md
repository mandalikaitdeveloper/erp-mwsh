# PLAN review r3 — po-draft-idempotency

- Reviewed commit: 239ddaa34aa290aa2600e2263eb30c24d3cef0d8
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reply

Verdict: REVISE  
Summary: **[Certain]** F1–F4 dari r1 dan r2 sudah ditangani. Masih ada celah verifikasi izin replay: tes dapat mendapat 403 dari middleware route sebelum menguji pemeriksaan izin baca di jalur replay.

Findings:
- id: F1
  severity: medium
  rule: S01, S05, T08
  path: docs/plans/2026-11-12-po-draft-idempotency.md:28
  evidence: AC7 hanya mensyaratkan replay oleh aktor tanpa izin baca menghasilkan 403. Route tetap mensyaratkan izin tulis (`apps/api/src/modules/application/purchase/po/po.route.ts:94`). Jika fixture tidak memiliki izin tulis, middleware dapat menolak request sebelum service menguji izin baca saat replay.
  fix: Tegaskan AC7 memakai aktor yang punya izin tulis untuk kategori PO tersebut, tetapi tidak punya izin baca; pastikan request yang diuji adalah replay dengan key yang sudah tersimpan.

- id: F2
  severity: low
  rule: T02
  path: docs/plans/2026-11-12-po-draft-idempotency.md:28
  evidence: Rencana menyatakan caller tes yang dirujuk sudah mengirim key. Contohnya, `po.routes.test.ts:249-258` dan `:276` mengirim POST tanpa `idempotency_key`; `:1144-1156` menjalankan tes paralel tanpa key. T3 mencakup file tes ini, tetapi tidak menyebut pembaruan semua caller tersebut secara eksplisit.
  fix: Nyatakan T3 memperbarui semua POST create yang terdampak, termasuk helper dan tes paralel, lalu verifikasi seluruh tes PO tetap mempertahankan tujuan assertions-nya.

- id: F3
  severity: low
  rule: -
  path: docs/modules/purchase/po-draft-idempotency/README.md:6
  evidence: README menyatakan `Plans: none yet`, sedangkan rencana terkait tersedia di `docs/plans/2026-11-12-po-draft-idempotency.md`.
  fix: Tautkan rencana tersebut pada baris `Plans`.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, prompt review, review r1/r2, semua dokumen modul target, indeks modul, seluruh rencana, katalog backend/frontend, `docs/DESIGN.md` bagian Screen Patterns dan DS-W03, testing policy, route/controller/service PO, Add To PO service, helper idempotency, model Prisma, shared schema dan tesnya, hook/editor frontend, tes route PO, serta script dan konfigurasi glob tes. BR1–BR11 dan AC1–AC10 dipetakan ke verifikasi; F1–F4 dinyatakan tertutup di disposition r1/r2; kepemilikan file, dependensi, contract lock, SOP decisions, hash, race, N+1, serta klaim Codebase findings diperiksa. Jalur tes API cocok dengan script `bun test`; jalur hook cocok dengan glob logic Vitest; jalur komponen cocok dengan glob UI Vitest.

### Coverage (owasp.md)
- Idempotency: not found; rencana mencakup key UUID, scope actor, hash tanpa key, transaksi, replay, konflik, serta uji paralel dan form.
- Race conditions: not found; T2 menguji dua request paralel dan satu PO; scope lock serta unique constraint dicantumkan.
- N+1: not found; perubahan menambah lookup per request, tanpa query per baris atau loop.
- A01 Access control / API1 / API5 / API7: found: F1; AC7 tidak memastikan middleware melewati izin tulis agar pemeriksaan baca replay teruji.
- A02 Misconfiguration / API8: n/a; tidak ada perubahan konfigurasi, CORS, header, atau body limit.
- A03 Supply chain: n/a; tidak ada dependensi baru.
- A04 Cryptography: not found; rencana memakai helper SHA-256 yang ada, tanpa secret baru.
- A05 Injection: not found; rencana memakai pola advisory lock bertag; tidak ada SQL dinamis atau HTML baru.
- A06 Insecure design / API6: not found; abuse cases mencakup submit ganda, reuse key, scope actor, dan izin baca.
- A07 Authentication / API2: not found; autentikasi tidak berubah; T3 mempertahankan pemeriksaan 401.
- A08 Data integrity: not found; key ditulis dalam transaksi PO; replay tidak menulis activity log kedua; perubahan posted record tidak direncanakan.
- A09 Logging and alerting: not found; AC2 memeriksa satu activity `CREATE`; kebutuhan alerting tidak berubah.
- A10 Exceptional conditions: not found; verifikasi mencakup konflik, kegagalan transaksi, 400, dan 403.
- API3 Object properties: not found; input memakai schema bersama dan tidak menambah authority dari client.
- API4 Resource consumption: not found; tidak ada endpoint baru atau pekerjaan besar; batas array yang ada tetap berlaku.
- API9 Inventory: not found; T6 memperbarui request Postman dan menjalankan validator koleksi.
- API10 Third-party APIs: n/a; tidak ada API pihak ketiga baru.

Limitations: **[Certain]** HEAD cocok dengan commit `239ddaa34aa290aa2600e2263eb30c24d3cef0d8`. Saya tidak menjalankan tes atau gate sesuai instruksi; penilaian terbatas pada kelengkapan rencana dan bukti kode yang dibaca.

## Dispositions

- F1: accepted. T3 AC7 now names an actor with `:write` and without `:read`, and a stored key with the same body, so the 403 comes from the replay read check.
- F2: accepted. T3 lists every existing create caller, the parallel test keeps one key per call, and a grep proves no keyless create POST remains.
- F3: accepted. README `Plans:` links the plan.

Round 3 is the cap. Every accepted finding is fixed, so a scope-limited r4 (fix-only) runs on the fix diff (review-loop step 7).
