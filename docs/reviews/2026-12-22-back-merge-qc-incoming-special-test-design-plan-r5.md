# Back-merge QC Incoming and special test — DESIGN+PLAN review r5

- Reviewed SHA: `946e3ef554`, delta `6a62576eb..946e3ef554` (T2 checks without a pipe, L159). Reviewer: `codex:gpt-6-luna` medium, one slice.
- Result: **REVISE**, one finding.

## Dispositions

| Finding | Disposition |
|---|---|
| medium T2: `2026122115220?_*` does not match `20261221152204_…` | Rejected with proof. `2026122115220` has 13 digits, `?` takes the 14th (`4` or `5`), then `_`. A probe directory with the 5 old names, an S12f name, and a new name: the `find` of T2 printed exactly the 5 old names (`/tmp/qc-back-merge-1027/findtest.*`, 2026-12-22). |

## Reviewer reply

Verdict: REVISE

Summary: **[Certain]** Delta ini menghindari karakter `|`, tetapi pemeriksaan nama migrasi lama tidak membuktikan klaim yang sama.

Findings:

- Medium `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md:178` Pola `find` mencocokkan `20261221120000`–`20261221120200`, tetapi `20261221152204` dan `20261221152205` tidak cocok dengan `2026122115220?_*` karena pola itu mensyaratkan `_` setelah digit terakhir. Akibatnya, dua folder lama bisa tetap ada tanpa terdeteksi. Ubah pola kedua agar mencocokkan akhiran `04` dan `05`, lalu pastikan perintahnya tetap mencetak kosong saat nama lama tidak ada.
