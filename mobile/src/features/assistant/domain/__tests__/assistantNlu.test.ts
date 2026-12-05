import { DEFAULT_SYSTEM_CATEGORIES } from '@/core/database/seed';
import type { Category } from '@/features/transaction/domain/entities/types';
import { AssistantNlu, categoryIdForKeyword } from '../assistantNlu';
import { ChatExpenseDraftParser } from '../chatExpenseDraftParser';

const TEST_CATEGORIES: Category[] = DEFAULT_SYSTEM_CATEGORIES.map((c) => ({
  id: c.id,
  name: c.name,
  icon: c.icon,
  colorValue: c.colorValue,
  isSystem: true,
  sortOrder: c.sortOrder ?? 0,
  revision: 0,
  syncState: 'synced',
}));

describe('Vietnamese AssistantNlu & ChatExpenseDraftParser (13 intents)', () => {
  const now = new Date(2026, 10, 24, 9, 30);
  const nlu = new AssistantNlu(TEST_CATEGORIES);
  const draftParser = new ChatExpenseDraftParser(TEST_CATEGORIES);

  test('detects all core local intents accurately', () => {
    expect(nlu.parse('Tháng này tôi tiêu bao nhiêu?', now).intent).toBe('total_spend');
    expect(nlu.parse('top 3 khoản chi lớn nhất tháng trước', now).intent).toBe('top_expenses');
    expect(nlu.parse('top 3 khoản chi lớn nhất tháng trước', now).limit).toBe(3);
    expect(nlu.parse('chi tiêu theo danh mục', now).intent).toBe('category_breakdown');
    expect(nlu.parse('ngân sách còn lại bao nhiêu', now).intent).toBe('budget_status');
    expect(nlu.parse('so với tháng trước thế nào', now).intent).toBe('compare_months');
    expect(nlu.parse('tháng này có bao nhiêu giao dịch', now).intent).toBe('count_transactions');
    expect(nlu.parse('tháng này thu nhập bao nhiêu', now).intent).toBe('income_report');
    expect(nlu.parse('giao dịch gần đây', now).intent).toBe('recent_transactions');
    expect(nlu.parse('xin chào', now).intent).toBe('greeting');
    expect(nlu.parse('bạn làm được gì', now).intent).toBe('help');
    expect(nlu.parse('báo lỗi giúp mình', now).intent).toBe('support');
    expect(nlu.parse('cà phê 45k hôm nay', now).intent).toBe('create_transaction');
    expect(nlu.parse('thời tiết hôm nay thế nào', now).intent).toBe('unknown');
  });

  test('does not misparse month number as money and maps category keywords with boundaries', () => {
    const q = nlu.parse('tháng 10 tôi tiêu bao nhiêu', now);
    expect(q.amount).toBeNull();
    expect(q.timeframe.start.getMonth()).toBe(9);
    expect(categoryIdForKeyword('ca phe sua da')).toBe('food_drinks');
    expect(categoryIdForKeyword('nhan luong')).toBeNull();
  });

  test('parses Vietnamese expense & income drafts without mutating DB', () => {
    const coffee = draftParser.parse('2 ly cà phê sữa 45k hôm qua', now);
    expect(coffee).not.toBeNull();
    expect(coffee?.amount).toBe('45000.0000');
    expect(coffee?.categoryId).toBe('food_drinks');
    expect(coffee?.type).toBe('expense');
    expect(coffee?.occurredAt.getDate()).toBe(23);

    const salary = draftParser.parse('nhận lương 15 triệu', now);
    expect(salary?.type).toBe('income');
    expect(salary?.amount).toBe('15000000.0000');
  });
});
