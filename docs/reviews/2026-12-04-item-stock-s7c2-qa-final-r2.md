# QA final review r2 — item stock S7c2

Reviewed commit: `c78cc4594` · Reviewer: Codex CLI gpt-6-luna, effort high, `codex exec -s read-only` (detached worktree, `git status` clean after) · QA position: Mikael

## Raw reply

Verdict: REVISE
Summary: F1–F4 sudah diperbaiki: status Q2 konsisten, SHA self-review tercatat, ID dan jumlah BB cocok, dan status Q8 serta Q14 diperbarui. BB-AC114 belum didukung bukti yang memverifikasi hasil AC114 secara langsung.

Findings:
- id: F5
  severity: medium
  rule: -
  path: docs/qa/2026-12-04-item-stock-s7c2.md:87
  evidence: BB-AC114 memetakan AC117 dengan GOOD 10, Dipesan 7, dan hitungan 6, serta AC116 dengan gerakan RM-C. Bukti JSON menunjukkan saldo akhir 6 dan reservasi 7, tetapi tidak memeriksa Tersedia atau gerakan −2 yang terkait dengan opname yang sama. Nilai Tersedia 0 hanya dihitung di laporan. AC114 meminta skenario GOOD 10, Dipesan 6, hitungan 8, gerakan −2, saldo 8, dan Tersedia 2.
  fix: Jalankan skenario AC114 dan simpan assertion untuk gerakan −2 dengan ID opname, saldo akhir 8, reservasi 6, dan Tersedia 2; perbarui BB-AC114 dengan bukti tersebut.

Coverage: HEAD cocok dengan `c78cc4594`. F1–F4 diperiksa pada laporan dan ledger. Saya mencocokkan BB-AC114, BB23–BB29 (AC112), BB38–BB48 (AC117), serta BB21–BB22 (AC120) dengan JSON dan tangkapan layar. Pemindaian pola kredensial pada laporan, review terkait, dan evidence tidak menemukan nilai password, token, cookie, atau reset link.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Verifikasi black box terbatas pada berkas evidence yang disediakan; saya tidak mengulang sesi browser atau memeriksa database langsung.