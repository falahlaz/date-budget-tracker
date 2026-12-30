import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { SavingsMonthReport } from '@/types/api';
import { CategoryInsights } from './category-insights';

const category = (categoryId: number, name: string, amount: number) => ({
  categoryId,
  name,
  color: '#8E479D',
  amount,
  share: 0.5,
  count: 1,
});

const show = (overrides: Partial<SavingsMonthReport>) =>
  render(
    <MemoryRouter>
      <CategoryInsights
        report={
          {
            period: '2026-12',
            withdrawalsByCategory: [category(1, 'Impulsif', 700_000), category(2, 'Servis', 500_000)],
            categoryInsights: [
              { categoryId: 1, amount: 700_000, average: 200_000, difference: 500_000, status: 'OVER' },
              { categoryId: 2, amount: 500_000, average: 0, difference: 500_000, status: 'NEW' },
            ],
            baselineMonths: 3,
            ...overrides,
          } as SavingsMonthReport
        }
      />
    </MemoryRouter>,
  );

describe('CategoryInsights', () => {
  it('names each status in words and links to the transactions behind it', () => {
    show({});

    const over = screen.getByRole('link', { name: /Impulsif/ });
    expect(over.textContent).toContain('Lebih boros');
    expect(over.textContent).toContain('Rp 500 rb di atas rata-rata · biasanya Rp 200 rb/bulan');
    expect(over.getAttribute('href')).toBe('/expenses?period=2026-12&categoryId=1');

    const fresh = screen.getByRole('link', { name: /Servis/ });
    expect(fresh.textContent).toContain('Baru muncul');
    expect(fresh.textContent).toContain('Nggak ada di 3 bulan sebelumnya');
  });

  it('explains itself instead of flagging anything in the first month', () => {
    show({ categoryInsights: [], baselineMonths: 0 });

    expect(screen.getByText(/Belum ada bulan sebelumnya/)).toBeTruthy();
    expect(screen.queryByText('Baru muncul')).toBeNull();
  });
});
