# QC category scope keys — flow

Status: implemented (branch `feature/item-s12d-followups`, plan d). Rules: [README](README.md). Contract: [api.md](api.md).

## Check per request

```mermaid
flowchart TD
  req["QC request on a PO of category C"] --> route["requirePerm(QC action key)"]
  route --> act{"helper action"}
  act -->|"read"| r["qc:category:C:read"]
  act -->|"receive"| rv["qc:category:C:read + purchase:po:C:receive"]
  act -->|"reverse"| rr["qc:category:C:read + purchase:po:C:reverse"]
  r --> ok["200 / 201"]
  rv --> ok
  rr --> ok
  r -.->|"missing"| f["403"]
  rv -.->|"missing"| f
  rr -.->|"missing"| f
```

- Lists filter by `readableQcCategories(actor)`; no key → empty page (BR4).
- An idempotent replay re-checks with the same action (`incoming/internal/incoming-lock.shared.ts:113-119`; AB4).

## Deploy order

The migration runs with the release that ships the new checks (`prisma migrate deploy` before the API starts). Between the
deploy and an administrator's role review, every role that had `purchase:po:<c>:read` and a `qc:` key keeps working (BR5).
A QC role loses PO access only when an administrator removes `purchase:po:<c>:read` from it (accepted risk R1 for roles with
a receive or reverse key, whose dependency adds the read key back).
