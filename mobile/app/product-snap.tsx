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
import { AppRadius, FontFamily, withHexAlpha } from '@/core/theme/tokens';
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal } from '@/core/utils/money';
import type { Category } from '@/features/transaction/domain/entities/types';
import { mergeProductSnapAi } from '@/features/receipt-scan/domain/aiReviewMerge';
import { ActionBottomSheet } from '@/shared/components/ActionBottomSheet';
import { AmountNumpad } from '@/shared/components/AmountNumpad';
import { CategoryPicker } from '@/shared/components/CategoryPicker';

// Màn hình Chụp sản phẩm: chụp/chọn ảnh món đồ, phân loại bằng Cloud AI (opt-in) và lưu giao dịch
export default function ProductSnapScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();

  const [showSourceSheet, setShowSourceSheet] = useState(false);
  const [cloudOcrEnabled, setCloudOcrEnabled] = useState<boolean | null>(null);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);

  const [storedImage, setStoredImage] = useState<StoredImageResult | null>(null);
  const [amount, setAmount] = useState(0);
  const [amountEdited, setAmountEdited] = useState(false);
  const [amountAutoFilled, setAmountAutoFilled] = useState(false);
  const [categoryId, setCategoryId] = useState('other');
  const [categoryEdited, setCategoryEdited] = useState(false);
  const [topLabel, setTopLabel] = useState<string | null>(null);
  const [confidencePct, setConfidencePct] = useState<number | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [labelsJson, setLabelsJson] = useState('[]');
  const [extractedAmountsJson, setExtractedAmountsJson] = useState('[]');
  const [modelVersion, setModelVersion] = useState('cloud-vision-v1');
  const [latencyMs, setLatencyMs] = useState(0);

  // Lấy dữ liệu danh mục và kiểm tra trạng thái bật Cloud Vision AI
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

  // Xử lý nghiệp vụ: kiểm tra quyền camera/thư viện, nén ảnh cục bộ và gọi Cloud Vision AI
  const pickAndAnalyze = useCallback(
    async (mode: 'camera' | 'gallery') => {
      setShowSourceSheet(false);
      try {
        const perm =
          mode === 'camera'
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();

        if (!perm.granted) {
          Alert.alert('Thiếu quyền truy cập', 'Bạn vẫn có thể nhập giao dịch thủ công.');
          return;
        }

        // Tham số camera/thư viện: quality nằm trong khoảng từ 0 đến 1 (0.85 cân bằng dung lượng và độ nét)
        const result =
          mode === 'camera'
            ? await ImagePicker.launchCameraAsync({ quality: 0.85, mediaTypes: ['images'] })
            : await ImagePicker.launchImageLibraryAsync({ quality: 0.85, mediaTypes: ['images'] });

        if (result.canceled || !result.assets[0]) {
          return;
        }

        setProcessing(true);
        setAiNote(null);
        const c = await getAppContainer();
        const caps = await c.syncEngine.getCapabilitySettings();
        const savedImg = await c.imageStorage.processAndStoreImage({
          sourceUri: result.assets[0].uri,
          filePrefix: 'product',
          keepOriginal: caps.originalPhotoBackupEnabled,
        });
        setStoredImage(savedImg);

        if (!caps.cloudOcrEnabled) {
          setAiNote(
            'Cloud Vision AI đang tắt — ảnh đã được lưu cục bộ, vui lòng chọn danh mục và nhập số tiền thủ công.',
          );
          return;
        }

        try {
          const cls = await c.productClassifier.classifyImage(savedImg.compressedPath);
          setLabelsJson(JSON.stringify(cls.labels));
          setModelVersion(cls.modelVersion);
          setLatencyMs(cls.latencyMs);
          if (cls.labels[0]) setTopLabel(cls.labels[0].label);
          if (cls.suggestion) {
            const merged = mergeProductSnapAi({
              currentCategoryId: categoryId,
              currentAmount: amount,
              categoryEdited,
              amountEdited,
              suggestedCategoryId: cls.suggestion.categoryId,
              suggestedAmount: null,
            });
            setCategoryId(merged.categoryId);
            setConfidencePct(Math.round(cls.suggestion.confidence * 100));
          }
        } catch (err) {
          setAiNote(
            err instanceof Error
              ? err.message
              : 'Cloud Vision chưa sẵn sàng — vui lòng chọn danh mục thủ công.',
          );
        }

        try {
          const priceRes = await c.priceOcr.readPrices(savedImg.compressedPath);
          setExtractedAmountsJson(JSON.stringify(priceRes.candidates));
          if (priceRes.confidentValue) {
            const merged = mergeProductSnapAi({
              currentCategoryId: categoryId,
              currentAmount: amount,
              categoryEdited,
              amountEdited,
              suggestedCategoryId: null,
              suggestedAmount: priceRes.confidentValue.value,
            });
            setAmount(merged.amount);
            setAmountAutoFilled(merged.amountAutoFilled);
          }
        } catch {
          // Price extraction is optional on Product Snap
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
    [amount, amountEdited, categoryEdited, categoryId],
  );

  // Xử lý sự kiện lưu giao dịch kèm ảnh, nhật ký suy luận AI và sao lưu ảnh nền nếu đã bật
  const handleSave = async () => {
    // Kiểm tra điều kiện số tiền > 0 trước khi cho phép lưu giao dịch
    if (amount <= 0) {
      Alert.alert('Thiếu số tiền', 'Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }
    setSaving(true);
    try {
      const c = await getAppContainer();
      const now = new Date();
      const txId = generateId();
      const mediaId = generateId();

      await c.transactionRepo.createTransaction(
        {
          id: txId,
          type: 'expense',
          amount: normalizeCanonicalDecimal(amount),
          currency: 'VND',
          categoryId,
          merchant: merchant.trim() || null,
          occurredAt: now,
          note: note.trim() || null,
          source: 'product_snap',
          status: 'confirmed',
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
                type: 'product',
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

      if (storedImage) {
        await c.transactionRepo.saveProductSnapInference({
          id: generateId(),
          mediaId,
          modelVersion,
          labelsJson,
          suggestedCategoryId: categoryId,
          suggestedCategoryConfidence: confidencePct ? confidencePct / 100 : null,
          extractedAmountsJson,
          confidence: confidencePct ? confidencePct / 100 : 0,
          latencyMs,
        });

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
          {storedImage ? 'Xác nhận chi tiêu' : 'Chụp sản phẩm'}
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
            Đang phân tích món đồ...
          </Text>
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>
            Đang gửi ảnh nén qua Cloud Vision AI
          </Text>
        </View>
      ) : !storedImage ? (
        <View style={styles.centerBox}>
          <Pressable
            onPress={() => setShowSourceSheet(true)}
            style={[styles.pickBtn, { backgroundColor: colors.ink, width: '100%', justifyContent: 'center' }]}
          >
            <MaterialIcons name="camera-alt" size={20} color={colors.background} />
            <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
              Chụp ảnh sản phẩm
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void pickAndAnalyze('gallery')}
            style={[styles.altBtn, { borderColor: colors.line, marginTop: 10 }]}
          >
            <MaterialIcons name="photo-library" size={18} color={colors.ink} />
            <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
              Tải ảnh từ thư viện
            </Text>
          </Pressable>

          {cloudOcrEnabled === false ? (
            <View
              style={[
                styles.optInCard,
                { backgroundColor: colors.card, borderColor: colors.line, marginTop: 16 },
              ]}
            >
              <MaterialIcons name="auto-awesome" size={28} color={colors.brandAccent} />
              <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink, textAlign: 'center' }}>
                Cloud Vision AI đang tắt (chế độ riêng tư)
              </Text>
              <Text style={{ fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19 }}>
                Ảnh vẫn được chụp và lưu cục bộ; bạn tự chọn danh mục và nhập số tiền. Bật Cloud AI
                nếu muốn app tự nhận diện sản phẩm.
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
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          <View style={styles.previewRow}>
            <Image source={{ uri: storedImage.thumbnailPath }} style={styles.thumb} />
            <View style={{ flex: 1, gap: 4 }}>
              {confidencePct !== null ? (
                <View style={[styles.aiPill, { backgroundColor: colors.surfaceAlt }]}>
                  <MaterialIcons name="auto-awesome" size={14} color={colors.ink} />
                  <Text style={{ fontSize: 12, fontFamily: FontFamily.bold, color: colors.ink }}>
                    AI gợi ý: {confidencePct}%
                  </Text>
                </View>
              ) : null}
              {topLabel ? (
                <Text style={{ fontSize: 12, color: colors.muted }}>Phát hiện: {topLabel}</Text>
              ) : null}
              <Text style={{ fontSize: 12, color: colors.muted, fontStyle: 'italic' }}>
                Kiểm tra & chỉnh sửa trước khi lưu
              </Text>
            </View>
          </View>

          {aiNote ? (
            <View
              style={[
                styles.banner,
                { backgroundColor: withHexAlpha(colors.warning, 0.14), borderColor: colors.warning },
              ]}
            >
              <Text style={{ fontSize: 12, color: colors.ink }}>{aiNote}</Text>
            </View>
          ) : null}

          {amountAutoFilled ? (
            <View style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
              <Text style={{ fontSize: 12, color: colors.brandAccent }}>
                Giá tự động nhận diện từ nhãn — vui lòng kiểm tra & sửa nếu cần
              </Text>
            </View>
          ) : null}

          <AmountNumpad
            amount={amount}
            onAmountChanged={(v) => {
              setAmount(v);
              setAmountEdited(true);
              setAmountAutoFilled(false);
            }}
          />

          <View style={[styles.divider, { backgroundColor: colors.line }]} />

          <CategoryPicker
            categories={categories}
            selectedCategoryId={categoryId}
            onCategorySelected={(c) => {
              setCategoryId(c.id);
              setCategoryEdited(true);
            }}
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
              placeholder="Ghi chú"
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.ink, borderColor: colors.line }]}
            />
          </View>
        </ScrollView>
      )}

      <ActionBottomSheet
        visible={showSourceSheet}
        title="Chọn nguồn ảnh"
        onClose={() => {
          setShowSourceSheet(false);
        }}
        options={[
          {
            id: 'cam',
            title: 'Chụp ảnh mới',
            subtitle: 'Dùng Camera thiết bị để chụp',
            icon: 'camera-alt',
            iconColor: colors.deepOrange,
            onPress: () => void pickAndAnalyze('camera'),
          },
          {
            id: 'gal',
            title: 'Tải từ thư viện',
            subtitle: 'Chọn ảnh JPG, PNG hoặc HEIC có sẵn',
            icon: 'photo-library',
            iconColor: colors.indigo,
            onPress: () => void pickAndAnalyze('gallery'),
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
  previewRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
  thumb: { width: 88, height: 88, borderRadius: AppRadius.md },
  aiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: AppRadius.full,
  },
  banner: {
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 10,
    borderRadius: AppRadius.sm,
    borderWidth: 1,
  },
  divider: { height: 1, marginVertical: 16 },
  input: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
});
