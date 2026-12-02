/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { test, expect } from 'vitest';
import { ImportProgressSection } from '@/features/warehouse/item-stock/import/components/import-progress-section';

test('shows job state and processed count', () => {
  render(<ImportProgressSection status={{ import_id: 'id', state: 'RUNNING', total: 10, processed: 2,
    posted: 2, skipped: 0, failed: 0, failed_reason: null, rows: [] }} />);
  expect(screen.getByText('RUNNING')).toBeTruthy();
  expect(screen.getByText('2 dari 10')).toBeTruthy();
});
