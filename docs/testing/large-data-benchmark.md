# Large-data benchmark

This playbook runs `bench:large` (ADR [0014](../architecture/0014-large-data-benchmark.md)). The
harness loads deterministic fixtures of 1,000,000 or more rows into a local `_test` database. It
measures four flows through `app.request` and writes a `baseline` report to `docs/benchmarks/`.
It is manual: no CI job and no `bun test` run starts it.

**Warning.** The harness writes millions of rows and can empty its three fixture tables. Run it
only against a separate benchmark instance. The guard refuses a database name without `_test`, a
name without `bench`, a remote host, any URL query other than `schema=public`, the development
target, and a remote Redis host.

## Instance setup (once)

Use a separate PostgreSQL instance with the VPS profile. On macOS, put the data directory in a
folder whose name ends in `.noindex`, so Spotlight does not index it during a run (L299).

```bash
PGBIN=/opt/homebrew/opt/postgresql@18/bin
$PGBIN/initdb -D ~/pg-bench.noindex/data -U <db user> --auth=trust
cp apps/api/scripts/benchmark/postgresql.vps-profile.conf ~/pg-bench.noindex/data/
printf "port = 5440\ninclude 'postgresql.vps-profile.conf'\n" >> ~/pg-bench.noindex/data/postgresql.conf
$PGBIN/pg_ctl -D ~/pg-bench.noindex/data -l ~/pg-bench.noindex/server.log -w start
$PGBIN/createdb -h localhost -p 5440 -U <db user> flamboyan_bench_test
cd apps/api && env DATABASE_URL="postgresql://<db user>@localhost:5440/flamboyan_bench_test?schema=public" bunx prisma migrate deploy
```

Check the profile: `psql -h localhost -p 5440 -d flamboyan_bench_test -c "show shared_buffers"`
shows `1GB`.

## Run

1. Stop other heavy work on the machine (test runs, builds, other agents).
2. On macOS, wait until Spotlight is idle (`mdworker` near 0% CPU in `ps -axo %cpu,command -r`) (L299).
3. Run the first size with a fresh fixture:

   ```bash
   export DATABASE_URL="postgresql://<db user>@localhost:5440/flamboyan_bench_test?schema=public"
   export BENCH_PGDATA=~/pg-bench.noindex/data
   bun run --cwd apps/api bench:large -- --size 1000000 --reset
   ```

4. Grow to the next size without `--reset`: `bun run --cwd apps/api bench:large -- --size 5000000`.

Options: `--levels 1,10,25`, `--warmup <n>`, `--measured <n>`, `--no-explain`,
`--profile local-vps-profile|staging-vps`, `--out <dir>`, `--date <YYYY-MM-DD>`. Give `--out` an absolute
path: `bun run --cwd apps/api` resolves a relative path from `apps/api`. Write a trial run to `--out /tmp/<topic>/`, or overwrite the report. Never delete `docs/benchmarks/` to clear a run (L300).
`BENCH_PGDATA` turns on the `pg-cold` restart; the guard first checks that the directory belongs to
the benchmark port and holds the profile include.

A 1,000,000-row load takes about 50 s and a run about 5 minutes on an Apple M4. The step to
5,000,000 rows takes about 4 minutes to load and 13 minutes to measure.

## Read the report

- Every status cell says `baseline`. Thresholds come later, from several runs (BR7).
- Latency comes from `app.request`; plans come from a separate `EXPLAIN (ANALYZE, BUFFERS)` pass.
- `Rows processed` sums the plan nodes of every statement in one request, the auth query included.
- The integrity table must show every check `ok`. A failed check voids the run.
- A local run is optimistic against the 2 vCPU / 8 GB VPS. Compare runs on one machine only.
- With one run per size, treat a difference under about 2× as noise (report → Run-to-run variance).

## Clean up

```bash
/opt/homebrew/opt/postgresql@18/bin/pg_ctl -D ~/pg-bench.noindex/data stop
```

Remove `~/pg-bench.noindex` only when no further run is planned.
