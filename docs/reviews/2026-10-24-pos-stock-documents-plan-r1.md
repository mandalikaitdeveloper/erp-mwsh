# PLAN review r1 — POS stock documents plan 1 (branch feature/pos-stock-documents)

Reviewer: Codex CLI 0.164.0 `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-10-23). Author: Claude Code (claude-opus-5-5). Reviewed commit: `b3fb6c04`. Target: `docs/plans/2026-10-24-pos-stock-documents.md` with the approved module docs `docs/modules/integration/stock-document/`.

Verdict: REVISE
Summary: [Certain] Plan belum dapat disetujui karena batas body dapat dilewati oleh logger dan kontrak sengaja meninggalkan commit merah. Cakupan verifikasi juga belum lengkap.

Findings:

- id: P1
  severity: high
  rule: S06, S22, AB7
  path: docs/plans/2026-10-24-pos-stock-documents.md:29
  evidence: "[Certain] T5 hanya merencanakan bodyLimit pada route. request.logger.ts:20 membaca JSON mentah setelah respons tanpa hasil validasi. Dengan Content-Length melebihi 512 KB, Hono menolak sebelum membaca body, tetapi logger kemudian membaca seluruhnya. Respons tetap 413, sementara biaya parsing dan logging tidak dibatasi."
  fix: "Tambahkan perbaikan logger agar tidak membaca body mentah yang ditolak. Tetapkan file middleware tersebut kepada be. Uji respons 413 sekaligus ketiadaan pembacaan ulang body."
  disposition: Accepted. T5 now owns apps/api/src/middleware/request.logger.ts: no raw body read on a 413 or above 64 KB (N6), with a new request.logger.test.ts; the requirement map row BR16 checks it.

- id: P2
  severity: medium
  rule: H07, G13, FU07, flow §6.2
  path: docs/plans/2026-10-24-pos-stock-documents.md:39
  evidence: "[Certain] N4 secara eksplisit membiarkan typecheck web gagal setelah commit T2. integration-client.labels.ts:5 memakai Record<IntegrationScopeDTO, ...>, sehingga scope baru membutuhkan label pada batas commit yang sama. Menjalankan T8 segera sesudahnya tetap meninggalkan commit kontrak merah."
  fix: "Atur batas commit dan ownership agar registry serta label selalu kompatibel. Cantumkan typecheck API dan web sebelum menetapkan Contract SHA."
  disposition: Accepted. T2 writes the one label entry in integration-client.labels.ts in the same commit as the scope (N4, ownership contract row); T2 verification runs the API and web typecheck; the Contract SHA is the T2 commit.

- id: P3
  severity: medium
  rule: L007, T08, T11
  path: docs/plans/2026-10-24-pos-stock-documents.md:28
  evidence: "[Certain] Verification belum memetakan beberapa kewajiban secara konkret: canonical hash rekursif BR3; independensi parts BR13; penyimpanan metadata BR15; dan partial backlog 59 pada AC4. T08 belum menguji dua client dengan document_id dan movement_id sama. T5 juga tidak menjalankan kasus revoked key AB6 atau flood AB8. Pencantuman AB6–AB8 pada kolom Rules bukan verifikasi; limiter bahkan dilewati ketika NODE_ENV=test."
  fix: "Tambahkan matriks requirement ke nama tes, task, dan perintah. Lengkapi kasus tersebut, replay/conflict dokumen all-zero, serta assertion rollback header, movement, dan saldo saat konflik movement."
  disposition: Accepted. A requirement map lists every plan-1 BR, AC, and AB with its task and test case: recursive hash order (BR3), parts out of order (BR13), metadata stored (BR15), partial backlog 59 (AC4), two clients with the same ids (T08), all-zero replay and conflict, rollback on a movement conflict, revoked key (AB6). AB8 is N8: the limiter skips NODE_ENV=test, the route sits under integrationRoutes, and rate.limit.test.ts covers the limiter.

- id: P4
  severity: medium
  rule: D14, T07, BR8
  path: docs/plans/2026-10-24-pos-stock-documents.md:27
  evidence: "[Likely] Batch insert mengikuti urutan input dapat deadlock pada unique key movement. Skenario: dua dokumen satu client memakai FG berbeda, tetapi mengirim movement_id [a,b] dan [b,a]. Lock FG tidak menyerialkan keduanya. Tes overlapping FG T4 tidak mencakup skenario ini."
  fix: "Tetapkan urutan konsisten untuk pengambilan unique key movement, sambil mempertahankan hasil dalam urutan input. Tambahkan race test tersebut; pihak yang kalah harus menerima 422 tanpa perubahan parsial."
  disposition: Accepted. T3 inserts movements in idempotency-key order and returns results in input order (N5); the race row of the map adds keys in reverse order without a deadlock, the loser gets 422.

- id: P5
  severity: medium
  rule: H06, BR19, AC5
  path: docs/plans/2026-10-24-pos-stock-documents.md:30
  evidence: "[Certain] T6 menyebut perubahan deskripsi penjualan, sedangkan T8 hanya menyebut teks baris 175. integration-openapi.ts:150 masih menjanjikan qty > 0. integration-docs.tsx:178 masih menyatakan koreksi bulan lama tidak mengubah bulan berikutnya. Kedua klaim bertentangan dengan BR19 dan AC5."
  fix: "Masukkan seluruh teks tersebut dalam T6/T8. Regenerasikan OpenAPI dan verifikasi deskripsi saldo negatif serta propagasi posting mundur."
  disposition: Accepted. T6 rewrites the OpenAPI texts at integration-openapi.ts lines 150 and 163; T8 rewrites integration-docs.tsx lines 175 and 178; T9 updates the README month-propagation text. The openapi test asserts the new texts.

- id: P6
  severity: low
  rule: feature-plan; backend-dev-flow layer map A
  path: docs/plans/2026-10-24-pos-stock-documents.md:31
  evidence: "[Certain] T7 mengubah tiga query service, tetapi REQUIRED SKILL hanya berisi backend-endpoint dan backend-testing. Peta layer menetapkan backend-database untuk perubahan query."
  fix: "Tambahkan backend-database pada REQUIRED SKILL T7."
  disposition: Accepted. T7 lists backend-database.

- id: P7
  severity: low
  rule: testing-policy; FU05
  path: docs/plans/2026-10-24-pos-stock-documents.md:32
  evidence: "[Certain] T8 mengubah presentasi checkbox dan docs panel, tetapi Verification hanya mencantumkan tes dan gate. Penulisan UIT pada T9 tidak menghasilkan bukti visual."
  fix: "Tambahkan verifikasi visual dialog dan docs panel, termasuk keterbacaan serta keyboard. Browser hanya dijalankan setelah persetujuan pengguna."

Coverage: Commit HEAD cocok dengan b3fb6c04. Plan dibaca penuh sebelum kelima dokumen modul. Diperiksa AGENTS.md, CLAUDE.md, product-context, flow §2/3/5/6/7, feature-plan, katalog BE/FE, peta skill, testing-policy, dan checklist keamanan/review. Seluruh BR1–BR4, BR7–BR16, BR18–BR19, AC1–AC9, serta AB1–AB8 ditelusuri ke Verification. Item plan 2 tetap dikecualikan. Ownership §6.3, dependensi, resetDatabase, scope/label, parser/OpenAPI, path, dan script package diperiksa. Path existing tersedia; file baru dapat diidentifikasi.

- Idempotency: found P3; replay, hash, namespace client, dan unique constraints diperiksa.
- Race conditions: found P4; advisory lock, lock FG, dan transaksi diperiksa.
- N+1: not found pada rancangan batch movement dan query pembaca yang diperiksa.
- A01 Access control / API1 / API5 / API7: not found; scope dan pengecualian outlet plan 1 diperiksa.
- A02 Misconfiguration / API8: found P1.
- A03 Supply chain: n/a; tidak ada perubahan dependency.
- A04 Cryptography: not found; SHA-256 direncanakan, pengujian canonicalization kurang pada P3.
- A05 Injection: not found; primitive SQL memakai tagged templates.
- A06 Insecure design / API6: found P3/P4.
- A07 Authentication / API2: found celah Verification AB6 pada P3.
- A08 Data integrity: transaksi atomik direncanakan; assertion rollback perlu diperjelas pada P3.
- A09 Logging and alerting: log applied-only direncanakan; tidak ada perubahan alerting.
- A10 Exceptional conditions: found P4; mapping konflik dan pool timeout diperiksa.
- API3 Object properties: not found; authority fields dihitung server dan unknown fields dibuang.
- API4 Resource consumption: found P1/P3.
- API9 Inventory: found P5; penambahan operasi OpenAPI dan urutan parser diperiksa.
- API10 Third-party APIs: n/a; tidak ada panggilan outbound baru.

Limitations: Review statis tahap PLAN. Tidak menjalankan tes, gate, browser, atau reproduksi konkurensi. Implementasi baru belum tersedia. Tidak mengubah, membuat, atau menghapus file.
  disposition: Accepted. T8 adds a visual check of the client dialog and the docs panel (focus and text), in the browser only after the user says yes.
