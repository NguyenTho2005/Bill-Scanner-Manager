import React, { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppLockStore } from '@/core/security/appLockStore';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, withHexAlpha } from '@/core/theme/tokens';
import type { ThemeMode } from '@/core/theme/themeStore';
import {
  AssistantPopup,
  AssistantSettingsModal,
  loadAssistantSettings,
} from '@/features/assistant/presentation/AssistantOverlay';
import type { AssistantSettings } from '@/features/assistant/domain/entities/assistant';
import type { SyncCapabilitySettings } from '@/features/transaction/data/syncEngine';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const THEME_OPTIONS: readonly {
  key: ThemeMode;
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
}[] = [
  { key: 'system', label: 'Hệ thống', icon: 'brightness-auto' },
  { key: 'light', label: 'Sáng', icon: 'light-mode' },
  { key: 'dark', label: 'Tối', icon: 'dark-mode' },
];

// Màn hình cài đặt: giao diện, trợ lý AI, khóa PIN/sinh trắc, xuất/nhập dữ liệu và đồng bộ đám mây
export default function SettingsScreen() {
  // Khởi tạo state
  const { colors, mode, setMode } = useAppTheme();
  const router = useRouter();
  const setLockEnabledStore = useAppLockStore((s) => s.setLockEnabled);

  const [lockEnabled, setLockEnabled] = useState(false);
  const [caps, setCaps] = useState<SyncCapabilitySettings>({
    syncEnabled: false,
    mediaBackupEnabled: false,
    originalPhotoBackupEnabled: false,
    cloudOcrEnabled: false,
  });
  const [signedIn, setSignedIn] = useState(false);
  const [storageStats, setStorageStats] = useState({ imagesCount: 0, imagesSizeBytes: 0 });
  const [showAssistant, setShowAssistant] = useState(false);
  const [showAssistantSettings, setShowAssistantSettings] = useState(false);
  const [assistantSettings, setAssistantSettings] = useState<AssistantSettings>({
    cloudEnabled: false,
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  });
  const [showImportModal, setShowImportModal] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

  // Lấy dữ liệu trạng thái khóa, tùy chọn đồng bộ, phiên đăng nhập và dung lượng ảnh
  const loadState = useCallback(async () => {
    const c = await getAppContainer();
    setLockEnabled(await c.securityService.isLockEnabled());
    setCaps(await c.syncEngine.getCapabilitySettings());
    setSignedIn(await c.authManager.isSignedIn());
    setStorageStats(await c.imageStorage.getStorageStats());
    setAssistantSettings(await loadAssistantSettings());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadState();
    }, [loadState]),
  );

  // Xử lý sự kiện bật/tắt khóa ứng dụng và cấu hình đồng bộ, Cloud AI
  const handleToggleLock = async (val: boolean) => {
    const c = await getAppContainer();
    if (val && !(await c.securityService.isPinSet())) {
      router.push('/setup-pin');
      return;
    }
    await c.securityService.setLockEnabled(val);
    setLockEnabled(val);
    setLockEnabledStore(val);
  };

  const handleUpdateCap = async (patch: Partial<SyncCapabilitySettings>) => {
    const c = await getAppContainer();
    await c.syncEngine.setCapabilitySettings(patch);
    setCaps((prev) => ({ ...prev, ...patch }));
  };

  const handleToggleCloudOcr = (val: boolean) => {
    if (!val) {
      void handleUpdateCap({ cloudOcrEnabled: false });
      return;
    }
    Alert.alert(
      'Bật nhận diện ảnh bằng Cloud AI?',
      'Ảnh nén chỉ được gửi để trích xuất hóa đơn hoặc phân loại sản phẩm khi bạn chủ động chụp/chọn ảnh. Văn bản OCR gốc không bao giờ lưu trên máy chủ.',
      [
        { text: 'Để sau', style: 'cancel' },
        { text: 'Bật Cloud AI', onPress: () => void handleUpdateCap({ cloudOcrEnabled: true }) },
      ],
    );
  };

  // Xử lý nghiệp vụ đăng nhập phiên phát triển và đồng bộ dữ liệu thủ công
  const handleDevSignIn = async () => {
    const c = await getAppContainer();
    if (!c.config.apiBaseUrl || !c.config.isDevAuthAllowed) {
      Alert.alert(
        'Chưa cấu hình máy chủ',
        'Đặt EXPO_PUBLIC_API_BASE_URL để kết nối backend cloud.',
      );
      return;
    }
    try {
      const devRes = await fetch(`${c.config.apiBaseUrl}/v1/auth/dev-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sub: 'dev_user_alice',
          email: 'alice@billtracker.local',
        }),
      });
      if (!devRes.ok) throw new Error(`HTTP ${devRes.status}`);
      const { id_token } = (await devRes.json()) as { id_token: string };
      await c.authManager.exchangeOidcToken({
        provider: 'dev_mock',
        idToken: id_token,
        deviceName: `BillTracker ${Platform.OS}`,
        devicePlatform: Platform.OS === 'ios' ? 'ios' : 'android',
      });
      setSignedIn(true);
      Alert.alert('Thành công', 'Đã đăng nhập phiên phát triển đám mây.');
    } catch (err) {
      Alert.alert('Lỗi đăng nhập', err instanceof Error ? err.message : 'Không thể kết nối');
    }
  };

  const handleManualSync = async () => {
    const c = await getAppContainer();
    try {
      setSyncStatus('Đang đồng bộ...');
      const res = await c.syncEngine.runSyncCycle();
      const mediaPart = res.mediaUploadedCount ? ` · Ảnh ${res.mediaUploadedCount}` : '';
      setSyncStatus(`Đã nhận ${res.pulledCount} · Đã đẩy ${res.pushedCount}${mediaPart}`);
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : 'Lỗi đồng bộ');
    }
  };

  // Xử lý nghiệp vụ xuất CSV/JSON, khôi phục bản sao lưu và xóa toàn bộ dữ liệu cục bộ
  const handleExport = async (kind: 'csv' | 'json') => {
    try {
      const c = await getAppContainer();
      const content =
        kind === 'csv'
          ? await c.dataManagement.exportAsCsv()
          : await c.dataManagement.exportAsJson();
      const filename = `billtracker_export_${Date.now()}.${kind}`;
      const baseDir = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
      if (baseDir) {
        const targetUri = `${baseDir}${filename}`;
        await FileSystem.writeAsStringAsync(targetUri, content);
      }
      // Giới hạn nội dung chia sẻ tối đa 4000 ký tự trên hộp thoại Share hệ thống
      await Share.share({ title: filename, message: content.slice(0, 4000) });
    } catch (err) {
      Alert.alert('Lỗi xuất dữ liệu', err instanceof Error ? err.message : 'Không thể xuất tệp');
    }
  };

  const handleImportJson = async () => {
    try {
      const c = await getAppContainer();
      const res = await c.dataManagement.importFromJson(importJsonText);
      setShowImportModal(false);
      setImportJsonText('');
      Alert.alert(
        'Khôi phục thành công',
        `Đã nhập ${res.transactionsImported} giao dịch, ${res.budgetsImported} ngân sách.`,
      );
    } catch (err) {
      Alert.alert('Lỗi khôi phục', err instanceof Error ? err.message : 'JSON không hợp lệ');
    }
  };

  const handleDeleteAll = () => {
    Alert.alert(
      'Xóa toàn bộ dữ liệu?',
      'Hành động này sẽ xóa sạch giao dịch, ảnh, ngân sách và quy tắc định kỳ khỏi thiết bị.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa toàn bộ dữ liệu',
          style: 'destructive',
          onPress: async () => {
            const c = await getAppContainer();
            await c.dataManagement.deleteAllLocalData();
            await c.imageStorage.deleteAllImages();
            await loadState();
          },
        },
      ],
    );
  };

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>Cài đặt & Dữ liệu</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 96, paddingTop: 12 }}>
        <Text style={[styles.sectionHeader, { color: colors.muted }]}>Giao diện</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <View style={styles.row}>
            <MaterialIcons name="palette" size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Chế độ hiển thị
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Theo hệ thống, luôn sáng hoặc luôn tối
              </Text>
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <View style={[styles.segment, { backgroundColor: colors.surfaceAlt }]}>
            {THEME_OPTIONS.map((opt) => {
              const active = mode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setMode(opt.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.segmentItem, active && { backgroundColor: colors.ink }]}
                >
                  <MaterialIcons
                    name={opt.icon}
                    size={18}
                    color={active ? colors.background : colors.muted}
                  />
                  <Text
                    style={{
                      fontSize: 13,
                      fontFamily: FontFamily.semiBold,
                      color: active ? colors.background : colors.ink,
                    }}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={[styles.sectionHeader, { color: colors.muted }]}>Trợ lý chi tiêu</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Pressable onPress={() => setShowAssistantSettings(true)} style={styles.row}>
            <MaterialIcons name="auto-awesome" size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Cấu hình trợ lý
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Mặc định offline · Cloud AI là tuỳ chọn (BYO key)
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.muted} />
          </Pressable>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <Pressable onPress={() => setShowAssistant(true)} style={styles.row}>
            <MaterialIcons name="chat-bubble-outline" size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Mở trợ lý chi tiêu
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Hỏi về chi tiêu hoặc ghi nhanh &ldquo;cà phê 45k&rdquo;
              </Text>
            </View>
            <MaterialIcons name="open-in-new" size={18} color={colors.muted} />
          </Pressable>
        </View>

        <Text style={[styles.sectionHeader, { color: colors.muted }]}>Bảo mật & Quyền riêng tư</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <View style={styles.row}>
            <MaterialIcons name="fingerprint" size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Khóa sinh trắc học / PIN
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Yêu cầu xác thực khi mở lại app
              </Text>
            </View>
            <Switch value={lockEnabled} onValueChange={(v) => void handleToggleLock(v)} />
          </View>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <Pressable onPress={() => router.push('/setup-pin')} style={styles.row}>
            <MaterialIcons name="lock-reset" size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Thiết lập lại mã PIN
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>Đổi mã PIN 4 chữ số bảo mật</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.muted} />
          </Pressable>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <View style={styles.row}>
            <MaterialIcons name="photo-library" size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Sao lưu ảnh gốc (tùy chọn)
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Mặc định chỉ lưu ảnh nén 2048px + thumbnail
              </Text>
            </View>
            <Switch
              value={caps.originalPhotoBackupEnabled}
              onValueChange={(v) => void handleUpdateCap({ originalPhotoBackupEnabled: v })}
            />
          </View>
        </View>

        <Text style={[styles.sectionHeader, { color: colors.muted }]}>Dung lượng & Sao lưu</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <View style={styles.row}>
            <MaterialIcons name="storage" size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Bộ nhớ ảnh đã dùng
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                {storageStats.imagesCount} tệp · {formatBytes(storageStats.imagesSizeBytes)}
              </Text>
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <Pressable onPress={() => void handleExport('csv')} style={styles.row}>
            <MaterialIcons name="table-chart" size={22} color={colors.ink} />
            <Text style={{ flex: 1, fontSize: 15, color: colors.ink }}>Xuất dữ liệu Excel / CSV</Text>
          </Pressable>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <Pressable onPress={() => void handleExport('json')} style={styles.row}>
            <MaterialIcons name="backup" size={22} color={colors.ink} />
            <Text style={{ flex: 1, fontSize: 15, color: colors.ink }}>Sao lưu toàn bộ (JSON)</Text>
          </Pressable>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <Pressable onPress={() => setShowImportModal(true)} style={styles.row}>
            <MaterialIcons name="settings-backup-restore" size={22} color={colors.ink} />
            <Text style={{ flex: 1, fontSize: 15, color: colors.ink }}>Khôi phục từ sao lưu JSON</Text>
          </Pressable>
        </View>

        <Text style={[styles.sectionHeader, { color: colors.muted }]}>
          Đồng bộ hóa đám mây (Tùy chọn)
        </Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <View style={styles.row}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: withHexAlpha(colors.success, 0.12),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <MaterialIcons name="offline-pin" size={20} color={colors.success} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
                Chế độ Local-first an toàn
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Dữ liệu nằm trên máy. Chỉ đồng bộ khi bạn bật.
              </Text>
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <View style={styles.row}>
            <MaterialIcons name="cloud-sync" size={22} color={colors.ink} />
            <Text style={{ flex: 1, fontSize: 15, color: colors.ink }}>Bật đồng bộ đám mây</Text>
            <Switch
              value={caps.syncEnabled}
              onValueChange={(v) => void handleUpdateCap({ syncEnabled: v })}
            />
          </View>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <View style={styles.row}>
            <MaterialIcons name="cloud-upload" size={22} color={colors.ink} />
            <Text style={{ flex: 1, fontSize: 15, color: colors.ink }}>Sao lưu ảnh nén lên cloud</Text>
            <Switch
              value={caps.mediaBackupEnabled}
              onValueChange={(v) => void handleUpdateCap({ mediaBackupEnabled: v })}
            />
          </View>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <View style={styles.row}>
            <MaterialIcons name="document-scanner" size={22} color={colors.ink} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, color: colors.ink }}>Nhận diện ảnh bằng Cloud AI</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Tùy chọn · Dùng Backend hoặc BYO key cho Chụp sản phẩm & Quét hóa đơn
              </Text>
            </View>
            <Switch value={caps.cloudOcrEnabled} onValueChange={handleToggleCloudOcr} />
          </View>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          {!signedIn ? (
            <Pressable onPress={() => void handleDevSignIn()} style={styles.row}>
              <MaterialIcons name="login" size={22} color={colors.brandAccent} />
              <Text style={{ flex: 1, fontSize: 15, color: colors.brandAccent, fontFamily: FontFamily.semiBold }}>
                Kết nối tài khoản đám mây (Dev/OIDC)
              </Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => void handleManualSync()} style={styles.row}>
              <MaterialIcons name="sync" size={22} color={colors.brandAccent} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, color: colors.brandAccent, fontFamily: FontFamily.semiBold }}>
                  Đồng bộ ngay
                </Text>
                {syncStatus ? (
                  <Text style={{ fontSize: 12, color: colors.muted }}>{syncStatus}</Text>
                ) : null}
              </View>
            </Pressable>
          )}
        </View>

        <Text style={[styles.sectionHeader, { color: colors.muted }]}>Vùng nguy hiểm</Text>
        <Pressable
          onPress={handleDeleteAll}
          style={[
            styles.dangerCard,
            {
              backgroundColor: withHexAlpha(colors.errorContainer, 0.25),
              borderColor: withHexAlpha(colors.error, 0.35),
            },
          ]}
        >
          <MaterialIcons name="delete-forever" size={22} color={colors.error} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontFamily: FontFamily.bold, color: colors.error }}>
              Xóa toàn bộ dữ liệu
            </Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              Xóa sạch giao dịch, hình ảnh và ngân sách khỏi máy
            </Text>
          </View>
        </Pressable>

        <View style={{ alignItems: 'center', marginTop: 24 }}>
          <Text style={{ fontSize: 16, fontFamily: FontFamily.extraBold, color: colors.ink }}>
            BillTracker
          </Text>
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
            Phiên bản 1.0.0 · Local-first & Smart Receipt Scanner
          </Text>
        </View>
      </ScrollView>

      <AssistantPopup visible={showAssistant} onClose={() => setShowAssistant(false)} />
      <AssistantSettingsModal
        visible={showAssistantSettings}
        initialSettings={assistantSettings}
        onClose={() => setShowAssistantSettings(false)}
        onSaved={(next) => {
          setAssistantSettings(next);
          setShowAssistantSettings(false);
        }}
      />

      <Modal visible={showImportModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.background }]}>
            <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
              Dán nội dung sao lưu JSON
            </Text>
            <TextInput
              value={importJsonText}
              onChangeText={setImportJsonText}
              multiline
              placeholder='{"app":"BillTracker", ...}'
              placeholderTextColor={colors.muted}
              style={[styles.importInput, { color: colors.ink, borderColor: colors.line }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={() => setShowImportModal(false)}
                style={[styles.modalBtn, { borderColor: colors.line, borderWidth: 1 }]}
              >
                <Text style={{ color: colors.ink }}>Hủy</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleImportJson()}
                style={[styles.modalBtn, { backgroundColor: colors.ink }]}
              >
                <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
                  Khôi phục
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  appBar: {
    justifyContent: 'center',
    paddingHorizontal: 20,
    height: 56,
    borderBottomWidth: 1,
  },
  appBarTitle: { fontSize: 20, fontFamily: FontFamily.bold },
  sectionHeader: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 6,
  },
  card: {
    marginHorizontal: 16,
    borderRadius: AppRadius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  divider: { height: 1, marginLeft: 50 },
  segment: {
    flexDirection: 'row',
    gap: 6,
    margin: 12,
    padding: 4,
    borderRadius: AppRadius.control,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: AppRadius.sm,
  },
  dangerCard: {
    marginHorizontal: 16,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderRadius: AppRadius.dialog, padding: 20, gap: 12 },
  importInput: {
    borderWidth: 1,
    borderRadius: AppRadius.control,
    minHeight: 140,
    padding: 12,
    textAlignVertical: 'top',
  },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: AppRadius.control, alignItems: 'center' },
});
