import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, intColorToHex, withHexAlpha } from '@/core/theme/tokens';
import { toDayKey, toDisplayTime, toRelativeLabel } from '@/core/utils/date';
import { formatCanonicalDecimal, parseScaledAmount, toVnd } from '@/core/utils/money';
import { AssistantPopup } from '@/features/assistant/presentation/AssistantOverlay';
import type { Category, Transaction } from '@/features/transaction/domain/entities/types';
import {
  parseVietnameseTransactionQuery,
  resolveCategoryIdFromKeyword,
} from '@/features/transaction/domain/vietnameseQueryParser';
import { ActionBottomSheet } from '@/shared/components/ActionBottomSheet';
import { CategoryIcon } from '@/shared/components/CategoryIcon';

// Màn hình danh sách và lưới ảnh giao dịch chính kèm tìm kiếm, lọc và trợ lý nổi
export default function VisualFeedScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [isGrid, setIsGrid] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);

  // Lấy dữ liệu: nạp danh mục, phân tích truy vấn tìm kiếm tiếng Việt và lọc hóa đơn từ SQLite
  const loadData = useCallback(async () => {
    const container = await getAppContainer();
    const cats = await container.categoryRepo.getAllCategories();
    setCategories(cats);

    const parsed = searchText.trim() ? parseVietnameseTransactionQuery(searchText) : null;
    const inferredCat =
      parsed && !selectedCatId && parsed.keyword
        ? resolveCategoryIdFromKeyword(parsed.keyword, cats)
        : null;

    const txs = await container.transactionRepo.getTransactions({
      categoryId: selectedCatId ?? inferredCat,
      startDate: parsed?.startDate ?? null,
      endDate: parsed?.endDate ?? null,
      minAmount: parsed?.minAmount ?? null,
      maxAmount: parsed?.maxAmount ?? null,
      searchQuery: inferredCat ? null : (parsed?.keyword || searchText.trim() || null),
    });
    setTransactions(txs);
    setLoading(false);
    setRefreshing(false);
  }, [selectedCatId, searchText]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  // Xử lý nghiệp vụ: tính tổng chi, tổng thu, số dư tháng và gom nhóm giao dịch theo ngày
  // Monthly stats header
  const now = new Date();
  let monthExpense = 0n;
  let monthIncome = 0n;
  for (const t of transactions) {
    if (
      t.occurredAt.getFullYear() === now.getFullYear() &&
      t.occurredAt.getMonth() === now.getMonth()
    ) {
      const scaled = parseScaledAmount(t.amount);
      if (t.type === 'expense') monthExpense += scaled;
      else monthIncome += scaled;
    }
  }
  const monthBalance = monthIncome - monthExpense;

  // Group timeline by day
  const dayGroups = React.useMemo(() => {
    const map = new Map<string, { label: string; items: Transaction[]; net: bigint }>();
    for (const tx of transactions) {
      const key = toDayKey(tx.occurredAt);
      const group = map.get(key) ?? {
        label: toRelativeLabel(tx.occurredAt),
        items: [],
        net: 0n,
      };
      group.items.push(tx);
      const amt = parseScaledAmount(tx.amount);
      group.net += tx.type === 'expense' ? -amt : amt;
      map.set(key, group);
    }
    return [...map.entries()];
  }, [transactions]);

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>BillTracker</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Pressable
            onPress={() => router.push('/recurring')}
            accessibilityLabel="Giao dịch định kỳ"
            style={styles.headerBtn}
          >
            <MaterialIcons name="repeat" size={22} color={colors.ink} />
          </Pressable>
          <Pressable
            onPress={() => setIsGrid((g) => !g)}
            accessibilityLabel={isGrid ? 'Dạng danh sách' : 'Dạng lưới ảnh'}
            style={styles.headerBtn}
          >
            <MaterialIcons
              name={isGrid ? 'view-list' : 'grid-view'}
              size={24}
              color={colors.ink}
            />
          </Pressable>
        </View>
      </View>

      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadData();
            }}
          />
        }
        contentContainerStyle={{ paddingBottom: 110 }}
      >
        {/* Stats Header */}
        <View
          style={[
            styles.statsCard,
            {
              backgroundColor: withHexAlpha(colors.surfaceAlt, 0.35),
              borderColor: withHexAlpha(colors.line, 0.4),
            },
          ]}
        >
          <View style={styles.statsTopRow}>
            <Text style={{ fontSize: 14, fontFamily: FontFamily.semiBold, color: colors.muted }}>
              Số dư tháng này
            </Text>
            <Text
              style={{
                fontSize: 18,
                fontFamily: FontFamily.extraBold,
                color: monthBalance >= 0n ? colors.ink : colors.error,
              }}
            >
              {toVnd(formatCanonicalDecimal(monthBalance))}
            </Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <View style={styles.statsBottomRow}>
            <View style={styles.statCol}>
              <View
                style={[
                  styles.statCircle,
                  { backgroundColor: withHexAlpha(colors.errorContainer, 0.5) },
                ]}
              >
                <MaterialIcons name="arrow-upward" size={18} color={colors.error} />
              </View>
              <View>
                <Text style={{ fontSize: 12, color: colors.muted }}>Chi tiêu</Text>
                <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.error }}>
                  {toVnd(monthExpense)}
                </Text>
              </View>
            </View>
            <View style={[styles.vertDivider, { backgroundColor: colors.line }]} />
            <View style={styles.statCol}>
              <View
                style={[styles.statCircle, { backgroundColor: withHexAlpha(colors.ink, 0.12) }]}
              >
                <MaterialIcons name="arrow-downward" size={18} color={colors.ink} />
              </View>
              <View>
                <Text style={{ fontSize: 12, color: colors.muted }}>Thu nhập</Text>
                <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
                  {toVnd(monthIncome)}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Quick Demo Actions (1-tap VietQR + Multi-Expense) */}
        <View style={styles.quickActionRow}>
          <Pressable
            onPress={() => router.push('/qr-scan')}
            style={[
              styles.quickActionBtn,
              {
                backgroundColor: colors.ink,
              },
            ]}
          >
            <MaterialIcons name="qr-code-scanner" size={18} color={colors.background} />
            <Text style={{ fontSize: 13, fontFamily: FontFamily.bold, color: colors.background }}>
              Quét VietQR
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/multi-expense')}
            style={[
              styles.quickActionBtn,
              {
                backgroundColor: colors.card,
                borderColor: colors.line,
                borderWidth: 1,
              },
            ]}
          >
            <MaterialIcons name="bolt" size={18} color={colors.brandAccent} />
            <Text style={{ fontSize: 13, fontFamily: FontFamily.bold, color: colors.ink }}>
              Nhập đa giao dịch
            </Text>
          </Pressable>
        </View>

        {/* Search Bar + Category Filter Chips */}
        <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
          <View
            style={[
              styles.searchPill,
              { backgroundColor: withHexAlpha(colors.surfaceAlt, 0.5) },
            ]}
          >
            <MaterialIcons name="search" size={20} color={colors.muted} />
            <TextInput
              value={searchText}
              onChangeText={setSearchText}
              placeholder="Tìm cửa hàng, món đồ, trên 200k..."
              placeholderTextColor={colors.muted}
              style={[styles.searchInput, { color: colors.ink }]}
            />
            {searchText ? (
              <Pressable onPress={() => setSearchText('')}>
                <MaterialIcons name="close" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={[{ id: '__all__', name: 'Tất cả', colorValue: 0xff111113 }, ...categories]}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8, marginBottom: 12 }}
          renderItem={({ item }) => {
            const isAll = item.id === '__all__';
            const selected = isAll ? selectedCatId === null : selectedCatId === item.id;
            return (
              <Pressable
                onPress={() => setSelectedCatId(isAll ? null : item.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: selected ? colors.ink : colors.background,
                    borderColor: selected ? colors.ink : colors.line,
                  },
                ]}
              >
                {!isAll ? (
                  <View
                    style={[
                      styles.chipDot,
                      { backgroundColor: intColorToHex(item.colorValue) },
                    ]}
                  />
                ) : null}
                <Text
                  style={{
                    fontSize: 12,
                    fontFamily: FontFamily.semiBold,
                    color: selected ? colors.background : colors.ink,
                  }}
                >
                  {item.name}
                </Text>
              </Pressable>
            );
          }}
        />

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.ink} />
        ) : transactions.length === 0 ? (
          <View style={styles.emptyBox}>
            <MaterialIcons name="photo-library" size={64} color={colors.muted} />
            <Text style={[styles.emptyTitle, { color: colors.ink }]}>
              Không có giao dịch nào
            </Text>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>
              Chụp món đồ hoặc quét hóa đơn ngay!
            </Text>
            <Pressable
              onPress={() => router.push('/transaction/edit')}
              style={[styles.emptyCta, { backgroundColor: colors.ink }]}
            >
              <MaterialIcons name="add" size={18} color={colors.background} />
              <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>
                Thêm giao dịch
              </Text>
            </Pressable>
          </View>
        ) : isGrid ? (
          <View style={styles.gridWrap}>
            {transactions.map((tx) => {
              const catHex = intColorToHex(tx.category?.colorValue ?? 0xff9e9e9e);
              const isExpense = tx.type === 'expense';
              return (
                <Pressable
                  key={tx.id}
                  onPress={() => router.push(`/transaction/${tx.id}`)}
                  style={[
                    styles.gridCard,
                    {
                      borderColor: withHexAlpha(colors.line, 0.5),
                      backgroundColor: withHexAlpha(catHex, 0.1),
                    },
                  ]}
                >
                  {tx.media?.thumbnailPath ? (
                    <Image
                      source={{ uri: tx.media.thumbnailPath }}
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.gridFallbackCenter}>
                      <CategoryIcon
                        icon={tx.category?.icon ?? 'more_horiz'}
                        size={42}
                        color={withHexAlpha(catHex, 0.45)}
                      />
                    </View>
                  )}

                  <View style={styles.gridTopBadge}>
                    <MaterialIcons
                      name={
                        tx.source === 'product_snap'
                          ? 'camera-alt'
                          : tx.source === 'receipt_scan'
                            ? 'receipt'
                            : 'edit'
                      }
                      size={11}
                      color="#FFFFFF"
                    />
                    <Text style={styles.gridBadgeText} numberOfLines={1}>
                      {tx.category?.name ?? 'Khác'}
                    </Text>
                  </View>

                  <View style={styles.gridBottomOverlay}>
                    {tx.merchant ? (
                      <Text style={styles.gridMerchant} numberOfLines={1}>
                        {tx.merchant}
                      </Text>
                    ) : null}
                    <Text
                      style={[
                        styles.gridAmount,
                        { color: isExpense ? '#FF8A80' : '#B9F6CA' },
                      ]}
                    >
                      {isExpense ? '-' : '+'}
                      {toVnd(tx.amount)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={{ paddingHorizontal: 16, gap: 12 }}>
            {dayGroups.map(([dayKey, grp]) => (
              <View key={dayKey}>
                <View style={styles.dayHeader}>
                  <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.muted }}>
                    {grp.label}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      fontFamily: FontFamily.semiBold,
                      color: grp.net < 0n ? colors.error : colors.ink,
                    }}
                  >
                    {toVnd(formatCanonicalDecimal(grp.net))}
                  </Text>
                </View>
                <View
                  style={[
                    styles.dayCard,
                    { backgroundColor: colors.card, borderColor: colors.line },
                  ]}
                >
                  {grp.items.map((tx, idx) => {
                    const catHex = intColorToHex(tx.category?.colorValue ?? 0xff9e9e9e);
                    const isExpense = tx.type === 'expense';
                    return (
                      <Pressable
                        key={tx.id}
                        onPress={() => router.push(`/transaction/${tx.id}`)}
                        style={[
                          styles.listRow,
                          idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line },
                        ]}
                      >
                        <View
                          style={[
                            styles.rowIcon,
                            { backgroundColor: withHexAlpha(catHex, 0.157) },
                          ]}
                        >
                          <CategoryIcon
                            icon={tx.category?.icon ?? 'more_horiz'}
                            size={20}
                            color={catHex}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}
                          >
                            {tx.merchant ?? tx.category?.name ?? 'Giao dịch'}
                          </Text>
                          <Text style={{ fontSize: 12, color: colors.muted }}>
                            {toDisplayTime(tx.occurredAt)}
                          </Text>
                        </View>
                        <Text
                          style={{
                            fontSize: 15,
                            fontFamily: FontFamily.bold,
                            color: isExpense ? colors.error : colors.ink,
                          }}
                        >
                          {isExpense ? '-' : '+'}
                          {toVnd(tx.amount)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Floating Assistant Bubble */}
      <Pressable
        onPress={() => setShowAssistant(true)}
        accessibilityLabel="Mở trợ lý chi tiêu"
        style={[
          styles.assistantBubble,
          { backgroundColor: colors.ink, borderColor: colors.background },
        ]}
      >
        <MaterialIcons name="auto-awesome" size={24} color={colors.background} />
        <View style={[styles.onlineDot, { backgroundColor: colors.success, borderColor: colors.background }]} />
      </Pressable>

      {/* Main Add FAB */}
      <Pressable
        onPress={() => setShowAddSheet(true)}
        accessibilityLabel="Thêm giao dịch"
        style={[styles.fab, { backgroundColor: colors.ink }]}
      >
        <MaterialIcons name="add" size={28} color={colors.background} />
      </Pressable>

      <ActionBottomSheet
        visible={showAddSheet}
        title="Thêm giao dịch mới"
        onClose={() => setShowAddSheet(false)}
        options={[
          {
            id: 'qr_scan',
            title: 'Quét VietQR / QR Hóa đơn',
            subtitle: '100% offline · Tự điền số tiền & cửa hàng',
            icon: 'qr-code-scanner',
            iconColor: colors.brandAccent,
            onPress: () => {
              setShowAddSheet(false);
              router.push('/qr-scan');
            },
          },
          {
            id: 'multi_expense',
            title: 'Nhập nhanh đa giao dịch',
            subtitle: 'Nhập 1 câu hoặc đọc micro để tách nhiều khoản',
            icon: 'bolt',
            iconColor: colors.warning,
            onPress: () => {
              setShowAddSheet(false);
              router.push('/multi-expense');
            },
          },
          {
            id: 'product_snap',
            title: 'Chụp sản phẩm',
            subtitle: 'Cloud AI nhận diện món đồ (opt-in)',
            icon: 'camera-alt',
            iconColor: colors.deepOrange,
            onPress: () => {
              setShowAddSheet(false);
              router.push('/product-snap');
            },
          },
          {
            id: 'receipt_scan',
            title: 'Quét hóa đơn',
            subtitle: 'Cloud AI đọc hóa đơn chi tiết (opt-in)',
            icon: 'receipt-long',
            iconColor: colors.indigo,
            onPress: () => {
              setShowAddSheet(false);
              router.push('/receipt-scan');
            },
          },
          {
            id: 'manual',
            title: 'Nhập thủ công',
            subtitle: 'Tự điền số tiền & danh mục',
            icon: 'edit-note',
            iconColor: colors.teal,
            onPress: () => {
              setShowAddSheet(false);
              router.push('/transaction/edit');
            },
          },
        ]}
      />

      <AssistantPopup
        visible={showAssistant}
        onClose={() => setShowAssistant(false)}
        onTransactionCreated={() => void loadData()}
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
    paddingHorizontal: 20,
    height: 56,
    borderBottomWidth: 1,
  },
  appBarTitle: { fontSize: 20, fontFamily: FontFamily.extraBold },
  headerBtn: { padding: 8 },
  statsCard: {
    margin: 16,
    padding: 18,
    borderRadius: AppRadius.lg,
    borderWidth: 1,
  },
  statsTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  divider: { height: 1, marginVertical: 14 },
  statsBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statCol: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  statCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vertDivider: { width: 1, height: 32, marginHorizontal: 12 },
  quickActionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  quickActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: AppRadius.control,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: AppRadius.full,
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: AppRadius.full,
    borderWidth: 1,
  },
  chipDot: { width: 10, height: 10, borderRadius: 5 },
  emptyBox: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontFamily: FontFamily.semiBold, marginTop: 12 },
  emptyCta: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: AppRadius.control,
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 12,
  },
  // Tỉ lệ khung thẻ ảnh (aspectRatio 0.85, rộng 48% tạo lưới 2 cột)
  gridCard: {
    width: '48%',
    aspectRatio: 0.85,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  gridFallbackCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  gridTopBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.627)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: AppRadius.full,
    maxWidth: '85%',
  },
  gridBadgeText: { fontSize: 10, fontFamily: FontFamily.semiBold, color: '#FFFFFF' },
  gridBottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 10,
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  gridMerchant: { fontSize: 12, fontFamily: FontFamily.semiBold, color: '#FFFFFF' },
  gridAmount: { fontSize: 14, fontFamily: FontFamily.extraBold, marginTop: 2 },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  dayCard: {
    borderRadius: AppRadius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    width: 56,
    height: 56,
    borderRadius: AppRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assistantBubble: {
    position: 'absolute',
    right: 16,
    bottom: 84,
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
});
