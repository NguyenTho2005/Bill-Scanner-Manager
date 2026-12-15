import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G } from 'react-native-svg';
import { getAppContainer } from '@/core/di/container';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, intColorToHex, withHexAlpha } from '@/core/theme/tokens';
import { formatMonthYearVi, toDisplayDate } from '@/core/utils/date';
import { parseScaledAmount, toVnd } from '@/core/utils/money';
import type { ReportSummary } from '@/features/reports/data/reportRepositoryImpl';

// Màn hình báo cáo thống kê chi tiêu theo tháng, biểu đồ tròn danh mục và xu hướng 6 tháng
export default function ReportsScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();
  const [selectedMonth, setSelectedMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Lấy dữ liệu thống kê tháng đang chọn từ ReportRepository
  const loadReport = useCallback(async () => {
    setLoading(true);
    const { reportRepo } = await getAppContainer();
    const data = await reportRepo.getMonthlyReport(selectedMonth);
    setReport(data);
    setLoading(false);
  }, [selectedMonth]);

  useFocusEffect(
    useCallback(() => {
      void loadReport();
    }, [loadReport]),
  );

  // Xử lý sự kiện chuyển tháng và chuẩn hóa tỉ lệ biểu đồ cột 6 tháng
  const now = new Date();
  const isCurrentMonth =
    selectedMonth.getFullYear() === now.getFullYear() &&
    selectedMonth.getMonth() === now.getMonth();

  const shiftMonth = (delta: number) => {
    setSelectedMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  // Mốc trục tung mặc định tối thiểu 1.000.000đ (scale 4) để biểu đồ cột không bị xẹp khi chi ít
  const maxTrendExpense = React.useMemo(() => {
    if (!report) return 1_000_000n;
    let mx = 1_000_000n * 10_000n;
    for (const pt of report.monthlyTrends) {
      const val = parseScaledAmount(pt.totalExpense);
      if (val > mx) mx = val;
    }
    return mx;
  }, [report]);

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>Báo cáo chi tiêu</Text>
      </View>

      {/* Month Picker Bar */}
      <View style={[styles.monthBar, { borderBottomColor: colors.line }]}>
        <Pressable
          onPress={() => shiftMonth(-1)}
          style={[styles.monthBtn, { borderColor: colors.line }]}
        >
          <MaterialIcons name="chevron-left" size={22} color={colors.ink} />
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MaterialIcons name="calendar-today" size={18} color={colors.ink} />
          <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
            {formatMonthYearVi(selectedMonth)}
          </Text>
        </View>
        <Pressable
          disabled={isCurrentMonth}
          onPress={() => shiftMonth(1)}
          style={[
            styles.monthBtn,
            { borderColor: colors.line, opacity: isCurrentMonth ? 0.35 : 1 },
          ]}
        >
          <MaterialIcons name="chevron-right" size={22} color={colors.ink} />
        </Pressable>
      </View>

      {loading || !report ? (
        <ActivityIndicator style={{ marginTop: 48 }} color={colors.ink} />
      ) : report.totalExpense === '0.0000' && report.totalIncome === '0.0000' ? (
        <View style={styles.emptyBox}>
          <MaterialIcons name="bar-chart" size={64} color={colors.muted} />
          <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink, marginTop: 12 }}>
            Chưa có giao dịch trong tháng
          </Text>
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>
            Hãy ghi nhận chi tiêu để xem phân tích chi tiết.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 96, paddingTop: 12, gap: 20 }}>
          {/* Overview Card */}
          <View style={{ paddingHorizontal: 16, gap: 12 }}>
            <View
              style={[
                styles.mainMetricCard,
                {
                  backgroundColor: withHexAlpha(colors.surfaceAlt, 0.7),
                  borderColor: colors.line,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={{ fontSize: 13, color: colors.muted, fontFamily: FontFamily.semiBold }}>
                  Tổng chi tiêu tháng
                </Text>
                {report.momChangePercent !== null ? (
                  <View
                    style={[
                      styles.momBadge,
                      {
                        backgroundColor: withHexAlpha(
                          report.momChangePercent > 0 ? colors.error : colors.success,
                          0.12,
                        ),
                      },
                    ]}
                  >
                    <MaterialIcons
                      name={report.momChangePercent > 0 ? 'arrow-upward' : 'arrow-downward'}
                      size={13}
                      color={report.momChangePercent > 0 ? colors.error : colors.success}
                    />
                    <Text
                      style={{
                        fontSize: 11,
                        fontFamily: FontFamily.bold,
                        color: report.momChangePercent > 0 ? colors.error : colors.success,
                      }}
                    >
                      {Math.abs(report.momChangePercent).toFixed(1)}% so với tháng trước
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={{
                  fontSize: 24,
                  fontFamily: FontFamily.black,
                  color: colors.ink,
                  marginTop: 8,
                }}
              >
                {toVnd(report.totalExpense)}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View
                style={[
                  styles.subMetricCard,
                  { backgroundColor: withHexAlpha(colors.surfaceAlt, 0.45), borderColor: colors.line },
                ]}
              >
                <Text style={{ fontSize: 12, color: colors.muted }}>Thu nhập</Text>
                <Text
                  style={{
                    fontSize: 16,
                    fontFamily: FontFamily.bold,
                    color: colors.success,
                    marginTop: 4,
                  }}
                >
                  {toVnd(report.totalIncome)}
                </Text>
              </View>
              <View
                style={[
                  styles.subMetricCard,
                  { backgroundColor: withHexAlpha(colors.surfaceAlt, 0.45), borderColor: colors.line },
                ]}
              >
                <Text style={{ fontSize: 12, color: colors.muted }}>Số dư ròng</Text>
                <Text
                  style={{
                    fontSize: 16,
                    fontFamily: FontFamily.bold,
                    color: parseScaledAmount(report.netBalance) >= 0n ? colors.ink : colors.error,
                    marginTop: 4,
                  }}
                >
                  {toVnd(report.netBalance)}
                </Text>
              </View>
            </View>
          </View>

          {/* SVG Category Donut */}
          {report.categorySpendings.length > 0 ? (
            <View style={{ alignItems: 'center', justifyContent: 'center', height: 220 }}>
              <Svg width={200} height={200} viewBox="0 0 200 200">
                <G rotation={-90} origin="100, 100">
                  {(() => {
                    // Tham số hình học vòng tròn SVG: bán kính 75px, chu vi 2*PI*r, xoay -90 độ bắt đầu từ đỉnh
                    const radius = 75;
                    const circumference = 2 * Math.PI * radius;
                    let cumulativePct = 0;
                    return report.categorySpendings.map((cs) => {
                      const strokeDasharray = `${(cs.percentage / 100) * circumference} ${circumference}`;
                      const strokeDashoffset = -(cumulativePct / 100) * circumference;
                      cumulativePct += cs.percentage;
                      return (
                        <Circle
                          key={cs.category.id}
                          cx={100}
                          cy={100}
                          r={radius}
                          stroke={intColorToHex(cs.category.colorValue)}
                          strokeWidth={24}
                          strokeDasharray={strokeDasharray}
                          strokeDashoffset={strokeDashoffset}
                          fill="transparent"
                        />
                      );
                    });
                  })()}
                </G>
              </Svg>
              <View style={styles.donutCenter}>
                <Text style={{ fontSize: 12, fontFamily: FontFamily.semiBold, color: colors.muted }}>
                  Tổng chi
                </Text>
                <Text style={{ fontSize: 15, fontFamily: FontFamily.extraBold, color: colors.ink }}>
                  {toVnd(report.totalExpense)}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Category Breakdown List */}
          <View style={{ paddingHorizontal: 16 }}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Chi tiêu theo danh mục</Text>
            <View
              style={[
                styles.panelCard,
                { backgroundColor: withHexAlpha(colors.surfaceAlt, 0.35), borderColor: colors.line },
              ]}
            >
              {report.categorySpendings.map((cs, idx) => {
                const catHex = intColorToHex(cs.category.colorValue);
                return (
                  <View
                    key={cs.category.id}
                    style={[
                      styles.catSpendRow,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={[styles.dot, { backgroundColor: catHex }]} />
                        <Text style={{ fontSize: 14, fontFamily: FontFamily.semiBold, color: colors.ink }}>
                          {cs.category.name}
                        </Text>
                        <Text style={{ fontSize: 12, color: colors.muted }}>
                          · {cs.transactionCount} GD
                        </Text>
                      </View>
                      <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
                        {toVnd(cs.amount)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
                      <View style={[styles.miniTrack, { backgroundColor: colors.surfaceAlt }]}>
                        <View
                          style={{
                            width: `${Math.min(100, cs.percentage)}%`,
                            height: '100%',
                            backgroundColor: catHex,
                            borderRadius: 999,
                          }}
                        />
                      </View>
                      <Text style={{ fontSize: 11, fontFamily: FontFamily.bold, color: colors.muted }}>
                        {cs.percentage.toFixed(1)}%
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Top 5 Expenses */}
          {report.topExpenses.length > 0 ? (
            <View style={{ paddingHorizontal: 16, gap: 8 }}>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>Top 5 khoản chi lớn nhất</Text>
              {report.topExpenses.map((tx, idx) => (
                <Pressable
                  key={tx.id}
                  onPress={() => router.push(`/transaction/${tx.id}`)}
                  style={[
                    styles.topItemCard,
                    { backgroundColor: colors.card, borderColor: colors.line },
                  ]}
                >
                  <View
                    style={[
                      styles.rankBadge,
                      { backgroundColor: idx < 3 ? colors.ink : colors.surfaceAlt },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontFamily: FontFamily.extraBold,
                        color: idx < 3 ? colors.background : colors.muted,
                      }}
                    >
                      #{idx + 1}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
                      {tx.merchant ?? tx.note ?? tx.category?.name ?? 'Giao dịch'}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>
                      {tx.category?.name ?? 'Khác'} · {toDisplayDate(tx.occurredAt)}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 14, fontFamily: FontFamily.extraBold, color: colors.error }}>
                    {toVnd(tx.amount)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {/* 6-Month Bar Trend */}
          <View style={{ paddingHorizontal: 16 }}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Xu hướng 6 tháng gần nhất</Text>
            <View
              style={[
                styles.trendCard,
                { backgroundColor: withHexAlpha(colors.surfaceAlt, 0.35), borderColor: colors.line },
              ]}
            >
              <View style={styles.barsRow}>
                {report.monthlyTrends.map((pt) => {
                  const exp = parseScaledAmount(pt.totalExpense);
                  const ratio = Number((exp * 100n) / maxTrendExpense) / 100;
                  const active = pt.month === report.month && pt.year === report.year;
                  return (
                    <View key={`${pt.year}-${pt.month}`} style={styles.barCol}>
                      <View style={styles.barWrap}>
                        <View
                          style={{
                            width: 18,
                            height: `${Math.max(4, Math.min(100, ratio * 100))}%`,
                            borderTopLeftRadius: 6,
                            borderTopRightRadius: 6,
                            backgroundColor: active ? colors.ink : withHexAlpha(colors.ink, 0.35),
                          }}
                        />
                      </View>
                      <Text
                        style={{
                          fontSize: 11,
                          fontFamily: active ? FontFamily.extraBold : FontFamily.medium,
                          color: active ? colors.ink : colors.muted,
                          marginTop: 6,
                        }}
                      >
                        {pt.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        </ScrollView>
      )}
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
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  monthBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  mainMetricCard: { padding: 20, borderRadius: AppRadius.lg, borderWidth: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  momBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: AppRadius.full,
  },
  subMetricCard: { flex: 1, padding: 16, borderRadius: AppRadius.md, borderWidth: 1 },
  donutCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontSize: 14, fontFamily: FontFamily.bold, marginBottom: 8 },
  panelCard: { padding: 16, borderRadius: AppRadius.lg, borderWidth: 1, gap: 10 },
  catSpendRow: { gap: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  miniTrack: { flex: 1, height: 6, borderRadius: 999, overflow: 'hidden' },
  topItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: AppRadius.md,
    borderWidth: 1,
  },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trendCard: {
    padding: 16,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
    height: 180,
    justifyContent: 'flex-end',
  },
  barsRow: { flexDirection: 'row', alignItems: 'flex-end', height: 130 },
  barCol: { flex: 1, alignItems: 'center', height: '100%' },
  barWrap: { flex: 1, justifyContent: 'flex-end' },
});
