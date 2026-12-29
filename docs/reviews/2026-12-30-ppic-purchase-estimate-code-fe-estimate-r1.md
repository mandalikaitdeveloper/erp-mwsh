# CODE review r1 — fe-estimate track (Estimasi Pembelian)

- Reviewed commit: 927c74fb6a (diff 0596de92fa..927c74fb6a, apps/web)
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-sonnet-5-5 workers T24–T27, orchestrated by claude-opus-5-5)
- Slices: c1fe-s1, c1fe-s2, c1fe-s3
- Result: APPROVED with one low (c1fe-s1-F1, FQ03 Select mock), fixed in a follow-up commit and checked in round 2

## Slice c1fe-s1

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Tes komponen memalsukan primitive Select dari shadcn, sehingga sebagian perilaku kontrol Radix tidak tercakup.

Findings:
- id: c1fe-s1-F1
  severity: low
  rule: FQ03
  path: apps/web/src/test/forecast/recommendation/purchase-estimate/purchase-estimate-page.test.tsx:27
  evidence: Tes memanggil `vi.mock("@/components/ui/select", ...)` dan mengganti Select dengan elemen native. FQ03 melarang mock primitive shadcn pada tes komponen; interaksi serta aksesibilitas Select Radix tidak diuji.
  fix: Hapus mock Select dan uji filter memakai primitive UI asli.

Coverage: Membaca AGENTS.md (skim), `.agents/prompt-review.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-security-review/SKILL.md`, dan `docs/DESIGN.md`. Membaca seluruh diff `/tmp/ppic-purchase-totals/review/c1fe-s1.diff` dalam rentang 1–200, 201–400, 401–600, dan 601–824. Membaca kelima dokumen `docs/modules/forecast/purchase-estimate/` (README.md, ui.md, api.md, data.md, flow.md) serta baris plan T26 secara penuh. Memeriksa tiga komponen halaman, tes halaman, helper state, kontrak/aturan desain terkait, dan perilaku tabel, filter, ringkasan, disabled reason, serta total sisi klien.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perubahan di luar fokus slice ini; route, sidebar, dan route guard milik T42.

## Slice c1fe-s2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium dalam slice ini. CSV, print, format helper, formula escaping, dan caption tanda tangan sesuai fokus review.

Findings:
- Tidak ada.

Coverage: Diff dibaca penuh pada rentang 1–200, 201–400, 401–600, dan 601–784. Memeriksa T25 secara penuh; pencarian T25-fu1 tidak menemukan baris. Memeriksa `AGENTS.md` (skim), `.agents/prompt-review.md`, katalog aturan frontend, checklist code review dan security review frontend, serta bagian DS-P01 dan aturan print di `docs/DESIGN.md`. Memeriksa bagian relevan U11/U12/U13, BR6/BR7/BR8, AC9/AC10/AC11, AB3, dan FS03 pada `docs/modules/forecast/purchase-estimate/{README.md,ui.md,api.md,data.md,flow.md}`; sumber `print-signature.ts` dan `spreadsheet-formula.ts`; serta kode dan tes CSV, print, formatter, dan caption tanda tangan pada diff.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku browser print secara visual; bukti worker menyebut snapshot jsdom dan browser print berada di T42.

## Slice c1fe-s3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada service, query key, parsing URL, helper state, atau read hook dalam slice ini.  

Findings:
- Tidak ada.

Coverage: [Certain] Membaca `AGENTS.md` (skim), `.agents/prompt-review.md`, dan diff lengkap pada rentang 1–200 serta 201–400 (diff berakhir di baris 304). Memeriksa seluruh file yang disentuh diff, katalog `.agents/skills/frontend-dev-flow/references/rules.md`, checklist `.agents/skills/frontend-code-review/` dan `.agents/skills/frontend-security-review/`, serta `docs/DESIGN.md`. Membaca `docs/modules/forecast/purchase-estimate/README.md`, `ui.md`, `api.md`, `data.md`, `flow.md`, baris plan T24, kontrak query dan response terkait di `packages/shared/src/forecast/recommendation/recommendation.schema.ts`, serta `parseListSearch` dan `currentPeriodMonth`.  

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Route, sidebar, dan guard berada di fe-integration T42 dan tidak dinilai pada slice ini.
