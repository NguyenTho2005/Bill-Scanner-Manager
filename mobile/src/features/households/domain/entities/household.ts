import type { DecimalString } from '@/core/utils/money';

export type HouseholdRole = 'owner' | 'member';

export interface HouseholdMember {
  readonly householdId: string;
  readonly householdName: string;
  readonly userId: string;
  readonly role: HouseholdRole;
  readonly displayName?: string | null;
  readonly joinedAt: Date;
}

export interface Household {
  readonly id: string;
  readonly name: string;
  readonly createdBy: string;
  readonly members: readonly HouseholdMember[];
}

export interface HouseholdInvite {
  readonly code: string;
  readonly deepLink: string;
  readonly expiresAt: Date;
}

export interface HouseholdSharedBudgetItem {
  readonly id: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly amountLimit: DecimalString;
  readonly spentAmount: DecimalString;
}
