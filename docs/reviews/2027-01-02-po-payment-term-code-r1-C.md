# CODE review r1 slice C — po-payment-term

- Reviewer: codex gpt-6-luna high (read-only)
- Reviewed commit: fb8637d25
- Prompt: /tmp/po-payment-term/review/code-r1-C.prompt

Verdict: REVISE  
Summary: [Certain] Review menemukan satu konflik status pada indeks modul: fitur tercatat sebagai implemented dan planned. Elemen UI, acceptance criteria berscreen, tes terkait, batas termin, dan pengiriman `term_slug` serta pilihan sisa sudah saya periksa.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/README.md:32
  evidence: `purchase/po-payment-term` tercantum sebagai “implemented” pada daftar fitur purchase, lalu tercantum lagi sebagai “planned” pada baris baru.
  fix: Hapus duplikasi dan samakan status dengan `docs/prd/README.md` serta status QA yang berlaku.

Coverage: Membaca instruksi repo, product context, aturan frontend, testing policy, dan DESIGN; memeriksa seluruh dokumen modul sasaran, plan, catatan perubahan `termin-tracking`, indeks modul, baris PRD, serta Postman request. Memeriksa perubahan frontend dan tes terkait untuk elemen `ui.md`, AC yang memiliki Screen, error 422 pada `remainder_choice`, batas 20 termin, aturan DS/F yang relevan, idempotency per dialog, dan teks UI.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review Slice C; isu API hanya akan dilaporkan bila severity tinggi.