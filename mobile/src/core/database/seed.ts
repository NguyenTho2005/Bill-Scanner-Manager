import * as schema from './schema';
import type { NewCategoryRow } from './types';

// Nạp 10 danh mục chi tiêu mặc định của hệ thống một cách idempotent khi khởi tạo DB
export async function seedDefaultCategories(db: {
  insert: (table: any) => { values: (v: NewCategoryRow[]) => { onConflictDoNothing: () => Promise<unknown> } };
}): Promise<void> {
  await db
    .insert(schema.categories)
    .values([...DEFAULT_SYSTEM_CATEGORIES])
    .onConflictDoNothing();
}

/**
 * 10 predefined system categories preserving exact IDs, names, icons, colors and sort order
 * from bill_tracker/lib/core/database/app_database.dart.
 */
export const DEFAULT_SYSTEM_CATEGORIES: readonly NewCategoryRow[] = [
  {
    id: 'food_drinks',
    name: 'Ăn uống',
    icon: 'restaurant',
    colorValue: 0xffff6b35,
    isSystem: true,
    sortOrder: 1,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'transport',
    name: 'Di chuyển',
    icon: 'directions_car',
    colorValue: 0xff2196f3,
    isSystem: true,
    sortOrder: 2,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'shopping',
    name: 'Mua sắm',
    icon: 'shopping_bag',
    colorValue: 0xff9c27b0,
    isSystem: true,
    sortOrder: 3,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'entertainment',
    name: 'Giải trí',
    icon: 'movie',
    colorValue: 0xffe91e63,
    isSystem: true,
    sortOrder: 4,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'health',
    name: 'Sức khỏe',
    icon: 'medical_services',
    colorValue: 0xff4caf50,
    isSystem: true,
    sortOrder: 5,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'education',
    name: 'Giáo dục',
    icon: 'school',
    colorValue: 0xff00bcd4,
    isSystem: true,
    sortOrder: 6,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'bills',
    name: 'Hóa đơn',
    icon: 'receipt',
    colorValue: 0xffff9800,
    isSystem: true,
    sortOrder: 7,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'work',
    name: 'Công việc',
    icon: 'work',
    colorValue: 0xff607d8b,
    isSystem: true,
    sortOrder: 8,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'travel',
    name: 'Du lịch',
    icon: 'flight',
    colorValue: 0xff009688,
    isSystem: true,
    sortOrder: 9,
    revision: 0,
    syncState: 'synced',
  },
  {
    id: 'other',
    name: 'Khác',
    icon: 'more_horiz',
    colorValue: 0xff9e9e9e,
    isSystem: true,
    sortOrder: 10,
    revision: 0,
    syncState: 'synced',
  },
];
