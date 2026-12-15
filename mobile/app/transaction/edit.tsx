import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily } from '@/core/theme/tokens';
import { toDisplayDateTime } from '@/core/utils/date';
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal, toIntegerVnd, toVnd } from '@/core/utils/money';
import type { Household } from '@/features/households/domain/entities/household';
import { DuplicateDetector } from '@/features/transaction/domain/duplicateDetector';
import type {
  Category,
  PaymentMethod,
  Transaction,
  TransactionType,
} from '@/features/transaction/domain/entities/types';
import { AmountNumpad } from '@/shared/components/AmountNumpad';
import { CategoryPicker } from '@/shared/components/CategoryPicker';

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Tiền mặt' },
  { value: 'card', label: 'Thẻ' },
  { value: 'transfer', label: 'Chuyển khoản' },
  { value: 'ewallet', label: 'Ví điện tử' },
  { value: 'other', label: 'Khác' },
];

// Màn hình thêm hoặc sửa giao dịch thủ công kèm kiểm tra trùng lặp và chia sẻ hộ gia đình
export default function CreateEditTransactionScreen() {
  // Khởi tạo state
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors } = useAppTheme();
  const router = useRouter();
  const isEditing = Boolean(id);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);

  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState(0);
  const [categoryId, setCategoryId] = useState('food_drinks');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [occurredAt, setOccurredAt] = useState(new Date());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [isShared, setIsShared] = useState(false);
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [existingTx, setExistingTx] = useState<Transaction | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Lấy dữ liệu danh mục, nhóm hộ gia đình và giao dịch cần sửa (nếu có id)
  useEffect(() => {
    void (async () => {
      const c = await getAppContainer();
      const cats = await c.categoryRepo.getAllCategories();
      setCategories(cats);
      const hhs = await c.householdRepo.listLocalHouseholds();
      setHouseholds(hhs);

      if (id) {
        const found = await c.transactionRepo.getTransactionById(id);
        if (found) {
          setExistingTx(found);
          setType(found.type);
          setAmount(toIntegerVnd(found.amount));
          setCategoryId(found.categoryId);
          setMerchant(found.merchant ?? '');
          setNote(found.note ?? '');
          setOccurredAt(found.occurredAt);
          setPaymentMethod(found.paymentMethod ?? 'cash');
          setIsShared(found.isShared);
          setHouseholdId(found.householdId ?? hhs[0]?.id ?? null);
        }
      } else if (cats[0]) {
        setCategoryId(cats[0].id);
        if (hhs[0]) setHouseholdId(hhs[0].id);
      }
      setLoading(false);
    })();
  }, [id]);

  const commitSave = async (txToSave: Transaction) => {
    setSaving(true);
    try {
      const { transactionRepo } = await getAppContainer();
      if (isEditing) {
        await transactionRepo.updateTransaction(txToSave);
      } else {
        await transactionRepo.createTransaction(txToSave);
      }
      router.back();
    } finally {
      setSaving(false);
    }
  };

  // Xử lý sự kiện lưu giao dịch và kiểm tra cảnh báo giao dịch trùng trong 24h khi tạo mới
  const handleSave = async () => {
    if (amount <= 0) {
      Alert.alert('Thiếu số tiền', 'Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }

    const now = new Date();
    const candidate: Transaction = {
      id: existingTx?.id ?? generateId(),
      type,
      amount: normalizeCanonicalDecimal(amount),
      currency: 'VND',
      categoryId,
      merchant: merchant.trim() || null,
      occurredAt,
      note: note.trim() || null,
      paymentMethod,
      source: existingTx?.source ?? 'manual',
      status: 'confirmed',
      createdAt: existingTx?.createdAt ?? now,
      updatedAt: now,
      revision: existingTx?.revision ?? 0,
      syncState: 'pending',
      isShared: isShared && Boolean(householdId),
      householdId: isShared ? householdId : null,
    };

    // Chỉ kiểm tra trùng lặp trong biên ±24 giờ (86.400.000 ms) khi tạo giao dịch mới
    if (!isEditing) {
      const { transactionRepo } = await getAppContainer();
      const recent = await transactionRepo.getTransactions({
        startDate: new Date(occurredAt.getTime() - 86_400_000),
        endDate: new Date(occurredAt.getTime() + 86_400_000),
      });
      const dupes = new DuplicateDetector().findDuplicates(candidate, recent);
      if (dupes.length > 0) {
        Alert.alert(
          'Phát hiện giao dịch trùng',
          `Có ${dupes.length} giao dịch tương tự (${toVnd(dupes[0]!.existing.amount)}). Bạn vẫn muốn lưu?`,
          [
            { text: 'Hủy', style: 'cancel' },
            { text: 'Vẫn lưu', onPress: () => void commitSave(candidate) },
          ],
        );
        return;
      }
    }

    await commitSave(candidate);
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
          {isEditing ? 'Sửa giao dịch' : 'Thêm giao dịch'}
        </Text>
        <Pressable onPress={() => void handleSave()} disabled={saving} style={styles.saveBtn}>
          {saving ? (
            <ActivityIndicator size="small" color={colors.ink} />
          ) : (
            <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
              Lưu
            </Text>
          )}
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={styles.segRow}>
          {(['expense', 'income'] as const).map((t) => {
            const active = type === t;
            return (
              <Pressable
                key={t}
                onPress={() => setType(t)}
                style={[
                  styles.segBtn,
                  {
                    backgroundColor: active ? colors.ink : colors.surfaceAlt,
                    borderColor: active ? colors.ink : colors.line,
                  },
                ]}
              >
                <MaterialIcons
                  name={t === 'expense' ? 'arrow-upward' : 'arrow-downward'}
                  size={16}
                  color={active ? colors.background : colors.ink}
                />
                <Text
                  style={{
                    fontFamily: FontFamily.semiBold,
                    color: active ? colors.background : colors.ink,
                  }}
                >
                  {t === 'expense' ? 'Chi tiêu' : 'Thu nhập'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <AmountNumpad amount={amount} onAmountChanged={setAmount} />

        <View style={[styles.divider, { backgroundColor: colors.line }]} />

        <Text style={[styles.label, { color: colors.muted, paddingHorizontal: 16 }]}>Danh mục</Text>
        <CategoryPicker
          categories={categories}
          selectedCategoryId={categoryId}
          onCategorySelected={(c) => setCategoryId(c.id)}
        />

        <View style={{ paddingHorizontal: 16, gap: 12, marginTop: 16 }}>
          <TextInput
            value={merchant}
            onChangeText={setMerchant}
            placeholder="Cửa hàng / Người nhận (VD: Highlands Coffee)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.line }]}
          />

          <Pressable
            onPress={() => setShowDatePicker(true)}
            style={[styles.dateRow, { borderColor: colors.line }]}
          >
            <MaterialIcons name="calendar-today" size={18} color={colors.muted} />
            <Text style={{ flex: 1, color: colors.ink }}>Thời gian</Text>
            <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
              {toDisplayDateTime(occurredAt)}
            </Text>
          </Pressable>

          {/* Bộ chọn ngày hiển thị dạng spinner trên iOS và hộp thoại mặc định trên Android */}
          {showDatePicker ? (
            <DateTimePicker
              value={occurredAt}
              mode="date"
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={(_, selected) => {
                setShowDatePicker(false);
                if (selected) setOccurredAt(selected);
              }}
            />
          ) : null}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PAYMENT_OPTIONS.map((opt) => {
              const active = paymentMethod === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setPaymentMethod(opt.value)}
                  style={[
                    styles.payChip,
                    {
                      backgroundColor: active ? colors.ink : colors.background,
                      borderColor: active ? colors.ink : colors.line,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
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

          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Ghi chú"
            placeholderTextColor={colors.muted}
            multiline
            style={[styles.input, { color: colors.ink, borderColor: colors.line, minHeight: 68 }]}
          />

          <View style={styles.shareRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Chia sẻ với ngân sách chung
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                Tắt: giữ riêng tư · Bật: hiển thị cho thành viên nhóm
              </Text>
            </View>
            <Switch value={isShared} onValueChange={setIsShared} />
          </View>

          {isShared && households.length === 0 ? (
            <Text style={{ fontSize: 12, color: colors.warning }}>
              Chưa có nhóm nào. Vào tab Ngân sách → Nhóm để tạo hoặc tham gia nhóm.
            </Text>
          ) : null}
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
  saveBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  segRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: AppRadius.control,
    borderWidth: 1,
  },
  divider: { height: 1, marginVertical: 16 },
  label: { fontSize: 14, fontFamily: FontFamily.semiBold, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: AppRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  payChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
});
