# Review: po-discount — CODE fe r1

- Reviewed commit: `a41a7be55f708c80bc1fdaaa66533c5cab2775f2` (branch `bugfix/po-discount-deduction-fe`)
- Diff: `git diff 5e6b5b6c..a41a7be5 -- apps/web/ docs/reviews/` (1538 lines)
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `medium`, read-only (`codex exec -s read-only`), new session
- Builder: Claude Code (`claude:sonnet`)

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan high atau medium pada diff FE. Preview mengikuti aturan BR dan tidak mengirim treatment atau total sebagai otoritas; backend tetap perlu ditinjau pada review seluruh branch.

Findings:
- none

Coverage: Berkas target README.md, data.md, api.md, ui.md, seluruh plan, diff FE termasuk tes dan security evidence; T9–T12; BR1–BR12, AC15–AC17; FD09, FT02, FU01–FU08, FF06; checklist frontend code review, security review, auth; DS-C01–C07, DS-N01–N05, DS-A01–A05; testing policy. Integritas: Idempotency—n/a, tidak ada kontrak mutation dengan idempotency key yang berubah. Race conditions—n/a untuk perubahan FE; race backend berada di track BE. N+1—tidak ditemukan API call per baris atau loop; tidak ada service yang berubah. OWASP report:
- Idempotency: n/a — tidak ada perubahan pada skema idempotency atau mutation.
- Race conditions: n/a — kalkulasi ini hanya preview browser; race backend di luar diff.
- N+1: tidak ditemukan — tidak ada API call per baris atau loop; picker memakai query bersama.
- A01 Access control / API1 / API5 / API7: tidak ditemukan perubahan guard atau route FE; pemeriksaan `requirePerm` perlu dilakukan setelah merge track BE.
- A02 Misconfiguration / API8: tidak ditemukan — tidak ada perubahan konfigurasi transport atau security.
- A03 Supply chain: tidak ditemukan — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan token atau kriptografi.
- A05 Injection: tidak ditemukan — nilai print di-escape; tidak ada `dangerouslySetInnerHTML`.
- A06 Insecure design / API6: tidak ditemukan — total hanya preview; payload tidak mengirim total atau treatment sebagai otoritas.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: n/a — tidak ada mutation atau penyimpanan data FE baru.
- A09 Logging and alerting: tidak ditemukan — tidak ada perubahan logging.
- A10 Exceptional conditions: tidak ditemukan — error diskon memakai pesan tetap berbahasa Indonesia.
- API3 Object properties: tidak ditemukan — tes payload editor memastikan treatment tidak dikirim.
- API4 Resource consumption: tidak ditemukan — tidak ada endpoint atau pola request baru.
- API9 Inventory: n/a — tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan tes, gate, atau browser sesuai instruksi. Bukti gate yang diberikan menyatakan hijau; saya tidak memverifikasinya sendiri. Implementasi dan race backend berada di branch BE terpisah dan belum dapat dinilai dari diff ini.

## Dispositions

No finding. The fe track code review gate is closed at `a41a7be5`. The route-side checks move to the whole-branch review (O7).
