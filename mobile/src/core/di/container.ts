import { inArray } from 'drizzle-orm';
import {
  CloudPriceOcrService,
  CloudProductClassifier,
  CloudReceiptOcrService,
  CloudVisionClient,
} from '@/core/ai/cloudVisionAdapter';
import type { PriceOcrService, ProductClassifier, ReceiptOcrService } from '@/core/ai/ports';
import { loadAppConfig, type AppConfig } from '@/core/config/env';
import { getDatabase, type AppDb } from '@/core/database/client';
import * as schema from '@/core/database/schema';
import { ExpoNotificationService } from '@/core/notifications/notificationService';
import { expoSecureKeyValueStore, LocalSecurityService } from '@/core/security/securityService';
import { LocalDataManagementService } from '@/core/storage/dataManagementService';
import { LocalImageStorageService } from '@/core/storage/imageStorageService';
import { AssistantEngine } from '@/features/assistant/domain/assistantEngine';
import { CloudAuthManager } from '@/features/auth/data/cloudAuthManager';
import { DrizzleBudgetRepository } from '@/features/budget/data/budgetRepositoryImpl';
import { HouseholdRepositoryImpl } from '@/features/households/data/householdRepositoryImpl';
import { DrizzleReportRepository } from '@/features/reports/data/reportRepositoryImpl';
import { DrizzleCategoryRepository } from '@/features/transaction/data/categoryRepositoryImpl';
import {
  DrizzleRecurringRepository,
  RecurringTransactionExecutor,
} from '@/features/transaction/data/recurringRepositoryImpl';
import { MediaBackupService } from '@/features/transaction/data/mediaBackupService';
import { DurableSyncEngine } from '@/features/transaction/data/syncEngine';
import { DrizzleTransactionRepository } from '@/features/transaction/data/transactionRepositoryImpl';

// Bộ chứa dependency injection khởi tạo toàn bộ repository, service và adapter dùng chung
export interface AppContainer {
  readonly config: AppConfig;
  readonly db: AppDb;
  readonly categoryRepo: DrizzleCategoryRepository;
  readonly transactionRepo: DrizzleTransactionRepository;
  readonly budgetRepo: DrizzleBudgetRepository;
  readonly reportRepo: DrizzleReportRepository;
  readonly recurringRepo: DrizzleRecurringRepository;
  readonly recurringExecutor: RecurringTransactionExecutor;
  readonly householdRepo: HouseholdRepositoryImpl;
  readonly assistantEngine: AssistantEngine;
  readonly securityService: LocalSecurityService;
  readonly authManager: CloudAuthManager;
  readonly mediaBackup: MediaBackupService;
  readonly syncEngine: DurableSyncEngine;
  readonly imageStorage: LocalImageStorageService;
  readonly dataManagement: LocalDataManagementService;
  readonly notificationService: ExpoNotificationService;
  readonly productClassifier: ProductClassifier;
  readonly receiptOcr: ReceiptOcrService;
  readonly priceOcr: PriceOcrService;
}

let containerPromise: Promise<AppContainer> | null = null;

// Trả về singleton AppContainer, chỉ khởi tạo một lần duy nhất trong vòng đời ứng dụng
export function getAppContainer(): Promise<AppContainer> {
  if (!containerPromise) {
    containerPromise = buildAppContainer();
  }
  return containerPromise;
}

async function buildAppContainer(): Promise<AppContainer> {
  const config = loadAppConfig();
  const db = await getDatabase();
  const notificationService = new ExpoNotificationService();
  const securityService = new LocalSecurityService();
  const authManager = new CloudAuthManager(config.apiBaseUrl);
  const categoryRepo = new DrizzleCategoryRepository(db);
  const budgetRepo = new DrizzleBudgetRepository(db, notificationService);
  const transactionRepo = new DrizzleTransactionRepository(db, () =>
    budgetRepo.checkAndTriggerAlerts(),
  );
  const reportRepo = new DrizzleReportRepository(db);
  const recurringRepo = new DrizzleRecurringRepository(db);
  const recurringExecutor = new RecurringTransactionExecutor(
    db,
    recurringRepo,
    transactionRepo,
    notificationService,
  );
  const householdRepo = new HouseholdRepositoryImpl(db, authManager);
  const assistantEngine = new AssistantEngine(
    transactionRepo,
    categoryRepo,
    reportRepo,
    budgetRepo,
  );
  const mediaBackup = new MediaBackupService(authManager, db);
  const syncEngine = new DurableSyncEngine(db, authManager, 4, 200, undefined, mediaBackup);
  const imageStorage = new LocalImageStorageService();
  const dataManagement = new LocalDataManagementService(db);

  // Khởi tạo adapter Cloud Vision AI (tự định tuyến qua backend khi đã đăng nhập hoặc BYO key cục bộ)
  const cloudVisionClient = new CloudVisionClient({
    isCloudOcrEnabled: async () => (await syncEngine.getCapabilitySettings()).cloudOcrEnabled,
    isSignedIn: () => authManager.isSignedIn(),
    authenticatedFetch: (path, init) => authManager.authenticatedFetch(path, init),
    getByoLlmConfig: async () => {
      const rows: { key: string; value: string }[] = await db
        .select()
        .from(schema.syncMetadata)
        .where(
          inArray(schema.syncMetadata.key, [
            'assistant.provider',
            'assistant.base_url',
            'assistant.model',
          ]),
        );
      const map = new Map(rows.map((r) => [r.key, r.value]));
      const provider = map.get('assistant.provider') === 'gemini' ? 'gemini' : 'openai';
      const apiKey = (await expoSecureKeyValueStore.getItem('bt.assistant.api_key')) ?? undefined;
      return {
        provider,
        baseUrl:
          map.get('assistant.base_url') ||
          (provider === 'gemini'
            ? 'https://generativelanguage.googleapis.com/v1beta'
            : 'https://api.openai.com/v1'),
        model:
          map.get('assistant.model') ||
          (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'),
        apiKey,
      };
    },
  });

  return {
    config,
    db,
    categoryRepo,
    transactionRepo,
    budgetRepo,
    reportRepo,
    recurringRepo,
    recurringExecutor,
    householdRepo,
    assistantEngine,
    securityService,
    authManager,
    mediaBackup,
    syncEngine,
    imageStorage,
    dataManagement,
    notificationService,
    productClassifier: new CloudProductClassifier(cloudVisionClient),
    receiptOcr: new CloudReceiptOcrService(cloudVisionClient),
    priceOcr: new CloudPriceOcrService(cloudVisionClient),
  };
}
