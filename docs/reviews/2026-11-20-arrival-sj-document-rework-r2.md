# Review: arrival SJ document — rework DESIGN and PLAN, round 2

- Stage: DESIGN and PLAN (combined, rework delta)
- Reviewed commit: `226114141`
- Reviewer: `codex:gpt-6-luna` (effort high), read-only
- Author: `claude:fable`
- Verdict: REVISE (2 medium)

## Dispositions

| Finding | Severity | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted | `api.md` → Order of work puts the replay lookup before the shipment read; `flow.md` and plan N9 agree; the T26 Verification names the retry after a success |
| F2 | medium | accepted | `api.md` and `flow.md` state that the delete is best effort and logged; README records the accepted low risk; the T26 Verification names the failed delete case |

Lessons: no new lesson. L227 (replay before a state guard) and L228 (unlocked check) state the rules.

## Reviewer output

Verdict: REVISE  
Summary: **[Certain]** F1 dan F2 masih terbuka: replay setelah arrival sukses ditolak sebelum idempotency check; cleanup gagal dapat meninggalkan object yatim. Temuan ini berada dalam delta.

Findings:
- id: F1
  severity: medium
  rule: S11
  path: `docs/modules/qc/arrival-sj-document/flow.md:36-39,53`; `docs/plans/2026-11-20-arrival-sj-document.md:166-169`
  evidence: N9 dan flow memeriksa shipment belum tiba sebelum mencari replay di transaksi. Setelah request pertama sukses, retry dengan key dan payload sama melihat `arrived_on` terisi, lalu ditolak sebelum replay lookup; kontrak justru menjanjikan response pertama. `executeCommand` saat ini memeriksa replay di `tracking.service.ts:373-380`.
  fix: Urutkan preflight agar replay valid dikenali sebelum penolakan `already arrived`. Tambahkan verifikasi retry berurutan setelah commit sukses, termasuk tidak ada upload object baru.

- id: F2
  severity: medium
  rule: E01, API4
  path: `docs/modules/qc/arrival-sj-document/flow.md:51-56`; `docs/modules/qc/arrival-sj-document/api.md:40-44`; `docs/plans/2026-11-20-arrival-sj-document.md:167-169`
  evidence: Delta menjanjikan object selalu terhapus setelah transaksi menolak. Primitive yang direncanakan untuk dipindah menangkap kegagalan `deleteObject` dan hanya mencatat warning (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:601-602`). Skenario: upload berhasil → transaksi menolak request stale → penghapusan gagal → object tertinggal meski request menjawab error.
  fix: Tetapkan perilaku cleanup gagal, termasuk pencatatan dan pemulihan orphan. Ubah jaminan docs dan verifikasi T26 agar sesuai perilaku tersebut.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; lima module docs; review r1; delta r2; bagian Rework T25–T37 dan N9–N13; receipt flow BR1, BR2, BR9, BR12, D1, D2, A02; sumber API, shared, dan UI yang ditentukan; checklist backend, frontend, auth, upload, DS, dan testing. AC1–AC5, AC7, AC14–AC17 dipetakan ke verifikasi; ownership tidak berbagi path; deferred trigger dan `sj_document_required` tetap direncanakan untuk arrival.

### Coverage (owasp.md)

- Idempotency: found — F1, replay sukses tertolak pada urutan preflight.
- Race conditions: not found — transaksi mengunci shipment dan mengulang pemeriksaan; race preflight-ke-transaksi dicatat dan direncanakan untuk diuji.
- N+1: not found — T26 mencantumkan pemeriksaan manual insert; T30 mencantumkan assertion panggilan service.
- A01 Access control / API1 / API5 / API7: not found — permission dan scope dicakup; tidak ada URL pengguna.
- A02 Misconfiguration / API8: not found — batas body direncanakan; tidak ada perubahan konfigurasi keamanan.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan secret atau autentikasi.
- A05 Injection: not found — tidak ada SQL dinamis atau input URL eksternal baru.
- A06 Insecure design / API6: found — F1, retry arrival tidak memenuhi perilaku idempotency.
- A07 Authentication / API2: not found — autentikasi tidak berubah; test 401/403 direncanakan.
- A08 Data integrity: found — F2, cleanup gagal dapat meninggalkan object tanpa row database.
- A09 Logging and alerting: not found — audit event direncanakan; helper mencatat warning untuk orphan.
- A10 Exceptional conditions: found — F2, kegagalan penghapusan ditelan.
- API3 Object properties: not found — payload memakai schema shared; tidak ada field owner/status dari client.
- API4 Resource consumption: found — F2, orphan storage dapat menumpuk.
- API9 Inventory: not found — T34 mencakup Postman; tidak ada endpoint publik atau integration baru.
- API10 Third-party APIs: n/a — tidak ada provider API baru.

Limitations: Review statis atas delta dan kode yang ditentukan. Tidak menjalankan test, gate, atau Git; implementasi rework belum diverifikasi.
