# CODE review chore/wosa-follow-ups, round 2 fix-only — wosa follow-ups

Reviewed commit: f323517f (main checkout, branch chore/wosa-follow-ups) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: `b87f189c..f323517f` without `docs/reviews/`, 6 files plus `bun.lock`

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] F1 dan F4 fixed. F2 masih melewatkan penolakan form; F3 memperbaiki urutan kelas, tetapi melewatkan pewarisan background antarvariant.

Round-1 status:

- F1: fixed — `package.json:10` tidak lagi memuat override `deepmerge-ts`. `bun.lock:419` meminta `7.1.5`; `bun.lock:997` menyelesaikan versi sama.
- F2: partly — `po-form-wo-reason.test.ts:24` memeriksa `success`. Namun, `po-editor.test.tsx:267` hanya memeriksa subset path error.
- F3: partly — `palette.arch.test.ts:19` menghapus ketergantungan urutan kelas. Pemisahan variant pada baris 23–27 masih melewatkan background yang diwarisi.
- F4: fixed — `docs/modules/purchase/wo-single-approval/ui.md:32` membedakan kondisi tampil dan wajib. Sesuai `po-line-editor.tsx:338`, `po.form.schema.ts:76`, dan `po.service.ts:981`.

Findings:

- id: F2
  severity: medium
  rule: T07
  path: apps/web/src/test/purchase/po/components/po-editor.test.tsx:267
  evidence: Assertion hanya menerima path berawalan `items.0.`. Penolakan quantity berbeda melalui path `items`, `items.0`, atau root tetap membuat kedua assertion lolos. Tes terpisah memakai fixture berbeda, sehingga tidak membuktikan fixture editor diterima.
  fix: Tambahkan `expect(result.success).toBe(true)` pada kasus editor, sesuai permintaan round 1.

- id: F3
  severity: low
  rule: FU02
  path: apps/web/src/test/arch/palette.arch.test.ts:27
  evidence: `bg-warning/10 text-warning hover:text-warning-foreground` menghasilkan `false`. Kelompok dasar memiliki tint tanpa foreground putih; kelompok hover memiliki foreground putih tanpa background. Saat hover, background tetap tint sehingga teks putih tidak terbaca.
  fix: Perhitungkan background dasar yang tetap berlaku pada variant. Tambahkan regresi kasus tersebut; pertahankan kasus hover dengan background solid sebagai valid.

Coverage:

(apps/web/src/test/arch/palette.arch.test.ts: 80 lines)  
(apps/web/src/test/purchase/po/components/po-editor.test.tsx: 1964 lines)  
(apps/web/src/test/purchase/po/po-form-wo-reason.test.ts: 30 lines)  
(docs/lessons/L066-prisma-minor-changes-error-meta.md: 30 lines)  
(docs/modules/purchase/wo-single-approval/ui.md: 73 lines)  
(package.json: 46 lines)

Konteks dibaca: `AGENTS.md` penuh; `CLAUDE.md`; `.agents/prompt-review.md` penuh; `.agents/skills/frontend-code-review/SKILL.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `.agents/skills/backend-dev-flow/references/rules/owasp.md`; `docs/conventions/testing-policy.md`; `docs/product-context.md`; `docs/reviews/2026-11-02-wosa-follow-ups-code-r1.md`; `po.form.schema.ts` penuh; `po-line-editor.tsx` penuh; `po.service.ts:960–1005`; `bun.lock:125–155,390–435,980–1005`.

Ketiga input dibaca penuh: `/tmp/wosa-fu-review/r2-files.txt`, `/tmp/wosa-fu-review/r2.diff`, `/tmp/wosa-fu-review/r2-spec.md`.

Cakupan OWASP, terbatas fix diff:

- Idempotency: n/a; tidak ada perubahan mutation.
- Race conditions: n/a; tidak ada perubahan transaksi.
- N+1: n/a; tidak ada perubahan query/API.
- A01 Access control / API1 / API5 / API7: n/a; akses dan URL tidak berubah. Tenant isolation: n/a, S09.
- A02 Misconfiguration / API8: n/a; konfigurasi keamanan tidak berubah.
- A03 Supply chain: not found; override dihapus, versi memenuhi konsumen.
- A04 Cryptography: n/a; tidak berubah.
- A05 Injection: n/a; tidak ada perubahan sink.
- A06 Insecure design / API6: n/a; business flow tidak berubah.
- A07 Authentication / API2: n/a; tidak berubah.
- A08 Data integrity: n/a; tidak ada perubahan write.
- A09 Logging and alerting: n/a; tidak berubah.
- A10 Exceptional conditions: n/a; error handling produksi tidak berubah.
- API3 Object properties: n/a; kontrak tidak berubah.
- API4 Resource consumption: n/a; batas request tidak berubah.
- API9 Inventory: n/a; endpoint tidak berubah.
- API10 Third-party APIs: n/a; konsumsi API tidak berubah.

Limitations: Tanpa git, identitas checkout mengikuti input penulis. Tes, gate, browser, dan audit tidak dijalankan sesuai instruksi. Bukti GREEN mengikuti record penulis; bukan verifikasi mandiri. `RTK.md` tidak ditemukan.
## Disposition (author)

- F2 (medium, T07): accepted. `po-editor.test.tsx` asserts no issue at all and `result.success === true` for its own
  fixture. RED with the old client rule restored: the editor case fails (1 fail) and `po-form-wo-reason.test.ts` fails;
  the schema was restored after (diff empty). GREEN 1/1 and 2/2.
- F3 (low): accepted. A variant now keeps the base background and text unless it sets its own. Three new cases:
  `bg-warning/10 text-warning hover:text-warning-foreground` → flagged; `bg-warning hover:bg-warning/10 hover:text-warning`
  → allowed; `bg-warning text-warning-foreground hover:bg-warning/10` → flagged. RED with inheritance disabled: 1 fail;
  restored. GREEN 10/10; no source file newly flagged.

Verification after the fixes: web gate (arch 10, logic 2082) ✓.
