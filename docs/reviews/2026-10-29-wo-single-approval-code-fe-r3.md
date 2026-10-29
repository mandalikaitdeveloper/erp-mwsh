# CODE review fe r3 — wo-single-approval, fix-only

Reviewed commit: bca68b17 (worktree ERP-FLAMBOYAN-wosa-fe) · Reviewer: codex-cli 0.165.0 `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: fix diff eedb0c39..bca68b17 -- apps (15 files)

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Empat temuan round 2 fixed pada diff `eedb0c39..bca68b17`. Namun, rekonsiliasi baru dapat memulihkan seleksi lama setelah filter berubah; satu medium terbuka.

Round-2 status:
- F1: fixed — `apps/web/src/features/purchase/po/candidates/candidates.bulk.ts:112` mengeluarkan versi berubah; `use.candidates.ts:153` menyimpan pesan pemilihan ulang.
- F2: fixed — `apps/web/src/features/purchase/po/components/po-detail-actions.tsx:121` menampilkan error dan retry; `po-detail.tsx:184` menghubungkannya ke refetch settings.
- F3: fixed — `apps/web/src/features/purchase/po/candidates/components/table/columns.tsx:6` menggabungkan helper dan tipe melalui alias `@/`.
- F4: fixed — Mock `useChargeCategorySelector` tersedia pada `po-charges-editor.test.tsx:14`, `charge-flag-switches.test.tsx:40`, `amend-drawer.flags.test.tsx:23`, dan `po-actions.test.tsx:44`.

Findings:
- id: F5
  severity: medium
  rule: FT05
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:149
  evidence: "`reconcileBulkSelection(selection, eligible)` memakai snapshot render, lalu `setSelection(result.selection)` menimpa reset sebelumnya. Skenario: pilih A+B, lalu ubah filter ke hasil cache berisi A. Efek baris 144 menjalankan `clear()`, tetapi efek rekonsiliasi membaca A+B dan menjadwalkan seleksi A sesudahnya. A tetap terpilih tanpa pemilihan ulang. Recommendation meneruskan filter melalui `selectionKey` (`features/forecast/rm/components/index.tsx:128` dan `:152`). Tes perubahan view belum mencakup perubahan `eligible` bersamaan."
  fix: Prioritaskan reset saat `viewKey` berubah. Jangan rekonsiliasi snapshot seleksi view sebelumnya. Tambahkan tes transisi view A+B → A dengan perubahan `viewKey` dan `eligible` bersamaan; seleksi dan pesan harus kosong.

Coverage: Seluruh 15 file dalam `fe-r3-files.txt` dibaca penuh, satu file per command, maksimal 150 baris. Seluruh fix diff diperiksa. Dibaca: AGENTS.md, CLAUDE.md, product context, empat module docs, seluruh plan termasuk T11–T15, record round 2 beserta dispositions, katalog frontend, checklist code/security/auth, DESIGN, testing policy, dan konteks pemanggil terkait.

- Idempotency: not found — helper dan dialog mempertahankan key saat retry, memperbarui saat payload berubah, serta reset setelah sukses; diff tidak mengubah lifecycle.
- Race conditions: found — F5. Guard pending dan respons generasi lama turut diperiksa.
- N+1: not found — rekonsiliasi berlangsung dalam memori; tidak ada tambahan panggilan API per baris.
- A01 Access control / API1 / API5 / API7: not found pada diff — gating aksi tetap; retry membaca settings. Enforcement backend setelah integrasi; tenant n/a.
- A02 Misconfiguration / API8: n/a — konfigurasi transport tidak berubah.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — kriptografi tidak berubah.
- A05 Injection: not found — pesan dirender sebagai teks React.
- A06 Insecure design / API6: found — F5 pada kesinambungan seleksi.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: found — F5; payload bulk tetap ID dan expected version.
- A09 Logging and alerting: n/a — tidak berubah.
- A10 Exceptional conditions: not found — pemulihan error settings kini tersedia pada detail.
- API3 Object properties: not found — tidak ada authority field baru.
- API4 Resource consumption: not found — batas 100 dan satu request bulk tetap.
- API9 Inventory: n/a — diff tidak mengubah endpoint.
- API10 Third-party APIs: n/a — konsumsi API eksternal tidak berubah.

Limitations: Review statis; tanpa Git, tes, gate, browser, atau perubahan file. Binding commit mengikuti supplied diff; kecocokan worktree dengan commit tidak diverifikasi melalui Git. Hasil gate milik author tidak dijalankan ulang. `RTK.md` tidak ditemukan.
## Dispositions (author)

- F5 (medium, FT05) — **accepted.** `useBulkApproveSelection` reset the selection in an effect on `viewKey`, and the reconcile
  effect of the same commit read the old view's selection and wrote part of it back. Fix: the hook keeps the view it belongs
  to in state and resets the selection and the notes during render when `viewKey` changes (React "adjust state when a prop
  changes"); the generation ref moves in an effect, so no ref is written during render. Test first:
  "a view change with a new eligible list in the same render leaves the selection and notes empty" RED
  (`expected 1 to be +0`), then GREEN.

Verification: `bun run --cwd apps/web gate` 0 error, 2 warn (pre-existing F003 on files outside this diff), logic 2075/2075;
candidate and Recommendation UI tests 215/215.
