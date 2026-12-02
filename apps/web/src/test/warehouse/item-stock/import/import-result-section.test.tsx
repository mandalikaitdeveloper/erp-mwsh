/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { test, expect } from 'vitest';
import { ImportResultSection } from '@/features/warehouse/item-stock/import/components/import-result-section';

test('shows counts and server row reasons', () => {
  render(<ImportResultSection status={{ import_id: 'id', state: 'DONE', total: 3, processed: 3,
    posted: 2, skipped: 1, failed: 0, failed_reason: null,
    rows: [{ row_number: 2, sku: 'SKU', result: 'SKIPPED', message: 'Item ada di Sampah.' }] }} />);
  expect(screen.getByText('Saldo awal selesai. 2 diposting, 1 dilewati, 0 gagal.')).toBeTruthy();
  expect(screen.getByText('Item ada di Sampah.')).toBeTruthy();
});

test('shows failed reason and counts already posted', () => {
  render(<ImportResultSection status={{ import_id: 'id', state: 'FAILED', total: 505, processed: 505,
    posted: 500, skipped: 1, failed: 4, failed_reason: 'Import terhenti.',
    rows: [{ row_number: 3, sku: 'SKU', result: 'FAILED', message: 'Gudang tidak dapat dipakai.' }] }} />);
  expect(screen.getByText('Import gagal')).toBeTruthy();
  expect(screen.getByText('Import terhenti.')).toBeTruthy();
  expect(screen.getByText('500 diposting, 1 dilewati, 4 gagal.')).toBeTruthy();
  expect(screen.getByText('Gudang tidak dapat dipakai.')).toBeTruthy();
});
