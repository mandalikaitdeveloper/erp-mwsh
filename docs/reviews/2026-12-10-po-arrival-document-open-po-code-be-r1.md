# CODE review be r1 — po-arrival-document-open-po

- Reviewed commit: 595ba1554 (track bugfix/po-arrival-document-open-po-be; diff 5cd020597..595ba1554, 4 slices)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort medium (detached worktree po-arrival-review-cr; git status clean before and after)
- Builder: Claude Code workers (claude-haiku; contract claude-sonnet)

## Slice be-s1

Verdict: REVISE
Summary: Ada satu ketidaksesuaian perilaku endpoint terhadap AC21 dan satu celah uji konkurensi untuk idempotensi. [Certain] Urutan transaksi juga menunjukkan bahwa penolakan setelah penyimpanan objek menghapus objek dan me-rollback baris attachment.

Findings:
- id: F1
  severity: medium
  rule: AC21, T02
  path: apps/api/src/modules/application/qc/incoming/internal/incoming-receive.shared.ts:15
  evidence: Skema mewajibkan `sj_number` dan `sj_date`, sehingga route menolak payload yang menghilangkan keduanya. Tes AC21 di `incoming.receive.test.ts:341-349` memanggil service langsung, melewati validasi route. Skenario: incoming lama sudah memiliki data SJ dan file aktif → warehouse mengirim receive tanpa data baru → route menjawab 422, padahal AC21 mengharapkan receive berhasil.
  fix: Izinkan field SJ dihilangkan pada skema route dan biarkan service memakai nilai tersimpan; tambahkan tes AC21 melalui route. Pastikan incoming tanpa nilai tersimpan tetap ditolak sesuai AB2.
- id: F2
  severity: medium
  rule: T08
  path: apps/api/src/test/qc/incoming/incoming.receive.test.ts:368
  evidence: Tes AB3 mengirim dua panggilan berurutan, tetapi tidak menguji panggilan paralel. Skenario yang belum diuji: dua permintaan identik lolos dari pemeriksaan replay awal dan menyimpan objek bersamaan → hanya satu transaksi boleh membuat receive dan attachment; permintaan yang kalah harus menghapus objeknya.
  fix: Tambahkan tes paralel dengan key dan file identik; pastikan satu receive dan satu attachment tersisa, replay mengembalikan hasil pertama, dan objek duplikat dihapus.

Coverage: Hash cocok. Diperiksa seluruh sembilan file pada diff slice; route, controller, service, helper multipart dan file, serta tes receive, route, body limit, dan security review. Dibandingkan dengan README BR3/BR4/BR9, AC7–AC12, AC21, AB1–AB4, AB6; `api.md` langkah 1–7; data dan flow; rencana T9/T26; AGENTS.md; aturan backend termasuk OWASP; checklist backend-code-review dan backend-security-review; serta bukti keamanan. Otorisasi, activity log, validasi file, idempotensi/replay, lock, race, dan N+1 ditinjau. Penolakan transaksi setelah objek tersimpan masuk ke `catch`: transaksi me-rollback baris attachment, lalu `discardArrivalObjects` menghapus objek.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Bukti keamanan mencatat scan `check:security` belum dijalankan pada tahap tersebut.
## Slice be-s2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice BE yang ditinjau. Guard penghapusan tetap menjaga invariant I2 saat dua penghapusan berjalan paralel; trigger tertunda memeriksa file aktif yang tersisa saat transaksi commit.

Findings:
- Tidak ada.

Coverage: Semua file pada `/tmp/po-arrival-document-open-po/cr/be-s2.diff`, termasuk source dan test; BR1, BR2, BR5, BR10; AC1–AC6, AC13, AC14, AB5; I2 pada `data.md`; route permission, activity log, idempotency, race conditions, N+1, serta aturan backend data, security, testing, OWASP, dan checklist review.
Limitations: Test, gate, dan security scan tidak dijalankan sesuai instruksi. Review mencakup diff slice yang diberikan, bukan seluruh perubahan branch.
## Slice be-s3

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Fragmen Open PO membatasi lot ke item dalam scope, memakai tagged SQL, dan tidak mengubah angka Purchase.

Findings:
- none

Coverage: [Certain] Memeriksa seluruh file dalam `be-s3.diff`, konteks code di commit 595ba1554, test terkait, README BR6–BR8 dan AC15–AC20/AC27/AC28, plan T10/N3, serta security evidence. Memeriksa reader `rm-open-po.shared.ts`, dua query bulanan dan detail di `rm-forecast.read.shared.ts`, pemanggil anchor-group di `rm-planning.source.shared.ts`, serta kedua reader Discontinue. Memeriksa scope `uncountedReceiptsCte` terhadap `scoped_items`, tagged templates, dan fungsi `toItemQuantities` serta `arrivalRoomQty` yang tidak berubah. Idempotency dan race: tidak ada mutasi baru pada slice. N+1: tidak ditemukan query per baris atau `await` dalam loop pada reader yang diperiksa. OWASP A01/API1/API5/API7, A02/API8, A03, A04, A05, A06/API6, A07/API2, A08, A09, A10, API3, API4, API9, API10: diperiksa sesuai relevansi; autentikasi, route, konfigurasi, dependency, log, dan integrasi tidak berubah pada slice ini.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Bukti `EXPLAIN (ANALYZE, BUFFERS)` yang diminta plan untuk T10 tidak tampak pada ledger yang diperiksa; penilaian N+1 berdasarkan inspeksi statis query dan loop.
## Slice be-s4

Verdict: APPROVED  
Summary: **[Certain]** HEAD cocok dengan `595ba1554`. Tidak ada finding high atau medium pada slice BE yang diperiksa.

Findings:
- Tidak ada.

Coverage: `be-s4.diff` seluruh 19 file; aturan backend dan OWASP, checklist review backend dan keamanan, `data.md` I1–I4, plan N1–N4, serta security evidence. Memeriksa guard SJ, handover print, helper log text, semua migration test, dan perubahan fixture legacy. Migration test memaksa deferred trigger dengan `SET CONSTRAINTS ALL IMMEDIATE`; perubahan T28 hanya menambah `attachSjFile` tanpa melemahkan assertion.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review dibatasi pada slice BE ini; temuan keamanan di luar slice tidak dinilai.
## Dispositions

- be-s1 F1 (medium, AC21 at the route): **rejected with evidence.** `docs/modules/qc/arrival-document/api.md` → Receive request: "`sj_number` (required ...) and `sj_date` (required ...)" in the payload; plan N2: "The route requires `sj_number` and `sj_date` in the payload (BR4)"; BR4: "Known values prefill the dialog". AC21 "without new data" means no new user input: the dialog sends the stored values, and the route case AC11 of T26 (`incoming.routes.test.ts`, stored SJ data and file, no new file → 201) covers it. The AC21 wording gets "the dialog sends the stored SJ number and date" in the records task T20.
- be-s1 F2 (medium, T08): **accepted.** Fix dispatch: a parallel receive test with the same key and identical files (one receive, one attachment, the replay returns the first result, the duplicate object is deleted).
- be-s2, be-s3, be-s4: APPROVED, no findings.

## Candidate lessons

- An AC that reads "without new data" for a form that prefills stored values is ambiguous between the user's input and the request payload; write ACs in request terms when a route rule depends on it.
