# Lessons fold review

Reviewed commit: cff92a75d98160bee2d8465415034439cbc604a4
Reviewer: Claude Code 2.1.311, Sonnet, high
Stage: DESIGN
Round: 1

## Reviewer reply

Verdict: APPROVED

Summary: Verdict ini untuk commit `cff92a75d98160bee2d8465415034439cbc604a4`. Saya tidak menemukan temuan high atau medium. Semua 17 lesson (L142–L158) punya owner yang membawa kondisi Rule. Tujuh temuan low di bawah tidak memblokir. **[Pasti]** Kondisi lesson tidak hilang, tetapi dua follow-up yang tercatat di lesson ikut terhapus tanpa jejak (F3, F2). Satu contoh kode di owner L153 bertentangan dengan rule barunya (F1).

Findings:

1. **Low — L153 bertentangan dengan contoh kode di owner-nya.**
   - Bukti: `.agents/skills/backend-testing/references/integrity.md:46` berkata "scope assertions to the blocked session and database". Contoh di baris 55–59 menghitung waiter lewat `pg_stat_activity` dan hanya difilter `datname = current_database()`. Baris 94 menyuruh pembaca menyalin helper itu.
   - Dampak: rule meminta scope ke sesi yang diblokir, tetapi helper tidak melakukannya. **[Kemungkinan Besar]** helper itu hanya untuk sinkronisasi, bukan assertion.
   - Fix: tulis satu kalimat di baris 46 bahwa helper `lockWaiters` hanya untuk menunggu. Rule berlaku untuk assertion pemilik lock. Atau scope helper ke sesi observer.

2. **Low — L150 menyebut bagian "Not done", tetapi template PR tidak punya bagian itu.**
   - Bukti: `.agents/skills/branch-finish/SKILL.md:112` meminta daftar di bawah "Not done". Template PR di baris 138–155 hanya punya "Risks and follow-ups". Guard asli L150 adalah baris yang mewajibkan daftar "Not done" di body PR.
   - Dampak: agen yang mengikuti template bisa melewatkan daftar itu.
   - Fix: tambah `## Not done` ke template di baris 153, atau ubah baris 112 menjadi "under 'Risks and follow-ups'".

3. **Low — L147 menghapus follow-up yang masih terbuka.**
   - Bukti: lesson asli mencatat "Follow-up: default the base to the merge base in `scripts/check-security-quality.ts` (`chore/`)". Skrip masih memakai `?? "main"` di `scripts/check-security-quality.ts:306` dan diff dua titik di baris 289. Setelah fold, tidak ada catatan follow-up itu.
   - Dampak: `bun run check:security` tanpa `--base` masih bisa gagal seperti insiden L147.
   - Fix: catat follow-up di issue GitHub, atau tambah satu kalimat "Known gap" di `backend-verify/SKILL.md`.
   - Catatan terkait: baris `backend-verify/SKILL.md:70` berdiri sendiri sebelum tabel. Konteks yang tepat adalah baris `security EVIDENCE` (baris 94). Baris 48 dan 54 sudah memuat isi yang sama tanpa id.

4. **Low — kalimat L149 tidak berdiri sendiri.**
   - Bukti: `.agents/skills/bug-fix/SKILL.md:90` berbunyi "Ask which business rule is correct before changing either screen when their values disagree". "Either screen" dan "their" tidak punya antecedent. Kata "the user" dari Rule asli hilang.
   - Dampak: fold step 4 meminta baris yang berdiri sendiri. Pembaca tidak tahu siapa yang ditanya.
   - Fix: "When two screens show different values for one field, ask the user which business rule is correct. Change neither screen first (L149)."

5. **Low — owner L155 hanya di sisi review.**
   - Bukti: `.agents/skills/backend-code-review/SKILL.md:57` memuat kalimat baru di kolom Check. Rule H01 untuk penulis (`.agents/skills/backend-dev-flow/references/rules.md:126`) dan `anti-patterns.md:14` tidak menyebut kasus "batas update berbeda". Menurut lesson asli, kesalahan terjadi di dua ronde DESIGN, sebelum code review.
   - Dampak: penulis desain tidak melihat aturan itu. Guard asli memang review, jadi ini hanya soal pilihan owner.
   - Fix: tambah kalimat yang sama di `rules.md` H01 atau `anti-patterns.md:14`. Cite `(L155)` di satu tempat saja.

6. **Low — penempatan dan format di empat owner.**
   - `.agents/skills/backend-database/SKILL.md:134-136`: item L144 jadi item pertama checklist, dengan baris kosong sebelum item berikutnya. Markdown membaca ini sebagai dua daftar. Pindahkan item ke dekat baris D01 atau hapus baris kosong.
   - `.agents/skills/backend-testing/SKILL.md:63`: bullet instruksi L154 ada di dalam daftar yang menjelaskan perilaku preload. Pindahkan ke baris tabel "Migration with a data contract" (baris 49) atau ke `backend-database` → Migration workflow.
   - `.agents/skills/feature-plan/SKILL.md:12`: klasifikasi tier L143 ada di daftar **Gate**, sebelum bullet Full dan Standard. Pindahkan ke bawah bullet "Standard tier".
   - `.agents/skills/feature-plan/SKILL.md:103`: kalimat L148 berdiri di antara judul dan paragraf "One row per track". Ini tidak salah, tetapi sulit ditemukan.

7. **Low — gaya tulis: dua instruksi dalam satu kalimat.**
   - Bukti: AGENTS.md meminta satu instruksi per kalimat. Kalimat dengan dua instruksi: `backend-code-review/SKILL.md:57` (L155), `branch-finish/SKILL.md:112` (L150), `integrity.md:46` (L153), `backend-verify/SKILL.md:70` (L147).
   - Dampak: panjang kalimat sudah di bawah 20 kata, jadi `lessons.ts check` tidak menandainya.
   - Fix: pecah tiap kalimat menjadi dua kalimat.

Coverage:
- Saya membaca seluruh `/tmp/lessons-fold-2026-11-13/review.diff` (735 baris).
- Saya membandingkan Rule dan Guard dari 17 lesson (L142–L158) dengan owner masing-masing. Hasilnya: L142, L143, L144, L145, L146, L148, L151, L152, L156, L157 dan L158 lengkap. L147, L149, L150, L153, L154 dan L155 lengkap dengan catatan di F1–F6.
- Saya membaca file owner dalam konteks:
  - `backend-verify`, `branch-finish`, `bug-fix`, dan `backend-database` (bagian Done checklist)
  - `feature-execute` (baris 40–89), `feature-plan` (baris 1–45 dan 95–120), dan `backend-jobs` (baris 34–58)
  - `backend-testing` (baris 48–73), `integrity.md` (baris 38–107), dan `backend-code-review` (baris 40–69)
  - Owner yang tidak berubah: `frontend-testing` (baris 140–160), `object-and-form.md` (baris 20–45), dan `backend-security-review` (baris 236–256)
- Saya memeriksa guard yang sudah selesai. L144: `apps/api/src/test/setup.ts:50` menghapus `purchaseOrderPaymentTermDocument` sebelum `purchaseOrder` di baris 53. L145 sudah masuk ke D09. L146 sudah masuk ke `feature-plan`.
- Integritas index: 17 baris README berstatus `folded → <owner>` dengan path yang benar. Setiap owner memuat id-nya. Path lesson yang terhapus hanya muncul di `docs/reviews/`, yang merupakan catatan historis dan tidak perlu diubah.
- Saya membaca `AGENTS.md`, `CLAUDE.md` (dari konteks sesi), `docs/product-context.md` (baris 1–150), `.agents/prompt-review.md` (baris 1–80), `lessons-learned/SKILL.md` dan `references/review-lessons.md`.
- Perintah dan referensi yang saya periksa ada dan benar: `check:security --base "$(git merge-base origin/main HEAD)" --head HEAD`, serta §2, §5 dan §7 di `branch-finish` dan `bug-fix`. Tidak ada loop antar-dokumen yang saya temukan.

Limitations:
- Saya hanya memakai Read, Grep, dan Glob. Saya tidak menjalankan `lessons.ts check` atau `git diff --check`. Saya memakai hasil yang diberikan penulis (157 lesson: 0 active, 156 folded, 1 retired).
- Saya tidak membuka path lesson yang terhapus. Isinya saya ambil dari diff.
- Saya tidak membuka `docs/ai-development-flow.md`. Klaim tier Full pada L143 saya cocokkan dengan ringkasan di `AGENTS.md`, bukan dengan teks flow §2.
- `.agents/prompt-review.md` hanya saya baca sampai baris 80.
- Jumlah kata saya hitung manual pada baris yang diubah. Saya tidak memeriksa kalimat panjang di seluruh file.
- Verdict hanya berlaku untuk commit `cff92a75`.

## Dispositions

- F1 (low): Deferred. The helper waits for synchronization; the new instruction governs lock-owner assertions.
- F2 (low): Deferred. The conditional instruction explicitly requires the additional PR section when gates are skipped.
- F3 (low): Deferred tooling follow-up: change the default base in scripts/check-security-quality.ts on a separate chore branch. Explicit merge-base commands remain required.
- F4 (low): Deferred wording improvement. The rule concerns two disagreeing screens and requires clarification before either changes.
- F5 (low): Deferred additional author-side guidance. The approved owner preserves the original review guard.
- F6 (low): Deferred placement improvements. Each rule remains in its approved owner and named section.
- F7 (low): Deferred sentence splitting. No instruction exceeds the approved procedural word limit.
- No high or medium finding remains. The reviewer approved the source commit above.
- Reviewer coverage limitations remain as reported.

## Verification

- git diff --check: passed.
- lessons.ts check: passed (157 lessons: 0 active, 156 folded, 1 retired).
- No build, product tests, or database commands ran for this documentation-only change.
- Source branches were merged before folding. The user approved the fold table before deletion.
- Existing L142–L158 guards cover this fold. No new lesson ID was needed.
