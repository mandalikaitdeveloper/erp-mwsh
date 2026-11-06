# DESIGN review r6 (scope: fix-only) — Prodev New Launching

- scope: fix-only (round after the cap of 5; `orchestrator/references/review-loop.md` step 7)
- Reviewed commit: 44ae65a2 (fix diff 396b121e..44ae65a2 -- docs/modules/prodev)
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] F1–F16 ditutup pada tingkat desain. Saya tidak menemukan masalah high atau medium baru dalam fix diff.

Fix check:
- F1: closed — `docs/modules/prodev/README.md:111` menetapkan kebutuhan gross `final_forecast`, tanpa pengurangan stok FG; WO approved dikurangi sekali pada BR7.
- F2: closed — `docs/modules/prodev/flow.md:74` memasukkan “Di QC” dalam supply General; AC5 mencakupnya.
- F3: closed — `docs/modules/prodev/README.md:122` mempertahankan finished supply selama alokasi PO masih `DRAFT`; AC12 memeriksa transisinya.
- F4: closed — `docs/modules/prodev/README.md:114` menerapkan supply yang sama pada coverage anchor; AC12 mencakup anggota anchor.
- F5: closed — `docs/modules/prodev/README.md:118` melarang perubahan grup dan role melalui jalur luar Prodev; AC7 menetapkan 409.
- F6: closed — `docs/modules/prodev/README.md:125` menetapkan lock FG bersama dan validasi ulang setelah lock; AB12 mencakup race create/status.
- F7: closed — `docs/modules/prodev/api.md:27` menambahkan discard DRAFT dengan versi; BR20 menetapkan history, audit, dan penolakan WO approved.
- F8: closed — `docs/modules/prodev/README.md:113` menjadikan koreksi sebagai target sebelum pengurangan WO; AC4 menunjukkan hasil 120 kemudian 0.
- F9: closed — `docs/modules/prodev/README.md:128` mewajibkan versi, kenaikan versi, dan 409 untuk stale request; model serta form mencantumkan versi.
- F10: closed — `docs/modules/prodev/README.md:110` mendefinisikan model, safety, parameter, pembulatan, dan adjustment; BR5 mendefinisikan kebutuhan bulanan; AC3 mencakup horizon tiga bulan.
- F11: closed — `docs/modules/prodev/README.md:121` menetapkan deep link `?edit=<fg_slug>`; `ui.md:15` menetapkan izin read/write, dan `ui.md:93` menetapkan fallback.
- F12: closed — `docs/modules/prodev/flow.md:89` menetapkan batas impor; baris 95 memindahkan helper murni ke `apps/api/src/lib/planning/`.
- F13: closed — `docs/modules/prodev/README.md:127` melarang approval oleh pembuat atau pengubah terakhir; AB13 menetapkan pengujian 403.
- F14: closed — `docs/modules/prodev/README.md:179` memakai C01/S22 dan batas 20 anggota, 12 bulan history, serta 12 bulan horizon.
- F15: closed — `docs/modules/prodev/ui.md:14` menempatkan menu dalam grup PPIC sesuai DS-L06.
- F16: closed — `docs/modules/prodev/data.md:64` menambahkan indeks `reference_group_id`; baris 65 menambahkan indeks `reference_fg_id`.

New findings (only in the fix diff):
- Tidak ada.

Coverage: Seluruh fix diff dibaca per 150 baris. Saya mencocokkan F1–F16 dan disposisi r5 dengan perubahan pada README, API, data, flow, dan UI. Pemeriksaan kode pendukung mencakup formula/run Forecast, konversi BOM, approval WO, Candidate, dan route Recipe.

Limitations: Review DESIGN terikat pada commit `44ae65a2aadbbb2866e7b7be36f2f0ebefe526da` dan diff yang diberikan. Implementasi, migrasi, serta perilaku runtime belum diverifikasi. Tidak ada file yang diubah; tes dan gate tidak dijalankan.
## Loop result

DESIGN loop closed: APPROVED on 44ae65a2, no open high, medium, or low finding.

| Round | Reviewer | Commit | Verdict | High / medium / low |
|---|---|---|---|---|
| r1 | gpt-6-luna high | aa6f0bb3 | REVISE | 0 / 3 / 1 |
| r2 | gpt-6-luna high | 84c1ea88 | REVISE | 0 / 7 / 0 |
| r3 | gpt-6-luna high | 94286e2e | REVISE | 0 / 5 / 0 |
| r4 | gpt-6-luna high | 4aa2ce4a | REVISE | 0 / 2 / 1 |
| r5 | gpt-6.1-sol medium | 396b121e | REVISE | 2 / 11 / 3 |
| r6 fix-only | gpt-6.1-sol medium | 44ae65a2 | APPROVED | 0 / 0 / 0 |
