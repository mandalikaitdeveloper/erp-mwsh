# CODE review r2 (track fe): sop-review-findings

Reviewed commit: `36cfe57c1` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Builder: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka. T7–T8 sesuai plan; refresh tidak jalan saat loader atau preload.

Findings: None

Coverage: AGENTS.md, CLAUDE.md, product context, plan penuh, katalog dan checklist FE, checklist backend auth/security, testing policy, DESIGN DS-M/DS-W, security evidence, diff, semua file FE berubah/baru, isi file terhapus dari diff, serta route backend kurs dan Role options. Module docs belum tersedia; plan menetapkan T11 membuatnya.

### Coverage (owasp.md)

- Idempotency: n/a — refresh tidak mengubah stok, uang, atau dokumen; endpoint tidak punya body atau `idempotency_key`.
- Race conditions: not found — tidak ada check-then-act; query cache diisi dari respons refresh.
- N+1: not found — tidak ada API call per baris; tes service memastikan daftar panggilan persis.
- A01 Access control / API1 / API5 / API7: not found — tombol memakai `Can` dan permission terdaftar; route POST memakai `requirePerm`; GET memakai pengecualian S01; tak ada URL dari input pengguna.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi atau header.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — token, credential, dan kriptografi tidak berubah.
- A05 Injection: not found — tak ada HTML mentah, evaluasi kode, atau query dari input.
- A06 Insecure design / API6: not found — loader tidak memicu POST; refresh perlu aksi pengguna.
- A07 Authentication / API2: n/a — alur autentikasi tidak berubah.
- A08 Data integrity: not found — FE tidak mengirim nilai otoritas bisnis.
- A09 Logging and alerting: n/a — tidak ada logging baru.
- A10 Exceptional conditions: not found — 503 menampilkan empty state; error lain diteruskan; kegagalan refresh masuk ke `errorAtom`.
- API3 Object properties: n/a — kontrak tidak berubah.
- API4 Resource consumption: not found — 503 tidak diulang; endpoint refresh dibatasi backend.
- API9 Inventory: n/a — tidak ada endpoint publik atau inventaris API yang berubah.
- API10 Third-party APIs: n/a — FE tidak memanggil layanan pihak ketiga.

Limitations: Tes, gate, dan browser tidak dijalankan sesuai instruksi. Hasil tes dan visual berasal dari author. Security evidence di repo mencatat SHA `31daeb411`, berbeda dari target `36cfe57c1`; author melaporkan security PASS setelah fix r1, tetapi bukti yang diberikan tidak mencantumkan SHA pemindaian. Saya tidak dapat mengikat hasil itu secara mandiri ke target. 

