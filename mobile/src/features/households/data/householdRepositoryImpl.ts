import { and, eq } from 'drizzle-orm';
import * as schema from '@/core/database/schema';
import type { HouseholdMemberRow } from '@/core/database/types';
import { AppFailure } from '@/core/errors/AppFailure';
import type { CloudAuthManager } from '@/features/auth/data/cloudAuthManager';
import type {
  Household,
  HouseholdInvite,
  HouseholdMember,
  HouseholdRole,
} from '../domain/entities/household';

function mapMember(row: HouseholdMemberRow): HouseholdMember {
  return {
    householdId: row.householdId,
    householdName: row.householdName,
    userId: row.userId,
    role: (row.role as HouseholdRole) || 'member',
    displayName: row.displayName,
    joinedAt: row.joinedAt,
  };
}

// Repository quản lý nhóm hộ gia đình (lưu cache cục bộ và gọi API tạo nhóm/mời thành viên)
export class HouseholdRepositoryImpl {
  constructor(
    private readonly db: any,
    private readonly auth?: CloudAuthManager,
  ) {}

  async listLocalHouseholds(): Promise<Household[]> {
    const rows: HouseholdMemberRow[] = await this.db.select().from(schema.householdMembers);
    const grouped = new Map<string, HouseholdMember[]>();
    for (const r of rows) {
      const list = grouped.get(r.householdId) ?? [];
      list.push(mapMember(r));
      grouped.set(r.householdId, list);
    }

    const results: Household[] = [];
    for (const [hhId, members] of grouped.entries()) {
      const owner = members.find((m) => m.role === 'owner');
      results.push({
        id: hhId,
        name: members[0]?.householdName || 'Nhóm gia đình',
        createdBy: owner?.userId ?? members[0]?.userId ?? '',
        members,
      });
    }
    return results;
  }

  async createCloudHousehold(name: string, displayName?: string): Promise<Household> {
    if (!this.auth) {
      throw new AppFailure('AUTH_ERROR', 'Cần bật tài khoản đám mây để tạo nhóm');
    }
    const res = await this.auth.authenticatedFetch('/v1/households', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, display_name: displayName ?? null }),
    });
    if (!res.ok) {
      throw new AppFailure('NETWORK_ERROR', `Không thể tạo nhóm (${res.status})`);
    }
    const body = (await res.json()) as {
      id: string;
      name: string;
      created_by: string;
      members: {
        user_id: string;
        role: string;
        display_name?: string | null;
        joined_at: string;
      }[];
    };
    await this.reconcileHouseholdCache(body.id, body.name, body.members);
    return {
      id: body.id,
      name: body.name,
      createdBy: body.created_by,
      members: body.members.map((m) => ({
        householdId: body.id,
        householdName: body.name,
        userId: m.user_id,
        role: (m.role as HouseholdRole) || 'member',
        displayName: m.display_name ?? null,
        joinedAt: new Date(m.joined_at),
      })),
    };
  }

  async createInvite(householdId: string, ttlHours = 72): Promise<HouseholdInvite> {
    if (!this.auth) {
      throw new AppFailure('AUTH_ERROR', 'Cần bật tài khoản đám mây để mời thành viên');
    }
    const res = await this.auth.authenticatedFetch(
      `/v1/households/${encodeURIComponent(householdId)}/invites`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expires_in_hours: ttlHours }),
      },
    );
    if (!res.ok) {
      throw new AppFailure('NETWORK_ERROR', `Không thể tạo mã mời (${res.status})`);
    }
    const body = (await res.json()) as {
      code: string;
      deep_link?: string;
      expires_at: string;
    };
    return {
      code: body.code,
      deepLink: body.deep_link ?? `billtracker://household/join?code=${body.code}`,
      expiresAt: new Date(body.expires_at),
    };
  }

  async acceptInvite(code: string, displayName?: string): Promise<void> {
    if (!this.auth) {
      throw new AppFailure('AUTH_ERROR', 'Cần bật tài khoản đám mây để tham gia nhóm');
    }
    const res = await this.auth.authenticatedFetch('/v1/households/invites/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, display_name: displayName ?? null }),
    });
    if (!res.ok) {
      throw new AppFailure('NETWORK_ERROR', `Mã mời không hợp lệ hoặc hết hạn (${res.status})`);
    }
  }

  /**
   * Reconciles server ULIDs into local SQLite household_members cache.
   */
  async reconcileHouseholdCache(
    householdId: string,
    householdName: string,
    members: readonly {
      user_id: string;
      role: string;
      display_name?: string | null;
      joined_at: string;
    }[],
  ): Promise<void> {
    await this.db.transaction(async (trx: typeof this.db) => {
      await trx
        .delete(schema.householdMembers)
        .where(eq(schema.householdMembers.householdId, householdId));
      for (const m of members) {
        await trx
          .insert(schema.householdMembers)
          .values({
            householdId,
            householdName,
            userId: m.user_id,
            role: m.role,
            displayName: m.display_name ?? null,
            joinedAt: new Date(m.joined_at),
          })
          .onConflictDoUpdate({
            target: [schema.householdMembers.householdId, schema.householdMembers.userId],
            set: {
              householdName,
              role: m.role,
              displayName: m.display_name ?? null,
            },
          });
      }
    });
  }

  async removeLocalMember(householdId: string, userId: string): Promise<void> {
    await this.db
      .delete(schema.householdMembers)
      .where(
        and(
          eq(schema.householdMembers.householdId, householdId),
          eq(schema.householdMembers.userId, userId),
        ),
      );
  }
}
