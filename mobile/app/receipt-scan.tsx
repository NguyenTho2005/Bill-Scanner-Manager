import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import type { StoredImageResult } from '@/core/storage/imageStorageService';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily } from '@/core/theme/tokens';
import { toDisplayDateTime } from '@/core/utils/date';
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal, toIntegerVnd } from '@/core/utils/money';
import type {
  ParsedLineItem,
  ReceiptExtractionResult,
} from '@/features/receipt-scan/domain/entities/receipt';
import { mergeReceiptScanAi } from '@/features/receipt-scan/domain/aiReviewMerge';
import type { Category, PaymentMethod } from '@/features/transaction/domain/entities/types';
import { ActionBottomSheet } from '@/shared/components/ActionBottomSheet';
import { AmountNumpad } from '@/shared/components/AmountNumpad';
import { CategoryPicker } from '@/shared/components/CategoryPicker';

interface EditableLineItem {
  readonly id: string;
  name: string;
  quantityText: string;
  totalText: string;
  include: boolean;
  confidence: number;
}

// Màn hình Quét hóa đơn: chụp/chọn ảnh, nhận dạng OCR (opt-in), cho phép sửa và lưu món hàng
export default function ReceiptScanScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();

  const [showSourceSheet, setShowSourceSheet] = useState(false);
  const [cloudOcrEnabled, setCloudOcrEnabled] = useState<boolean | null>(null);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);

  const [storedImage, setStoredImage] = useState<StoredImageResult | null>(null);
  const [extraction, setExtraction] = useState<ReceiptExtractionResult | null>(null);
  const [amount, setAmount] = useState(0);
  const [amountEdited, setAmountEdited] = useState(false);
  const [categoryId, setCategoryId] = useState('food_drinks');
  const [merchant, setMerchant] = useState('');
  const [merchantEdited, setMerchantEdited] = useState(false);
  const [occurredAt, setOccurredAt] = useState(new Date());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [lineItems, setLineItems] = useState<EditableLineItem[]>([]);

  // Lấy dữ liệu danh mục và kiểm tra quyền bật Cloud Vision OCR
  useFocusEffect(
    useCallback(() => {
      void (async () => {
        try {
          const c = await getAppContainer();
          setCategories(await c.categoryRepo.getAllCategories());
          const caps = await c.syncEngine.getCapabilitySettings();
          setCloudOcrEnabled(caps.cloudOcrEnabled);
          if (caps.cloudOcrEnabled && !storedImage) {
            setShowSourceSheet(true);
          }
        } catch {
          setCloudOcrEnabled(false);
        }
      })();
    }, [storedImage]),
  );

  // Xử lý nghiệp vụ: xin quyền camera/thư viện, nén ảnh, gọi OCR và hợp nhất kết quả vào form
  const pickAndOcr = useCallback(
    async (mode: 'camera' | 'gallery') => {
      setShowSourceSheet(false);
      setOcrNotice(null);
      try {
        const perm =
          mode === 'camera'
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();

        if (!perm.granted) {
          Alert.alert('Thiếu quyền truy cập', 'Vui lòng cấp quyền để chọn ảnh hóa đơn.');
          return;
        }

        // Hóa đơn nhiều chữ nên dùng quality 0.9 (trong khoảng 0..1) để giữ độ sắc nét cho OCR
        const result =
          mode === 'camera'
            ? await ImagePicker.launchCameraAsync({ quality: 0.9, mediaTypes: ['images'] })
            : await ImagePicker.launchImageLibraryAsync({ quality: 0.9, mediaTypes: ['images'] });

        if (result.canceled || !result.assets[0]) {
          return;
        }

        setProcessing(true);
        const c = await getAppContainer();
        const caps = await c.syncEngine.getCapabilitySettings();
        const savedImg = await c.imageStorage.processAndStoreImage({
          sourceUri: result.assets[0].uri,
          filePrefix: 'receipt',
          keepOriginal: caps.originalPhotoBackupEnabled,
        });
        setStoredImage(savedImg);

        if (!caps.cloudOcrEnabled) {
          setOcrNotice(
            'Cloud Vision AI đang tắt — ảnh hóa đơn đã lưu cục bộ, vui lòng nhập tổng tiền & cửa hàng thủ công.',
          );
          setExtraction({
            rawText: '',
            transactionDate: new Date(),
            dateConfidence: 0.5,
            lineItems: [],
            overallConfidence: 0.2,
            requiresReview: true,
          });
          return;
        }

        try {
          const ext = await c.receiptOcr.extractReceipt(savedImg.compressedPath);
          setExtraction(ext);
          const merged = mergeReceiptScanAi({
            currentAmount: amount,
            currentMerchant: merchant,
            currentOccurredAt: occurredAt,
            currentPaymentMethod: paymentMethod,
            amountEdited,
            merchantEdited,
            paymentMethodEdited: false,
            extraction: ext,
          });
          setAmount(merged.amount);
          setMerchant(merged.merchant);
          setOccurredAt(merged.occurredAt);
          setPaymentMethod(merged.paymentMethod);
          setLineItems(
            ext.lineItems.map((li) => ({
              id: generateId(),
              name: li.name,
              quantityText: li.quantity ? String(li.quantity) : '1',
              totalText: String(toIntegerVnd(li.total)),
              include: true,
              confidence: li.confidence,
            })),
          );
        } catch (err) {
          setOcrNotice(
            err instanceof Error
              ? err.message
              : 'Chưa trích xuất được từ Cloud Vision — vui lòng kiểm tra và nhập thủ công.',
          );
          setExtraction({
            rawText: '',
            transactionDate: new Date(),
            dateConfidence: 0.5,
            lineItems: [],
            overallConfidence: 0.2,
            requiresReview: true,
          });
        }
      } catch (err) {
        Alert.alert(
          'Không mở được ảnh',
          err instanceof Error ? err.message : 'Vui lòng thử lại hoặc dùng Nhập thủ công.',
        );
      } finally {
        setProcessing(false);
      }
    },
    [amount, amountEdited, merchant, merchantEdited, occurredAt, paymentMethod],
  );

  // Xử lý sự kiện lưu hóa đơn, kết quả trích xuất OCR và danh sách từng món hàng đã chỉnh sửa
  const handleSave = async () => {
    if (amount <= 0) {
      Alert.alert('Thiếu số tiền', 'Vui lòng nhập tổng tiền lớn hơn 0.');
      return;
    }
    setSaving(true);
    try {
      const c = await getAppContainer();
      const now = new Date();
      const txId = generateId();
      const mediaId = generateId();
      // Nếu kết quả OCR cần rà soát thì lưu trạng thái needs_review thay vì confirmed
      const requiresReview = extraction?.requiresReview ?? false;

      await c.transactionRepo.createTransaction(
        {
          id: txId,
          type: 'expense',
          amount: normalizeCanonicalDecimal(amount),
          currency: 'VND',
          categoryId,
          merchant: merchant.trim() || null,
          occurredAt,
          note: note.trim() || null,
          paymentMethod,
          source: 'receipt_scan',
          status: requiresReview ? 'needs_review' : 'confirmed',
          createdAt: now,
          updatedAt: now,
          revision: 0,
          syncState: 'pending',
          isShared: false,
        },
        storedImage
          ? {
              media: {
                id: mediaId,
                transactionId: txId,
                type: 'receipt',
                originalPath: storedImage.originalPath,
                compressedPath: storedImage.compressedPath,
                thumbnailPath: storedImage.thumbnailPath,
                hash: storedImage.hash,
                width: storedImage.width,
                height: storedImage.height,
                fileSizeBytes: storedImage.fileSizeBytes,
                capturedAt: now,
                revision: 0,
                syncState: 'pending',
              },
            }
          : undefined,
      );

      if (extraction) {
        const confirmedItems: ParsedLineItem[] = lineItems
          .filter((li) => li.include && li.name.trim())
          .map((li) => {
            const totalNum = Number.parseInt(li.totalText.replace(/\D/g, ''), 10) || 0;
            const qty = Number.parseFloat(li.quantityText) || null;
            return {
              id: li.id,
              name: li.name.trim(),
              quantity: qty,
              unitPrice:
                qty && qty > 0 ? normalizeCanonicalDecimal(Math.round(totalNum / qty)) : null,
              total: normalizeCanonicalDecimal(totalNum),
              confidence: li.confidence,
            };
          });

        await c.transactionRepo.saveReceiptScanData({
          transactionId: txId,
          extraction: {
            ...extraction,
            merchant: merchant.trim() || extraction.merchant,
            merchantUserEdited: merchantEdited,
            total: normalizeCanonicalDecimal(amount),
            paymentMethod,
          },
          lineItems: confirmedItems,
        });
      }

      if (storedImage) {
        const caps = await c.syncEngine.getCapabilitySettings();
        void c.mediaBackup.tryBackupMediaAfterSave(
          {
            id: mediaId,
            transactionId: txId,
            originalPath: storedImage.originalPath,
            compressedPath: storedImage.compressedPath,
            thumbnailPath: storedImage.thumbnailPath,
            width: storedImage.width,
            height: storedImage.height,
            capturedAt: now,
          },
          caps,
        );
      }

      router.replace('/(tabs)/feed');
    } finally {
      setSaving(false);
    }
  };

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialIcons name="close" size={24} color={colors.ink} />
        </Pressable>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>
          {storedImage ? 'Kiểm tra hóa đơn' : 'Quét hóa đơn'}
        </Text>
        {storedImage ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable onPress={() => setShowSourceSheet(true)} style={styles.iconBtn}>
              <MaterialIcons name="refresh" size={22} color={colors.ink} />
            </Pressable>
            <Pressable onPress={() => void handleSave()} disabled={saving} style={{ padding: 8 }}>
              <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
                Lưu
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {processing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.ink} />
          <Text style={{ fontSize: 16, fontFamily: FontFamily.semiBold, color: colors.ink, marginTop: 16 }}>
            Đang đọc hóa đơn...
          </Text>
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>
            Đang trích xuất cửa hàng, tổng tiền & danh sách món qua Cloud Vision
          </Text>
        </View>
      ) : !storedImage ? (
        <View style={styles.centerBox}>
          <Pressable
            onPress={() => setShowSourceSheet(true)}
            style={[styles.pickBtn, { backgroundColor: colors.ink, width: '100%', justifyContent: 'center' }]}
          >
            <MaterialIcons name="document-scanner" size={20} color={colors.background} />
            <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
              Chụp hóa đơn
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void pickAndOcr('gallery')}
            style={[styles.altBtn, { borderColor: colors.line, marginTop: 10 }]}
          >
            <MaterialIcons name="photo-library" size={18} color={colors.ink} />
            <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
              Tải ảnh hóa đơn từ thư viện
            </Text>
          </Pressable>

          {cloudOcrEnabled === false ? (
            <View
              style={[
                styles.optInCard,
                { backgroundColor: colors.card, borderColor: colors.line, marginTop: 16 },
              ]}
            >
              <MaterialIcons name="document-scanner" size={28} color={colors.brandAccent} />
              <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink, textAlign: 'center' }}>
                Cloud Vision OCR đang tắt
              </Text>
              <Text style={{ fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 }}>
                Ảnh hóa đơn vẫn được lưu cục bộ; bạn tự nhập tổng tiền và cửa hàng. Bật Cloud AI nếu
                muốn app tự trích xuất merchant, ngày và danh sách món.
              </Text>
              <Pressable
                onPress={() => router.replace('/qr-scan')}
                style={[styles.altBtn, { borderColor: colors.line }]}
              >
                <MaterialIcons name="qr-code-scanner" size={18} color={colors.ink} />
                <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                  Quét VietQR (Offline)
                </Text>
              </Pressable>
              <Pressable
                onPress={() => router.replace('/multi-expense')}
                style={[styles.altBtn, { borderColor: colors.line }]}
              >
                <MaterialIcons name="bolt" size={18} color={colors.ink} />
                <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                  Nhập nhanh đa giao dịch
                </Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/(tabs)/settings')}
                style={[styles.altBtn, { borderColor: colors.line }]}
              >
                <MaterialIcons name="settings" size={18} color={colors.brandAccent} />
                <Text style={{ color: colors.brandAccent, fontFamily: FontFamily.semiBold }}>
                  Mở Cài đặt bật Cloud AI
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 36 }}>
          {ocrNotice || extraction?.requiresReview ? (
            <View style={[styles.reviewBanner, { backgroundColor: colors.errorContainer }]}>
              <MaterialIcons name="warning-amber" size={20} color={colors.error} />
              <Text style={{ flex: 1, fontSize: 12, fontFamily: FontFamily.semiBold, color: colors.onErrorContainer }}>
                {ocrNotice ??
                  'Độ tin cậy OCR thấp. Vui lòng kiểm tra lại số tiền và tên cửa hàng trước khi lưu.'}
              </Text>
            </View>
          ) : null}

          <View style={styles.previewRow}>
            <Image source={{ uri: storedImage.thumbnailPath }} style={styles.thumb} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
                {merchant || 'Cửa hàng chưa rõ'}
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
                Thời gian: {toDisplayDateTime(occurredAt)}
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted, fontStyle: 'italic', marginTop: 2 }}>
                Mọi thông tin đều có thể chỉnh sửa
              </Text>
            </View>
          </View>

          <AmountNumpad
            amount={amount}
            onAmountChanged={(v) => {
              setAmount(v);
              setAmountEdited(true);
            }}
          />
          <View style={[styles.divider, { backgroundColor: colors.line }]} />

          <CategoryPicker
            categories={categories}
            selectedCategoryId={categoryId}
            onCategorySelected={(c) => setCategoryId(c.id)}
          />

          <View style={{ paddingHorizontal: 16, gap: 12, marginTop: 16 }}>
            <TextInput
              value={merchant}
              onChangeText={(v) => {
                setMerchant(v);
                setMerchantEdited(true);
              }}
              placeholder="Tên cửa hàng"
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.ink, borderColor: colors.line }]}
            />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Ghi chú"
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.ink, borderColor: colors.line }]}
            />

            <View style={{ marginTop: 8 }}>
              <View style={styles.lineHeader}>
                <Text style={{ fontSize: 14, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                  Món hàng trong hóa đơn ({lineItems.length})
                </Text>
                <Pressable
                  onPress={() =>
                    setLineItems((prev) => [
                      ...prev,
                      {
                        id: generateId(),
                        name: '',
                        quantityText: '1',
                        totalText: '0',
                        include: true,
                        confidence: 1,
                      },
                    ])
                  }
                >
                  <Text style={{ fontSize: 13, fontFamily: FontFamily.semiBold, color: colors.brandAccent }}>
                    + Thêm dòng
                  </Text>
                </Pressable>
              </View>

              {lineItems.map((li) => (
                <View key={li.id} style={styles.lineItemRow}>
                  <TextInput
                    value={li.name}
                    onChangeText={(v) =>
                      setLineItems((prev) =>
                        prev.map((x) => (x.id === li.id ? { ...x, name: v } : x)),
                      )
                    }
                    placeholder="Tên món"
                    placeholderTextColor={colors.muted}
                    style={[styles.lineField, { flex: 5, color: colors.ink, borderColor: colors.line }]}
                  />
                  <TextInput
                    value={li.quantityText}
                    keyboardType="numeric"
                    onChangeText={(v) =>
                      setLineItems((prev) =>
                        prev.map((x) => (x.id === li.id ? { ...x, quantityText: v } : x)),
                      )
                    }
                    placeholder="SL"
                    placeholderTextColor={colors.muted}
                    style={[styles.lineField, { flex: 1.5, color: colors.ink, borderColor: colors.line }]}
                  />
                  <TextInput
                    value={li.totalText}
                    keyboardType="numeric"
                    onChangeText={(v) =>
                      setLineItems((prev) =>
                        prev.map((x) => (x.id === li.id ? { ...x, totalText: v } : x)),
                      )
                    }
                    placeholder="Tiền"
                    placeholderTextColor={colors.muted}
                    style={[styles.lineField, { flex: 3, color: colors.ink, borderColor: colors.line }]}
                  />
                  <Pressable
                    onPress={() => setLineItems((prev) => prev.filter((x) => x.id !== li.id))}
                  >
                    <MaterialIcons name="delete-outline" size={20} color={colors.error} />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      )}

      <ActionBottomSheet
        visible={showSourceSheet}
        title="Chọn nguồn ảnh hóa đơn"
        onClose={() => {
          setShowSourceSheet(false);
        }}
        options={[
          {
            id: 'cam',
            title: 'Chụp ảnh hóa đơn',
            subtitle: 'Dùng Camera thiết bị để chụp',
            icon: 'camera-alt',
            iconColor: colors.deepOrange,
            onPress: () => void pickAndOcr('camera'),
          },
          {
            id: 'gal',
            title: 'Tải từ thư viện',
            subtitle: 'Chọn ảnh JPG, PNG hoặc HEIC có sẵn',
            icon: 'photo-library',
            iconColor: colors.indigo,
            onPress: () => void pickAndOcr('gallery'),
          },
        ]}
      />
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
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: AppRadius.control,
  },
  optInCard: {
    width: '100%',
    borderWidth: 1,
    borderRadius: AppRadius.card,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  altBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: AppRadius.control,
    borderWidth: 1,
  },
  reviewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
  },
  previewRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
  thumb: { width: 80, height: 80, borderRadius: AppRadius.md },
  divider: { height: 1, marginVertical: 16 },
  input: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  lineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  lineItemRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  lineField: {
    borderWidth: 1,
    borderRadius: AppRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 8,
    fontSize: 13,
  },
});
