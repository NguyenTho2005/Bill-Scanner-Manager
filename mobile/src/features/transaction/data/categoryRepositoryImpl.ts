import { asc, eq, isNull } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type { CategoryRow } from '@/core/database/types';
import type { Category, SyncState } from '../domain/entities/types';
import type { CategoryRepository } from '../domain/repositories';

export function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    icon: row.icon,
    colorValue: row.colorValue,
    isSystem: row.isSystem,
    sortOrder: row.sortOrder,
    revision: row.revision,
    deletedAt: row.deletedAt,
    syncState: (row.syncState as SyncState) || 'synced',
    lastSyncedAt: row.lastSyncedAt,
  };
}

// Repository truy vấn và đồng bộ danh mục chi tiêu trong SQLite
export class DrizzleCategoryRepository implements CategoryRepository {
  constructor(private readonly db: any) {}

  async getAllCategories(): Promise<Category[]> {
    const rows: CategoryRow[] = await this.db
      .select()
      .from(schema.categories)
      .where(isNull(schema.categories.deletedAt))
      .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.name));
    return rows.map(mapCategoryRow);
  }

  async getCategoryById(id: string): Promise<Category | null> {
    const rows: CategoryRow[] = await this.db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.id, id));
    const first = rows[0];
    if (!first || first.deletedAt) return null;
    return mapCategoryRow(first);
  }

  async upsertCategory(category: Category): Promise<void> {
    await this.db
      .insert(schema.categories)
      .values({
        id: category.id,
        parentId: category.parentId ?? null,
        name: category.name,
        icon: category.icon,
        colorValue: category.colorValue,
        isSystem: category.isSystem,
        sortOrder: category.sortOrder,
        revision: category.revision,
        deletedAt: category.deletedAt ?? null,
        syncState: category.syncState,
        lastSyncedAt: category.lastSyncedAt ?? null,
      })
      .onConflictDoUpdate({
        target: schema.categories.id,
        set: {
          parentId: category.parentId ?? null,
          name: category.name,
          icon: category.icon,
          colorValue: category.colorValue,
          sortOrder: category.sortOrder,
          revision: category.revision,
          deletedAt: category.deletedAt ?? null,
          syncState: category.syncState,
          lastSyncedAt: category.lastSyncedAt ?? null,
        },
      });
  }
}
