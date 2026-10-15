# Execution Prompt

Use this template with Codex CLI or AGY CLI after approved spec and plan exist.
Replace bracketed values. Execution must not start with missing context or mode.

```text
Saya ingin mengeksekusi implementation plan berikut.

Spec:
- [absolute or repository-relative path]

Plan:
- [absolute or repository-relative path]

Execution CLI:
- [Codex CLI / AGY CLI / orchestrated-pipeline / other]

Ikuti workflow execution repository. Wajib:

1. Baca `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`,
   `docs/ai-development-flow.md`. Untuk product-domain, baca
   `docs/product-context.md`.
2. Baca spec dan plan penuh sebelum menyentuh implementation file.
3. Verifikasi plan punya `Execution Context`. Jika `Executor` bernilai
   `orchestrated-pipeline`, load skill `orchestrated-pipeline` dan pastikan
   `Transport`, `BE executor`, `FE executor`, `Reviewer`, dan `Review cap`
   terisi; field kosong menghentikan eksekusi sama seperti mode kosong.
4. Jika `Execution mode` kosong atau `PENDING`, STOP dan tanyakan:

   Pilih mode execution:
   1. FULL EXECUTION — jalan sampai selesai. Stop hanya blocker nyata.
   2. STEP-BY-STEP — stop setelah setiap phase/layer.

   Jangan menebak mode dari CLI, model, executor, sesi sebelumnya, atau
   keheningan. Catat pilihan saya di `Execution Context` plan.
5. Setiap task yang menulis code/docs wajib memiliki annotation `REQUIRED
   skills` dan `Verification`. Jika annotation hilang, STOP, perbaiki plan,
   dan jangan infer skill dari nama file atau konteks percakapan.
6. Mode dan executor berbeda. Mode mengatur checkpoint; executor mengatur cara
   orkestrasi.
7. Load skill yang diwajibkan plan sebelum mengerjakan task terkait.
8. Jangan mengubah scope/spec/plan untuk menutupi gap. Jika gap material,
   berhenti dan tanyakan.
9. Ikuti TDD dan testing-policy untuk contract, service, hooks, logic, dan BE.
   UI presentation wajib browser/visual verification.
10. Setelah setiap task, jalankan verification task tersebut.
11. FULL: lanjut tanpa approval rutin setelah gate lulus.
12. STEP-BY-STEP: stop setelah setiap phase/layer. Laporkan scope selesai,
    command/result, review, unresolved issue, dan manual verification. Tunggu
    approval eksplisit.
13. Sebelum klaim selesai, jalankan quality gates yang berlaku:
    typecheck, check/lint, test, build, docs, security review, dan browser/API
    verification bila relevan.

Mulai dengan:
- current branch/status
- spec path dan plan path yang dibaca
- mode execution yang tercatat
- executor
- prerequisite/gate yang sudah terpenuhi
- task pertama yang akan dikerjakan
```

## Agent response contract

- Missing spec/plan: stop; minta path atau minta brainstorming/planning.
- Missing mode: stop; tanyakan mode wajib.
- Failed baseline/test: diagnose, jangan skip gate.
- STEP mode: jangan lanjut tanpa approval.
- FULL mode: tetap stop untuk ambiguity material, destructive action,
  missing authority, atau unresolved external blocker.
- Jangan mengklaim selesai tanpa command output baru.
