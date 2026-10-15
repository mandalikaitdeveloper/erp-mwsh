# Orchestrated Pipeline Prompt

Use this template to start the multi-agent development flow from one prompt.
The coordinator (Claude) runs `docs/ai-development-flow.md` end to end with
two human sessions; the `orchestrated-pipeline` skill owns the procedure.
Replace bracketed values.

## When to use

| Situation | Use |
|---|---|
| Feature that touches BE and FE, you want brainstorming + spec + plan with you, then zero-touch execution and cross-agent review | this prompt |
| Fast-path change (`docs/ai-development-flow.md` §3.1) | no pipeline; edit directly |
| You want to approve every layer by hand without delegation | `.agents/prompt-execution.md` with STEP-BY-STEP |

## Where to open the coordinator

| Coordinator terminal | Transport available |
|---|---|
| Claude launched from an Orca worktree terminal (`ORCA_TERMINAL_HANDLE` is set) | `orca` or `cli` |
| Claude launched from a plain terminal | `cli` only |

With `orca`, workers run as supervised Orca terminals in the same worktree
(`worker-start` / `check --wait` / `worker-release`). With `cli`, workers are
non-interactive CLI launches from the coordinator shell. The reviewer is
always a read-only `codex exec` launch, whatever the transport.

## Prompt

```text
Jalankan orchestrated pipeline untuk fitur berikut.

Fitur:
- [satu kalimat tujuan fitur, atau path spec/plan yang sudah ada]

Preferensi (boleh kosong, akan ditanya di sesi 1):
- Transport: [orca | cli | "deteksi dan usulkan"]
- BE executor: [claude:<model> | codex:<model> | opencode:<provider/model>]
- FE executor: [agy:<model>]
- Reviewer: [codex:<model>]
- Review cap: [5]
- Worktree: [current | terpisah per track]

Wajib:
1. Load skill `orchestrated-pipeline` dan baca tiga referensinya. Ikuti
   `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `docs/ai-development-flow.md`;
   untuk product-domain baca `docs/product-context.md`.
2. Sesi 1 interaktif: `start-feature` → `brainstorming` → spec → review spec
   oleh reviewer (`.agents/prompt-review.md`, tahap SPEC) → saya approve →
   `writing-plans` → review plan (tahap PLAN) → saya approve → saya pilih
   execution mode dan isi `Execution Context` plan.
3. Transport: jika "deteksi dan usulkan", periksa `ORCA_TERMINAL_HANDLE` dan
   `orca status --json`, lalu USULKAN `orca` atau `cli`. Jangan tetapkan
   sendiri; saya yang mengisi field `Transport` di Execution Context.
4. Readiness check sebelum P1: setiap baris agent yang dipilih harus punya
   smoke test lulus di `references/transports.md` pada mesin ini. Jika tidak,
   berhenti dan laporkan; jangan menebak flag izin yang lebih longgar.
5. Zero-touch sesudahnya (mode FULL): contract lock → fan-out BE ‖ FE dengan
   worker spec dari `references/worker-spec.md` → security checkpoint →
   review loop kode per track dan whole-branch (`references/review-loop.md`,
   cap sesuai Execution Context) → gate → push → PR.
6. Berhenti ke saya hanya sesuai stop rules skill: field Execution Context
   kosong, verdict BLOCKED, temuan high/medium terbuka setelah cap, worker
   `failed`, worker tersangkut prompt izin, baseline gagal, aksi destruktif,
   blocker eksternal.
7. Sesi 2: laporan dalam format "Pipeline report" skill (ledger verifikasi,
   ronde review, temuan terbuka, risiko diterima, link PR) lalu tunggu
   keputusan saya: merge / revisi / tutup.

Mulai dengan: branch/status saat ini, terminal (Orca atau bukan), agent CLI
yang terpasang, dan pertanyaan brainstorming pertama.
```

## Coordinator response contract

- Session 1 never skips spec approval, plan approval, or mode selection.
- Transport, executors, reviewer, and cap come from the user's Execution
  Context, never from detection alone or from the previous run.
- A transport row without a passing smoke test stops in session 1.
- Reviewer verdicts replace human go-aheads only as `docs/ai-development-flow.md`
  §3 states for `Executor: orchestrated-pipeline`.
- The final report names, per track and per review round, the commit, the
  command, the exit result, and the evidence path; a missing probe or an
  unverified transport is reported as such, not as success.
