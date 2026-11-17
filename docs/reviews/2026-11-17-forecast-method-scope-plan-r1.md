# Forecast method scope — PLAN review r1

Reviewed commit: 57247a9ec
Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, `codex exec -s read-only`

```text
Verdict: REVISE  
Summary: [Certain] Plan ini belum memenuhi aturan hand-off FE dan aturan satu path per track. Verifikasi T7 juga belum mencakup endpoint detail, meski BR4/API docs menetapkan aturan safety untuk semua read.

Findings:
- id: F1
  severity: medium
  rule: feature-plan Task rules 0
  path: docs/plans/2026-11-17-forecast-method-scope.md:51
  evidence: T16 mengakhiri grup FE dengan self-review. Setelah itu T17 langsung menjalankan task ARC; tidak ada task hand-off FE, meski aturan mensyaratkan setiap grup posisi berakhir dengan self-review dan hand-off.
  fix: Tambahkan task hand-off FE setelah T16 dan sebelum task ARC T17.

- id: F2
  severity: medium
  rule: feature-plan Ownership rules; ai-development-flow.md §6.3
  path: docs/plans/2026-11-17-forecast-method-scope.md:39
  evidence: T4 menulis `forecast.service.ts` dan `components/index.tsx` sebagai caller. T9 dan T14 juga menulis file yang sama. Ownership table memberi file tersebut kepada track contract sekaligus track BE atau FE.
  fix: Tetapkan satu track pemilik untuk setiap file yang dibagi, lalu susun ulang task atau ownership agar tiap path hanya dimiliki satu track.

- id: F3
  severity: medium
  rule: feature-plan Checklist; L007
  path: docs/plans/2026-11-17-forecast-method-scope.md:42
  evidence: BR4 dan API docs mencakup `GET /forecast/:fg_slug`, tetapi Verifikasi T7 hanya menyebut AC8 dan kasus sort. Detail memanggil `buildForecastResponse` di `forecast.read.shared.ts:557-565`; belum ada verifikasi eksplisit bahwa detail FG Others memberi nilai safety nol.
  fix: Tambahkan test dan Verification untuk detail FG Others di T7, lalu tautkan hasilnya ke BR4.

Coverage: Membaca `AGENTS.md`, `docs/ai-development-flow.md` §5–§7, skill `feature-plan`, semua module docs method-scope, dan seluruh plan. Memeriksa helper model label, caller API dan frontend yang diminta, jalur read dan BOM, caller safety addition, keberadaan file test yang disebut, serta pola glob API dan Vitest.
Limitations: Tidak menjalankan test atau gate sesuai instruksi.```

## Dispositions

- F1: Accepted. Added T17 (FE hand-off); the records and QA tasks move to T18–T23.
- F2: Accepted. T4 writes only `packages/shared`. The four caller lines move to their owning tracks: T7 (both API services), T14 and T15 (web). T4 Verification expects app type errors only at those lines (feature-plan ownership rule, L115 pattern).
- F3: Accepted. T7 Verification now names the `GET /forecast/:fg_slug` detail of an FG Others.

Candidate lessons: F2 — a solo contract task that also fixes app callers shares files with the tracks; the ownership rule wins over the L115 solo shortcut. Record after the fix lands if the pattern repeats.
