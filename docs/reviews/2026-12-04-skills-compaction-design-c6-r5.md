# DESIGN review c6, round 5 (delta)

Reviewed commit: fa367975827df8b7ec9a51cb9636786ddb228ca9 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Diff c6 cocok dengan commit `fa367975827df8b7ec9a51cb9636786ddb228ca9`. Keempat perbaikan yang diterima pada ronde 4 sudah diterapkan. Empat temuan tersisa berseverity rendah.

Findings:
- id: F1
  severity: low
  rule: FD03
  path: .agents/skills/frontend-api-client/SKILL.md:154
  evidence: “Mutation errors use” dan “A widget or in-page query error follows” menyampaikan instruksi dalam bentuk deskriptif. `AGENTS.md:67` mewajibkan bentuk perintah.
  fix: Tulis “Use the Surfaces column above for mutation errors.” Awali rujukan untuk error widget dan query dalam halaman dengan “Follow”.
- id: F2
  severity: low
  rule: "-"
  path: .agents/skills/frontend-api-client/references/client.md:291
  evidence: Frasa “loads the channel catalog” kurang spesifik. `use.issuance.ts:95` menunjukkan bahwa `useActiveChannels` memanggil `channelQueries.all({ is_active: true })`.
  fix: Ganti “loads the channel catalog” dengan “loads active channels”.
- id: F3
  severity: low
  rule: "-"
  path: .agents/skills/frontend-api-client/references/client.md:295
  evidence: Kalimat “A list screen loads row pages as … says” memberi instruksi melalui kalimat deskriptif. `AGENTS.md:67` mewajibkan bentuk perintah.
  fix: Gunakan rujukan langsung “For list pagination, see `frontend-ui/references/data-table.md` → One core, three modes.”
- id: F4
  severity: low
  rule: DS-M04
  path: .agents/skills/frontend-route/references/errors-and-pending.md:83
  evidence: “Every background refetch keeps the table visible” menyatakan aturan UI sebagai perilaku otomatis. `AGENTS.md:67` mewajibkan bentuk perintah.
  fix: Tulis “During a background refetch, keep the table visible and its controls usable (DS-M04).”

Coverage: Tiga file delta c6 dan empat disposisi ronde 4. Saya memeriksa Brief, Design, Decisions, Ledger, audit §B C1–C30, Writing Standard, serta flow §2.0 dan §7. Saya juga memeriksa tujuan rujukan error, pending, dan mode daftar, serta implementasi picker, `nextListPage`, dan sentinel.
Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal cukup untuk review delta. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `frontend-api-client/SKILL.md` uses command form ("Use the Surfaces column above…", "follow … → Placement").
F2: accepted — `client.md`: "loads active channels".
F3: accepted — `client.md`: "For list pagination, see `frontend-ui/references/data-table.md` → One core, three modes."
F4: accepted — `errors-and-pending.md`: "During a background refetch, keep the table visible and its controls usable (DS-M04)."
