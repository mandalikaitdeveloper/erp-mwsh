# CODE review — qc sampling standard — QA fix round — round 2

- Stage: CODE, delta only (`git diff` of round 1 fix commit, `/tmp/review-qc-sampling/t52/delta-r2.diff`)
- Reviewed commit: 5b741b9c6 (branch feature/qc-aql-engine)
- Reviewer: codex:gpt-6-luna (effort medium), `codex exec -s read-only ... </dev/null` (L499)
- Builder: claude:opus (session of Mikael)
- Result: APPROVED with 1 low (the body-limit comment). Fixed in b182049f6 (round 3)

The reply follows verbatim (the reviewer wrote in Indonesian).

Verdict: APPROVED
Summary: [Certain] Temuan s2, s7, dan s9 sudah diperbaiki. Delta tidak menambah temuan high atau medium; ada satu ketidakakuratan low pada komentar body limit.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/qc/incoming/incoming.route.ts:77
  evidence: Komentar menyebut request reason dan notes ikut dalam ukuran maksimum 100 decision lots. `DecideIncomingSchema` hanya memilih `decision_items`, sedangkan `CorrectIncomingSchema` memilih `reason` dan `count_items`; tidak ada route schema yang menggabungkan ketiganya.
  fix: Sesuaikan estimasi dengan kombinasi field yang dapat muncul dalam satu request, atau hapus klaim bahwa estimasi itu adalah ukuran terbesar yang valid.

Coverage: Diff `/tmp/review-qc-sampling/t52/delta-r2.diff`; schema dan body limit incoming; navigasi serta helper konfirmasi hapus sampling standard. s2 sudah menyebut notes per decision item. Tes T49.1 kini memisahkan tautan kembali dan navigasi setelah konfirmasi hapus, termasuk search list.
Limitations: Tidak menjalankan tes atau gate sesuai permintaan. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; review terbatas pada diff yang diberikan dan file rujukan yang tersedia.
