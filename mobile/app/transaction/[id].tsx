import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, intColorToHex, withHexAlpha } from '@/core/theme/tokens';
import { toDisplayDateTime } from '@/core/utils/date';
import { toVnd } from '@/core/utils/money';
import type { ParsedLineItem } from '@/features/receipt-scan/domain/entities/receipt';
import type { Transaction } from '@/features/transaction/domain/entities/types';
import { CategoryIcon } from '@/shared/components/CategoryIcon';

const SOURCE_LABELS: Record<string, string> = {
  product_snap: 'Chụp sản phẩm (AI)',
  receipt_scan: 'Quét hóa đơn (OCR)',
  manual: 'Nhập thủ công',
  import: 'Nhập từ file',
  recurring: 'Giao dịch định kỳ',
};

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Tiền mặt',
  card: 'Thẻ ngân hàng',
  transfer: 'Chuyển khoản',
  ewallet: 'Ví điện tử',
  other: 'Khác',
};

// Màn hình xem chi tiết hóa đơn/giao dịch kèm ảnh chụp, danh sách món hàng và nút sửa/xóa
export default function TransactionDetailScreen() {
  // Khởi tạo state
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const router = useRouter();
  const [tx, setTx] = useState<Transaction | null>(null);
  const [lineItems, setLineItems] = useState<ParsedLineItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Lấy dữ liệu chi tiết giao dịch và các dòng món hàng (nếu là hóa đơn OCR)
  const load = useCallback(async () => {
    if (!id) return;
    const { transactionRepo } = await getAppContainer();
    const found = await transactionRepo.getTransactionById(id);
    setTx(found);
    if (found) {
      setLineItems(await transactionRepo.getReceiptLineItems(found.id));
    }
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Xử lý sự kiện xóa mềm giao dịch sau khi người dùng xác nhận
  const handleDelete = () => {
    if (!tx) return;
    Alert.alert('Xác nhận xóa', 'Giao dịch sẽ được xóa khỏi danh sách.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          const { transactionRepo } = await getAppContainer();
          await transactionRepo.deleteTransaction(tx.id);
          router.back();
        },
      },
    ]);
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator style={{ marginTop: 64 }} color={colors.ink} />
      </SafeAreaView>
    );
  }

  if (!tx) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
          <Pressable onPress={() => router.back()} style={styles.iconBtn}>
            <MaterialIcons name="arrow-back" size={24} color={colors.ink} />
          </Pressable>
          <Text style={[styles.appBarTitle, { color: colors.ink }]}>Chi tiết giao dịch</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.muted }}>Không tìm thấy giao dịch</Text>
        </View>
      </SafeAreaView>
    );
  }

  const catHex = intColorToHex(tx.category?.colorValue ?? 0xff9e9e9e);
  const isExpense = tx.type === 'expense';

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.ink} />
        </Pressable>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>Chi tiết giao dịch</Text>
        <Pressable onPress={handleDelete} style={styles.iconBtn}>
          <MaterialIcons name="delete-outline" size={24} color={colors.error} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={[styles.badge, { backgroundColor: withHexAlpha(catHex, 0.157) }]}>
          <CategoryIcon icon={tx.category?.icon ?? 'more_horiz'} size={32} color={catHex} />
        </View>
        <Text style={{ fontSize: 16, fontFamily: FontFamily.semiBold, color: colors.ink, marginTop: 12 }}>
          {tx.category?.name ?? 'Khác'}
        </Text>
        {tx.merchant ? (
          <Text style={{ fontSize: 14, color: colors.muted, marginTop: 4 }}>{tx.merchant}</Text>
        ) : null}

        <Text
          style={{
            fontSize: 26,
            fontFamily: FontFamily.extraBold,
            color: isExpense ? colors.error : colors.ink,
            marginTop: 16,
          }}
        >
          {isExpense ? '-' : '+'}
          {toVnd(tx.amount)}
        </Text>

        {tx.media?.compressedPath || tx.media?.thumbnailPath ? (
          <Image
            source={{ uri: tx.media.compressedPath || tx.media.thumbnailPath }}
            style={styles.photo}
            resizeMode="cover"
          />
        ) : null}

        <View style={[styles.metaCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <MetaRow label="Thời gian" value={toDisplayDateTime(tx.occurredAt)} />
          {tx.paymentMethod ? (
            <MetaRow
              label="Phương thức"
              value={PAYMENT_LABELS[tx.paymentMethod] ?? tx.paymentMethod}
            />
          ) : null}
          <MetaRow label="Nguồn ghi nhận" value={SOURCE_LABELS[tx.source] ?? tx.source} />
          {tx.note ? <MetaRow label="Ghi chú" value={tx.note} /> : null}
          <MetaRow
            label="Quyền riêng tư"
            value={tx.isShared ? 'Chia sẻ với nhóm' : 'Riêng tư'}
          />
          {tx.createdByName ? <MetaRow label="Người tạo" value={tx.createdByName} /> : null}
        </View>

        {lineItems.length > 0 ? (
          <View style={[styles.metaCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink, marginBottom: 8 }}>
              Món hàng trong hóa đơn ({lineItems.length})
            </Text>
            {lineItems.map((li, i) => (
              <View
                key={li.id ?? i}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingVertical: 6,
                  borderTopWidth: i > 0 ? 1 : 0,
                  borderTopColor: colors.line,
                }}
              >
                <Text style={{ color: colors.ink, flex: 1 }}>
                  {li.quantity ? `${li.quantity}x ` : ''}
                  {li.name}
                </Text>
                <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                  {toVnd(li.total)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        <Pressable
          onPress={() => router.push(`/transaction/edit?id=${tx.id}`)}
          style={[styles.editBtn, { borderColor: colors.line }]}
        >
          <MaterialIcons name="edit" size={20} color={colors.ink} />
          <Text style={{ fontSize: 15, fontFamily: FontFamily.semiBold, color: colors.ink }}>
            Chỉnh sửa giao dịch
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function MetaRow({ label, value }: { readonly label: string; readonly value: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.metaRow, { borderBottomColor: colors.line }]}>
      <Text style={{ fontSize: 13, color: colors.muted }}>{label}</Text>
      <Text
        style={{
          fontSize: 14,
          fontFamily: FontFamily.semiBold,
          color: colors.ink,
          maxWidth: '60%',
          textAlign: 'right',
        }}
      >
        {value}
      </Text>
    </View>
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
  body: { padding: 16, alignItems: 'center', gap: 12 },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: 180, borderRadius: AppRadius.lg, marginTop: 12 },
  metaCard: {
    width: '100%',
    borderRadius: AppRadius.card,
    borderWidth: 1,
    padding: 16,
    marginTop: 12,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  editBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: AppRadius.control,
    borderWidth: 1,
    marginTop: 12,
  },
});
