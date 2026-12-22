# Back-merge QC Incoming and special test — DESIGN+PLAN review r2

- Reviewed SHA: `be46527fa`, delta `44f3e1247..be46527fa`. Reviewer: `codex:gpt-6-luna` medium, two parallel slices.
- Result: **REVISE** (both slices, one finding each, the same subject).

## Dispositions

| Slice | Finding | Disposition |
|---|---|---|
| A | medium AC8: `20261222090000` precedes `20261221152204` and `20261221152205` | Rejected with proof. T2 renames those main folders, so they no longer exist; `20261222…` sorts after every `20261221…` name. Design → Migrations now lists the final folder order and the `sort` output; T2 checks the last 6 folders. |
| B | medium BR5: the r1 rejection states the opposite order | Rejected. The r1 disposition says the same as the finding text: the new folders sort after `20261221150100`. The added order list removes the doubt. |

## Reviewer reply, slice A

Verdict: REVISE

Summary: **[Certain]** AC8 dan temuan PLAN yang diterima sudah ditangani; delta menambah cacat baru pada pemeriksaan migrasi di T2.

Findings:
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md:AC8` Deploy pada staging base mengharuskan tepat lima migrasi baru, tetapi BR5 menjadwalkan migrasi mulai `20261222090000`, yang mendahului dua migrasi utama `20261221152204` dan `20261221152205`. Urutan aktual akan mencakup migrasi spesial sebelum S12f dan berpotensi mengubah hasil deploy; tetapkan nama setelah migrasi terbaru S12f dan verifikasi urutannya.

## Reviewer reply, slice B

Verdict: REVISE
Summary: **[Certain]** Temuan yang diterima sudah ditangani, tetapi penolakan temuan migrasi r1 keliru: timestamp baru masih lebih awal daripada migrasi S12f.
Findings:
- medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md:BR5` Folder `20261222090000`–`20261222090400` bertanggal 22 Desember dan memang tersortir setelah `20261221150100`; penolakan r1 menyatakan urutannya sebaliknya. Koreksi disposisi dan verifikasi bahwa folder baru ditempatkan setelah S12f.
