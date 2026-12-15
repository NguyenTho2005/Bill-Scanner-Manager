import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily } from '@/core/theme/tokens';
import { endOfMonth, startOfMonth } from '@/core/utils/date';
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal, toIntegerVnd } from '@/core/utils/money';
import type { Category } from '@/features/transaction/domain/entities/types';
import { CategoryPicker } from '@/shared/components/CategoryPicker';

// Các mức cộng nhanh hạn mức ngân sách (500k, 1tr, 2tr, 5tr VND)
const QUICK_ADD = [500_000, 1_000_000, 2_000_000, 5_000_000];

// Màn hình tạo mới hoặc chỉnh sửa hạn mức ngân sách tháng và các ngưỡng cảnh báo 80/100/120%
export default function CreateEditBudgetScreen() {
  // Khởi tạo state
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors } = useAppTheme();
  const router = useRouter();
  const isEditing = Boolean(id);

  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState('food_drinks');
  // Giá trị mặc định hạn mức ngân sách khi tạo mới (3.000.000 VND)
  const [limitText, setLimitText] = useState('3000000');
  const [alert80, setAlert80] = useState(true);
  const [alert100, setAlert100] = useState(true);
  const [alert120, setAlert120] = useState(true);

  // Lấy dữ liệu danh mục và thông tin ngân sách hiện có nếu đang ở chế độ sửa
  useEffect(() => {
    void (async () => {
      const c = await getAppContainer();
      const cats = await c.categoryRepo.getAllCategories();
      setCategories(cats);
      if (id) {
        const b = await c.budgetRepo.getBudgetById(id);
        if (b) {
          setCategoryId(b.categoryId);
          setLimitText(String(toIntegerVnd(b.amountLimit)));
          setAlert80(b.alertThresholds.includes(0.8));
          setAlert100(b.alertThresholds.includes(1.0));
          setAlert120(b.alertThresholds.includes(1.2));
        }
      }
      setLoading(false);
    })();
  }, [id]);

  // Xử lý sự kiện kiểm tra hạn mức hợp lệ và lưu ngân sách vào SQLite
  const handleSave = async () => {
    const val = Number.parseInt(limitText.replace(/\D/g, ''), 10);
    if (!Number.isFinite(val) || val <= 0) {
      Alert.alert('Thiếu hạn mức', 'Vui lòng nhập hạn mức lớn hơn 0.');
      return;
    }
    const thresholds = [
      ...(alert80 ? [0.8] : []),
      ...(alert100 ? [1.0] : []),
      ...(alert120 ? [1.2] : []),
    ];
    const now = new Date();
    const { budgetRepo } = await getAppContainer();
    await budgetRepo.saveBudget({
      id: id ?? generateId(),
      categoryId,
      period: 'monthly',
      amountLimit: normalizeCanonicalDecimal(val),
      alertThresholds: thresholds.length > 0 ? thresholds : [0.8, 1.0, 1.2],
      alertSentAt80: false,
      alertSentAt100: false,
      alertSentAt120: false,
      periodStart: startOfMonth(now),
      periodEnd: endOfMonth(now),
      revision: 0,
      syncState: 'pending',
    });
    router.back();
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator style={{ marginTop: 64 }} color={colors.ink} />
      </SafeAreaView>
    );
  }

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialIcons name="close" size={24} color={colors.ink} />
        </Pressable>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>
          {isEditing ? 'Sửa ngân sách' : 'Thiết lập ngân sách mới'}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 20 }}>
        <View>
          <Text style={[styles.sectionTitle, { color: colors.ink }]}>Chọn danh mục chi tiêu</Text>
          <CategoryPicker
            categories={categories}
            selectedCategoryId={categoryId}
            onCategorySelected={(c) => setCategoryId(c.id)}
          />
        </View>

        <View>
          <Text style={[styles.sectionTitle, { color: colors.ink }]}>
            Hạn mức ngân sách hàng tháng (VND)
          </Text>
          <TextInput
            value={limitText}
            onChangeText={(t) => setLimitText(t.replace(/\D/g, ''))}
            keyboardType="numeric"
            placeholder="Ví dụ: 3000000"
            placeholderTextColor={colors.muted}
            style={[styles.limitInput, { color: colors.ink, borderColor: colors.line }]}
          />
          <View style={styles.chipWrap}>
            {QUICK_ADD.map((delta) => (
              <Pressable
                key={delta}
                onPress={() => {
                  const cur = Number.parseInt(limitText || '0', 10) || 0;
                  setLimitText(String(cur + delta));
                }}
                style={[styles.quickChip, { backgroundColor: colors.surfaceAlt }]}
              >
                <Text style={{ fontSize: 12, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                  +{(delta / 1_000_000).toLocaleString('vi-VN')}tr
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: colors.ink }]}>Cảnh báo thông minh</Text>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                Cảnh báo khi đạt 80%
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Nhắc nhở kịp thời trước khi vượt ngân sách
              </Text>
            </View>
            <Switch value={alert80} onValueChange={setAlert80} />
          </View>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                Cảnh báo khi đạt 100%
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Thông báo ngay khi đã chi hết hạn mức
              </Text>
            </View>
            <Switch value={alert100} onValueChange={setAlert100} />
          </View>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                Cảnh báo nghiêm trọng tại 120%
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Cảnh báo bội chi tài chính vượt mức
              </Text>
            </View>
            <Switch value={alert120} onValueChange={setAlert120} />
          </View>
        </View>

        <Pressable
          onPress={() => void handleSave()}
          style={[styles.submitBtn, { backgroundColor: colors.ink }]}
        >
          <Text style={{ color: colors.background, fontSize: 16, fontFamily: FontFamily.bold }}>
            {isEditing ? 'Lưu thay đổi' : 'Tạo ngân sách'}
          </Text>
        </Pressable>
      </ScrollView>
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
  sectionTitle: { fontSize: 14, fontFamily: FontFamily.bold, marginBottom: 8 },
  limitInput: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 20,
    fontFamily: FontFamily.extraBold,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: AppRadius.full,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  submitBtn: {
    height: 52,
    borderRadius: AppRadius.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
});
