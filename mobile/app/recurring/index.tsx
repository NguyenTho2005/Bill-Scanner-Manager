import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily } from '@/core/theme/tokens';
import { toDisplayDate } from '@/core/utils/date';
import { toVnd } from '@/core/utils/money';
import type { RecurringRule } from '@/features/transaction/domain/entities/types';

const FREQ_LABEL: Record<string, string> = {
  daily: 'Hàng ngày',
  weekly: 'Hàng tuần',
  monthly: 'Hàng tháng',
};

// Màn hình danh sách quy tắc giao dịch định kỳ (bật/tắt, sửa hoặc xóa lịch tự động)
export default function RecurringTransactionScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();
  const [rules, setRules] = useState<RecurringRule[]>([]);

  // Lấy dữ liệu danh sách quy tắc định kỳ
  const load = useCallback(async () => {
    const { recurringRepo } = await getAppContainer();
    setRules(await recurringRepo.getAllRules());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Xử lý sự kiện tạm dừng/kích hoạt lại hoặc xóa quy tắc định kỳ
  const toggleActive = async (rule: RecurringRule) => {
    const { recurringRepo } = await getAppContainer();
    await recurringRepo.saveRule({ ...rule, isActive: !rule.isActive });
    await load();
  };

  const handleDelete = (id: string) => {
    Alert.alert('Xóa quy tắc định kỳ?', 'Các giao dịch đã tạo trước đó sẽ vẫn được giữ lại.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          const { recurringRepo } = await getAppContainer();
          await recurringRepo.deleteRule(id);
          await load();
        },
      },
    ]);
  };

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.ink} />
        </Pressable>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>Giao dịch định kỳ</Text>
        <Pressable onPress={() => router.push('/recurring/edit')} style={styles.iconBtn}>
          <MaterialIcons name="add" size={24} color={colors.ink} />
        </Pressable>
      </View>

      {rules.length === 0 ? (
        <View style={styles.emptyBox}>
          <MaterialIcons name="repeat" size={56} color={colors.muted} />
          <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink, marginTop: 12 }}>
            Chưa có quy tắc nào
          </Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4, textAlign: 'center' }}>
            Tạo lịch chi tiêu cố định hàng ngày, tuần hoặc tháng (tiền nhà, internet, lương...).
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
          {rules.map((rule) => (
            <Pressable
              key={rule.id}
              onPress={() => router.push(`/recurring/edit?id=${rule.id}`)}
              style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontFamily: FontFamily.bold, color: colors.ink }}>
                  {toVnd(rule.amount)} · {FREQ_LABEL[rule.frequency] ?? rule.frequency}
                </Text>
                <Text style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
                  {rule.merchant ?? rule.categoryId} · Kế tiếp: {toDisplayDate(rule.nextRunAt)}
                </Text>
                <Text
                  style={{
                    fontSize: 11,
                    fontFamily: FontFamily.semiBold,
                    color: rule.isActive ? colors.success : colors.muted,
                    marginTop: 4,
                  }}
                >
                  {rule.isActive ? 'Đang hoạt động' : 'Đang tạm dừng'}
                </Text>
              </View>
              <Pressable onPress={() => void toggleActive(rule)} style={{ padding: 6 }}>
                <MaterialIcons
                  name={rule.isActive ? 'pause-circle-outline' : 'play-circle-outline'}
                  size={22}
                  color={colors.ink}
                />
              </Pressable>
              <Pressable onPress={() => handleDelete(rule.id)} style={{ padding: 6 }}>
                <MaterialIcons name="delete-outline" size={22} color={colors.error} />
              </Pressable>
            </Pressable>
          ))}
        </ScrollView>
      )}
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
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: AppRadius.card,
    borderWidth: 1,
    gap: 8,
  },
});
