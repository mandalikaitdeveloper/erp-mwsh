# CODE review r6 — Recommendation approval, track be-legacy

- Reviewed commit: 2aa418308d (delta addae30973..2aa418308d, apps and packages)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_14e2140723b8
- Verdict: APPROVED (no finding)
- Round: 6
- Review checkout: detached scratch checkout at 2aa418308d; `git status --short` empty before and after

## Slice R6

Verdict: APPROVED
Summary: [Certain] Kedua temuan ronde 5 sudah diperbaiki. Unit Discontinue tetap muncul di Local saat WO Local teralokasi penuh dan WO Import masih terbuka.

Findings:
Tidak ada.

Round 1 status:
- R5-F1: fixed. `candidates.open-work-orders.shared.ts:85,113` mempertahankan filter sisa kuantitas untuk baris kandidat. Kueri keanggotaan unit melewati filter itu. `candidates.legacy-units.test.ts:104–119` mencakup alokasi penuh 10 kg Local dan 5 kg Import yang masih terbuka.
- R5-F2: fixed. `candidates.legacy-scope.test.ts:102–112` dan `candidates.legacy-units.test.ts:130–133` menghitung kueri lewat `traceStatements`. Spy mengamati `pg.Client.query` (`statements.ts:16–24`).

Coverage: Seluruh `delta-r6.diff` untuk `2aa418308d` dan dampak langsung pada daftar kandidat serta `approvers`. Untuk L1-R1-F3, keempat nilai `null` dibedakan dari harga riil Rp0 dalam kontrak API (`candidates.schema.ts:69–75`).

Limitations: Tinjauan statis dalam sandbox baca-saja. Perilaku runtime belum diverifikasi. Tidak ada perubahan file atau eksekusi Git, tes, maupun gate.

## Hand-off (T51)

be-legacy READY, not merged, head `2aa418308d`. Open for ARC at the merge phase (T68): the release guard on the four sign and revoke functions (be-basis files, an N19 basis fix with its own check), and the shared legacy guard helper move (L1-R1-F7).
