import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { AppFailure } from '@/core/errors/AppFailure';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, withHexAlpha } from '@/core/theme/tokens';
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal, toIntegerVnd } from '@/core/utils/money';
import type { Category } from '@/features/transaction/domain/entities/types';
import {
  parseVietQrPayload,
  type ParsedVietQr,
} from '@/features/transaction/domain/vietQrParser';
import { AmountNumpad } from '@/shared/components/AmountNumpad';
import { CategoryPicker } from '@/shared/components/CategoryPicker';

// Màn hình Quét VietQR / QR hóa đơn chạy hoàn toàn offline bằng camera thiết bị
export default function QrScanScreen() {
  // Khởi tạo state và quyền truy cập camera
  const { colors } = useAppTheme();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();

  const [categories, setCategories] = useState<Category[]>([]);
  const [torchOn, setTorchOn] = useState(false);
  const [parsedQr, setParsedQr] = useState<ParsedVietQr | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [amount, setAmount] = useState(0);
  const [categoryId, setCategoryId] = useState('other');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');

  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const scanLockRef = useRef(false);

  // Lấy dữ liệu danh mục chi tiêu
  useEffect(() => {
    void (async () => {
      try {
        const { categoryRepo } = await getAppContainer();
        setCategories(await categoryRepo.getAllCategories());
      } catch {
        // Categories fallback gracefully
      }
    })();
  }, []);

  // Xử lý nghiệp vụ: giải mã payload VietQR/EMVCo/JSON và điền sẵn số tiền, cửa hàng, danh mục
  const applyScannedData = (raw: string) => {
    try {
      const result = parseVietQrPayload(raw);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setScanError(null);
      setParsedQr(result);
      setAmount(result.amount ? toIntegerVnd(result.amount) : 0);
      setCategoryId(result.suggestedCategoryId);
      setMerchant(result.merchantName);
      setNote(result.note ?? '');
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      const message =
        err instanceof AppFailure
          ? err.message
          : 'Không đọc được dữ liệu thanh toán từ mã QR này.';
      setScanError(message);
      // Thời gian chờ 1500ms trước khi mở khóa quét lại để tránh đọc liên tục cùng một mã QR lỗi
      setTimeout(() => {
        scanLockRef.current = false;
      }, 1500);
    }
  };

  const handleBarcodeScanned = (event: BarcodeScanningResult) => {
    if (scanLockRef.current || parsedQr) return;
    const raw = event?.data;
    if (!raw) return;
    scanLockRef.current = true;
    applyScannedData(raw);
  };

  const handleRescan = () => {
    scanLockRef.current = false;
    setParsedQr(null);
    setScanError(null);
    setAmount(0);
    setMerchant('');
    setNote('');
  };

  // Xử lý sự kiện lưu giao dịch sau khi người dùng xác nhận thông tin từ mã QR
  const handleSave = async () => {
    if (amount <= 0) {
      Alert.alert('Thiếu số tiền', 'Mã QR này chưa có số tiền. Vui lòng nhập số tiền > 0.');
      return;
    }
    setSaving(true);
    try {
      const c = await getAppContainer();
      const now = new Date();
      await c.transactionRepo.createTransaction({
        id: generateId(),
        type: 'expense',
        amount: normalizeCanonicalDecimal(amount),
        currency: parsedQr?.currency || 'VND',
        categoryId,
        merchant: merchant.trim() || null,
        occurredAt: now,
        note: note.trim() || null,
        paymentMethod: 'transfer',
        source: 'manual',
        status: 'confirmed',
        createdAt: now,
        updatedAt: now,
        revision: 0,
        syncState: 'pending',
        isShared: false,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace('/(tabs)/feed');
    } catch (err) {
      Alert.alert('Lỗi lưu giao dịch', err instanceof Error ? err.message : 'Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  // Hiển thị giao diện: chia 2 trạng thái màn hình xác nhận sau quét và màn hình camera quét QR
  if (parsedQr) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
          <Pressable onPress={handleRescan} style={styles.iconBtn}>
            <MaterialIcons name="qr-code-scanner" size={22} color={colors.ink} />
          </Pressable>
          <Text style={[styles.appBarTitle, { color: colors.ink }]}>Xác nhận VietQR</Text>
          <Pressable onPress={() => void handleSave()} disabled={saving} style={{ padding: 8 }}>
            {saving ? (
              <ActivityIndicator size="small" color={colors.ink} />
            ) : (
              <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
                Lưu
              </Text>
            )}
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 36 }}>
          <View
            style={[
              styles.qrInfoBanner,
              {
                backgroundColor: withHexAlpha(colors.success, 0.12),
                borderColor: withHexAlpha(colors.success, 0.35),
              },
            ]}
          >
            <MaterialIcons name="verified" size={20} color={colors.success} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
                {parsedQr.bankName ?? 'QR Thanh toán'}
                {parsedQr.accountNumber ? ` · ${parsedQr.accountNumber}` : ''}
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
                {parsedQr.isStatic
                  ? 'QR tĩnh chưa kèm số tiền — nhập nhanh số tiền bên dưới'
                  : 'Đã tự động điền số tiền, cửa hàng & nội dung từ mã VietQR'}
              </Text>
            </View>
          </View>

          <AmountNumpad amount={amount} onAmountChanged={setAmount} />

          <View style={[styles.divider, { backgroundColor: colors.line }]} />

          <Text style={[styles.sectionLabel, { color: colors.muted }]}>Danh mục gợi ý</Text>
          <CategoryPicker
            categories={categories}
            selectedCategoryId={categoryId}
            onCategorySelected={(c) => setCategoryId(c.id)}
          />

          <View style={{ paddingHorizontal: 16, gap: 12, marginTop: 16 }}>
            <TextInput
              value={merchant}
              onChangeText={setMerchant}
              placeholder="Cửa hàng / Người nhận"
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.ink, borderColor: colors.line }]}
            />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Nội dung chuyển khoản / Ghi chú"
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.ink, borderColor: colors.line }]}
            />
            <Pressable
              onPress={handleRescan}
              style={[styles.rescanBtn, { borderColor: colors.line }]}
            >
              <MaterialIcons name="refresh" size={18} color={colors.ink} />
              <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                Quét mã khác
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: '#000000' }]}>
      <View style={styles.camHeader}>
        <Pressable onPress={() => router.back()} style={styles.camIconBtn}>
          <MaterialIcons name="close" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.camTitle}>Quét mã VietQR</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable onPress={() => setShowPasteModal(true)} style={styles.camIconBtn}>
            <MaterialIcons name="content-paste" size={20} color="#FFFFFF" />
          </Pressable>
          {/* Nút bật/tắt đèn flash chỉ hiển thị trên thiết bị di động (ẩn trên nền tảng Web) */}
          {Platform.OS !== 'web' ? (
            <Pressable onPress={() => setTorchOn((t) => !t)} style={styles.camIconBtn}>
              <MaterialIcons
                name={torchOn ? 'flash-on' : 'flash-off'}
                size={22}
                color="#FFFFFF"
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {!permission ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : !permission.granted ? (
        <View style={styles.centerBox}>
          <MaterialIcons name="qr-code-2" size={64} color="#FFFFFF" />
          <Text style={styles.permTitle}>Cần quyền Camera để quét VietQR</Text>
          <Text style={styles.permSub}>
            Hoạt động 100% offline, không tải video hay ảnh lên mạng.
          </Text>
          <Pressable
            onPress={() => void requestPermission()}
            style={[styles.permBtn, { backgroundColor: '#FFFFFF' }]}
          >
            <Text style={{ color: '#111113', fontFamily: FontFamily.bold }}>
              Cấp quyền Camera
            </Text>
          </Pressable>
          <Pressable onPress={() => setShowPasteModal(true)} style={styles.pasteLink}>
            <Text style={{ color: '#CCCCCC', fontSize: 13 }}>Hoặc dán chuỗi VietQR thủ công</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torchOn}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
          <View style={styles.overlayMask}>
            <View style={styles.scanFrame}>
              <View style={[styles.corner, styles.tl]} />
              <View style={[styles.corner, styles.tr]} />
              <View style={[styles.corner, styles.bl]} />
              <View style={[styles.corner, styles.br]} />
            </View>
            <View style={styles.hintPill}>
              <Text style={styles.hintText}>
                Đưa mã VietQR / QR chuyển khoản vào khung (100% Offline)
              </Text>
            </View>
            {scanError ? (
              <View style={styles.errorPill}>
                <MaterialIcons name="error-outline" size={16} color="#FFFFFF" />
                <Text style={styles.errorText}>{scanError}</Text>
              </View>
            ) : null}
          </View>
        </View>
      )}

      <Modal visible={showPasteModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.background }]}>
            <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
              Dán chuỗi VietQR / EMVCo
            </Text>
            <TextInput
              value={pasteText}
              onChangeText={setPasteText}
              multiline
              placeholder="000201010212..."
              placeholderTextColor={colors.muted}
              style={[styles.pasteInput, { color: colors.ink, borderColor: colors.line }]}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={() => setShowPasteModal(false)}
                style={[styles.modalBtn, { borderColor: colors.line, borderWidth: 1 }]}
              >
                <Text style={{ color: colors.ink }}>Hủy</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setShowPasteModal(false);
                  if (pasteText.trim()) {
                    applyScannedData(pasteText.trim());
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: colors.ink }]}
              >
                <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
                  Giải mã QR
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    height: 56,
    borderBottomWidth: 1,
  },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  appBarTitle: { fontSize: 18, fontFamily: FontFamily.bold },
  qrInfoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    margin: 16,
    padding: 12,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  divider: { height: 1, marginVertical: 14 },
  sectionLabel: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  rescanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: AppRadius.control,
    borderWidth: 1,
  },
  camHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    height: 56,
    backgroundColor: 'rgba(0,0,0,0.75)',
    zIndex: 10,
  },
  camIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camTitle: { fontSize: 17, fontFamily: FontFamily.bold, color: '#FFFFFF' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  permTitle: { fontSize: 17, fontFamily: FontFamily.bold, color: '#FFFFFF', textAlign: 'center' },
  permSub: { fontSize: 13, color: '#CCCCCC', textAlign: 'center', maxWidth: 280 },
  permBtn: { paddingHorizontal: 22, paddingVertical: 12, borderRadius: AppRadius.control, marginTop: 8 },
  pasteLink: { marginTop: 8, padding: 8 },
  overlayMask: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scanFrame: { width: 250, height: 250, position: 'relative' },
  corner: { position: 'absolute', width: 32, height: 32, borderColor: '#00E676' },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 12 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 12 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 12 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 12 },
  hintPill: {
    marginTop: 28,
    backgroundColor: 'rgba(0,0,0,0.72)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: AppRadius.full,
  },
  hintText: { color: '#FFFFFF', fontSize: 13, fontFamily: FontFamily.medium, textAlign: 'center' },
  errorPill: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(211,47,47,0.9)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: AppRadius.md,
  },
  errorText: { color: '#FFFFFF', fontSize: 12, fontFamily: FontFamily.semiBold },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderRadius: AppRadius.dialog, padding: 20, gap: 12 },
  pasteInput: {
    borderWidth: 1,
    borderRadius: AppRadius.control,
    minHeight: 100,
    padding: 12,
    textAlignVertical: 'top',
  },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: AppRadius.control, alignItems: 'center' },
});
