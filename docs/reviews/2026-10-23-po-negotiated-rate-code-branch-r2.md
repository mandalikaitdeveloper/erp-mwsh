# CODE review r2 — PO negotiated exchange rate (r1 fix diff)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, two slices. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `79f02ec8` (fix diff from `dbbe553e`).

## Slice A

Verdict: REVISE
Summary: [Certain] Dua temuan medium pada perbaikan A-F3: replay melewati otorisasi kategori terbaru, dan konflik key lintas supplier tidak selalu menghasilkan 409. A-F1 dan A-F4 tertangani; A-F2 sudah dibatasi di database, tetapi tes regresinya belum membuktikan batas tersebut.

Findings:

- id: F1
  severity: medium
  rule: S05, H04
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:98
  evidence: Replay memanggil `detailForWrite` sebelum pemeriksaan scope. Fungsi tersebut melewati pemeriksaan izin (`po.service.ts:1371,1506`). Skenario: aktor hanya memiliki Local write, membuat draft dengan key K; admin mengubah supplier menjadi IMPORT melalui update normal (`suppliers/supplier.service.ts:154`). Replay K lewat route Local masih mengembalikan seluruh detail PO Import, termasuk perubahan terbaru. Jalur fallback pada baris 111 memiliki celah sama.
  fix: Periksa izin dan kategori supplier PO saat ini sebelum mengembalikan detail replay. Jangan mensyaratkan ulang versi WO untuk replay. Tambahkan tes perubahan source supplier → replay ditolak tanpa membocorkan detail.

- id: F2
  severity: medium
  rule: S11, D14, T07, T08
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:106
  evidence: Lock hanya berdasarkan supplier; fallback hanya menangani P2002. Dua request memakai aktor, kategori, RM, dan key sama, tetapi supplier berbeda. Keduanya dapat membaca key yang belum tersedia. Setelah request pertama commit, request kedua gagal pada BR-1 di `po.service.ts:2433`, sebelum `afterWrite` memasukkan key. Hasilnya 422, bukan 409 `IDEMPOTENCY_CONFLICT`. Tes paralel baru memakai supplier sama sehingga hanya menguji serialisasi lock supplier.
  fix: Serialisasikan keputusan berdasarkan scope+key lintas supplier, dengan urutan lock tetap. Periksa replay/conflict sebelum validasi efek. Tambahkan race deterministik lintas supplier; pastikan satu efek dan satu konflik 409.

- id: F3
  severity: low
  rule: T03, T09, testing-policy
  path: apps/api/src/test/purchase/po/suppliers/suppliers.service.test.ts:198
  evidence: Tes memasukkan 30 draft, lalu hanya memeriksa Map hasil. Implementasi lama yang mengambil seluruh draft lalu memilih dalam memori menghasilkan Map sama. Tes tetap lolos ketika masalah A-F2 dikembalikan.
  fix: Tambahkan pemeriksaan bentuk query atau bukti batas baris hasil database. Tes harus gagal ketika pemilihan kembali memakai pengambilan seluruh draft.

- id: F4
  severity: low
  rule: T05, T06
  path: packages/shared/src/purchase/po/candidates/candidates.schema.test.ts:98
  evidence: Ketiga input tes “rejects coercion, IDR exchange fields, and unknown fields” tidak menyertakan `idempotency_key`. Kini semuanya ditolak karena key hilang. Penghapusan validasi qty, larangan exchange field IDR, atau `.strict()` tidak lagi membuat tes ini gagal.
  fix: Sertakan key valid pada setiap input. Periksa path error agar masing-masing kasus membuktikan penolakan field yang dimaksud.

Coverage: Membuka 16 file slice A, seluruh hunk berubah, tes terkait, migration, model, shared contract, Postman, dan PRD §18. Membaca plan penuh, disposisi r1, AGENTS.md, CLAUDE.md, product context, katalog backend, checklist review/security/auth, testing policy, serta security evidence. Lifecycle key frontend dibaca sebagai konteks A-F3. SOP decisions module README: n/a, Standard memakai legacy PRD.

## Slice B

Verdict: REVISE
Summary: [Certain] B-F1–B-F7 diperbaiki dengan regresi terkait. Bagian frontend A-F3 masih memungkinkan penambahan qty ganda saat retry.

Findings:

- id: F1
  severity: medium
  rule: FS10, S11, T08
  path: apps/web/src/features/purchase/po/candidates/components/candidate-rate-input.tsx:33
  evidence: Kurs ketikan memakai `new Date()` setiap render; merge asing melakukan hal sama pada baris 38. Tanggal masuk payload melalui `rm-supplier-compare-dialog.tsx:146`. Hook `use.candidates.ts:51` membandingkan seluruh payload dan mengganti key ketika timestamp berubah. Skenario: WO bersisa 100, Add To PO qty 10 berhasil tetapi respons hilang. Render setelah error menghasilkan tanggal baru. Retry tanpa perubahan pengguna mendapat key baru, sehingga backend menambah qty menjadi 20. Tes retry dialog hanya mencakup tanggal snapshot tetap; tes hook memakai payload IDR tanpa tanggal.
  fix: Simpan tanggal bersama operasi dan pertahankan payload serta key selama retry. Perbarui hanya setelah perubahan input nyata, sukses, atau pembukaan dialog baru. Tambahkan regresi retry kurs ketikan dan merge asing dengan waktu maju; pastikan payload serta key identik.

Coverage: Seluruh 21 file slice B dibuka, termasuk hunk perubahan dan tes terkait. Memeriksa diff, plan lengkap, PRD §18, disposisi r1, AGENTS.md, CLAUDE.md, product context, katalog frontend, checklist review/security/auth, DESIGN, testing policy, dan security evidence. Memeriksa reload konflik, sumber tanggal, merge per supplier, notice 503, presisi enam desimal, reset kosong, serta error field amend. Konteks A-F3 mencakup transaksi `afterWrite`, replay di bawah supplier lock, fallback P2002, scope/hash, constraint migration, dan tes replay/paralel. SOP decisions README: n/a; Standard memakai legacy PRD.

## Dispositions

- A-F1 accepted. A replay now re-checks that the draft's supplier is in the route category before returning PO detail (403 otherwise). Test red first. `f5e7be99`.
- A-F2 accepted. An advisory lock on the request key is taken before the supplier lock (fixed order), so one key sent to two suppliers gives one draft and one 409. Cross-supplier race test red first. `f5e7be99`.
- A-F3 accepted. The merge-draft test counts rows returned by the database (expects 1 of 30); a mutation check with the old load-all implementation fails it. `f5e7be99`.
- A-F4 accepted. Each rejection case starts from a valid body and asserts the refused field. `f5e7be99`.
- B-F1 accepted. A typed rate keeps its typed time; a merge row uses the dialog-open time; a retry keeps payload and key. Fake-timer retry test red first. `6e4cc939`.
