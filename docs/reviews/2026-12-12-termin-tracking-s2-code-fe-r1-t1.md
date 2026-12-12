# CODE review r1 — track fe-s2, slice t1 — termin-tracking S2

- Reviewed SHA: 523eef515 (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Builder: claude:sonnet
- Spec: /tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/spec-t1.txt; diff /tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/t1.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE
Summary: [Certain] Perubahan form dan konverter mengikuti kontrak S2, dan tes mencakup batas hari serta tanggal estimasi. Formatter tanggal baru menerima tanggal kalender yang tidak valid, meski dokumentasinya menyatakan nilai tidak valid ditampilkan sebagai tanda pisah.

Findings:
- id: F1
  severity: low
  rule: FQ01
  path: apps/web/src/features/purchase/tracking/tracking-format.ts:9
  evidence: `formatDayText("2027-99-99")` menghasilkan `99/99/2027`, karena fungsi hanya mencocokkan pola digit dan tidak memvalidasi tanggal kalender. Dokumentasi fungsi menyebut nilai tidak valid menampilkan tanda pisah.
  fix: Validasi tanggal kalender sebelum memformat, lalu tambahkan tes untuk tanggal yang polanya cocok tetapi tanggalnya tidak valid.

Coverage: Diff `/tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/t1.diff`; `tracking-access.ts`, `tracking-change.ts`, `tracking-form.schema.ts`, `tracking-format.ts`, `fixtures.ts`, `tracking-change.test.ts`, `tracking-form.test.ts`; `.agents/skills/frontend-dev-flow/references/rules.md`; `.agents/skills/frontend-code-review/SKILL.md`; `.agents/skills/frontend-security-review/SKILL.md`; `docs/conventions/testing-policy.md`; `docs/DESIGN.md`; `docs/plans/2026-12-11-termin-tracking-s2-s3.md`; `docs/modules/purchase/termin-tracking/README.md`, `ui.md`, `api.md`, `flow.md`; `docs/reviews/2026-12-11-termin-tracking-s2-fe-security.md`.
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak meninjau backend atau menjalankan pemeriksaan otomatis; race, lock, dan N+1 pada alur pembayaran berada di luar diff frontend ini.
```

## Dispositions

- F1 (low) accepted: `formatDayText` validates the calendar date (round trip) and shows "-" for an invalid one; add the test.
