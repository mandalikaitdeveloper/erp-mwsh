# CODE review r1 — Recommendation approval, track fe-basis

- Reviewed commit: 81fe21aaf5 (range 2ecf8d84b6^..81fe21aaf5, branch feature/recommendation-approval-v3-fe-basis)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices (S1 api client T18; S2 invalidation writers T19, T20 and extensions)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca workers of the fe-basis track
- Verdict: REVISE (S1 REVISE: 4 medium, 6 low; S2 REVISE: 1 medium, 7 low)
- Round: 1
- Review checkout: detached scratch checkout at 81fe21aaf5; `git status --short` empty before and after

## Slice S1

Verdict: REVISE
Summary: [Certain] Rute dan DTO cocok dengan kontrak, dan approve serta revise menginvalidasi Kandidat WO sesuai AC53. Pratinjau Setujui masih bisa menampilkan data lama, dan pemetaan error meneruskan teks mentah dari server. Penanganan hasil aksi juga perlu membedakan perubahan sesi dari perubahan data unit.

Findings:
- id: S1-R1-F1
  severity: medium
  rule: FS06
  path: apps/web/src/features/forecast/recommendation/recommendation.errors.ts:81
  evidence: Fallback mengembalikan `error.message`, yang berasal dari payload server (`apps/web/src/lib/api.ts:125`). Tes di `apps/web/src/test/forecast/recommendation/recommendation.errors.test.ts:59` bahkan mengharapkan `server SOMETHING_NEW`. Kode terdokumentasi seperti `RM_PERIOD_FINALIZED` juga jatuh ke fallback ini.
  fix: Petakan kode yang dikenal ke teks Indonesia sesuai aksi. Gunakan pesan generik lokal untuk kode tak dikenal. Pertahankan parsing detail terstruktur untuk pilihan pengelompokan, baris item, dan daftar PO.

- id: S1-R1-F2
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/recommendation-approval/recommendation-approval.queries.ts:7
  evidence: Key pratinjau berada di luar semua root yang diinvalidasi pada `use.recommendation.ts:144` dan `recommendation.queries.ts:54`. Setelah approve atau perubahan blocker, pratinjau dengan body lama masih dapat menunjukkan unit siap, jumlah Draft PO lama, atau blocker yang sudah hilang. Cache produksi menganggapnya segar selama 15 menit (`apps/web/src/lib/query.ts:15`).
  fix: Invalidasi pratinjau setelah aksi yang mengubah hasil klasifikasinya. Pastikan “Perbarui Pratinjau” mengirim request baru ketika cakupan yang sama pernah dibaca.

- id: S1-R1-F3
  severity: medium
  rule: FS12
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:108
  evidence: Daftar kode pasca-replay untuk approve tidak memuat `RECOMMENDATION_NOT_EMPTY`. Untuk satu entri `EMPTY`, WO yang mendapat qty di atas nol setelah pengiriman pertama gagal dapat menghasilkan `NOT_EMPTY` setelah pengecekan replay, tahap, dan ID (`flow.md:295–303`, `flow.md:375–379`). Ketika Kirim Ulang menerima penolakan itu, `use-command-outcome.ts:258–268` tetap menahan dialog dalam status `uncertain`.
  fix: Tambahkan kode penolakan `NOT_EMPTY` untuk approve satu unit ke daftar pasca-replay. Uji bahwa penolakan ini dapat diakui dan slot dilepas.

- id: S1-R1-F4
  severity: medium
  rule: FS12
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:151
  evidence: Guard memakai `lifecycle_id` dari pembacaan unit terbaru. `apiFetch` memanggil guard itu lagi setelah membaca respons (`apps/web/src/lib/api.ts:339`). Jika submit sudah tersimpan dan pembacaan paralel menampilkan ID MAKER baru sebelum respons 201 diproses, respons sukses dibuang sebagai perubahan identitas. Jalur itu melepas slot tanpa memanggil `afterCommit` (`apps/web/src/hooks/use-command-outcome.ts:197–205`).
  fix: Pisahkan pemeriksaan unit dan siklus sebelum pengiriman dari pemeriksaan sesi ketika menerima respons. Proses hasil yang valid untuk percobaan asal dan jalankan invalidasinya.

- id: S1-R1-F5
  severity: low
  rule: FD05
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:59
  evidence: Invalidasi memakai root seluruh modul. Mengatur Priority juga menandai pengaturan Forecast RM, riwayat model, dan BOM Prodev sebagai kedaluwarsa. Aksi bertanda tangan juga menandai pengaturan dan kebijakan persetujuan PO melalui `purchasePoKeys.all` pada baris 147.
  fix: Gunakan prefix dari query factory untuk daftar, detail, riwayat, dan total yang terpengaruh.

- id: S1-R1-F6
  severity: low
  rule: FS10
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:121
  evidence: Hook membuat UUID saat mount, termasuk saat dialog tertutup. Jika dialog langsung terbuka saat mount, efek membuat UUID kedua. Saat dialog dibuka kembali, render pertama masih mengembalikan key sebelumnya sampai efek berjalan.
  fix: Buat satu key saat dialog dibuka dan sediakan aksi kirim setelah key untuk pembukaan itu tersedia.

- id: S1-R1-F7
  severity: low
  rule: FQ08
  path: apps/web/src/test/forecast/recommendation/signed-command-cases.tsx:99
  evidence: Kasus yang mengaku menguji replay mengembalikan fixture dengan `replayed: false`. Hal yang sama terjadi di `apps/web/src/test/purchase/po/recommendation-approval/use.recommendation-approval.test.tsx:71`. Tes membuktikan penggunaan ulang body dan key, tetapi respons replay yang diwajibkan kontrak belum diuji.
  fix: Kembalikan fixture `replayed: true` pada Kirim Ulang dan periksa bahwa hook meneruskan hasil tersimpan, termasuk tautan Draft PO pada approve.

- id: S1-R1-F8
  severity: low
  rule: FQ01
  path: apps/web/src/test/forecast/recommendation/recommendation.queries.test.ts:52
  evidence: Tes mengaku memeriksa pengambilan ulang query aktif, tetapi `QueryClient` kosong dan asersi hanya memeriksa argumen `invalidateQueries`.
  fix: Pasang observer aktif untuk key yang diuji dan periksa panggilan kedua pada `queryFn`, atau sesuaikan nama tes dengan asersinya.

- id: S1-R1-F9
  severity: low
  rule: FD10
  path: apps/web/src/features/forecast/recommendation/use.recommendation.ts:139
  evidence: `useRecommendationCommand` mengekspor `submit` dan `resend` melalui `useCommandOutcome`. Hook mutasi fitur ini belum memakai awalan `useAction`.
  fix: Ubah namanya menjadi `useActionRecommendationCommand` dan sesuaikan pemanggilnya.

- id: S1-R1-F10
  severity: low
  rule: FA05
  path: apps/web/src/test/purchase/po/recommendation-approval/use.recommendation-approval.test.tsx:19
  evidence: Impor fixture dan kasus pengujian memakai `../../../forecast/`. Impor serupa ada di `apps/web/src/test/purchase/po/recommendation-approval/recommendation-approval.service.test.ts:8`.
  fix: Gunakan alias `@/` untuk impor lintas folder pengujian.

Coverage: Review statis S1 putaran 1 untuk commit `81fe21aaf5`, mencakup service, query factory, hook, pemetaan error, scope RBAC, dan isi tes terkait. Saya mencocokkan kontrak `@erp/shared`, invalidasi AC53, `expected_version`, siklus key, jalur pemanggil lama `useCommandOutcome`, task T18–T22, catatan N6/N7/N18/N19, dan bukti keamanan T21.

Limitations: Identitas commit mengacu pada diff yang diberikan. Saya tidak menjalankan Git, tes, atau gate. Implementasi endpoint dan integrasi dialog belum tersedia pada track ini.

## Slice S2

Verdict: REVISE
Summary: [Certain] Impor supplier dan fragrance dapat meninggalkan cache Recommendation usang ketika sebagian batch sudah tersimpan dan job kemudian gagal. Perubahan pencarian Prodev menambah parameter `priority` sesuai T18. T52 memiliki pekerjaan untuk meneruskan filter itu ke API.

Findings:

- id: S2-R1-F1
  severity: medium
  rule: FD05
  path: apps/web/src/features/suppliers/import/components/index.tsx:55
  evidence: Impor supplier dan fragrance hanya memanggil invalidasi saat `done && shown >= 100`. Kedua worker menyimpan tiap batch dalam transaksi terpisah (`supplier-import.worker.ts:85–97`, `supplier-fragrance-import.worker.ts:80–92`). Jika batch pertama memindahkan WO dan batch berikutnya gagal, Recommendation masih dapat menampilkan WO di unit asal. Jalur fragrance memiliki kondisi yang sama di `apps/web/src/features/suppliers/fragrance/import/components/index.tsx:55`.
  fix: Invalidasi Recommendation saat job selesai atau saat job gagal setelah penulisan mungkin sudah terjadi. Uji kedua jalur melalui status job.

- id: S2-R1-F2
  severity: low
  rule: FD05
  path: apps/web/src/features/purchase/po/use.po-command.ts:47
  evidence: Submit, approve, dan amend menandai Kandidat WO stale dengan `refetchType: "none"`. Helper di baris 52 lalu menginvalidasi key yang sama dan memicu refetch. Asersi di `apps/web/src/test/purchase/po/use.po-command.test.tsx:73` mengharapkan kedua panggilan.
  fix: Pertahankan `refetchType: "none"` untuk Kandidat WO pada ketiga perintah. Panggil helper dengan cakupan Recommendation saja.

- id: S2-R1-F3
  severity: low
  rule: FD05
  path: apps/web/src/features/forecast/rm/sign-off/use.sign-off.ts:45
  evidence: Penolakan seperti `SIGN_OFF_NO_WORK_ORDER` ikut menginvalidasi Recommendation. Tes baru di `apps/web/src/test/forecast/rm/sign-off/use.sign-off.test.tsx:150` hanya menguji `SIGN_OFF_STALE`, yang keluar sebelum panggilan helper.
  fix: Panggil helper hanya pada sukses. Pertahankan invalidasi sign-off dan Kandidat WO yang sudah ada pada jalur error. Uji penolakan non-stale dengan daftar panggilan yang persis.

- id: S2-R1-F4
  severity: low
  rule: FD05
  path: apps/web/src/features/qc/incoming/use.incoming.ts:36
  evidence: Kandidat WO dihapus dari `INCOMING_PURCHASE_KEYS`. Edit dan cancel kehilangan invalidasi lama. Receipt, count, correction, dan decision mengganti panggilan lama `{ queryKey }` dengan panggilan helper yang memakai `type: "all"`, sehingga cache yang tidak aktif juga dapat dimuat ulang.
  fix: Pulihkan key dan opsi lama untuk semua pemakai `INCOMING_PURCHASE_KEYS`. Tambahkan invalidasi Recommendation saja pada writer QC yang mengubah data bacaannya.

- id: S2-R1-F5
  severity: low
  rule: FS12
  path: apps/web/src/features/qc/incoming/use.incoming.ts:326
  evidence: `useQCMutation` menunggu `alsoInvalidate` di `qc-mutation.ts:68–70`. Koreksi yang sudah tersimpan sekarang bisa tetap berstatus menyimpan di dialog selama kueri Recommendation belum selesai. Dialog menunggu `mutateAsync` sebelum menutup.
  fix: Jalankan refresh Recommendation setelah commit tanpa menjadikannya syarat penyelesaian koreksi. Uji respons koreksi sukses ketika refresh masih tertunda.

- id: S2-R1-F6
  severity: low
  rule: FQ01
  path: apps/web/src/test/purchase/po/use.po-recommendation-reads.test.tsx:90
  evidence: Tes writer PO memakai `QueryClient` baru dan menghitung fetch ulang. Tes itu dapat tetap lulus jika invalidasi PO atau Forecast RM hilang. Asersi QC di `apps/web/src/test/qc/qc.render.tsx:17` membandingkan key saja sehingga perubahan opsi refetch juga lolos.
  fix: Bandingkan daftar lengkap argumen `invalidateQueries` per writer dengan spy pada `QueryClient` baru. Pertahankan asersi fetch ulang sebagai bukti tambahan.

- id: S2-R1-F7
  severity: low
  rule: FQ01
  path: apps/web/src/test/forecast/recommendation/recommendation-reads.ts:70
  evidence: Observer bersama memantau unit, riwayat, Sheet, dan Kandidat WO. Tes delete, replace, dan cancel PO dapat lulus meski `unit/draft-pos` tetap usang.
  fix: Tambahkan observer `recommendationQueries.draftPos`. Pada tes PO, verifikasi perubahan baris atau status PO setelah mutasi sukses.

- id: S2-R1-F8
  severity: low
  rule: FQ01
  path: apps/web/src/test/purchase/po/use.po-reject-followup.test.tsx:112
  evidence: Skenario `REPLACE` menambahkan `PO_OPEN_QTY` ke fixture unit `DRAFT`. Alur Mulai Revisi yang hendak dibuktikan mensyaratkan unit `APPROVED` (`flow.md:76`).
  fix: Gunakan unit `APPROVED` tanpa blocker sebagai respons awal. Pertahankan tahap tersebut dan tambahkan `PO_OPEN_QTY` pada respons setelah `REPLACE`.

Coverage: Review statis S2 pada `81fe21aaf5` mencakup helper, writer dan tes T19–T20 beserta ekstensi, daftar invalidasi sebelumnya, kontrak URL Prodev, arah impor, kontrak shared, dokumen modul, catatan N6/N7/N18/N19, dan bukti keamanan T21. Impor baru dalam slice mengikuti FA03 dan FA04.

Limitations: SHA dan hasil runtime tidak diverifikasi ulang. Review memakai diff yang diberikan dan bukti T21 dari penulis. Git, tes, dan gate tidak dijalankan.

## Dispositions (orchestrator, ARC)

Every finding is accepted, except S1-R1-F1, which is accepted in part. The fix owner is the fe-basis track (FE). Lows are fixed on this branch too (no deferred follow-ups).

- S1-R1-F1 (medium): accepted in part. Map every documented code of api.md that these commands can return (`RM_PERIOD_FINALIZED` included) to the ui.md text, or to an action text in the style of the file. Keep the server message fallback only for a status below 500: AppError messages are Indonesian, and the precedent is `use.forecast.ts:200-367`. A status of 500 or more, or an empty message, shows the generic text. Change the test at `recommendation.errors.test.ts:59` to match.
- S1-R1-F2 (medium): accepted. Invalidate the Setujui preview key after every action that changes its classification (the same writer set as the Recommendation reads). A repeated "Perbarui Pratinjau" sends a new request.
- S1-R1-F3 (medium): accepted. Add `RECOMMENDATION_NOT_EMPTY` (one-unit approve) to the post-replay code list. A test proves the refusal is acknowledged and the slot is released.
- S1-R1-F4 (medium): accepted. The guard checks unit and lifecycle before the send. On the response it checks only the session. A valid response of the original attempt runs `afterCommit` and its invalidation. A test covers a parallel read that shows a new lifecycle id before the 201 is processed.
- S2-R1-F1 (medium): accepted. The supplier and fragrance imports refresh the Recommendation reads when the job ends, also when it failed after a batch may have been saved. Test both paths through the job status.
- S1-R1-F5 (low): accepted. Use the factory prefixes of the affected reads, not a module root, and not `purchasePoKeys.all`. Keep every read that flow.md names.
- S1-R1-F6 (low): accepted (FS10). Create one key when the dialog opens. The send is possible only after the key of that open exists.
- S1-R1-F7 (low): accepted. The resend case returns a `replayed: true` fixture and checks that the hook passes the stored result on, the Draft PO links of approve included.
- S1-R1-F8 (low): accepted. Mount an active observer and assert the second `queryFn` call.
- S1-R1-F9 (low): accepted. Rename to `useActionRecommendationCommand` (precedent `useActionPurchaseOrderCommand`, `use.po-command.ts:35`). No plan or module doc names the old hook.
- S1-R1-F10 (low): accepted. Use the `@/` alias for imports across test folders.
- S2-R1-F2 (low): accepted. Keep `refetchType: "none"` for Kandidat WO on submit, approve, and amend. Call the helper for the Recommendation reads only, so the existing list stays exact.
- S2-R1-F3 (low): accepted. Call the helper only on success. Keep the existing sign-off and Kandidat WO invalidation on the error path. Test a non-stale refusal with the exact call list.
- S2-R1-F4 (low): accepted. Restore the old keys and options of `INCOMING_PURCHASE_KEYS` for every user (the plan says T19 and T20 keep the exact existing lists). Add only the Recommendation refresh to the QC writers that change its reads.
- S2-R1-F5 (low): accepted. Do not await the Recommendation refresh in `alsoInvalidate`. Test that a saved correction resolves while the refresh is pending.
- S2-R1-F6 (low): accepted. Compare the full `invalidateQueries` argument list per writer with a spy. Keep the refetch assertion as extra proof.
- S2-R1-F7 (low): accepted. Add a `recommendationQueries.draftPos` observer to the shared reads helper.
- S2-R1-F8 (low): accepted. The REPLACE scenario starts from an `APPROVED` unit without a blocker, then adds `PO_OPEN_QTY` after REPLACE.
