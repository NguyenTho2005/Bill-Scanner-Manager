import { parseMultiExpenseInput } from '@/features/transaction/domain/multiExpenseParser';

describe('Multi-Expense Vietnamese parser (100% offline)', () => {
  const now = new Date(2026, 11, 2, 10, 0, 0);

  test('splits a natural 3-expense sentence into 3 categorized drafts', () => {
    const res = parseMultiExpenseInput(
      'Sáng uống cà phê 45k, ăn phở 55 nghìn rồi đổ xăng 70k',
      now,
    );
    expect(res.unrecognizedSegments).toHaveLength(0);
    expect(res.drafts).toHaveLength(3);

    expect(res.drafts[0]?.amount).toBe('45000.0000');
    expect(res.drafts[0]?.categoryId).toBe('food_drinks');

    expect(res.drafts[1]?.amount).toBe('55000.0000');
    expect(res.drafts[1]?.categoryId).toBe('food_drinks');

    expect(res.drafts[2]?.amount).toBe('70000.0000');
    expect(res.drafts[2]?.categoryId).toBe('transport');
  });

  test('parses 1tr2, 1.5tr, and applies "hôm qua" date across items', () => {
    const res = parseMultiExpenseInput('Hôm qua mua giày 1tr2 và ăn lẩu 1.5tr', now);
    expect(res.drafts).toHaveLength(2);
    expect(res.drafts[0]?.amount).toBe('1200000.0000');
    expect(res.drafts[0]?.categoryId).toBe('shopping');
    expect(res.drafts[0]?.occurredAt.getDate()).toBe(1);

    expect(res.drafts[1]?.amount).toBe('1500000.0000');
    expect(res.drafts[1]?.categoryId).toBe('food_drinks');
    expect(res.drafts[1]?.occurredAt.getDate()).toBe(1);
  });

  test('parses Vietnamese bank balance notification SMS cleanly without splitting 45,000', () => {
    const sms =
      'GD: -45,000 VND tai TCB luc 02/12/2026 09:30. So du: 12,340,000 VND. ND: HIGHLANDS COFFEE';
    const res = parseMultiExpenseInput(sms, now);
    expect(res.drafts).toHaveLength(1);
    expect(res.drafts[0]?.amount).toBe('45000.0000');
    expect(res.drafts[0]?.type).toBe('expense');
    expect(res.drafts[0]?.title).toContain('HIGHLANDS COFFEE');
    expect(res.drafts[0]?.categoryId).toBe('food_drinks');
    expect(res.drafts[0]?.paymentMethod).toBe('transfer');
  });

  test('handles mixed income and expense items in one sentence', () => {
    const res = parseMultiExpenseInput('Nhận lương 15tr và đóng tiền điện 850k', now);
    expect(res.drafts).toHaveLength(2);
    expect(res.drafts[0]?.type).toBe('income');
    expect(res.drafts[0]?.amount).toBe('15000000.0000');

    expect(res.drafts[1]?.type).toBe('expense');
    expect(res.drafts[1]?.amount).toBe('850000.0000');
    expect(res.drafts[1]?.categoryId).toBe('bills');
  });

  test('reports ambiguous segments without amounts instead of fabricating drafts', () => {
    const res = parseMultiExpenseInput('Hôm nay đi chơi với bạn', now);
    expect(res.drafts).toHaveLength(0);
    expect(res.unrecognizedSegments.length).toBeGreaterThan(0);
  });
});
