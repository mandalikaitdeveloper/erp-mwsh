# Post-approval CODE delta review, round 1

Reviewer: Codex `gpt-6.2-sol`, effort `high` (plan roster, code reviewer). Read-only Orca dispatch
`ctx_047601d836d9` in the detached review worktree `mackerel-review` at `2cfaf8a44`. `git status --short`
was empty before the review. Delta `22149ead7..2cfaf8a44` without the 102 main commits: the QA text fix
`c63d676f5`, the merge of `origin/main` `b5484b2d5` (`f6c8a9639`), the mock fix `a1f72a9a4`, the lessons
`8042d5253`, and the ledger and evidence records. Author of the delta: the Claude coordinator.
Reason: POLICY manual merge rule, item 3 (a merge that resolves a conflict, and docs outside the exempt paths).

## Reviewer verdict as received

The reviewer answered in Indonesian. The text below is verbatim.

```text
Verdict: REVISE
Summary: [Certain] Delta merge mempertahankan Model safety pada Forecast RM, termasuk Others RM yang punya resep saat FG Forecast aktif. Dua temuan medium ada di panduan workflow. Perbaiki panduan itu dan catat kegagalan suite API yang sudah ada di main sebagai blocker merge.

Findings:
- id: M1
  severity: medium
  rule: docs/ai-development-flow.md §6.4
  path: docs/lessons/L363-check-test-redis-owner.md:18
  evidence: Aturan “use it only when your session owns it” melarang Redis 6380 bersama yang diwajibkan untuk tes paralel pada flow:370. Ledger:236 dan :240 mencatat kontainer berhenti bersama Docker. Catatan itu tidak menetapkan sesi lain sebagai penyebab penghentian.
  fix: Periksa pemilik layanan dan reservasi indeks atau lock sesuai cara tes berjalan. Izinkan Redis bersama yang dikelola sesuai §6.4. Jangan atribusikan penghentian tanpa bukti. Sinkronkan indeks pelajaran.
- id: M2
  severity: medium
  rule: apps/api/src/lib/oidc-signing.ts:33–43
  path: docs/lessons/L361-qa-dev-env-throwaway-oidc-key.md:23
  evidence: Prosedur berhenti setelah ekspor satu JWK dan penambahan metadata. JSON objek JWK yang dikutip tunggal lolos JSON.parse tetapi ditolak karena tidak punya array top-level keys.
  fix: Tambahkan langkah untuk memasukkan JWK ke {"keys":[...]} sebelum serialisasi dan penulisan ke .env QA.
- id: M3
  severity: low
  rule: docs/conventions/writing-standard.md §Sentences
  path: docs/lessons/L362-node-playwright-from-bun-cache.md:19
  evidence: “install nothing” berlawanan dengan perintah bun add di baris 25. Flag --prefer-offline memilih cache jika tersedia dan tidak menjamin penggunaan cache saja.
  fix: Jelaskan bahwa paket dengan versi yang cocok boleh dipasang di folder alat sementara di luar repo. Nyatakan bahwa Chromium yang ada dipakai kembali.
- id: M4
  severity: low
  rule: -
  path: docs/lessons/L356-fetch-main-https-when-whoami-falls-back.md:28
  evidence: Refspec baris 24 memperbarui refs/remotes/origin/main. Perintah itu tidak memajukan branch plan. Ledger:214 mendukung fetch HTTPS setelah penolakan SSH, tetapi tidak merekam fast-forward atau jarak 475 commit.
  fix: Bedakan fetch ref tracking dan fast-forward worktree. Kutip bukti untuk angka 475 dan perintah fast-forward. Batasi klaim SSH pada sesi yang memang ditolak.
- id: M5
  severity: low
  rule: docs/conventions/writing-standard.md aturan 7 dan 8
  path: docs/lessons/L357-parse-env-url-never-sed-redact.md:8
  evidence: Kalimat Symptom berisi 28 kata. Baris 23 mengutip ledger env T17 browser slot, tetapi ledger:233 tidak mencatat parser URL atau keluaran diagnostik.
  fix: Pecah kalimat Symptom. Kutip bukti diagnostik yang sudah disamarkan atau hapus klaim riwayat yang tak didukung. Nyatakan bahwa output hanya memuat hostname, port, dan nama database.
- id: M6
  severity: low
  rule: -
  path: docs/lessons/L360-help-text-changed-case-only.md:13
  evidence: “Each draft restated ... BR1–BR10” lebih luas dari bukti. Q13 dan ui.md:121–125 membatasi keputusan pada T1–T3. CODE fe r2 dan r3 C2 menemukan kondisi bulan dan anchor pada T6.
  fix: Batasi penyebab pada klausa yang salah untuk konteks yang dicatat. Jelaskan cakupan keputusan T1–T3 secara eksplisit.
- id: M7
  severity: low
  rule: docs/conventions/writing-standard.md aturan 8
  path: docs/lessons/L358-decimal-guard-before-tonumber.md:19
  evidence: Satu kalimat memerintahkan pemilihan precision sebelum kalkulasi dan pemeriksaan batas setelah kalkulasi. L364:18 juga menggabungkan penetapan PASS dan instruksi mengutip bukti.
  fix: Tulis satu instruksi per kalimat. Kaitkan precision 40 dengan rentang nilai BOM yang diperiksa.
- id: M8
  severity: low
  rule: docs/ai-development-flow.md §7
  path: docs/plans/2026-11-30-rm-model-safety.md:250
  evidence: f7a8d68d0 adalah perubahan terbaru pada file dan mengubah tes advisory lock. git blame mengaitkan fixture Desember dan baris 402 ke b5f1d3d198. Benturan itu sudah ada pada fork 248b98294.
  fix: Catat b5f1d3d198 dan fork 248b98294 sebagai bukti asal kegagalan. Tambahkan koreksi sebagai baris ledger baru.

Checks:
1. pass — c63d676f5 mengubah empat tempat pada laporan QA untuk QF8–QF11. Hasil dan sign-off tidak berubah. Bukti multiplier, redirect T1, dua lingkungan pengujian, serta log POST devtools dan 404 sesuai.
2. pass — Kedua parent dibandingkan dengan hasil pada tujuh file. Import testing-library mempertahankan fireEvent serta helper T1. BR1–BR11 terjaga. Forecast RM aktif membaca FG_BOM dan menerapkan guard Decimal pada sourceEntry.safety di list dan detail. Riwayat pemakaian dan pemilihan RM untuk run membaca jalurnya sendiri.
3. pass — a1f72a9a4 hanya menghapus satu deklarasi dan assignment ResizeObserverMock yang identik. Satu mock dan kedua rangkaian tes tetap ada.
4. fail — L356–L364, indeks, dan baris L148 diperiksa. L148 sesuai dengan golden-fixtures.arch.test.ts:259–265 dan amendment T6. Ada konflik workflow, langkah JWK set yang hilang, dan kekurangan bukti serta redaksi. Tidak ditemukan nilai rahasia dalam penambahan.
5. pass — Plan mendapat 12 baris baru setelah ## Ledger. Kedua file security hanya mengubah Re-review dan mencatat PASS pada a1f72a9a4. Blok kutipan QA final r2 identik dengan worker_done Orca msg_85b689e6a33c.
Klaim kegagalan tes. pass — Pada Desember 2026 waktu Jakarta, fixture baris 17–18 dan 45–46 membuat kunci yang sama dengan insert baris 402. Prisma schema:1404 menetapkan kunci unik. Diff cabang sebelum merge kosong untuk file ini dan blob final identik dengan main.

Coverage: Tujuh file overlap dan kedua parent, commit perbaikan mock, BR1–BR11 rm-model-safety, BR8–BR11 dan BR15 issuance-mode, jalur BOM/anchor/PS1 dan report, empat perubahan QA, bukti browser tersimpan, catatan QA final r1/r2, L356–L364, L148, indeks pelajaran, ledger, dua baris security, dan fixture reject FG.
Limitations: Review baca-saja. Tes dan gate tidak dijalankan. Hitungan verifikasi berasal dari ledger dan koordinator. Bukti security yang tersimpan menyebut a1f72a9a4. PASS pada 2cfaf8a44 berasal dari ringkasan koordinator. Output insiden kredensial asli tidak dibaca.
```

## Dispositions

The coordinator checked M1 against `docs/ai-development-flow.md` §6.4 and M8 with `git blame` before it
accepted them. All eight are accepted and fixed in the lessons, the index and the ledger.

| ID | Severity | Disposition |
|---|---|---|
| M1 | medium | Fixed. L363 now asks for a Redis on 6380 and on 6379, allows the shared managed Redis of §6.4, and says the cause of the stop is unknown. Title, rule and index row changed |
| M2 | medium | Fixed. L361 Guard lists the steps, with the `{"keys":[...]}` set required by `oidc-signing.ts:33-43` |
| M3 | low | Fixed. L362 rule says the package goes outside the repo; the Guard explains `--prefer-offline` and the Chromium reuse. Index row changed |
| M4 | low | Fixed. L356 drops the unrecorded commit count, limits the SSH claim to this run, and separates the fetch from `git merge --ff-only` |
| M5 | low | Fixed. L357 Symptom is two sentences, and the unsupported ledger citation is gone |
| M6 | low | Fixed. L360 limits the cause to T1–T3 (Q13) and to the T6 statements of CODE fe r2 and r3 (C2) |
| M7 | low | Fixed. L358 and L364 rules are one instruction each; the second part moved to Guard. Index rows changed |
| M8 | low | Fixed. A new ledger row (Stage `verify`, Task `origin of the reject test fail` after round 2, M16) names `a38ce4fad5`, `b5f1d3d198` and the fork base `248b98294`, and records the failure as a merge blocker until main fixes it |
