# DESIGN review r1 — po-number-format

- Reviewed commit: `966c4edf0`
- Stage: DESIGN, round 1 (whole target: `docs/modules/purchase/po-number-format/`)
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high` (roster answer of this run, 2026-12-01)
- Author: Claude Code, `claude-fable-5-2`
- Orca: run `run_58e7ed838c7f`, task `task_9457eeced5b3`, dispatch `ctx_53603d18d58f`, message `msg_62691884452b`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Urutan lock yang didokumentasikan memungkinkan deadlock antara amend dan approval. Guard registry juga masih dapat dilewati oleh penulisan SQL tertentu. Kontrak amend, pratinjau, dan kriteria penerimaan perlu diselaraskan sebelum desain masuk tahap plan.

Findings:
- id: F1
  severity: high
  rule: D14, T07
  path: docs/modules/purchase/po-number-format/data.md:46
  evidence: Amend memegang sequence pada langkah 5 (flow.md:49–78), lalu amend gabungan dengan perubahan qty mengunci WO (amend.service.ts:94–96, 176–187). Approval mengunci WO sebelum sequence (po.service.ts:1191–1206 dan approval.service.ts:293–297, 69–76). Contoh dua supplier FRAGRANCE yang berbagi WO Desember, dengan PO A multi-WO bertanggal November dan PO B bertanggal Desember. Amend A dapat memegang FOM:2026 sambil menunggu WO. Approval B dapat memegang WO sambil menunggu FOM:2026. Aturan satu PO aktif per RM memakai bulan tanggal PO (po.service.ts:1285–1300).
  fix: Tempatkan lock sequence setelah semua lock sumber daya yang dipakai bersama oleh approval dan amend. Dokumentasikan urutan lengkap dan uji amend gabungan melawan approval dengan lock yang ditahan.

- id: F2
  severity: high
  rule: D13, D14, L321
  path: docs/modules/purchase/po-number-format/data.md:25
  evidence: Guard melewati INSERT bersufiks. Setelah A mendapat POL20260930005, INSERT POL20260930005-A untuk B tetap mengisi nilai 005 tanpa mengambil lock atau memeriksa pemilik. UPDATE langsung dapat pula mengosongkan kedua kolom turunan pada nomor A, lolos CHECK pasangan null, dan menyembunyikan nilai dari pencarian. Keduanya bertentangan dengan invariant di data.md:40–43.
  fix: Grandfather baris bersufiks pada backfill. Jaga setiap INSERT yang mengklaim nilai baru dan kunci perubahan kolom turunan atau identitas registry. Biarkan UPDATE yang hanya memensiunkan nomor berjalan. Tambahkan uji SQL untuk kedua jalur.

- id: F3
  severity: medium
  rule: D12, D13, D14, E03
  path: docs/modules/purchase/po-number-format/flow.md:31
  evidence: Pembuatan sequence saat belum ada belum menentukan cara yang aman saat dua approval pertama masuk bersama. purchase-order.shared.ts:702–714 sudah memakai INSERT ON CONFLICT DO NOTHING lalu FOR UPDATE. Guard juga dapat menolak pemilihan otomatis jika writer SQL mengklaim 005 setelah SELECT menemukan 005 dan sebelum registry INSERT. API hanya mendefinisikan konflik manual. Mapper yang ada bergantung pada bentuk 23505 dan masih melaporkan po_number (purchase-order.shared.ts:789–815).
  fix: Tetapkan pola insert dan lock yang sudah ada untuk baris baru. Definisikan hasil konflik guard bagi tiap mode dan petakan constraint atau SQLSTATE yang spesifik melalui mapper yang ada. Tambahkan uji dua approval pada series kosong dan uji benturan writer SQL dengan pencarian otomatis.

- id: F4
  severity: medium
  rule: BR10, D13, D14
  path: docs/modules/purchase/po-number-format/flow.md:67
  evidence: Cabang fragrance yang mempertahankan nilai langsung menuju write setelah memeriksa alias milik sendiri. Cabang itu melewati lock dan pemeriksaan pemilik pada diagram, meski flow.md:77–78 dan data.md:46 juga mensyaratkan lock. Misalnya backfill menyimpan FOM22092026-026 untuk A dan FOM01102026-026 untuk B. Jika A pindah ke 20 September, nomor baru mengikuti BR10, tetapi guard menolak 026 karena sudah dipegang B. Backfill dapat menyimpan kedua teks tersebut sebagai dua nomor lama yang berbeda.
  fix: Jalankan cabang pertahankan nilai di bawah lock sequence. Tetapkan hasil ketika nilai lama juga dipegang PO lain. Nyatakan pengecualian D5 dan A6 langsung dalam aturan BR10 dan tambahkan contoh untuk tiap cabang.

- id: F5
  severity: medium
  rule: BR10, DS-M01
  path: docs/modules/purchase/po-number-format/ui.md:106
  evidence: PO pernah memakai FOM22092026-026 dan kini memakai FOM20092026-026. Jika pengguna memilih 22 September lagi, UI dan ringkasan menjanjikan 026. API akan mengambil nomor otomatis sesuai api.md:38 dan A6, misalnya 028.
  fix: Gunakan retired_po_numbers yang sudah tersedia untuk mendeteksi hasil yang pernah dipakai. Tampilkan pratinjau otomatis pada kasus A6 dan tambahkan AC UI serta service untuk perubahan kembali ke tanggal lama.

- id: F6
  severity: medium
  rule: BR12, H02
  path: docs/modules/purchase/po-number-format/api.md:35
  evidence: BR12 dan ui.md:97 membatasi Format baru ke tanggal yang tetap. Tabel API mengizinkan AUTOMATIC dengan tanggal baru, dan diagram flow.md:61–63 masih mengecek konformitas tanpa menyebut tanggal pembanding. Untuk POL20261126001 pada 26 November, AUTOMATIC dengan tanggal 20 November dapat berarti 422 menurut tanggal tersimpan atau alokasi baru menurut tanggal target.
  fix: Selaraskan tabel API, flow, dan UI dengan BR12. Nyatakan hasil request AUTOMATIC dengan tanggal berbeda, tanggal yang dipakai untuk cek konformitas, dan satu AC route untuk kombinasi tersebut.

- id: F7
  severity: medium
  rule: H02, FF02, FF03, FF06
  path: docs/modules/purchase/po-number-format/api.md:23
  evidence: AB6 mensyaratkan penolakan prefix atau tanggal dari klien. Strict pada objek amend terluar tidak menetapkan perilaku field asing di dalam po_number_change. Validator meneruskan issue Zod apa adanya (validator.ts:12–16). Field asing bisa menghasilkan path akar pada objek yang strict, sedangkan format sequence gagal pada path bertingkat. Konverter yang sudah ada masih membangun po_number (po-amend-payload.ts:46–48, 83–88). Drawer memetakan po_number dan menganggap hampir semua 409 sebagai stale (amend-drawer.tsx:120–136, amend-form.ts:142–154).
  fix: Jadikan kedua objek mode strict. Dokumentasikan path validasi dan petakan 400/422 melalui handleApiFormError. Perbarui konverter, daftar field yang berubah, dan pemetaan 409 berdasarkan code. Gunakan nama sequence dari kontrak untuk input manual. Uji request dengan field asing di dalam kedua mode.

- id: F8
  severity: medium
  rule: BR14, E03
  path: docs/modules/purchase/po-number-format/api.md:34
  evidence: Jika A pernah memiliki POL20261203007 dan sekarang memiliki POL20261203001, MANUAL 007 lolos kondisi “another PO” di flow.md:58. Primary key registry tetap menolak teks tersebut. Jika MANUAL 001 dikirim dengan perubahan harga, flow.md:81 menyebut nomor sebagai no-op, tetapi tabel API menyatakan setiap hasil MANUAL membangun nomor.
  fix: Dokumentasikan 409 untuk teks retired yang persis sama, termasuk milik PO sendiri. Bedakan no-op nomor dengan amend tanpa perubahan apa pun. Tambahkan AC untuk keduanya dan pertahankan guard primary key.

- id: F9
  severity: medium
  rule: S11, T08, FS12, DS-M07
  path: docs/modules/purchase/po-number-format/README.md:300
  evidence: Jika amend mengalokasikan nomor dan commit tetapi respons hilang, resend versi lama mendapat 409 stale. Itu memastikan satu efek, tetapi tidak membedakan commit milik pengguna dari update orang lain. ui.md:164–174 tidak menetapkan keadaan ini. Approve dan submit sudah punya replay dari snapshot sebelum cek status, tetapi UI yang ikut disentuh termasuk backlog PO decisions untuk FS12 (approval.service.ts:129–141, 275–283, docs/plans/2026-11-25-mutation-outcome-states.md:383).
  fix: Pertahankan replay approve dan submit dan uji satu nomor, satu perubahan versi, dan satu audit saat retry. Tetapkan cara memastikan hasil amend ketika respons hilang. Gunakan replay deterministik bila renumber masuk cakupan S11, atau catat batas S11 dan tetapkan verifikasi hasil yang bisa dijalankan dari UI. Terapkan keadaan DS-M07 untuk layar simpan yang disentuh.

- id: F10
  severity: medium
  rule: S05, S14
  path: docs/modules/purchase/po-number-format/ui.md:138
  evidence: Matriks memberi “Category order holder (with read)” izin menerbitkan saat approval mati. Service mewajibkan order dan publish, dan web menyembunyikan Terbitkan PO bila publish tidak ada (approval.service.ts:130–147, po-detail-actions.tsx:88–91). Baris approve juga tidak menyebut larangan creator atau submitter menyetujui PO sendiri (approval.service.ts:284–292). README.md:180–181 dan api.md:13–14 membawa syarat yang sama tidak lengkap.
  fix: Nyatakan kedua izin pada jalur publish tanpa approval dan pisahkan hasil order-only di matriks. Catat syarat aktor dan status pada jalur approve. Gunakan AC5 dengan aktor yang memiliki kedua izin.

- id: F11
  severity: medium
  rule: BR5, BR6
  path: docs/modules/purchase/po-number-format/README.md:227
  evidence: BR6 mengatakan “no sequence value up to 999 is free”. Algoritme hanya mencari di atas last_value. Jika last_value 998 dan MANUAL mengambil 999, nilai di bawah 998 bisa kosong tetapi alokasi tetap 409. AB1 pun menjanjikan “no day and no year stops” dalam kondisi ini. AB3 membolehkan hasil “another value or 409” tanpa mengikat hasil pada siapa yang mengambil lock lebih dulu.
  fix: Definisikan habis hanya pada rentang last_value + 1 sampai 999. Uji manual 999 dengan last_value rendah dan dengan last_value 998. Untuk AB3, buat dua urutan lock yang deterministik dan pastikan otomatis maju bila manual menang serta manual mendapat 409 bila otomatis menang.

- id: F12
  severity: medium
  rule: BR5, BR12, D13
  path: docs/modules/purchase/po-number-format/data.md:24
  evidence: Tata bahasa SQL hanya menetapkan panjang digit, sedangkan BR5 menetapkan 001–999 dan konformitas memerlukan hari kalender yang sama dengan Tanggal PO. Misalnya POL20261203000 memenuhi pola literal dan FOM31022026-026 memiliki tahun dan nilai yang dapat diindeks meski tanggalnya tidak valid. api.md:62 tidak menetapkan apakah parser TypeScript harus mengembalikan series untuk keduanya.
  fix: Tetapkan grammar dan kebijakan tanggal serta nilai yang sama untuk SQL, backfill, dan TypeScript. Tentukan apakah format general selain POI/POL dikenali. Uji parser dan backfill dengan contoh valid, sufiks, 000, tanggal mustahil, dan tanggal legacy yang berbeda dari Tanggal PO.

- id: F13
  severity: medium
  rule: BR8, BR15, H06, DS-O03
  path: docs/modules/purchase/po-number-format/ui.md:58
  evidence: Baris Pencil hanya memakai key amend dan number_change_block, tetapi States juga menyembunyikannya jika series null. number_series opsional (api.md:47), sehingga undefined pada respons lama tidak mempunyai keadaan UI. ui.md:62–63 juga menyatakan Ubah PO tetap tersedia saat terblokir. Kode menampilkannya hanya untuk ORDERED atau PARTIALLY_RECEIVED (po-detail-actions.tsx:84–95).
  fix: Tuliskan satu aturan tampilan dengan kondisi izin, status, block, dan series. Bedakan null karena konfigurasi dari field yang absen pada API lama. Tambahkan AC untuk amend tanpa prefix, submit tanpa prefix, pencil pada PO terblokir, dan akses edit yang masih tersedia untuk bagian lain.

- id: F14
  severity: medium
  rule: DS-O02, DS-F04
  path: docs/modules/purchase/po-number-format/ui.md:14
  evidence: Desain menganggap ToggleGroup memenuhi DS-O02, padahal katalog menentukan RadioGroup atau Select untuk jumlah opsi ini. DS-N04 mengarahkan ke registry shadcn ketika komponen yang sesuai belum ada (docs/DESIGN.md:421–432, 601–605). DS-F04 mengarahkan form dengan baris item ke object page. Desain mempertahankan Sheet karena keputusan D1, sehingga klaim bahwa Sheet memenuhi DS-F04 perlu diperbaiki.
  fix: Gunakan kontrol sesuai DS-O02 atau catat pengecualian dengan alasan yang eksplisit. Catat Sheet yang dipilih pengguna sebagai pengecualian DS-F04 sambil mempertahankan tujuan D1.

- id: F15
  severity: medium
  rule: BR1, BR11, BR15, T07
  path: docs/modules/purchase/po-number-format/README.md:241
  evidence: AC22 menetapkan hanya satu harga berubah, tetapi fixture yang memiliki termin bisa mendapat AMEND_PAYMENT_TERMS_REQUIRED bila tagihan supplier berubah (amend.service.ts:257–273). AC19, AC24–AC25, dan AC28 belum menyebut prasyarat amend yang dapat mengubah hasil, termasuk reason, expected_version, block, dan ketersediaan nomor. AC34–AC35 menyebut Ubah PO seolah pengguna mengirim request, padahal UI menyembunyikan field yang perlu dikirim (ui.md:86). Tidak ada contoh penolakan PO ORDERED dengan receipt atau rollback penuh saat alokasi gagal setelah submit mulai menulis.
  fix: Tetapkan fixture sukses bersama dan pengecualian per AC. Pilih kasus AC22 tanpa termin, atau uji payload yang menghormati termin. Pisahkan uji route langsung dari uji tampilan blocked. Tambahkan AC receipt dan rollback untuk status, versi, approval, registry, dan counter.

- id: F16
  severity: low
  rule: docs/conventions/discovery.md §5
  path: docs/modules/purchase/po-number-format/README.md:126
  evidence: po.service.ts:651 adalah listLines untuk baris PO (po.service.ts:610–615). Tracking mengurutkan berdasarkan po_date dan id (tracking.service.ts:259). Klaim pembaca pada README.md:129–130 belum memberi path:line per caller. Klaim lookup alias pada README.md:83 juga hanya menyertakan sumber trigger, bukan pembaca di purchase-order.service.ts:125–136 pada API integrasi.
  fix: Ganti tracking list dengan PO item list dalam bukti sort. Cantumkan rujukan aktual untuk pembaca dan lookup alias. Singgung konverter FE dan pemetaan error yang ikut berubah dalam daftar caller.

- id: F17
  severity: low
  rule: module-documentation rules 2–3
  path: docs/modules/purchase/po-number-format/api.md:9
  evidence: Konsumen QC disebut pada pengantar tetapi tidak pada baris integrasi, dan baris unchanged berada di tabel Changed endpoints. Tabel tidak menandai status tiap baris. Sumber field versi untuk expected_version serta category untuk gating pencil belum dirujuk dari API/Data. Keduanya tersedia di po.schema.ts:522–537. Bagian Ready juga masih menyatakan ui.md adalah pekerjaan berikutnya meski file sudah ada (README.md:386).
  fix: Tandai status endpoint, sebut QC langsung di baris integrasi, dan tautkan sumber field lama yang dipakai UI. Selaraskan langkah berikutnya pada README dengan status desain yang sebenarnya.

Coverage: Putaran DESIGN 1 pada commit 966c4edf0. Saya membaca kelima dokumen target, rujukan po-number-edit dan po-number-six-digits, AGENTS.md, CLAUDE.md, product context, katalog backend/shared/frontend, serta DESIGN dan checklist dokumentasi. Approve dan submit mempertahankan replay dengan key yang sudah ada. Saya memeriksa BR1–BR16, AC1–AC38, AB1–AB9, asumsi dan klarifikasi, sumber temuan, konsumen endpoint, field layar, matriks izin, dan kolom Screen. Seluruh kolom Screen dan sel matriks terisi. Nilai contoh 14/15 karakter, urutan 003 lalu 005, dan hasil sufiks 006 cocok dengan perhitungan. Saya menelusuri service, route, schema, migration, konfigurasi, serta komponen yang dirujuk. Pemeriksaan D09 tidak menemukan kueri per kandidat atau per baris pada desain: 998 nilai yang telah dipakai tetap diperiksa lewat satu kueri, dan detail memakai supplier yang sudah dimuat.

Limitations: Saya tidak memiliki akses baca ke database development yang disebut di Codebase findings atau data produksi. Saya tidak dapat mengonfirmasi jumlah dan bentuk nomor pada database tersebut, atau implementasi aplikasi QC di luar repo. Tes dan gate tidak dijalankan sesuai instruksi.
```

## Dispositions (author, `claude:claude-opus-5-5` after the user's `/model` change; doc author family unchanged: `anthropic`)

Each finding was checked against the code before the disposition. Three fixes touched an approved
rule or added scope; the user decided them first (L022): Q21 (F4), Q22 (F9), Q23 (F14). They are
recorded in the module README → Clarifications → "DESIGN review r1 session 2026-12-01".

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| F1 | high | Accepted | Confirmed: the amend locks the sequence (`amend.service.ts:94-96`) before the work orders of a quantity change (`:176-187`); approve and submit lock the work orders first (`approval.service.ts:150`, `:296`). Fix: full lock order in `data.md` → Locks and README SOP D14; the amend takes the number after every other lock (`flow.md` step 6); AB10 held-lock test. The gap exists on `main` too, with the monthly sequence |
| F2 | high | Accepted | Fix: the guard checks every insert with a series, suffix included; only the backfill (before the trigger) keeps legacy pairs. The trigger is `BEFORE INSERT OR UPDATE` and always computes the two columns from `po_number`; it checks an update that changes `po_number` or `po_id` (`data.md` → Changes, Invariants). AB11 parallel SQL test |
| F3 | medium | Accepted | Fix: a missing sequence row uses `INSERT ... ON CONFLICT DO NOTHING` then `SELECT ... FOR UPDATE` (`purchase-order.shared.ts:695-716` pattern). The guard raises 23505 with "Nomor PO sudah dipakai", which `isNumberTakenError` matches (`purchase-order.shared.ts:806-816`); the 409 per mode is in `api.md` → Error cases and `data.md` → Conflicts from the guard |
| F4 | medium | Accepted (user Q21) | BR10 now names its three fallbacks: stored number not in the fragrance format of its prefix, value held by another PO in the year, new text is a retired number of this PO. The keep-value branch runs under the sequence lock (`flow.md`). AC39, AC40. ASSUMPTION A6 is now part of BR10 |
| F5 | medium | Accepted | Fix: the outcome line uses `retired_po_numbers`; a retired target shows the automatic preview, and the keep-value preview says "(urutan tetap bila belum dipakai PO lain)" (`ui.md` → Outcome line). AC40 covers the UI and the service |
| F6 | medium | Accepted | Fix: `AUTOMATIC` is valid only without a date change; otherwise 422 (AC41, README D6). The conformance check compares the stored number with the stored PO date (BR12 text) |
| F7 | medium | Accepted | Fix: `po_number_change` is a union of two strict objects; validation paths listed in `api.md`; AC30 covers an extra field in each mode. `ui.md` → Forms: the converter sends `po_number_change` and `idempotency_key`; the sheet maps errors by code first, then `handleApiFormError`; the manual field is `sequence` |
| F8 | medium | Accepted | BR14 now names a retired number of this PO (from po-number-edit BR11: a number text is given once). BR11 says a manual value that builds the current number is no number change. AC42, AC43 |
| F9 | medium | Accepted (user Q22) | New BR17: required `idempotency_key` and a replay through `purchase_order_decision_requests` (action `amend`); the replay helpers move to `purchase/internal/` (A02). The sheet adopts DS-M07 and FS12 (`ui.md` → lost answer). AC44–AC46; AB9 updated. The approve and submit replay stays as it is |
| F10 | medium | Accepted | Fix: actors, `api.md`, and the permission matrix name `order` and `publish` for submit with the PO approval off, and the creator and submitter rule of approve (`approval.service.ts:131`, `:147`, `:284-292`). AC5 actor holds both keys; AC47, AC48 |
| F11 | medium | Partly accepted | Rejected part: "values below `last_value` can be free" does not hold. The search takes the lowest free value above `last_value`, and registry rows are never deleted while their PO exists, so every value from 1 to `last_value` is held; a manual value never moves `last_value` (BR5). With `last_value` 998 and a manual 999, all 999 values are held, so 409 is right. Accepted part: the invariant is now written in `data.md` → Invariants, BR6 names the range "last automatic value plus 1 to 999", AC49 covers a manual 999 with a low `last_value`, and AB3 fixes the result for both lock orders |
| F12 | medium | Accepted | Fix: one grammar for SQL, backfill, and TypeScript in `data.md` → Number grammar: valid calendar date, value 001–999, any 3 uppercase letters. AC54 tests both parsers with valid, suffix, `000`, impossible date, and legacy forms |
| F13 | medium | Accepted | Fix: one pencil display rule (`ui.md`: amend key, `ORDERED`, block null, series not null); "Ubah PO" keeps its rule (`po-detail-actions.tsx:95`). `number_series` is optional in the contract lock (L212), then required and nullable; an older API without it hides the controls with a reload text. AC50, AC51, AC52, AC55 |
| F14 | medium | Accepted (user Q23) | The control is the existing `Select` (DS-O02 allows a select for 2–12 options). The sheet is recorded as the existing DS-F04 deviation that the user kept (D1) |
| F15 | medium | Accepted | Fix: a shared fixture paragraph for the change action examples; AC22 changes only the expected delivery date; AC34, AC35 are direct route tests; AC52 covers the hidden pencil; AC53 an `ORDERED` PO with a receipt row; AC12 and AC51 state the full rollback |
| F16 | low | Accepted | Fix: `po.service.ts:651` is `listLines`; tracking sorts by date (`tracking.service.ts:259`); the integration lookup cites `purchase-order.service.ts:125-136`; the web converter and the sheet error mapping are listed as affected |
| F17 | low | Accepted | Fix: `api.md` has a status and a consumer per row, with unchanged rows in their own table and the QC app named on the integration row; `version` and `category` cite `po.schema.ts:522-537`; README → Ready names the next step |

Candidate lessons: F1 (a design that adds a lock must list the lock order of every writer that
shares a row with it) is already a rule (L061) and a discovery line; no new lesson. F11 shows a
reviewer claim that ignores an invariant the design did not write down; no lesson, the invariant
is now written.
