# L514 — Cascade a per-item configuration row

Date: 2026-12-08 · Area: database · Source: verify · Status: active
Keywords: fk, restrict, cascade, configuration, item, delete, fixture

## Symptom

After S8 T13 gave every FG item a forecast parameter row, 980 tests in production, warehouse item stock, and outlet failed: `update or delete on table "items" violates RESTRICT setting of foreign key constraint "finish_good_forecast_params_item_id_item_type_fkey"`.

## Cause

The design (data.md, ADR 0029) gave every new item FK `ON DELETE RESTRICT`. That fits history rows, but a parameter row is configuration that every item now has, so every item delete failed.

## Rule

Give a per-item configuration row ON DELETE CASCADE to the item; keep RESTRICT for history rows.

## Guard

ADR 0029 decision 4 now separates history tables (Restrict) from configuration tables (Cascade). A migration test checks both actions.

## Evidence

Contract fix 2 `9a927c7f6`, migration `20261208150000_forecast_item_param_cascade`, plan ledger row T13.
