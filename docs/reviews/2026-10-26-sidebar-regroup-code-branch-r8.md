# Sidebar regroup — CODE review (whole branch) round 8

- Reviewed commit: `9da34045` (diff `86f4e460..9da34045`: N8 code `2a9500dd`, N8 docs `9da34045`)
- Extra round by user decision (2026-10-27), outside the Standard cap of 2
- Plan: `docs/plans/2026-10-26-sidebar-regroup.md`
- Reviewer: Codex CLI 0.164.0, model `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session
- Builder: Claude Code (`claude-opus-5-5`)

## Reviewer reply

The reply printed the F1 block twice with the same text. It is recorded once.

Verdict: REVISE
Summary: [Certain] N8 mengembalikan Channel dan gate cabang Issuance sesuai `main`; diff kode dan bukti perbandingan mendukung hasil itu. Namun, SBR-18 dan baris browser ledger menyatakan hasil untuk pengguna dengan izin Channel saja, padahal bukti yang dicatat berasal dari sesi Developer (System).

Findings:
- id: F1
  severity: medium
  rule: FQ04
  path: docs/testing/sidebar-regroup-fe-uit.md:44
  evidence: SBR-18 menyebut precondition `inventory:issuance-channel:manage` saja dan mengharapkan Issuance menampilkan Channel saja. Statusnya mengutip browser pass dengan Developer (System), yang tidak membuktikan skenario izin terbatas. Ledger `docs/plans/2026-10-26-sidebar-regroup.md:198` juga mencatat sesi Developer (System); tes yang dirujuk memeriksa konfigurasi dan izin secara terpisah, bukan hasil terfilter untuk pengguna channel-manage saja.
  fix: Ubah status SBR-18 agar membedakan pemeriksaan browser untuk super-admin dan cakupan tes, atau verifikasi kasus izin channel-manage saja dengan bukti yang sesuai.

Coverage: Membaca AGENTS.md; rules.md untuk FS01, FQ04, FQ05, FU01; DS-L06; checklist frontend-code-review, frontend-security-review, frontend-auth; seluruh file berubah yang diminta; route frontend dan backend; diff r8 dalam 150 baris per irisan; salinan `main.src.ts` dan dua output pembanding; aturan ledger §7; blok OWASP untuk idempotency, race conditions, N+1, A01–A10, dan API1–API10. Idempotency, race conditions, dan N+1 tidak berlaku untuk perubahan navigasi statis; tidak ada temuan lain terkait perubahan kode.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Verifikasi browser terbatas pada sesi Developer (System); kasus izin Channel saja tidak didukung bukti browser yang dicatat.

## Dispositions

- F1 — **valid; fixed (user decision 2026-10-27), fix-only round 9 checks it.** The SBR-18 status claims a browser pass for a precondition that
  the browser did not run. The Developer (System) session bypasses every key. Author note: the restored test "shows
  Channel Issuance child only with channel-manage permission" filters with that key alone. The ledger row `verify | N8
  browser` names the Developer session correctly. Proposed fix: state in SBR-18 that the browser did not run this
  permission set, and name the Developer check separately, like SBR-10 to SBR-14.
  Fix: SBR-18 now says "browser not run for this permission set" and names the Developer check as a separate
  super-admin check. The N8 recheck line now limits that session to SBR-01 and SBR-02 and corrects the viewport to
  1024x2700, the value of the ledger row `verify | N8 browser`.

| Stage | Round | Reviewed commit | Verdict | Later changes |
|---|---|---|---|---|
| CODE (user decision) | 7 | `f67fcab8` | APPROVED | `86f4e460` record; N8 `2a9500dd` code, `9da34045` docs |
| CODE (user decision) | 8 | `9da34045` | REVISE (F1 medium, fixed) | `2f63da5f` record and L054; `a16a1a3d` ledger; F1 fix |

Merge note: `POLICY.md` → Manual merge rule item 3 needs the PR head to be an approved commit, or later commits that
only add review records and ledger rows. The last APPROVED round is r7 at `f67fcab8`; N8 came after it. Without a
later APPROVED round, item 3 fails for this branch.
