/** @vitest-environment jsdom */
import { render, screen, within } from '@testing-library/react';
import { test, expect } from 'vitest';
import { ImportResultSection } from '@/features/warehouse/item-stock/import/components/import-result-section';

const importId = '0b1d3f7e-5a84-4c3e-9d2a-7f6c8e1b2a34';

test('shows counts and server row reasons', () => {
  render(<ImportResultSection status={{ import_id: importId, state: 'DONE', total: 3, processed: 3,
    posted: 2, skipped: 1, failed: 0, failed_reason: null,
    rows: [{ row_number: 2, sku: 'SKU', result: 'SKIPPED', message: 'Item ada di Sampah.' }] }} />);
  expect(screen.getByText('Saldo awal selesai. 2 diposting, 1 dilewati, 0 gagal.')).toBeTruthy();
  expect(screen.getByText('Item ada di Sampah.')).toBeTruthy();
});

test('shows failed reason and counts already posted', () => {
  render(<ImportResultSection status={{ import_id: importId, state: 'FAILED', total: 505, processed: 505,
    posted: 500, skipped: 1, failed: 4, failed_reason: 'Import terhenti.',
    rows: [{ row_number: 3, sku: 'SKU', result: 'FAILED', message: 'Gudang tidak dapat dipakai.' }] }} />);
  expect(screen.getByText('Import gagal')).toBeTruthy();
  const alert = screen.getByRole('alert');
  expect(within(alert).getByText('Import terhenti.')).toBeTruthy();
  expect(within(alert).getByText('500 diposting, 1 dilewati, 4 gagal.')).toBeTruthy();
  expect(screen.getByText('Gudang tidak dapat dipakai.')).toBeTruthy();
});

test('shows AC89 completed counts in one sentence and all server row reasons', () => {
  render(<ImportResultSection status={{ import_id: importId, state: 'DONE', total: 505, processed: 505,
    posted: 500, skipped: 1, failed: 4, failed_reason: null,
    rows: [
      { row_number: 2, sku: 'A', result: 'SKIPPED', message: 'Item ada di Sampah.' },
      { row_number: 3, sku: 'B', result: 'FAILED', message: 'Gudang tidak dapat dipakai.' },
    ] }} />);
  expect(screen.getByText('Saldo awal selesai. 500 diposting, 1 dilewati, 4 gagal.')).toBeTruthy();
  expect(screen.getByText('Item ada di Sampah.')).toBeTruthy();
  expect(screen.getByText('Gudang tidak dapat dipakai.')).toBeTruthy();
  expect(screen.getByText('Baris yang gagal tampil di bawah dengan keterangannya.')).toBeTruthy();
});
