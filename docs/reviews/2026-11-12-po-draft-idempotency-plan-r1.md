# PLAN review r1 — po-draft-idempotency

- Reviewed commit: 76fae0d8c6e4a27cf7b078403614361dc4e1314a
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reply

Verdict: REVISE  
Summary: **[Certain]** Rencana mencakup BR1–BR11 dan AC1–AC10, serta jalur tes yang disebut cocok dengan script dan konfigurasi Vitest. Rencana belum mencantumkan gate security wajib untuk kedua track; verifikasi BR4 juga belum dinyatakan secara eksplisit.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-12-po-draft-idempotency.md:24
  evidence: Task T1–T6 tidak mencantumkan `backend-security-review`, `frontend-security-review`, atau file bukti security. T6 hanya menyebut CODE review. `docs/ai-development-flow.md:139` mewajibkan gate security per track untuk Full, dan bagian §7 mewajibkan catatan `docs/reviews/YYYY-MM-DD-<topic>-<track>-security.md`.
  fix: Tambahkan gate security untuk track backend dan frontend, termasuk skill wajib, verifikasi `bun run check:security`, dan file bukti masing-masing sebelum CODE review.
- id: F2
  severity: low
  rule: S11
  path: docs/plans/2026-11-12-po-draft-idempotency.md:27
  evidence: Verifikasi T2 menguji replay, konflik payload, transaksi, dan cascade, tetapi tidak menyebut pemeriksaan bahwa `request_hash` berasal dari payload kanonis tanpa `idempotency_key` seperti BR4 dan N4.
  fix: Tambahkan pemeriksaan eksplisit pada verifikasi T2 untuk pembentukan hash dari body tanpa `idempotency_key`.

Coverage:
- Files: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, seluruh dokumen modul yang ditargetkan, `docs/modules/README.md`, rencana lengkap, katalog backend dan frontend, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, OWASP rules, serta file kode, script, dan konfigurasi tes yang diminta.
- Requirements: BR1–BR11, AC1–AC10, AB1–AB4, SOP decisions, ownership, urutan dependensi, contract lock, codebase findings, lokasi dan glob tes, idempotency S11/T08/FS10, race D12–D14/T07, serta tinjauan N+1.
- **Coverage (owasp.md)**
  - Idempotency: found: F2; rencana belum menyatakan verifikasi hash BR4 secara eksplisit.
  - Race conditions: not found: T2 dan T3 mencakup tes paralel, actor scope, transaksi, serta hasil satu PO.
  - N+1: not found: perubahan tidak menambah list/detail endpoint atau pemanggilan API per baris; jalur yang dibaca melakukan lookup per satu key.
  - A01 Access control / API1 / API5 / API7: not found: rencana mempertahankan permission route dan menguji replay tanpa permission baca; tidak menambah URL outbound.
  - A02 Misconfiguration / API8: not found: tidak ada perubahan konfigurasi, CORS, header, atau body limit.
  - A03 Supply chain: n/a: rencana tidak menambah dependensi.
  - A04 Cryptography: not found: hash memakai helper SHA-256 yang sudah ada; tidak ada secret atau token baru.
  - A05 Injection: not found: tidak ada SQL dinamis atau rendering HTML baru yang direncanakan.
  - A06 Insecure design / API6: not found: abuse cases mencakup submit ganda, penggunaan key ulang, scope actor, dan izin baca.
  - A07 Authentication / API2: not found: autentikasi tidak berubah; T3 mempertahankan pemeriksaan 401.
  - A08 Data integrity: found: F1; gate security per track dan bukti security tidak tercantum di tasks.
  - A09 Logging and alerting: not found: AC2 memeriksa satu aktivitas `CREATE`; replay tidak membuat log kedua.
  - A10 Exceptional conditions: not found: T2–T3 menguji kegagalan transaksi, konflik, 400, dan 403.
  - API3 Object properties: not found: validasi tetap melalui schema bersama; tidak ada authority baru dari client.
  - API4 Resource consumption: not found: batas items yang ada tetap berlaku; tidak ada pekerjaan besar atau endpoint baru.
  - API9 Inventory: not found: T6 memperbarui request Postman draft create dan menjalankan validator koleksi.
  - API10 Third-party APIs: n/a: perubahan tidak menambah konsumsi API pihak ketiga.
- SOP decisions: S11, H06, D-names, S11 replay, T08, A08, dan FS10 selaras dengan katalog dan pattern Add To PO.
- Test paths: test API mengikuti script `bun test`; test logic dan UI cocok dengan include/exclude `vitest.logic.config.ts` dan `vitest.ui.config.ts`.
- Integritas: replay, konflik, actor scope, transaksi, serta race memiliki skenario verifikasi; BR4 masih perlu verifikasi hash eksplisit.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Karena itu, perilaku implementasi belum diverifikasi; review ini menilai rencana dan kecocokan jalur verifikasinya.

## Dispositions

- F1: accepted as a note, not as tasks. `feature-plan` rule 6 says gates are not tasks. The plan now has a Gates paragraph under the task table: the be and fe security checkpoints, their skills, their evidence files, `bun run check:security`, then the CODE review loops.
- F2: accepted. T2 Verification now checks BR4 (hash without the key).
