# CODE review r1 — flaky QC decision key test (#1252)

Reviewer: codex:gpt-6-luna high (read-only) · Range: c0f2c7c1a..c8126399d · Plan: docs/plans/2027-01-01-qc-decision-key-flake.md

## Reviewer output

**[Certain]** Ada satu temuan rendah: penyebab flake dan perbaikan wait cocok dengan implementasi, tetapi lesson mengutip BR11 untuk perilaku key yang sebenarnya dijelaskan aturan lain.

- **id:** r1-F1
- **severity:** low
- **file:line:** `docs/lessons/L707-refusal-wait-static-label.md:15`
- **defect:** Lesson menyebut retry memakai key yang sama “(BR11)”. BR11 di [README modul QC](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN-qc-key-flake/docs/modules/qc/final-decision/README.md:323) mengatur kecocokan jumlah baris dengan Total Reject. Retensi key setelah refusal dijelaskan oleh `acknowledge` dan komentar “BR11” di `use-command-outcome.ts`.
- **scenario:** Pembaca mencari BR11 modul QC untuk memahami idempotensi, lalu menemukan aturan validasi jumlah yang tidak menjelaskan key.
- **fix:** Hapus rujukan BR11 atau ganti dengan aturan sumber yang tepat, seperti FS12 dan perilaku `acknowledge`.

**Pemeriksaan lainnya:** [Certain] Wait baru menargetkan refusal di dalam `role="alert"`; label statis di luar alert tidak bisa meluluskannya. Setelah refusal ditampilkan, `useQCRefusal` mengakui kegagalan, dan alur reopen memulai key baru. Timer 50 ms singkat dan memberi kesempatan render label sebelum refusal; penantian tetap dibatasi timeout RTL. Rule dan guard lesson sejalan dengan perubahan. Katalog frontend testing tidak melarang pola ini; komponen tes memang sesuai untuk risiko state submit dan refusal. Saya tidak menjalankan tes sesuai instruksi.

Verdict: APPROVED

## Dispositions

- r1-F1 (low): accepted. "BR11" named a QC module rule about Total Reject, not the key. The lesson and the plan now cite `acknowledge` in `use-command-outcome.ts:397-410`.
