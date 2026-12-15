import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, intColorToHex, withHexAlpha } from '@/core/theme/tokens';
import { toDisplayDate } from '@/core/utils/date';
import { generateId } from '@/core/utils/id';
import { normalizeCanonicalDecimal, toIntegerVnd, toVnd } from '@/core/utils/money';
import type { Category, Transaction } from '@/features/transaction/domain/entities/types';
import {
  parseMultiExpenseInput,
  type MultiExpenseDraft,
} from '@/features/transaction/domain/multiExpenseParser';
import { CategoryIcon } from '@/shared/components/CategoryIcon';

interface EditableDraft extends MultiExpenseDraft {
  selected: boolean;
  amountVndText: string;
}

const QUICK_EXAMPLES = [
  'Sáng uống cà phê 45k, ăn trưa 60k và gửi xe 10k',
  'Hôm qua siêu thị WinMart 245k rồi trà sữa 55k',
  'GD: -89,000 VND tai TCB luc 02/12/2026 ND: HIGHLANDS COFFEE',
];

// Màn hình Nhập nhanh đa giao dịch: tách câu tiếng Việt hoặc tin nhắn ngân hàng offline
export default function MultiExpenseScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();

  const [rawText, setRawText] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [drafts, setDrafts] = useState<EditableDraft[]>([]);
  const [unrecognized, setUnrecognized] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);

  // Lấy dữ liệu danh mục chi tiêu để gán cho các bản nháp
  useEffect(() => {
    void (async () => {
      try {
        const { categoryRepo } = await getAppContainer();
        setCategories(await categoryRepo.getAllCategories());
      } catch {
        // Fallback smoothly
      }
    })();
  }, []);

  // Xử lý nghiệp vụ: tách câu đầu vào thành nhiều giao dịch nháp mỗi khi nội dung thay đổi
  const handleInputChange = (nextText: string) => {
    setRawText(nextText);
    const parsed = parseMultiExpenseInput(nextText);
    setDrafts(
      parsed.drafts.map((d) => ({
        ...d,
        selected: true,
        amountVndText: String(toIntegerVnd(d.amount)),
      })),
    );
    setUnrecognized(parsed.unrecognizedSegments);
  };

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const selectedDrafts = useMemo(
    () => drafts.filter((d) => d.selected && Number.parseInt(d.amountVndText, 10) > 0),
    [drafts],
  );

  const cycleCategory = (draftId: string) => {
    if (categories.length === 0) return;
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== draftId) return d;
        const idx = categories.findIndex((c) => c.id === d.categoryId);
        const nextCat = categories[(idx + 1) % categories.length];
        return nextCat ? { ...d, categoryId: nextCat.id } : d;
      }),
    );
  };

  // Xử lý sự kiện lưu hàng loạt các giao dịch nháp đã chọn vào SQLite trong một transaction
  const handleSaveAll = async () => {
    if (selectedDrafts.length === 0) {
      Alert.alert('Chưa có giao dịch', 'Nhập câu chi tiêu hoặc chọn ít nhất 1 khoản hợp lệ.');
      return;
    }
    setSaving(true);
    try {
      const c = await getAppContainer();
      const now = new Date();
      const entities: Transaction[] = selectedDrafts.map((d) => {
        const vnd = Number.parseInt(d.amountVndText.replace(/\D/g, ''), 10) || 0;
        return {
          id: generateId(),
          type: d.type,
          amount: normalizeCanonicalDecimal(vnd),
          currency: 'VND',
          categoryId: d.categoryId,
          merchant: d.title.trim() || null,
          occurredAt: d.occurredAt,
          note: d.note,
          paymentMethod: d.paymentMethod,
          source: 'manual',
          status: 'confirmed',
          createdAt: now,
          updatedAt: now,
          revision: 0,
          syncState: 'pending',
          isShared: false,
        };
      });

      await c.transactionRepo.createTransactionsBatch(entities);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert('Đã lưu thành công', `Đã thêm ${entities.length} giao dịch vào sổ chi tiêu.`, [
        { text: 'Xem danh sách', onPress: () => router.replace('/(tabs)/feed') },
      ]);
    } catch (err) {
      Alert.alert('Lỗi lưu giao dịch', err instanceof Error ? err.message : 'Vui lòng thử lại.');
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
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>Nhập nhanh đa giao dịch</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View
          style={[
            styles.tipBanner,
            {
              backgroundColor: withHexAlpha(colors.brandAccent, 0.1),
              borderColor: withHexAlpha(colors.brandAccent, 0.35),
            },
          ]}
        >
          <MaterialIcons name="mic" size={20} color={colors.brandAccent} />
          <Text style={{ flex: 1, fontSize: 12, color: colors.ink, lineHeight: 17 }}>
            Mẹo iPhone: Bấm biểu tượng micro trên bàn phím để đọc liền một câu nhiều món (VD:
            &ldquo;cà phê 45k, ăn phở 55 nghìn rồi đổ xăng 70k&rdquo;). Chạy 100% offline.
          </Text>
        </View>

        <TextInput
          value={rawText}
          onChangeText={handleInputChange}
          multiline
          placeholder="Nhập hoặc đọc nhiều khoản chi, hoặc dán tin nhắn biến động số dư ngân hàng..."
          placeholderTextColor={colors.muted}
          style={[
            styles.textArea,
            {
              color: colors.ink,
              backgroundColor: colors.card,
              borderColor: colors.line,
            },
          ]}
        />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {QUICK_EXAMPLES.map((ex, i) => (
            <Pressable
              key={i}
              onPress={() => handleInputChange(ex)}
              style={[
                styles.exampleChip,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.line },
              ]}
            >
              <Text style={{ fontSize: 11, color: colors.ink }} numberOfLines={1}>
                Mẫu {i + 1}: {ex}
              </Text>
            </Pressable>
          ))}
        </View>

        {drafts.length > 0 ? (
          <View style={{ gap: 10, marginTop: 6 }}>
            <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
              Đã tách được {drafts.length} giao dịch nháp
            </Text>

            {drafts.map((d) => {
              const cat = categoryMap.get(d.categoryId);
              const catHex = intColorToHex(cat?.colorValue ?? 0xff9e9e9e);
              return (
                <View
                  key={d.id}
                  style={[
                    styles.draftCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: d.selected ? colors.ink : colors.line,
                      opacity: d.selected ? 1 : 0.55,
                    },
                  ]}
                >
                  <View style={styles.draftTop}>
                    <Pressable
                      onPress={() =>
                        setDrafts((prev) =>
                          prev.map((x) => (x.id === d.id ? { ...x, selected: !x.selected } : x)),
                        )
                      }
                      style={styles.checkBtn}
                    >
                      <MaterialIcons
                        name={d.selected ? 'check-box' : 'check-box-outline-blank'}
                        size={22}
                        color={d.selected ? colors.ink : colors.muted}
                      />
                    </Pressable>
                    <TextInput
                      value={d.title}
                      onChangeText={(v) =>
                        setDrafts((prev) =>
                          prev.map((x) => (x.id === d.id ? { ...x, title: v } : x)),
                        )
                      }
                      style={[styles.draftTitleInput, { color: colors.ink }]}
                    />
                    <Text
                      style={{
                        fontSize: 11,
                        fontFamily: FontFamily.semiBold,
                        color: d.type === 'income' ? colors.success : colors.error,
                      }}
                    >
                      {d.type === 'income' ? 'Thu' : 'Chi'}
                    </Text>
                  </View>

                  <View style={styles.draftBottom}>
                    <Pressable
                      onPress={() => cycleCategory(d.id)}
                      style={[
                        styles.catChip,
                        { backgroundColor: withHexAlpha(catHex, 0.14), borderColor: catHex },
                      ]}
                    >
                      <CategoryIcon icon={cat?.icon ?? 'more_horiz'} size={14} color={catHex} />
                      <Text style={{ fontSize: 12, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                        {cat?.name ?? 'Khác'}
                      </Text>
                      <MaterialIcons name="swap-horiz" size={14} color={colors.muted} />
                    </Pressable>

                    <Text style={{ fontSize: 11, color: colors.muted }}>
                      {toDisplayDate(d.occurredAt)}
                    </Text>

                    <TextInput
                      value={d.amountVndText}
                      keyboardType="numeric"
                      onChangeText={(v) =>
                        setDrafts((prev) =>
                          prev.map((x) => (x.id === d.id ? { ...x, amountVndText: v } : x)),
                        )
                      }
                      style={[
                        styles.amtInput,
                        { color: colors.ink, borderColor: colors.line },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        ) : rawText.trim().length > 0 ? (
          <View
            style={[
              styles.emptyWarn,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.line },
            ]}
          >
            <Text style={{ fontSize: 13, color: colors.muted }}>
              Chưa nhận diện được số tiền hợp lệ. Hãy thêm số tiền như &ldquo;45k&rdquo;,
              &ldquo;1tr2&rdquo; hoặc &ldquo;120.000đ&rdquo;.
            </Text>
          </View>
        ) : null}

        {unrecognized.length > 0 && drafts.length > 0 ? (
          <Text style={{ fontSize: 11, color: colors.muted }}>
            Bỏ qua đoạn chưa rõ số tiền: {unrecognized.join(' · ')}
          </Text>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: colors.line, backgroundColor: colors.background }]}>
        <View>
          <Text style={{ fontSize: 12, color: colors.muted }}>
            Đã chọn {selectedDrafts.length} khoản
          </Text>
          <Text style={{ fontSize: 16, fontFamily: FontFamily.extraBold, color: colors.ink }}>
            {toVnd(
              selectedDrafts.reduce(
                (acc, d) => acc + (Number.parseInt(d.amountVndText.replace(/\D/g, ''), 10) || 0),
                0,
              ),
            )}
          </Text>
        </View>
        <Pressable
          onPress={() => void handleSaveAll()}
          disabled={saving || selectedDrafts.length === 0}
          style={[
            styles.saveAllBtn,
            {
              backgroundColor:
                saving || selectedDrafts.length === 0 ? colors.muted : colors.ink,
            },
          ]}
        >
          {saving ? (
            <ActivityIndicator size="small" color={colors.background} />
          ) : (
            <Text style={{ color: colors.background, fontFamily: FontFamily.bold, fontSize: 15 }}>
              Lưu tất cả ({selectedDrafts.length})
            </Text>
          )}
        </Pressable>
      </View>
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
  body: { padding: 16, gap: 12, paddingBottom: 32 },
  tipBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: AppRadius.card,
    minHeight: 112,
    padding: 14,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  exampleChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: AppRadius.full,
    borderWidth: 1,
    maxWidth: '100%',
  },
  draftCard: {
    borderWidth: 1,
    borderRadius: AppRadius.card,
    padding: 12,
    gap: 10,
  },
  draftTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkBtn: { padding: 2 },
  draftTitleInput: { flex: 1, fontSize: 15, fontFamily: FontFamily.semiBold, paddingVertical: 2 },
  draftBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  amtInput: {
    borderWidth: 1,
    borderRadius: AppRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minWidth: 96,
    textAlign: 'right',
    fontFamily: FontFamily.bold,
    fontSize: 14,
  },
  emptyWarn: {
    padding: 14,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  saveAllBtn: {
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: AppRadius.control,
  },
});
