# CODE review — purchase manual draft BR-1, branch, round 1

Reviewer: codex:gpt-6-luna, effort medium, `codex exec -s read-only` (Codex CLI 0.169.0; reviewer probe passed 2026-11-20, see `docs/plans/2026-11-20-purchase-wo-candidate-card.md` ledger)
Author: Claude Code (claude:sonnet-5-5 executor, claude:opus-5-5 coordinator)
Reviewed commit: c30541d8c2a48bc6578929be51c6a89087bc45de
Diff: `git diff d12bbc2e3..c30541d8c2a48bc6578929be51c6a89087bc45de` (copy at `/tmp/purchase-br1/review-c30541d8c2a48bc6578929be51c6a89087bc45de.diff`)
Plan: `docs/plans/2026-11-20-purchase-manual-draft-br1.md`

## Verdict

```text
Verdict: APPROVED  
Summary: **[Certain]** Perubahan sesuai keputusan BR-1: hanya PO berbasis Work Order yang menahan RM. Predicate yang sama melayani validasi draft dan Candidates; lock RM serta tes regresi yang tersedia tetap mendukung perilaku tersebut.

Findings:
- Tidak ada.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan mini termasuk `## Record` dan `Security:`, diff commit `c30541d8c2a48bc6578929be51c6a89087bc45de`, file layanan PO dan Candidates, tes PO dan Candidates yang disebutkan, security review, teks UI referensi, `backend-dev-flow` rules, `backend-code-review`, `backend-security-review`, `owasp.md`, dan `docs/conventions/testing-policy.md`. Pemeriksaan mencakup pemakai `activePoLineWhere`, lock RM, jalur create/replace/merge, status PO, cakupan bulan, idempotensi, race, N+1, otorisasi, dan seluruh baris OWASP.

### Coverage (owasp.md)
- Idempotency: not found: perubahan tidak menambah jalur tulis atau mengubah idempotensi.
- Race conditions: not found: guard tetap mengunci RM sebelum membaca PO aktif; predicate hanya mempersempit sumber PO yang diperiksa.
- N+1: not found: `findActivePoByRm` tetap memakai satu query batch; tidak ada loop query baru.
- A01 Access control / API1 / API5 / API7: not found: tidak ada perubahan route, scope, permission, identitas, atau outbound request.
- A02 Misconfiguration / API8: not found: tidak ada perubahan konfigurasi, body limit, CORS, header, atau route.
- A03 Supply chain: not found: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: perubahan tidak menyentuh rahasia, token, password, atau enkripsi.
- A05 Injection: not found: filter Prisma memakai nilai enum tetap; tidak ada SQL baru.
- A06 Insecure design / API6: not found: perilaku BR-1 mengikuti keputusan pengguna; tes mencakup draft manual, merge, dan Candidates.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi atau kredensial.
- A08 Data integrity: not found: perubahan hanya mempersempit predicate; constraint unik `(po_id, rm_id)` tetap berlaku.
- A09 Logging and alerting: n/a: tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found: jalur error tidak berubah selain PO manual tidak lagi memicu penolakan BR-1.
- API3 Object properties: not found: tidak ada perubahan schema request atau DTO.
- API4 Resource consumption: not found: tidak ada query baru, batas input, atau perubahan ukuran hasil.
- API9 Inventory: n/a: tidak ada route atau integrasi baru.
- API10 Third-party APIs: n/a: tidak ada pemanggilan API pihak ketiga.

Limitations: Sesuai instruksi, saya tidak menjalankan tes atau gate. Saya menilai hasil eksekusi yang tercatat di ledger dan security review, bukan mengulang verifikasi tersebut.```

## Dispositions

No findings. No fix round needed.

Candidate lessons: none.
