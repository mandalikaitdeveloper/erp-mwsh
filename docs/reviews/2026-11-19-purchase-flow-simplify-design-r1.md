# Purchase DESIGN review, round 1

Reviewed commit: `4322e9558`
Reviewer: AGY 1.5.9, `gemini-4-hydrogen-high`, effort high
Verdict: REVISE

The initial attempt timed out before producing a verdict. The bundled retry returned this review.

Verdict: REVISE **[Certain]**

Summary:
Desain Purchase (`README.md`, `ui.md`, `api.md`, `data.md`, `flow.md`) sudah selaras dengan klarifikasi terkonfirmasi Q1–Q17 dan mengikuti `DS-F01`–`DS-F05` serta pemisahan endpoint `H06` pada `/settings`. Namun terdapat **2 temuan High** dan **5 temuan Medium** (ditambah 1 temuan Low) yang harus diperbaiki sebelum eksekusi: kontradiksi izin `:publish` pada konfirmasi ulang `AC24`, hilangnya kontrak konflik `409` dan kontrol `S14`/`S17` pada `PUT /purchase/po/settings/approval-policy`, ketidakjelasan fallback sidebar serta mismatch izin `GET /purchase/po/settings` bagi approver, potensi `403` `GET /qc/incoming` pada `Detail PO`, sumber completeness pra-publikasi pada wizard `Ringkasan` dan inkonsistensi layar `AC27`, default `period` serta batas `take` `D10` pada `candidates/ready`, dan pemetaan tab/endpoint yang belum lengkap.

Findings:

1. **ID:** F01
   **severity:** High **[Certain]**
   **rule:** `S01`, `BR9`, `BR19`, `AC12`
   **path:line:** [README.md:118](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L118), [README.md:130](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L130), [ui.md:104](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L104), [ui.md:133](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L133)
   **evidence:** `AC12` dan matriks izin (`ui.md:133`) mensyaratkan izin kategori `:publish` selain `:order` untuk menerbitkan langsung saat persetujuan nonaktif. Namun `AC24` (`README.md:130`) menyatakan tanpa syarat bahwa saat buyer melihat "Ajukan" lalu persetujuan dinonaktifkan dan ia mengonfirmasi aksi lama, tampilan memuat ulang kebijakan lalu meminta konfirmasi "Terbitkan." Jika buyer hanya memiliki `:order` tanpa `:publish`, UI akan menawarkan aksi yang tidak ia miliki.
   **fix:** Perjelas `AC24` dan `ui.md:104`: setelah `409` memuat ulang mode nonaktif, minta konfirmasi "Terbitkan" hanya jika aktor memegang izin kategori `:publish`; jika tidak, nonaktifkan aksi terbit dengan penjelasan izin kurang (dan server tetap menolak dengan `403` sesuai `AC12`).

2. **ID:** F02
   **severity:** High **[Certain]**
   **rule:** `D12`, `S14`, `S17`, `S02`, `J02`
   **path:line:** [api.md:18](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L18), [api.md:28-36](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L28-L36), [ui.md:113-123](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L113-L123), [data.md:10](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/data.md#L10), [data.md:29](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/data.md#L29), [flow.md:41](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/flow.md#L41)
   **evidence:**
   - (`D12`): `api.md:18` mewajibkan revisi terakhir pada `PUT /purchase/po/settings/approval-policy`, tetapi bagian error (`api.md:28-36`) hanya mendefinisikan `409` untuk `POST /purchase/po/{slug}/submit` dan tidak mendefinisikan `409` konflik revisi maupun AC untuk dua pembaruan `PUT` bersamaan. Sementara `ui.md:113` menyarankan "Offer a retry while the last confirmed state stays visible", yang akan terus gagal `409` jika revisi tidak dimuat ulang terlebih dahulu.
   - (`S14`, `S17`, `S02`, `J02`): `S14` mewajibkan izin khusus, **alasan wajib (`required reason`)**, dan baris riwayat sebelum/sesudah untuk aksi sensitif; `ui.md:115-123` dan `api.md:18` tidak memiliki input `reason`. Selain itu `data.md:10,29` dan `flow.md:41` menyimpan `Activity log` di dalam transaksi settings ("No queue is needed"), padahal menurut `S17` activity log bersifat operasional/dapat dibersihkan (bukan tabel riwayat hukum), `S02` mencatat `logActivity` di controller setelah sukses, dan `J02` melarang enqueue job sebelum commit.
   **fix:** Tambahkan kontrak `409` stale revision dan AC untuk `PUT /purchase/po/settings/approval-policy` dengan alur muat ulang kebijakan+revisi sebelum retry di `Pengaturan System`. Tambahkan field `reason` wajib (`S14`) pada UI/API perubahan kebijakan dan simpan baris riwayat kebijakan yang tidak dapat diubah/dihapus (`S17`) di dalam transaksi, terpisah dari `logActivity` di controller (`S02`/`J02`).

3. **ID:** F03
   **severity:** Medium **[Certain]**
   **rule:** `S01`, `BR14`, `AC18`
   **path:line:** [ui.md:46](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L46), [api.md:16](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L16), [README.md:19](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L19), [README.md:54](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L54), [README.md:91](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L91), [README.md:124](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L124), [sidebar.config.ts:788-794](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/apps/web/src/components/layout/sidebar.config.ts#L788-L794)
   **evidence:** `README.md:19` mencatat sidebar saat ini tetap menampilkan menu approval selama loading dan error (`sidebar.config.ts:788`). Desain `BR14` dan `AC18` mewajibkan menu tersembunyi saat approval nonaktif tanpa memandang jumlah pending, namun `ui.md:46` tidak menetapkan perilaku saat `GET /purchase/po/settings` sedang loading atau gagal. Selain itu, `api.md:16` membatasi `GET /purchase/po/settings` hanya untuk `Any category PO read`, sedangkan `README.md:54` mendefinisikan `PO approver` dengan `Category :approve`; approver tanpa `:read` akan mendapat `403` dari navigasi.
   **fix:** Tetapkan perilaku fail-closed (sembunyikan menu approval hingga `GET /purchase/po/settings` mengonfirmasi mode aktif) dan perluas guard `GET /purchase/po/settings` menjadi `Any category PO read or approve` (atau nyatakan eksplisit pada `README.md:54` bahwa approver wajib memegang `:read`).

4. **ID:** F04
   **severity:** Medium **[Certain]**
   **rule:** `S01`, `BR4`, `AC4`
   **path:line:** [ui.md:107](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L107), [api.md:10](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L10), [api.md:23](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L23), [README.md:25](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L25), [README.md:56](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L56), [README.md:110](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L110)
   **evidence:** `README.md:56` memberi `Purchasing arrival recorder` izin `qc:incoming:create` + kategori `:receive` tanpa `qc:incoming:read`, dan `AC4` mewajibkan `Detail PO` menampilkan `60 in active arrival` dan `100 supplier remainder`. Namun `ui.md:107` mencantumkan `GET /purchase/po/{slug}; GET /qc/incoming` sebagai sumber data `Penerimaan`, padahal `api.md:23` mensyaratkan `QC incoming read and PO category read` pada `GET /qc/incoming`. Memanggil `GET /qc/incoming` tanpa gating izin akan menghasilkan `403` bagi perekam kedatangan meski `GET /purchase/po/{slug}` sudah memuat cakupan QC (`api.md:10`, `README.md:25`).
   **fix:** Tegaskan di `ui.md:107` dan `api.md:23` bahwa metrik `Penerimaan` pada `Detail PO` bersumber dari `GET /purchase/po/{slug}`, dan `GET /qc/incoming` serta tautan Incoming hanya dipanggil/ditampilkan bila pengguna memiliki `qc:incoming:read`.

5. **ID:** F05
   **severity:** Medium **[Certain]**
   **rule:** `BR21`, `AC27`
   **path:line:** [README.md:68](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L68), [README.md:98](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L98), [README.md:133](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L133), [ui.md:85](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L85), [ui.md:87](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L87), [api.md:10](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L10)
   **evidence:** `ui.md:85` mewajibkan langkah 4 (`Ringkasan`) menampilkan persyaratan sebelum terbit dan hanya menyimpan dari langkah ini (`POST /purchase/po` atau `PUT /purchase/po/{slug}`), sedangkan DTO `completeness` server hanya berasal dari `GET /purchase/po/{slug}` (`api.md:10`). Untuk draf manual baru (belum tersimpan) atau draf edit dengan perubahan langkah 1–3 yang belum disimpan, sumber status persyaratan di `Ringkasan` tidak terdefinisi. Selain itu `AC27` menempatkan kondisi "when it blocks publication, then the form identifies the warehouse and retains the draft values" pada layar `Formulir Draf PO`, padahal publikasi (`POST /purchase/po/{slug}/submit`) berada di `Detail PO` (`ui.md:104`, `flow.md:8-15`).
   **fix:** Tetapkan cara `Ringkasan` menampilkan kelengkapan pra-terbit untuk input yang belum disimpan (evaluasi aturan lokal yang sinkron dengan `completeness.utils.ts` atau ringkasan pasca-simpan), dan selaraskan skenario `AC27` antara penolakan publikasi di `Detail PO` dan penyorotan gudang di `Formulir Draf PO`.

6. **ID:** F06
   **severity:** Medium **[Certain]**
   **rule:** `D10`, `BR15`, `AC29`, `AC30`
   **path:line:** [api.md:11](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L11), [api.md:35](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L35), [ui.md:48](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L48), [ui.md:56-57](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L56-L57), [ui.md:67](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L67), [candidates.service.ts:288-289](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts#L288-L289)
   **evidence:** `api.md:11` menjadikan `period` opsional pada `GET /purchase/po/candidates/ready` dan `ui.md:67` mendefinisikan empty state per periode, tetapi desain tidak menetapkan default ketika `period` kosong saat buka awal (kode eksisting `candidates.service.ts:288-289` default ke bulan/tahun berjalan yang akan menyembunyikan WO disetujui dari bulan lain). `api.md:11` juga belum menetapkan batas maksimum `take` (`D10`), dan wireframe tabel `WO Siap Dibeli` (`ui.md:57`) tidak menampilkan kolom `Kategori` saat filter "Semua kategori" (`ui.md:48`) menggabungkan beberapa kategori.
   **fix:** Tetapkan perilaku default `period` (semua periode terbuka atau periode berjalan yang tampil eksplisit di filter) serta batas maksimum `take` (`D10`) pada `api.md`, dan tampilkan kolom `Kategori` pada `WO Siap Dibeli` saat mode "Semua kategori".

7. **ID:** F07
   **severity:** Medium **[Certain]**
   **rule:** `H01`, `D02`, `S22`
   **path:line:** [ui.md:29](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L29), [ui.md:33](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L33), [ui.md:48](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L48), [ui.md:87](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L87), [ui.md:109](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L109), [api.md:9](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L9), [api.md:26](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L26), [api.md:36](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L36)
   **evidence:**
   - `ui.md:33` mendefinisikan tab `Terbuka`, `Selesai`, dan `Dibatalkan`, tetapi `api.md:9,36` hanya memetakan status untuk `Draf & WO` (`DRAFT`), `Menunggu Persetujuan` (`PENDING_APPROVAL`), dan `Semua` (all-status scope).
   - `ui.md:48` dan `ui.md:109` mempertahankan tampilan per-item, riwayat draf, cetak, amandemen, pembatalan, dan pembayaran, namun endpoint konsumen terkait tidak tercantum di `api.md`.
   - `ui.md:87` menyebut navigasi menampilkan lokasi untuk melanjutkan draf WO yang ditinggalkan, tetapi tidak ada elemen UI resume pada `ui.md:31-48`.
   - `api.md:36` mensyaratkan kueri berindeks untuk pencarian nama supplier (`D02`, `S22`), namun `data.md` belum menyatakan apakah indeks trigram pada nama supplier sudah tersedia atau perlu migrasi. **[Likely]**
   **fix:** Petakan nilai status untuk tab `Terbuka`/`Selesai`/`Dibatalkan`, lengkapi tabel `api.md` dengan endpoint per-item dan riwayat draf yang dipakai ulang, jelaskan indikator resume draf di `Pesanan Pembelian` (atau hapus klaim indikator khusus), dan pastikan kebutuhan indeks pencarian supplier tercatat di `data.md`.

8. **ID:** F08
   **severity:** Low **[Certain]**
   **rule:** `D12`, `S11`, `BR19`, `T11`
   **path:line:** [README.md:130](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L130), [README.md:156](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md#L156), [ui.md:65](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L65), [ui.md:82-87](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md#L82-L87), [api.md:19](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L19), [api.md:32](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md#L32)
   **evidence:** `AC24` hanya menguji perubahan `enabled -> disabled` dan belum menguji arah sebaliknya (`disabled -> enabled`, mencegah penerbitan langsung saat approval baru diaktifkan); `AB3` hanya merujuk ke alur Receiving dan belum mencakup konflik `expected_version` pada `PUT /purchase/po/{slug}` atau `POST /purchase/po/{slug}/submit` (`D12`); serta `ui.md:82-87` dan `ui.md:104` belum merinci pemulihan saat lookup wizard gagal, konflik alokasi WO pada `add-to-draft`, maupun siklus `idempotency_key` (`S11`) setelah error `409` kebijakan.
   **fix:** Tambahkan AC untuk `disabled -> enabled` (`BR19`) dan stale `expected_version` PO (`D12`), tentukan retry state untuk lookup wizard/`add-to-draft`, dan perjelas pemakaian ulang atau regenerasi `idempotency_key` setelah `409` revisi kebijakan.

Coverage:
- Kelima dokumen desain: [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/README.md), [ui.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md), [api.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md), [data.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/data.md), dan [flow.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/flow.md) diaudit terhadap klarifikasi Q1–Q17 + mockup follow-up.
- Seluruh 16 endpoint di [api.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/api.md) dan seluruh sumber data elemen UI di [ui.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/modules/purchase/flow-simplify/ui.md) diaudit lintas peran dan izin kategori.
- Kepatuhan terhadap aturan `D10`–`D14`, `H06`, `S01`, `S05`, `S11`, `S14` diverifikasi melalui [rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/.agents/skills/backend-dev-flow/references/rules.md), serta `DS-F01`–`DS-F06` pada cuplikan [DESIGN.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/docs/DESIGN.md#L551-L573).
- Pemetaan aturan bisnis `BR1`–`BR22` ke `AC1`–`AC30` dan `AB1`–`AB6` (termasuk cakupan batas QC yang ditunda) diperiksa kelengkapannya.

Limitations:
- Bagian `DESIGN.md` untuk `DS-G`, `DS-O`, dan `DS-M` tidak disertakan dalam bukti prompt dan tidak dibaca (batas 1 pembacaan file digunakan untuk [rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/sprat/.agents/skills/backend-dev-flow/references/rules.md)), sehingga kepatuhan detail `DS-G/O/M` di luar `DS-F` belum dapat diverifikasi langsung.
- File sumber kode yang dirujuk dokumen tetapi hanya tersedia sebagian atau tidak disertakan (`prisma/schema.prisma`, `permissions.ts`, `po.schema.ts`, `po-qc-coverage.tsx`, `use.navigation.ts`, `forecast/settings`, `candidates.route.ts`, dan definisi `decisionRequestKey`) tidak diperiksa langsung untuk memverifikasi indeks DB aktual dan enum status PO lengkap.
- Sesuai instruksi read-only review, tidak ada perintah shell, pembacaan commit git `4322e9558`, penulisan file, maupun eksekusi tes yang dijalankan.


## Author dispositions

- F01: accepted. Refresh authorization before offering the updated action. AC24, AC31, and AC32 cover both policy directions and missing publish access.
- F02: accepted. Add the settings conflict, reload flow, and AC33. The user confirmed the required reason. BR22, AC28, AC34, and data.md record the immutable history and separate operational log.
- F03: accepted. Require category read to discover pending POs. Show the dedicated menu after a successful active policy read.
- F04: accepted. Use detail coverage for metrics. Gate the Incoming list request and links on QC read.
- F05: accepted. Use form data for Ringkasan. Read server completeness after save. Map publication errors from detail to the corresponding wizard fields.
- F06: accepted. Use the current business month. Add category and bound page size to 100.
- F07: accepted. Map all status tabs and retained route consumers. Keep the saved WO draft in the existing draft list. Restore a supplier-name trigram index.
- F08: accepted. Cover both policy directions, stale PO versions, lookup retries, and the request key rules.
