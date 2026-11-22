# CODE review branch r2 — sso-multi-app

Reviewed commit: 77ceca327 (delta ad0136e0d..77ceca327) · Reviewer: codex (codex-cli 0.169.0) · Model: gpt-6-luna · Effort: high · Transport: cli read-only

```text
Verdict: REVISE
Summary: [Cert] Perbaikan BR6, batas baca katalog, BR29, dan dua koreksi dokumen dari r1 sudah terlihat. Masih ada satu celah medium: penolakan apply hanya menyebut 50 key, sedangkan BR25 dan AC56 meminta daftar key tertahan.

Findings:
- id: F1
  severity: medium
  rule: BR25 / AC56
  path: apps/api/src/modules/application/integration-client/sso-catalog/sso-catalog.service.ts:123
  evidence: `heldAbsent.slice(0, MAX_LISTED_HELD_KEYS)` membatasi nama key pada 50, lalu baris 130 hanya memberi jumlah sisanya. Pada kasus AC56, 990 key lama tertahan; respons tidak menyebut 940 key. BR25 di `docs/modules/sso/README.md:297` dan AC56 di baris 369 meminta respons mencantumkan key tertahan.
  fix: Cantumkan semua key tertahan dalam respons 422. Batas 1000 baris membuat daftar tetap terbatas.

Coverage: Delta kode di `integration-client.service.ts`, `sso-catalog.service.ts`, tes service dan route terkait, helper fixture katalog, `role.service.ts` dan urutan lock `RBAC_GRANT`; tes editor izin; BR6, BR25, BR29, AC26, AC56, Q36; tabel error API; baris 7 dokumen UI RBAC; dan seluruh plan.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi.```

## Dispositions (orchestrator: claude:opus-5.5)

- F1 (medium, BR25/AC56) — accepted. The 50-key limit came from the orchestrator's fix spec, not from BR25 (Q36: "422 with the held retired keys"). Fix dispatch to be (ctx_49fa2a15ee26): list every held retired key; the 1000-row cap bounds the list. Round 1 findings slice 1 F1, slice 2 F1, slice 3 F1, slice 4 F1, F2 confirmed fixed.
