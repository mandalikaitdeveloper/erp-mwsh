# Purchase Receipt Flow — PLAN review r1

- Reviewed commit: `a920943c3`; full plan and module docs
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Plan belum siap disetujui. Ada konflik kepemilikan berkas dan jalur yang salah; verifikasi juga belum mencakup semua panggilan field yang dihapus serta uji idempotensi dan konkurensi yang diwajibkan.

Findings:
- id: P1-F1
  severity: medium
  rule: §6.2; feature-plan Ownership rules
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:25
  evidence: T1 menugaskan `apps/api/src/modules/application/purchase/po/po.service.ts` ke track `contract`, dan T7 menugaskan berkas yang sama ke track `be` (baris 31). Contract lock harus menulis tanpa berkas di `apps/api/src/`; dua track juga tidak boleh berbagi berkas.
  fix: Tetapkan satu pemilik untuk `po.service.ts`. Selaraskan perubahan field dengan batas contract lock dan verifikasi typecheck pada urutan hand-off.

- id: P1-F2
  severity: medium
  rule: feature-plan Ownership rules, L055; §6.2
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:25
  evidence: T1 mencantumkan path FE `apps/web/src/features/purchase/po/po-form-payload.ts` dan `po.form.schema.ts`, tetapi berkas sebenarnya berada di `apps/web/src/features/purchase/po/components/form/`. Penghapusan field juga memengaruhi `po-wizard-steps.ts:26`, `po-form-path.ts:5`, `po-wizard-summary-step.tsx:19`, `use-clear-warehouse-error.ts:13`, `use-incomplete-keys.ts:32`, dan `po-draft-diff.ts:80`. T14 hanya mencantumkan editor, line editor, dan defaults.
  fix: Cantumkan path sebenarnya dan tetapkan pemilik serta task untuk semua pemanggil field yang dihapus. Pastikan verifikasi contract lock mencakup typecheck setelah perbaikan.

- id: P1-F3
  severity: medium
  rule: feature-plan Ownership rules; README C9
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:31
  evidence: T7 dan tabel Ownership baris 58 menunjuk `apps/api/src/modules/application/integration/purchase-order/`, yang tidak ada. Service aktual berada di `apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:71`. README C9 menyatakan integrasi membaca tujuan PO dan mengembalikan `null` untuk PO baru.
  fix: Ganti path T7 dan ownership dengan lokasi aktual. Tambahkan verifikasi bahwa respons integrasi untuk PO baru tetap sesuai kontrak.

- id: P1-F4
  severity: medium
  rule: Backend T08; S11
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:28
  evidence: T4 menguji kedatangan ganda dan T6 menguji tindak lanjut ganda, tetapi Verification tidak menyebut replay dengan key dan payload sama, konflik 409 saat payload berbeda, atau pemanggilan paralel dengan key sama. Rule T08 mewajibkan ketiganya untuk setiap endpoint S11.
  fix: Tambahkan kasus replay, payload berbeda, dan paralel untuk endpoint kedatangan serta tindak lanjut REJECT.

- id: P1-F5
  severity: medium
  rule: Backend T07; D12–D14
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:29
  evidence: T4 menyebut kedatangan paralel dan T6 menyebut hasil tindak lanjut paralel. T5 mencakup receive dan count tanpa uji paralel; T6 mencakup koreksi yang membatalkan follow-up tanpa uji paralel. Rule T07 meminta uji konkurensi untuk setiap fungsi yang mengubah status atau stok.
  fix: Daftarkan uji paralel atau race deterministik untuk receive, count, decision, correction, dan pembatalan yang mengubah arrival room atau coverage. Tegaskan invariant yang diperiksa tiap uji.

- id: P1-F6
  severity: low
  rule: feature-plan Task rules 3; testing-policy §Scope
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:25
  evidence: T1 mencantumkan tes schema dengan `(+ test)`, tetapi Verification hanya menyatakan tes migrasi berjalan red lalu green. Shared Zod contracts wajib diuji RED → GREEN.
  fix: Nyatakan bahwa tes schema shared juga gagal sebelum implementasi dan lulus sesudahnya.

- id: P1-F7
  severity: low
  rule: feature-plan Task rules, Verification
  path: docs/plans/2026-11-21-purchase-receipt-flow.md:41
  evidence: T17 menulis “Postman validator” tanpa perintah. Script yang tersedia adalah `postman:validate` pada `apps/api/package.json:30`.
  fix: Cantumkan perintah validasi Postman yang dijalankan dari repo.

Coverage: AGENTS.md, CLAUDE.md, `docs/ai-development-flow.md` §2, §5, §6, §7, `.agents/skills/feature-plan/SKILL.md`, product context, testing policy, katalog aturan backend/frontend, seluruh plan, seluruh lima module docs, dan review DESIGN r3. Saya memeriksa skema Prisma, coverage, QC incoming, PO service, handover, integration service, serta pemanggil FE untuk field tujuan.

Limitations: Indeks CodeGraph tidak tersedia, jadi saya memakai pencarian dan pembacaan sumber langsung. Saya tidak menjalankan tes karena ini review plan baca-saja.
```

## Dispositions

- P1-F1: Accepted. T1 keeps `destination_warehouse_slug` in the PO request schemas, marked deprecated (N5); T1 writes nothing under `apps/api/src/` or `apps/web/src/`. T7 makes the server ignore the field; `po.service.ts` has one owner (T7). api.md and ui.md say "deprecated, accepted and ignored" instead of "removed".
- P1-F2: Accepted. T14 lists the real paths in `apps/web/src/features/purchase/po/components/form/` and every web caller (`po-wizard-steps.ts`, `po-form-path.ts`, `po-wizard-summary-step.tsx`, `use-clear-warehouse-error.ts`, `use-incomplete-keys.ts`, `po-draft-diff.ts`, `po-incomplete.ts`). T13 lists the handover and incoming web files that read a destination that may now be null. Because the field stays accepted, the contract lock breaks no caller type.
- P1-F3: Accepted. T7 and the Ownership table use `apps/api/src/modules/integration/purchase-order/`; T7 verifies `destination_warehouse: null` for a new PO in the integration response.
- P1-F4: Accepted. T4 and T6 add the three T08 cases: replay with the same key and payload, same key with another payload 409, same key in parallel with one effect.
- P1-F5: Accepted. T4 adds a QC cancel racing a second arrival; T5 adds receive racing an arrival, count racing a remainder cancel, two counts of one lot; T6 adds a decision correction racing a REPLACE follow-up. Each names its invariant.
- P1-F6: Accepted. T1 Verification states the new and changed shared schema tests run red then green.
- P1-F7: Accepted. T17 runs `bun run --cwd apps/api postman:validate`.
