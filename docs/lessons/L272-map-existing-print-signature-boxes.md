# L272 — Map existing print signature boxes

Date: 2026-11-24 · Area: process · Source: user · Status: active
Keywords: print, signature, Dibuat

## Symptom

QA round 2: the RM Recommendation print showed two "Disetujui Oleh" boxes and no "Diketahui Oleh". The user asked: "itu kok keduanya kolum tengah dan kanan sama sama disetujui oleh?". The user then mapped the roles: maker → Dibuat, WO approver → Diketahui, COO → Disetujui (wet signature).

## Cause

The design added approver boxes to prints that already had three role boxes (Dibuat, Diketahui, Disetujui). `ui.md` → Print named only "Dibuat Oleh" and one "Disetujui Oleh" per approver. So the build dropped the existing "Diketahui Oleh" box. Discovery never asked which existing role the WO approver fills.

## Rule

Before a design changes a print, list each existing signature box and name its new role.

## Guard

none yet. The next fold adds a discovery question to `feature-discovery`: map each existing signature box of a document to a role. It also adds a check to `print-report`.

## Evidence

User messages in this session (2026-11-24); docs `4a1637d9e`, `d2c4ba455` (BR10, BR15 rewritten); fixes `238bb5d3d`, `f3a19cb33`, `b0955660e`.
