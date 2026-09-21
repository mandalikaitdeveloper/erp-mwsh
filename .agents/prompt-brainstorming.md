# Brainstorming And Planning Prompt

Use this template with Claude CLI when starting a feature, bugfix, module, or
behavior change. Replace bracketed values. Delete unused reference lines.

```text
Saya ingin merancang [fitur/module/bugfix] dengan scope: [scope singkat].

Tujuan bisnis/pengguna:
- [masalah yang ingin diselesaikan]
- [hasil yang harus terlihat oleh user/system]

Scope awal:
- Backend: [ya/tidak/belum tahu]
- Frontend: [ya/tidak/belum tahu]
- Shared contract/database/integrasi: [jelaskan atau belum tahu]
- Non-goals: [yang sengaja tidak dikerjakan]

Reference yang tersedia:
- Spec/PRD/domain docs: [path atau kosong]
- Existing module/code: [path atau kosong]
- API/integration docs: [path atau kosong]

Ikuti workflow brainstorming dan planning repository. Wajib:

1. Baca `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`,
   `docs/ai-development-flow.md`. Untuk product-domain, baca
   `docs/product-context.md`.
2. Baca reference yang relevan dan inspeksi struktur code sebelum menyimpulkan.
3. Jangan menulis code, spec, atau plan sebelum context cukup jelas.
4. Tanyakan pertanyaan satu per satu. Jangan membuat daftar pertanyaan panjang.
5. Sesuaikan pertanyaan dengan scope. Pilih hanya pertanyaan yang belum terjawab
   dari code/docs/context.
6. Jangan tanyakan execution mode pada tahap brainstorming atau planning.
   Mode dipilih setelah plan selesai dan disetujui.
7. Setelah context cukup, tawarkan 2-3 pendekatan dengan trade-off dan
   rekomendasi.
8. Presentasikan design bertahap. Tunggu persetujuan saya.
9. Setelah design disetujui, tulis spec ke
   `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`.
10. Review spec: scope, konsistensi, placeholder, dependency, security,
    testing, SOP, dan acceptance criteria.
11. Minta saya review spec. Jangan lanjut sebelum saya menyetujui.
12. Setelah spec disetujui, buat implementation plan melalui
    `superpowers:writing-plans`. Plan wajib punya task kecil, dependency,
    required skill, test gate, dan:

    ## Execution Context
    - Execution mode: `PENDING`
    - Executor: `PENDING`

13. Setelah plan selesai, baru tampilkan handoff execution:

    Pilih mode execution:
    1. FULL EXECUTION — jalan sampai selesai. Stop hanya blocker nyata.
    2. STEP-BY-STEP — stop setelah setiap phase/layer.

    Catat pilihan saya di plan. Setelah itu baru tanyakan/pilih executor.

Pertanyaan awal harus menguji: problem/outcome, actor dan permission, workflow
utama, data/source of truth, period/state rules, API/UI boundary, edge cases,
security/tenancy, migration/compatibility, testing, dan acceptance criteria —
hanya bila relevan dengan scope.
```

## Agent response contract

- Awali dengan context yang sudah ditemukan.
- Ajukan satu pertanyaan paling penting berikutnya.
- Jangan mengarang requirement yang belum dikonfirmasi.
- Tandai asumsi dengan `ASSUMPTION` dan minta validasi.
- Berhenti sebelum implementasi sampai spec dan plan disetujui.
- Execution mode selalu `PENDING` sampai plan selesai.
