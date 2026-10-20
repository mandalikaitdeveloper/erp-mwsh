# Review — rust-turbo-flow, DESIGN (workflow docs), round 15: final partitioned sweep

- Reviewed commit: 965d0c8d (base 1594b5d5)
- Reviewers: Codex CLI 0.163.0, model gpt-6-luna, reasoning effort high, `codex exec -s read-only`, four parallel sessions, one partition each (A flow/agent docs/process skills; B backend skills; C frontend skills; D cross-track skills, conventions, scripts, settings). Each read every file of its partition.
- Author: Claude Code (claude-opus-5-5)

## Partition A — reviewer reply

```text
Verdict: REVISE

Findings:
- id: F1
  severity: medium
  path: docs/ai-development-flow.md:223
  evidence: Langkah ini menempatkan “backend module re-exports the shared schemas” di dalam urutan contract lock. Keputusan yang mengikat menetapkan re-ekspor backend dilakukan pada tugas BE setelah lock. Ini dapat membuat pemilik lock mengubah `apps/api/src/`, yang juga dilarang oleh aturan kepemilikan di `.agents/skills/feature-plan/SKILL.md:95-101`.
  fix: Hapus re-ekspor backend dari langkah contract lock. Nyatakan bahwa tugas BE melakukan re-ekspor setelah lock.


Limitations: Tidak menjalankan test atau gate, sesuai instruksi. [Certain] HEAD cocok dengan commit `965d0c8d`; tidak ada file yang diubah.
```

## Partition B — reviewer reply

```text
Verdict: REVISE

Findings:

- id: F1
  severity: medium
  path: .agents/skills/backend-endpoint/SKILL.md:8
  evidence: Lines 8–9 say the endpoint contract flows through Hono route types into `apps/web`. The frontend track is required to type against `@erp/shared` DTOs and call the API with `apiFetch`; its route may not exist until the BE merge. This wording could make an agent wait for the route or couple frontend calls to `@erp/api/client`. The same claim appears in `.agents/skills/backend-dev-flow/references/rules/api.md:3`.
  fix: State that `@erp/shared` schemas and DTOs are the frontend contract and are used with `apiFetch`. Treat route-side type checks as post-merge verification.

- id: F2
  severity: medium
  path: .agents/skills/backend-code-review/SKILL.md:8
  evidence: The skill calls code review a fixed gate for every backend feature and says to wait for user approval. The flow says Fast has no code review gate; this instruction can cause an agent to add a gate and stop unnecessarily.
  fix: Limit the fixed gate and approval language to Standard/Full work. Preserve the flow’s rule that Fast has no code review gate.


Limitations: Tidak menjalankan tests atau gates, sesuai instruksi. Saya memeriksa rujukan dan konfigurasi dengan pembacaan saja.
```

## Partition C — reviewer reply

```text
Verdict: REVISE

Findings:

- id: F1
  severity: medium
  path: .agents/skills/frontend-code-review/SKILL.md:8-10
  evidence: Skill ini menetapkan code review sebagai gate tetap untuk setiap fitur frontend. Flow §2.1 menyatakan tier Fast tidak memiliki code review gate, sehingga agen dapat menambah gate yang tidak diwajibkan.
  fix: Batasi gate tetap pada Standard/Full dan Bug yang dieskalasi. Tegaskan bahwa Fast tidak menjalankan code review gate.

- id: F2
  severity: medium
  path: docs/design.rules.json:165-171
  evidence: DS-S01 berstatus `gated` untuk seluruh `apps/web/src/components/**`. Namun perintah verify standar tidak memeriksa `components/ui/**` untuk 6g; script mengecualikannya kecuali diberi `--include-ui`. Akibatnya, perubahan primitive shadcn dapat melewati pemeriksaan radius yang dinyatakan wajib.
  fix: Instruksikan `frontend-verify` menjalankan verify-greps dengan `--include-ui` saat primitive shadcn ditambah atau diubah, atau selaraskan scope DS-S01 dengan cakupan gate.

- id: F3
  severity: low
  path: .agents/skills/frontend-testing/SKILL.md:43
  evidence: Panduan menyebut `scripts/__tests__/frontend-test-partition.test.ts`, tetapi file tersebut tidak ada di repo. Karena itu, klaim bahwa tes tersebut memeriksa pemisahan suite tidak dapat diverifikasi.
  fix: Perbarui referensi ke pemeriksaan yang ada atau hapus klaim tersebut.


Limitations: Review statis saja. Saya tidak menjalankan tes atau gate sesuai instruksi. Saya memeriksa referensi file, skrip, stack ERP, dan `.claude/settings.json`; perintah Playwright tercantum sebagai izin yang memerlukan persetujuan.
```

## Partition D — reviewer reply

```text
Verdict: REVISE

Findings:

- id: F1
  severity: medium
  path: .agents/skills/sheet-sync/SKILL.md:38
  evidence: “Contract task commits these” mencakup nama queue di `apps/api/src/config/queue.ts` dan konfigurasi env di `apps/api/src/config/env.ts`. Keduanya bukan artefak contract lock menurut §6.2. Tabel juga mencantumkan env frontend, meski baris 57–59 kemudian menugaskannya ke FE setelah lock.
  fix: Batasi contract task ke migrasi yang diperlukan, kontrak `@erp/shared`, dan permission keys. Pindahkan konfigurasi queue dan env backend ke tugas BE; env frontend tetap di tugas FE setelah lock.

- id: F2
  severity: medium
  path: docs/testing/import-export-queue.md:38
  evidence: Playbook meminta mock Redis untuk tes pipeline. `AGENTS.md` mensyaratkan tes backend memakai Redis test yang nyata; flow juga menyebut `src/test/setup.ts` mereset Redis.
  fix: Minta tes memakai Redis test terisolasi. Batasi mock atau spy pada operasi queue yang diizinkan, tanpa mengganti Redis.

- id: F3
  severity: medium
  path: .agents/skills/import-pipeline/references/plan-rows.md:19
  evidence: Dokumen menyebut `check-parity --strict` hanya memberi peringatan di FE worktree. `scripts/check-parity.ts` mengubah temuan parity menjadi error saat `--strict` dipakai dan keluar dengan kode 1. Route yang belum digabung memang dapat menyebabkan kegagalan sebelum BE merge.
  fix: Nyatakan bahwa pemeriksaan strict dapat gagal sebelum BE merge; jalankan setelah merge sesuai binding, dan gunakan mode non-strict sebelum itu bila diperlukan.

- id: F4
  severity: medium
  path: docs/testing/import-export-queue.md:28
  evidence: Playbook menetapkan `EXPORT_MAX_ROWS` sebagai cap untuk verifikasi ekspor. Panduan `export-csv` menetapkan `REPORT_MAX_ROWS` melalui `assertReportSize` untuk kode baru dan melarang konstanta modul baru.
  fix: Ganti cap verifikasi dengan `REPORT_MAX_ROWS` dan `assertReportSize`; beri label konstanta lama hanya sebagai detail implementasi legacy.

- id: F5
  severity: low
  path: docs/conventions/architecture-tests.md:12
  evidence: Rujukan `scripts/check-conventions.ts` tidak ada di root. Pemeriksaan backend berada di `apps/api/scripts/check-conventions.ts`; perintah paketnya tersedia sebagai `check:conventions`.
  fix: Perbarui rujukan ke `apps/api/scripts/check-conventions.ts` atau gunakan `bun run --cwd apps/api check:conventions`.


Limitations: Saya mengonfirmasi `HEAD` adalah commit yang ditinjau. Tidak ada file yang diubah; saya tidak menjalankan tes atau gate. Konfigurasi Claude menandai migrasi Prisma sebagai `ask`, bukan `deny`; perintah lain yang relevan di partisi tidak cocok dengan aturan `deny` yang saya periksa.
```

## Author dispositions

- A-F1 (medium) — accepted, fixed. Flow §6.2 step 2: the lock writes nothing under `apps/api/src/`; the `be` track adds the backend re-export.
- B-F1 (medium) — accepted, fixed. `backend-endpoint` intro and `rules/api.md` intro: `@erp/shared` DTOs with `apiFetch` are the frontend contract; route types follow when the route merges.
- B-F2, C-F1 (medium) — accepted, fixed. Both code-review skills: fixed gate on Standard, Full, and Bug; the Fast tier has no code review gate.
- C-F2 (medium) — accepted, fixed. `frontend-verify` step 6 requires `--include-ui` when the diff touches `src/components/ui/**`.
- C-F3 (low) — rejected. `scripts/__tests__/frontend-test-partition.test.ts` exists (`ls scripts/__tests__`).
- D-F1 (medium) — accepted, fixed. `sheet-sync` §2: the contract task commits the shared schemas, enum, Prisma model, and permission keys; queue name and backend env go to `be`, frontend env to `fe`.
- D-F2 (medium) — accepted, fixed. `docs/testing/import-export-queue.md`: real isolated test Redis and Postgres; `spyOn` only for one simulated failure.
- D-F3 (medium) — accepted, fixed. `check-parity --strict` fails (exit 1) before the `be` merge; the `fe` worktree runs `bun run check:parity`. Same wording fixed in `feature-plan` rule 2 and the H07 detail.
- D-F4 (medium) — accepted, fixed. Export cap in the playbook is `REPORT_MAX_ROWS` via `assertReportSize`; per-module constants are legacy.
- D-F5 (low) — accepted, fixed. `architecture-tests.md` points to `apps/api/scripts/check-conventions.ts`.
