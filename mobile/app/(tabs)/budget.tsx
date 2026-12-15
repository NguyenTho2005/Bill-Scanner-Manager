import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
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
import { AppRadius, FontFamily, intColorToHex, withHexAlpha } from '@/core/theme/tokens';
import {
  formatCanonicalDecimal,
  parseScaledAmount,
  subtractMoney,
  sumMoney,
  toVnd,
} from '@/core/utils/money';
import { forecastBudget } from '@/features/budget/domain/budgetForecaster';
import type { CategoryBudgetProgress } from '@/features/budget/domain/entities/budget';
import { CategoryIcon } from '@/shared/components/CategoryIcon';

// Màn hình quản lý ngân sách theo danh mục, tiến độ sử dụng và dự báo cuối kỳ
export default function BudgetListScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();
  const [items, setItems] = useState<CategoryBudgetProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Lấy dữ liệu tiến độ ngân sách tháng hiện tại
  const load = useCallback(async () => {
    const { budgetRepo } = await getAppContainer();
    const list = await budgetRepo.getBudgetProgressList(new Date());
    setItems(list);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Xử lý nghiệp vụ: tính tổng hạn mức toàn kỳ và dự báo các danh mục có nguy cơ vượt mức
  const totalLimit = sumMoney(items.map((i) => i.budget.amountLimit));
  const totalSpent = sumMoney(items.map((i) => i.spentAmount));
  const totalLimitScaled = parseScaledAmount(totalLimit);
  const totalSpentScaled = parseScaledAmount(totalSpent);
  const totalPct =
    totalLimitScaled > 0n ? Number((totalSpentScaled * 100n) / totalLimitScaled) : 0;
  const totalRemaining = subtractMoney(totalLimit, totalSpent);
  // Ngưỡng đổi màu tổng quan: >=100% màu lỗi (đỏ), >=80% cảnh báo (cam), dưới 80% bình thường
  const summaryColor =
    totalPct >= 100 ? colors.error : totalPct >= 80 ? colors.warning : colors.ink;

  const forecasts = React.useMemo(() => {
    const now = new Date();
    return items
      .map((item) => ({
        categoryName: item.category.name,
        forecast: forecastBudget({
          spentAmount: item.spentAmount,
          amountLimit: item.budget.amountLimit,
          periodStart: item.budget.periodStart,
          periodEnd: item.budget.periodEnd,
          now,
        }),
      }))
      .filter((f) => f.forecast.severity !== 'on_track');
  }, [items]);

  // Xử lý sự kiện xóa ngân sách sau khi người dùng xác nhận
  const handleDelete = (id: string, name: string) => {
    Alert.alert('Xóa ngân sách', `Bạn có chắc muốn xóa ngân sách "${name}"?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          const { budgetRepo } = await getAppContainer();
          await budgetRepo.deleteBudget(id);
          void load();
        },
      },
    ]);
  };

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>Ngân sách & Hạn mức</Text>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Pressable
            onPress={() => router.push('/households')}
            accessibilityLabel="Ngân sách chung"
            style={styles.headerBtn}
          >
            <MaterialIcons name="groups" size={24} color={colors.ink} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/budget/edit')}
            accessibilityLabel="Thêm ngân sách"
            style={styles.headerBtn}
          >
            <MaterialIcons name="add-circle-outline" size={24} color={colors.ink} />
          </Pressable>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 48 }} color={colors.ink} />
      ) : items.length === 0 ? (
        <View style={styles.emptyBox}>
          <View
            style={[
              styles.emptyCircle,
              { backgroundColor: withHexAlpha(colors.surfaceAlt, 0.7) },
            ]}
          >
            <MaterialIcons name="pie-chart" size={40} color={colors.ink} />
          </View>
          <Text style={{ fontSize: 18, fontFamily: FontFamily.bold, color: colors.ink, marginTop: 16 }}>
            Chưa có ngân sách nào
          </Text>
          <Text style={{ fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6 }}>
            Thiết lập hạn mức chi tiêu hàng tháng theo danh mục để nhận cảnh báo 80%, 100%, 120%.
          </Text>
          <Pressable
            onPress={() => router.push('/budget/edit')}
            style={[styles.primaryBtn, { backgroundColor: colors.ink, marginTop: 20 }]}
          >
            <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
              Tạo ngân sách đầu tiên
            </Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
            />
          }
          contentContainerStyle={{ paddingBottom: 100, paddingTop: 8 }}
        >
          {/* Summary Card */}
          <View
            style={[
              styles.summaryCard,
              {
                backgroundColor: withHexAlpha(colors.surfaceAlt, 0.47),
                borderColor: withHexAlpha(colors.line, 0.5),
              },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={{ fontSize: 16, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                Tổng ngân sách tháng này
              </Text>
              <View
                style={[
                  styles.pctBadge,
                  { backgroundColor: withHexAlpha(summaryColor, 0.12) },
                ]}
              >
                <Text style={{ fontSize: 12, fontFamily: FontFamily.bold, color: summaryColor }}>
                  {totalPct}%
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 12 }}>
              <Text style={{ fontSize: 20, fontFamily: FontFamily.extraBold, color: summaryColor }}>
                {toVnd(totalSpent)}
              </Text>
              <Text style={{ fontSize: 14, color: colors.muted }}> / {toVnd(totalLimit)}</Text>
            </View>
            <View style={[styles.track, { backgroundColor: colors.surfaceAlt, marginTop: 12 }]}>
              <View
                style={[
                  styles.fill,
                  {
                    backgroundColor: summaryColor,
                    // Giới hạn thanh tiến trình trong khoảng 0% đến 100% dù chi tiêu vượt mức
                    width: `${Math.min(100, Math.max(0, totalPct))}%`,
                  },
                ]}
              />
            </View>
            <View style={[styles.rowBetween, { marginTop: 12 }]}>
              <Text style={{ fontSize: 12, color: colors.muted }}>
                {parseScaledAmount(totalRemaining) < 0n
                  ? 'Vượt quá hạn mức:'
                  : 'Còn lại có thể chi:'}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  fontFamily: FontFamily.bold,
                  color: parseScaledAmount(totalRemaining) < 0n ? colors.error : colors.ink,
                }}
              >
                {toVnd(
                  formatCanonicalDecimal(
                    parseScaledAmount(totalRemaining) < 0n
                      ? -parseScaledAmount(totalRemaining)
                      : parseScaledAmount(totalRemaining),
                  ),
                )}
              </Text>
            </View>
          </View>

          {/* Forecast Banner */}
          {forecasts.length > 0 ? (
            <View
              style={[
                styles.forecastBanner,
                {
                  backgroundColor: withHexAlpha(
                    forecasts.some((f) => f.forecast.severity === 'likely_exceed')
                      ? colors.errorContainer
                      : colors.warning,
                    0.22,
                  ),
                  borderColor: colors.line,
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <MaterialIcons name="trending-up" size={20} color={colors.ink} />
                <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
                  Dự báo đến cuối kỳ
                </Text>
              </View>
              {forecasts.map((f) => (
                <Text key={f.categoryName} style={{ fontSize: 12, color: colors.ink, marginTop: 2 }}>
                  • {f.categoryName}: TB {toVnd(f.forecast.avgDailySpend)}/ngày → dự kiến{' '}
                  {toVnd(f.forecast.projectedTotal)}
                </Text>
              ))}
            </View>
          ) : null}

          <View style={styles.sectionHeader}>
            <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.muted }}>
              Danh mục có ngân sách ({items.length})
            </Text>
            <Text style={{ fontSize: 12, fontFamily: FontFamily.semiBold, color: colors.ink }}>
              Tháng này
            </Text>
          </View>

          {items.map((item) => {
            const catHex = intColorToHex(item.category.colorValue);
            const statusColor =
              item.percent >= 100
                ? colors.error
                : item.percent >= 80
                  ? colors.warning
                  : colors.ink;
            const remScaled = parseScaledAmount(item.remainingAmount);
            return (
              <Pressable
                key={item.budget.id}
                onPress={() => router.push(`/budget/edit?id=${item.budget.id}`)}
                onLongPress={() => handleDelete(item.budget.id, item.category.name)}
                style={[
                  styles.budgetCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: item.isExceeded
                      ? withHexAlpha(colors.error, 0.5)
                      : withHexAlpha(colors.line, 0.5),
                    borderWidth: item.isExceeded ? 1.5 : 1,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View
                      style={[
                        styles.catCircle,
                        { backgroundColor: withHexAlpha(catHex, 0.14) },
                      ]}
                    >
                      <CategoryIcon icon={item.category.icon} size={22} color={catHex} />
                    </View>
                    <View>
                      <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
                        {item.category.name}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.muted }}>
                        {item.budget.householdId ? 'Ngân sách chung (Nhóm)' : 'Ngân sách hàng tháng'}
                      </Text>
                    </View>
                  </View>
                  <Pressable onPress={() => handleDelete(item.budget.id, item.category.name)}>
                    <MaterialIcons name="delete-outline" size={20} color={colors.muted} />
                  </Pressable>
                </View>

                <View style={[styles.rowBetween, { marginTop: 14 }]}>
                  <Text style={{ fontSize: 16, fontFamily: FontFamily.extraBold, color: statusColor }}>
                    {toVnd(item.spentAmount)}{' '}
                    <Text style={{ fontSize: 12, fontFamily: FontFamily.regular, color: colors.muted }}>
                      / {toVnd(item.budget.amountLimit)}
                    </Text>
                  </Text>
                  <Text style={{ fontSize: 14, fontFamily: FontFamily.extraBold, color: statusColor }}>
                    {item.percent}%
                  </Text>
                </View>

                <View style={[styles.track, { backgroundColor: colors.surfaceAlt, height: 8, marginTop: 8 }]}>
                  <View
                    style={[
                      styles.fill,
                      {
                        backgroundColor: statusColor,
                        width: `${Math.min(100, Math.max(0, item.percent))}%`,
                      },
                    ]}
                  />
                </View>

                <View style={[styles.rowBetween, { marginTop: 10 }]}>
                  <Text style={{ fontSize: 12, fontFamily: FontFamily.semiBold, color: statusColor }}>
                    {item.percent >= 100
                      ? 'Đã vượt ngân sách'
                      : item.percent >= 80
                        ? 'Sắp chạm mức (80%)'
                        : 'Trong tầm kiểm soát'}
                  </Text>
                  <Text style={{ fontSize: 12, fontFamily: FontFamily.semiBold, color: colors.muted }}>
                    {remScaled < 0n
                      ? `Vượt ${toVnd(formatCanonicalDecimal(-remScaled))}`
                      : `Còn lại ${toVnd(item.remainingAmount)}`}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <Pressable
        onPress={() => router.push('/budget/edit')}
        style={[styles.extFab, { backgroundColor: colors.ink }]}
      >
        <MaterialIcons name="add" size={20} color={colors.background} />
        <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
          Thêm ngân sách
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    height: 56,
    borderBottomWidth: 1,
  },
  appBarTitle: { fontSize: 20, fontFamily: FontFamily.bold },
  headerBtn: { padding: 8 },
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  emptyCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: { paddingHorizontal: 24, paddingVertical: 14, borderRadius: AppRadius.control },
  summaryCard: {
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 20,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pctBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: AppRadius.full },
  track: { height: 10, borderRadius: AppRadius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: AppRadius.full },
  forecastBanner: {
    marginHorizontal: 16,
    marginVertical: 4,
    padding: 14,
    borderRadius: AppRadius.card,
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  budgetCard: {
    marginHorizontal: 16,
    marginVertical: 6,
    padding: 16,
    borderRadius: AppRadius.lg,
  },
  catCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extFab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: AppRadius.lg,
  },
});
