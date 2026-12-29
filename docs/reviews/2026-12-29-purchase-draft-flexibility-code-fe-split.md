# CODE review: purchase draft flexibility, track fe-split

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T49, T50)
- Track branch: `feature/purchase-draft-flexibility-fe-split`, base `d98af10130` (Fork SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `9cfa22962e` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `fee1447107` | fs1-s1 | REVISE | fs1-s1-F1 medium: a server error on keep.<n>.quantity did not reach the Draft asal cell |
| 2 | `9cfa22962e` | fs2-s1 (delta) | APPROVED | – |

fs1-s1-F1 was fixed in `9cfa22962e`: sentKeepPath maps the request keep index to the form row with the converter filter; the new test uses a keep index that differs from the form row.

## Reviewer output (verbatim)

### fs1-s1

```text
Verdict: REVISE  
Summary: [Certain] Satu error validasi 400/422 pada kuantitas “Draft asal” tidak dipetakan ke selnya. Tes AC18 hanya mencakup kuantitas pada bagian.

Findings:
- id: fs1-s1-F1
  severity: medium
  rule: FF06
  path: apps/web/src/features/purchase/po/split/components/split-body.tsx:80
  evidence: `mapPath` hanya memetakan path `parts.<p>.lines.<l>.quantity`. Jika server menolak `keep.<n>.quantity`—misalnya nilai kuantitas “Draft asal” tidak sesuai presisi—handler memakai path request langsung, bukan path form `lines.<i>.keep`. Akibatnya, error tidak tampil pada sel terkait. Tes AC18 di `split-page.test.tsx:175-184` hanya menguji path `parts`.
  fix: Tambahkan pemetaan indeks `keep` dari request ke baris form, petakan `keep.<n>.quantity` ke `lines.<i>.keep`, lalu uji error server pada sel “Draft asal”.

Coverage: Saya memeriksa diff slice, berkas T49/T50, API/shared schema yang dirujuk, `ui.md` (Pisah Draft, Forms, States), BR11 dan AC16–AC21 serta AC29, task plan T49–T50, security evidence, rule catalog frontend, checklist `frontend-forms`, `frontend-design`, `frontend-ui`, `frontend-testing`, dan `frontend-security-review`. Idempotency dan race: jalur halaman memakai hook outcome T16; bukti backend tidak diuji di track ini. N+1: tidak ditemukan panggilan per baris. OWASP A01/API1/API5/API7: guard dan frame dibaca; route backend tidak ada pada diff ini. A02/API8: tidak ada perubahan konfigurasi. A03: tidak ada perubahan dependensi. A04: tidak ada perubahan kriptografi atau token. A05: teks dirender React; tidak ada HTML mentah. A06/API6: request memakai field dari input; server tetap otoritatif. A07/API2: tidak ada perubahan autentikasi. A08: split dikirim lewat hook outcome; log dan transaksi berada di backend di luar diff ini. A09: tidak ada logging baru. A10: error submit ditangani; temuan FF06 di atas terbuka. API3: tidak ada field owner/status/total sebagai otoritas. API4: batas bagian maksimal 10 ada. API9: tidak ada perubahan inventaris rute. API10: tidak ada konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Endpoint backend split tidak termasuk diff track ini, jadi pemeriksaan endpoint terbatas pada kontrak dokumentasi dan shared schema.
```

### fs2-s1

```text
Verdict: APPROVED
Summary: [Certain] `keep[]` index mapping matches the converter’s named-line filter and table order. The new test uses form row 1 as `keep[0]`, checks the correct cell and preserved value, and the existing parts mapping test remains intact.

Findings:
- none

Earlier findings: [Certain] fs1-s1-F1: closed — `keep.<n>.quantity` now maps to the corresponding form row’s `keep` field.
```
