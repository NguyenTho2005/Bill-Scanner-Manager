import React, { useEffect, useState } from 'react';
import {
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
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal, toIntegerVnd } from '@/core/utils/money';
import type {
  Category,
  RecurringFrequency,
  TransactionType,
} from '@/features/transaction/domain/entities/types';
import { AmountNumpad } from '@/shared/components/AmountNumpad';
import { CategoryPicker } from '@/shared/components/CategoryPicker';

// Màn hình tạo hoặc chỉnh sửa quy tắc giao dịch định kỳ (hàng ngày/tuần/tháng)
export default function RecurringRuleEditScreen() {
  // Khởi tạo state
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors } = useAppTheme();
  const router = useRouter();

  const [categories, setCategories] = useState<Category[]>([]);
  const [amount, setAmount] = useState(0);
  const [type, setType] = useState<TransactionType>('expense');
  const [categoryId, setCategoryId] = useState('bills');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [isActive, setIsActive] = useState(true);

  // Lấy dữ liệu danh mục và thông tin quy tắc định kỳ nếu đang sửa
  useEffect(() => {
    void (async () => {
      const c = await getAppContainer();
      setCategories(await c.categoryRepo.getAllCategories());
      if (id) {
        const rule = await c.recurringRepo.getRuleById(id);
        if (rule) {
          setAmount(toIntegerVnd(rule.amount));
          setType(rule.type);
          setCategoryId(rule.categoryId);
          setMerchant(rule.merchant ?? '');
          setNote(rule.note ?? '');
          setFrequency(rule.frequency);
          setIsActive(rule.isActive);
        }
      }
    })();
  }, [id]);

  // Xử lý sự kiện kiểm tra số tiền và lưu quy tắc định kỳ vào SQLite
  const handleSave = async () => {
    if (amount <= 0) {
      Alert.alert('Thiếu số tiền', 'Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }
    const now = new Date();
    const { recurringRepo } = await getAppContainer();
    await recurringRepo.saveRule({
      id: id ?? generateId(),
      amount: normalizeCanonicalDecimal(amount),
      type,
      currency: 'VND',
      categoryId,
      merchant: merchant.trim() || null,
      note: note.trim() || null,
      frequency,
      dayOfMonth: frequency === 'monthly' ? now.getDate() : null,
      dayOfWeek: frequency === 'weekly' ? (now.getDay() === 0 ? 7 : now.getDay()) : null,
      startDate: now,
      nextRunAt: now,
      isActive,
      createdAt: now,
    });
    router.back();
  };

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialIcons name="close" size={24} color={colors.ink} />
        </Pressable>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>
          {id ? 'Sửa quy tắc' : 'Đặt giao dịch định kỳ'}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <AmountNumpad amount={amount} onAmountChanged={setAmount} />

        <View style={styles.segRow}>
          {(['expense', 'income'] as const).map((t) => (
            <Pressable
              key={t}
              onPress={() => setType(t)}
              style={[
                styles.segBtn,
                {
                  backgroundColor: type === t ? colors.ink : colors.surfaceAlt,
                  borderColor: type === t ? colors.ink : colors.line,
                },
              ]}
            >
              <Text style={{ color: type === t ? colors.background : colors.ink, fontFamily: FontFamily.semiBold }}>
                {t === 'expense' ? 'Chi tiêu' : 'Thu nhập'}
              </Text>
            </Pressable>
          ))}
        </View>

        <CategoryPicker
          categories={categories}
          selectedCategoryId={categoryId}
          onCategorySelected={(c) => setCategoryId(c.id)}
        />

        <View style={{ paddingHorizontal: 16, gap: 12, marginTop: 16 }}>
          <View style={styles.segRowNoPad}>
            {(['daily', 'weekly', 'monthly'] as const).map((f) => (
              <Pressable
                key={f}
                onPress={() => setFrequency(f)}
                style={[
                  styles.segBtn,
                  {
                    backgroundColor: frequency === f ? colors.ink : colors.background,
                    borderColor: frequency === f ? colors.ink : colors.line,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    color: frequency === f ? colors.background : colors.ink,
                    fontFamily: FontFamily.semiBold,
                  }}
                >
                  {f === 'daily' ? 'Hàng ngày' : f === 'weekly' ? 'Hàng tuần' : 'Hàng tháng'}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={merchant}
            onChangeText={setMerchant}
            placeholder="Cửa hàng / Mô tả"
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
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>Đang hoạt động</Text>
            <Switch value={isActive} onValueChange={setIsActive} />
          </View>

          <Pressable
            onPress={() => void handleSave()}
            style={[styles.submitBtn, { backgroundColor: colors.ink }]}
          >
            <Text style={{ color: colors.background, fontSize: 16, fontFamily: FontFamily.bold }}>
              Lưu quy tắc
            </Text>
          </Pressable>
        </View>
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
  segRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  segRowNoPad: { flexDirection: 'row', gap: 8 },
  segBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: AppRadius.control,
    borderWidth: 1,
    alignItems: 'center',
  },
  input: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  submitBtn: {
    height: 52,
    borderRadius: AppRadius.control,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
});
