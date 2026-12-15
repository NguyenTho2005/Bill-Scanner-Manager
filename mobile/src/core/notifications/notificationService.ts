import * as Notifications from 'expo-notifications';
import type { BudgetAlertNotifier } from '@/features/budget/data/budgetRepositoryImpl';
import type { RecurringNotifier } from '@/features/transaction/data/recurringRepositoryImpl';

// Dịch vụ gửi thông báo cục bộ khi vượt ngưỡng ngân sách hoặc phát sinh giao dịch định kỳ
export class ExpoNotificationService implements BudgetAlertNotifier, RecurringNotifier {
  private permissionRequested = false;

  async ensurePermission(): Promise<boolean> {
    try {
      const existing = await Notifications.getPermissionsAsync();
      if (existing.granted) return true;
      if (this.permissionRequested) return false;
      this.permissionRequested = true;
      const req = await Notifications.requestPermissionsAsync();
      return req.granted;
    } catch {
      return false;
    }
  }

  async showBudgetAlert(params: { id: string; title: string; body: string }): Promise<void> {
    const granted = await this.ensurePermission();
    if (!granted) return;
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: params.title,
          body: params.body,
          data: { route: '/(tabs)/budget', alertId: params.id },
        },
        trigger: null,
      });
    } catch {
      // Expo Go may restrict notification scheduling; alerts are still shown in-app.
    }
  }

  async showRecurringAlert(params: {
    id: string;
    title: string;
    body: string;
    transactionId: string;
  }): Promise<void> {
    const granted = await this.ensurePermission();
    if (!granted) return;
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: params.title,
          body: params.body,
          data: {
            route: `/transaction/${params.transactionId}`,
            transactionId: params.transactionId,
            alertId: params.id,
          },
        },
        trigger: null,
      });
    } catch {
      // Expo Go may restrict notification scheduling; alerts are still shown in-app.
    }
  }
}
