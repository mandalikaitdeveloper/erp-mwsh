# Cross-Agent Review Prompt

Use this template to have a second agent from a different model family (Codex
CLI, Claude Code, or AGY CLI) review work produced by another agent. The goal is
an independent reviewer whose blind spots differ from the author's. It complements,
and never replaces, the repository's own review skills and gates.

## When to use

| Stage                 | Author        | Reviewer                     | Target                                                     |
| --------------------- | ------------- | ---------------------------- | ---------------------------------------------------------- |
| Spec review           | Agent A       | Agent B, new session         | Draft spec, before the user approves it                    |
| Plan review           | Agent A       | Agent B, new session         | Approved spec + plan, before execution mode is chosen      |
| Code review (inspect) | Builder agent | The other agent, new session | `git diff <base>..HEAD` after gates pass, before finishing |

Rules:

1. The builder never reviews its own code. If the coordinator later edits code,
   those edits need another review by the other agent.
2. The reviewer is read-only. Start it that way, not just by instruction:
   - Codex CLI: `codex -s read-only` (or `/approvals` → read-only).
   - Claude Code: Plan Mode (no edit or shell tools).
   - AGY CLI: its read-only/ask mode.
3. Code review always uses a new session. Plan review may resume the same reviewer
   session across rounds.
4. Bind each review to a commit. A review covers only the commit it names; any
   later change to the plan or code invalidates it.
5. Cap at 5 rounds per stage. If findings remain, report them to the user instead
   of forcing convergence.
6. Never run two agents writing in the same working tree. Run them in turns, or
   use separate `git worktree` checkouts.

## Prompt

Replace bracketed values. Send to the reviewing agent.

```text
Anda adalah reviewer independen. Jangan mengubah, membuat, atau menghapus file
apa pun, dan jangan menjalankan perintah yang menulis ke repository.

Tahap review: [SPEC | PLAN | CODE]
Commit yang direview: [commit SHA]
Author/builder: [Claude Code | Codex CLI | AGY CLI]

Target:
- Spec: [path]
- Plan: [path, atau "-" pada tahap SPEC karena plan belum ada]
- Diff (khusus CODE): git diff [base SHA]..[commit SHA]
- Ronde: [1–5]; temuan ronde sebelumnya dan disposisinya: [path atau "-"]

Wajib:
1. Baca `AGENTS.md`, `CLAUDE.md`, `docs/ai-development-flow.md`, dan
   `docs/product-context.md`.
2. Baca spec penuh; pada tahap PLAN dan CODE baca juga plan penuh (tahap SPEC
   tidak punya plan, jangan BLOCKED karena itu). Lalu kode yang relevan. Untuk
   CODE, buka setiap file yang berubah atau baru, termasuk test.
3. Terapkan aturan yang relevan: `docs/conventions/sop-design-rules.md`,
   `docs/conventions/frontend-sop-design-rules.md`,
   `docs/conventions/testing-policy.md`, serta `docs/DESIGN.md` bila file itu
   ada dan perubahan menyentuh UI.
   Gunakan checklist skill `backend-code-review`, `frontend-code-review`,
   `backend-security-review`, `frontend-security-review`,
   `backend-type-safety`, `frontend-type-safety`, dan `rbac-permissions` sesuai
   layer yang tersentuh.
4. SPEC: cari tujuan yang ambigu, requirement yang bisa dibaca dua arti,
   batas scope yang tidak jelas, dan keputusan yang bertentangan antar bagian.
   PLAN: cari gap terhadap spec, kontrak BE/FE yang ambigu, langkah yang tidak
   bisa diverifikasi, urutan dependency yang salah, edge case dan risiko keamanan
   yang tidak tertangani, serta pelanggaran SOP.
   CODE: cari bug, regresi, pelanggaran spec/plan/SOP, celah keamanan dan
   otorisasi, test yang hanya mengonfirmasi implementasi, dan file yang terlewat.
5. Setiap temuan wajib punya bukti konkret (path:baris, kutipan, atau skenario
   input → hasil). Jangan mengarang temuan; nol temuan itu sah.
6. Jangan menjalankan test atau gate; author yang menjalankan bukti verifikasi.

Balas persis dalam format ini:

Verdict: APPROVED | REVISE | BLOCKED
Ringkasan: [1-3 kalimat]

Findings:
- id: F1
  severity: high | medium | low
  path: [path:baris]
  evidence: [bukti]
  fix: [saran perbaikan]

Coverage: [file, requirement, dan bagian yang benar-benar Anda periksa]
Limitations: [bagian yang tidak bisa diperiksa dan alasannya]

APPROVED hanya jika tidak ada temuan high/medium yang belum terselesaikan.
BLOCKED jika bukti yang dibutuhkan tidak tersedia.
```

## Author response contract

- Save the reviewer's full reply to
  `docs/superpowers/reviews/YYYY-MM-DD-<feature>-<spec|plan|code>-review-r<round>.md`,
  with the reviewed commit, reviewer CLI and model at the top.
- Arbitrate each finding through `receiving-code-review`: accept (fix it) or
  reject (state the evidence-based reason). Record each disposition under the
  finding in the same file.
- Behavioural fixes follow TDD RED → GREEN; presentation fixes follow
  `testing-policy.md` visual verification. Rerun affected gates, then request the
  next round with the new commit.
- `REVISE` or `BLOCKED`, a failed run, or an empty reply never counts as approval.
- A cross-agent review does not replace `requesting-code-review`, track reviews,
  `verification-before-completion`, or CI.
