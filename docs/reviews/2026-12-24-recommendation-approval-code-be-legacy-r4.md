# CODE review r4 — Recommendation approval, track be-legacy

- Reviewed commit: e8c8d1719d (delta 6a211cc6c3..e8c8d1719d, apps and packages)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_14e2140723b8
- Verdict: REVISE (2 medium, 1 low; no high)
- Round: 4
- Review checkout: detached scratch checkout at e8c8d1719d; `git status --short` empty before and after

## Slice R4

Verdict: REVISE
Summary: [Certain] Delta memulihkan kotak unit setelah baris ke-500 dan menutup kasus `FO-ALK` pada ronde 3. Guard masih bisa mengembalikan 403 untuk unit yang belum selesai, dan batch unit baru bisa melampaui batas parameter PostgreSQL.

Findings:

- id: R4-F1
  severity: medium
  rule: BR27, AC27e, AC28d
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.open-work-orders.shared.ts:101
  evidence: [Certain] Kueri memilih unit melalui filter baris kandidat. Misalnya, unit legacy FFO memiliki WO 10 kg yang teralokasi penuh dan WO 5 kg tanpa alokasi. WO kedua masuk FFO melalui kategori `fragrance-oil` meski tanpa pemasok utama. Sign-off menghitung sisa 5 kg, tetapi kueri unit melewatkannya. Akibatnya, `candidates.service.ts:436` mengembalikan 403 dan `approvers` kehilangan kotak FFO.
  fix: Tentukan cakupan unit dari identitas legacy dan isi sign-off. Terapkan filter pemasok utama saat memilih baris kandidat.

- id: R4-F2
  severity: medium
  rule: D09, AC27e
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.units.shared.ts:189
  evidence: [Certain] Delta mengirim seluruh unit sekaligus ke pembaca tahap sebelum memindai halaman. `recommendation-stage.shared.ts:68–85` mengikat empat parameter per unit Prodev. Dengan 16.384 unit dalam satu kategori dan periode, kueri mengirim 65.536 parameter dan dapat menggagalkan kedua endpoint. Sebelumnya pembaca tahap menerima paling banyak 500 unit per halaman.
  fix: Baca status unit dalam batch terbatas, atau gunakan parameter array. Gabungkan hasilnya dalam snapshot yang sama.

- id: R4-F3
  severity: low
  rule: G11
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.units.shared.ts:139
  evidence: [Certain] Delta menambah `facts` sebagai argumen posisi kelima pada `classifyOpenWorkOrders`. Pemanggilan di baris 196 meneruskan `readStates` dan `facts` sebagai argumen posisi terpisah.
  fix: Kelompokkan `readStates` dan `facts` dalam satu objek opsi.

Round 1 status:

- R3-F1: fixed. `candidates.units.shared.ts:189–202` mengambil daftar unit di luar loop 500 baris. Tes `candidates.legacy-units.test.ts:35–49` mencakup unit B di posisi ke-501.
- R3-F2: partly fixed. `candidates.units.shared.ts:125–127` menyaring unit selesai berdasarkan isi sign-off. Filter sebelum tahap itu masih bisa melewatkan unit yang belum selesai, seperti pada R4-F1.
- R3-F3: fixed. `candidates.units.shared.ts:190–196` menghitung tahap dan status penutupan sekali untuk pemindaian, lalu memakai hasilnya kembali di setiap halaman.
- R3-F4: fixed. `candidates.legacy-params.test.ts:45–50` melempar galat saat spy tidak menangkap kueri berparameter dan menguji kondisi tersebut.
- R3-F5: fixed. `candidates.open-work-orders.shared.ts:32–35,74–85` memakai opsi `includeUnitless` dan objek `scope` serta `page`.

Coverage: Seluruh `delta-r4.diff` untuk `e8c8d1719d`, lima temuan ronde 3, dan kontrak yang terkait langsung. Untuk L1-R1-F3, `candidates.service.ts:539–552` mengirim `null` pada keempat kolom harga tersembunyi. Skema bersama mendefinisikan `null` sebagai harga tersembunyi, sehingga respons API membedakannya dari harga Rp0.

Limitations: Tinjauan statis atas delta yang diberikan. Saya tidak mengubah file atau menjalankan Git, tes, maupun gate.

## Dispositions (orchestrator, ARC)

All findings are accepted.

- R4-F1 (medium): accepted. The unit selection of the approvers read and the 403 use the unit content of the WOs (the sign-off rule), not the candidate row filter, so a WO without a preferred supplier still keeps its unit open; test the finding case.
- R4-F2 (medium): accepted. Read the stages in chunks that stay well under the PostgreSQL bind parameter limit (for example 1000 units per call), or with one array parameter; keep the statement count bounded per chunk; test with more units than one chunk.
- R4-F3 (low): accepted. Named options instead of positional arguments.
