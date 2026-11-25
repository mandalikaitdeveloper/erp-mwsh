# L298 — Keep a benchmark data directory out of Spotlight

Date: 2026-11-25 · Area: tooling · Source: incident · Status: active
Keywords: benchmark, spotlight, mdworker, noindex, macos, latency, variance, pg-bench

## Symptom

Two 1,000,000-row runs of `bench:large` gave stock write, FG stock, and replay latencies 4–7× higher than the 5,000,000-row run and than a later 1,000,000-row run (replay p50 2.8 ms against 0.4 ms). These cases do not depend on table size.

## Cause

The data directory `~/pg-bench/data` was indexed by Spotlight. After each fresh load, `mdworker` used about 157% CPU while the runner measured. The API and the load generator share one Bun process, so the contention went into every latency.

## Rule

On macOS, keep a benchmark data directory in a `*.noindex` folder and measure only while Spotlight is idle.

## Guard

`docs/testing/large-data-benchmark.md` → Instance setup (the `.noindex` path) and Run (the idle wait). The report section "Run-to-run variance" shows the effect.

## Evidence

Plan `docs/plans/2026-11-25-large-data-benchmark.md`, ledger rows T12 run 2–4; report `docs/benchmarks/2026-11-25-large-data.md` → Run-to-run variance (r2 1M against r3 and r4).
