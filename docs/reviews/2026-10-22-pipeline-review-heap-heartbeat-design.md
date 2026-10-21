# DESIGN review r1 — chore pipeline review/heap/heartbeat

- Reviewed commit: `96123f21`
- Reviewer: codex-cli 0.163.0, `gpt-6.1-sol`, effort low, read-only

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Lima temuan medium masih terbuka. Alur Standard, batas putaran, pemakaian heap, izin shell, dan deteksi stall perlu diperbaiki.

Findings:
- id: W1
  severity: medium
  rule: "-"
  path: .agents/skills/feature-execute/SKILL.md:121
  evidence: Step 4–5 masih mewajibkan CODE review per track tanpa pengecualian Standard. Flow §2, docs/ai-development-flow.md:92, juga masih menyebut review track. Ini bertentangan dengan aturan baru whole-branch pada flow:298 dan orchestrator:162. Inline Standard tetap diarahkan ke alur lama.
  fix: Pisahkan Standard dan Full pada feature-execute serta tabel tier. Standard menjalankan satu CODE review seluruh branch; Full mempertahankan review per track dan branch.

- id: W2
  severity: medium
  rule: "-"
  path: docs/ai-development-flow.md:299
  evidence: Setelah cap 2, aturan masih mengizinkan satu fix-only round. review-loop.md:54 menyimpannya sebagai r<cap+1>, sehingga Standard dapat mencapai putaran ketiga. Permintaan pengguna membatasi 1–2 putaran.
  fix: Hitung fix verification dalam cap Standard. Setelah putaran kedua, laporkan temuan terbuka kepada pengguna. Pertahankan pengecualian Full secara eksplisit.

- id: W3
  severity: medium
  rule: "-"
  path: .agents/skills/orchestrator/references/transports.md:82
  evidence: Instruksi baru menyuruh worker memakai typecheck:heap, tetapi backend-verify/scripts/backend-verify.ts:193 tetap menjalankan typecheck biasa; baris 206 menjalankan Turbo typecheck. frontend-verify/SKILL.md:33 dan :39 juga memakai jalur biasa. apps/api/package.json:34 dan apps/web/package.json:20 tetap memanggil plain typecheck. Gate wajib dapat mengulang OOM meskipun standalone heap check berhasil.
  fix: Terapkan heap 8192 pada seluruh jalur verifikasi lokal worker, termasuk subprocess dan Turbo. Pertahankan plain typecheck untuk CI sesuai permintaan.

- id: W4
  severity: medium
  rule: "-"
  path: .claude/settings.json:36
  evidence: Allow rule `Bash(NODE_OPTIONS=--max-old-space-size=8192 *)` mencakup command apa pun setelah assignment, bukan hanya typecheck. Rule baru memperluas izin shell melampaui kebutuhan; dua rule typecheck:heap spesifik sudah tersedia.
  fix: Hapus wildcard NODE_OPTIONS. Gunakan hanya izin command typecheck:heap yang spesifik.

- id: W5
  severity: medium
  rule: "-"
  path: .agents/skills/orchestrator/SKILL.md:199
  evidence: Worker yang menunggu background task langsung dikategorikan stalled dan dihentikan. transports.md:79 justru memerintahkan membiarkan child test/tsc yang aktif. Loop transports.md:71–73 juga tidak menghitung output baru sebagai progress, sedangkan SKILL.md:198 menghitungnya. Worker sehat dapat memicu pemeriksaan atau relaunch keliru.
  fix: Samakan sinyal progress: commit, perubahan file, atau output baru. Setelah 15 menit, inspeksi status dan child process. Hentikan hanya setelah stall terbukti; background task aktif bukan bukti stall.

Coverage: Seluruh diff; AGENTS.md Workflow; CLAUDE.md; product context; orchestrator phases, roster, review-loop, transports; start-feature; feature-execute; verify entry points; package scripts; TypeScript configs; Turbo; SOP CI. Full tetap memiliki review per track dan branch. CI tetap memakai plain typecheck melalui gate, dengan NODE_OPTIONS 4096. Referensi Heartbeat §2, review-loop step 7, dan script heap tersedia.

Limitations: Git, tes, gate, dan perubahan file tidak dijalankan. Identitas commit mengikuti diff yang diberikan; perilaku runtime permission matching, OOM, dan heartbeat belum diuji.
## Dispositions

W1–W5 accepted, fixed in `1e7f6ca2c4e6dfd3925540663a433d6d4486059b`. W4 also matches the automated security review (HIGH, over-broad allow rule): the NODE_OPTIONS wildcard rule is removed.

## Round 2

Reviewed `1e7f6ca2`: REVISE W1 (low), W3, W5 (medium). Fixed in `9e060a02125dcbc4dcf3e9e8076d7bf202b36cfc`: W3 keeps Turbo for the web step (it builds @erp/api first) with the 8192 heap; W5 watches the live stream per transport (Codex `$OUT.log`) and stops a worker only on a proven stall; W1 aligns feature-plan, roster, and flow summaries.

## Fix-only check

Reviewed `9e060a02`: W1, W3 closed; W5 still open (medium): the 45-minute rule stopped a worker without proof. Fixed in `86f8ae2f36b1f58f8e8c2d0224ec0acb4ff4e783`: 45 minutes without progress escalates to the user; stop only on a proven stall (lost background task or exited worker). Cap reached; the remaining decision on W5 is recorded for the user.
