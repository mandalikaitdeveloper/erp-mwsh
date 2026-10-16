# RBAC org structure — spec review round 3

Reviewed commit: 77d7b7e8 (spec content from 03bb9735)
Reviewer CLI: codex exec -s read-only (codex-cli 0.162.1)
Model: gpt-6-luna, model_reasoning_effort=high
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Ringkasan: Dua aturan kontrak perlu diperjelas. Pemindahan Divisi dapat menautkan Divisi aktif ke induk tersembunyi, dan pembuatan Posisi serentak dapat memberi rank yang sama saat belum ada Posisi non-system.

Findings:
- id: F1
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:253
  evidence: Aturan `PATCH /divisions/:id` menyebut pemeriksaan siklus, tetapi tidak mewajibkan induk baru ada dan aktif. Skenario: pindahkan Divisi aktif ke induk tersembunyi; `GET /divisions/tree` hanya mengembalikan Divisi aktif.
  fix: Nyatakan bahwa induk baru harus ada dan aktif. Tolak induk yang tidak valid dengan 404, dan kecualikan induk tersembunyi dari pilihan di UI.
- id: F2
  severity: medium
  path: docs/superpowers/specs/2026-10-16-rbac-org-structure-design.md:296
  evidence: `SELECT ... FOR UPDATE` atas Posisi non-system tidak mengunci baris saat set kosong. Dua `POST /positions` serentak dapat sama-sama menghitung rank terbesar sebagai kosong, lalu menyimpan rank `1`; model tidak membatasi rank duplikat (§3, baris 142).
  fix: Gunakan kunci yang tetap tersedia saat set kosong untuk mengurutkan pembuatan dan penyimpanan urutan Posisi. Tambahkan uji integrasi untuk dua pembuatan serentak saat tidak ada Posisi non-system.

Coverage: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, panduan workflow, product context, aturan SOP dan pengujian, prompt review, DESIGN.md, checklist review/security/type-safety/RBAC, spec §§1–14, ulasan ronde 1–2, serta kode RBAC, auth, dan permission yang relevan.
Limitations: Plan belum ada pada tahap SPEC. Saya tidak memeriksa dump production atau isi issue #108–#110; saya memakai ringkasan yang diberikan dan isi spec. Saya tidak menjalankan test atau gate sesuai instruksi.
## Disposition (receiving-code-review)

| Finding | Decision | Evidence and change |
|---|---|---|
| F1 medium — PATCH can attach to a hidden parent | Accepted | The POST row validated the parent; the PATCH row did not. Spec §8 PATCH row now requires an existing, visible parent (404) and sibling-name uniqueness; §9 parent select lists active Divisions only; §10 adds a test. Commit bbb8d815. |
| F2 medium — FOR UPDATE locks nothing when no Position exists | Accepted | Row locks need rows. Spec §8 now uses a global `pg_advisory_xact_lock(POSITION_ORDER)` for create, order, and delete; §10 adds a concurrent-create test on an empty set. Commit bbb8d815. |
