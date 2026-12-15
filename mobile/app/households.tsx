import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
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
import { AppRadius, FontFamily } from '@/core/theme/tokens';
import type { Household } from '@/features/households/domain/entities/household';

// Màn hình quản lý nhóm hộ gia đình: tạo nhóm mới, tham gia bằng mã mời và xem thành viên
export default function HouseholdBudgetScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();
  const [households, setHouseholds] = useState<Household[]>([]);
  const [newName, setNewName] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  // Lấy dữ liệu danh sách nhóm hộ gia đình từ cache cục bộ
  const load = useCallback(async () => {
    const { householdRepo } = await getAppContainer();
    setHouseholds(await householdRepo.listLocalHouseholds());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Xử lý sự kiện tạo nhóm mới hoặc tham gia nhóm qua API đám mây
  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const { householdRepo } = await getAppContainer();
      await householdRepo.createCloudHousehold(newName.trim());
      setNewName('');
      await load();
    } catch (err) {
      Alert.alert(
        'Yêu cầu kết nối đám mây',
        err instanceof Error ? err.message : 'Vui lòng bật đồng bộ đám mây trong Cài đặt.',
      );
    }
  };

  const handleJoin = async () => {
    if (!inviteCode.trim()) return;
    try {
      const { householdRepo } = await getAppContainer();
      await householdRepo.acceptInvite(inviteCode.trim());
      setInviteCode('');
      await load();
    } catch (err) {
      Alert.alert(
        'Không thể tham gia nhóm',
        err instanceof Error ? err.message : 'Mã mời không hợp lệ.',
      );
    }
  };

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors.ink} />
        </Pressable>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>Ngân sách chung & Gia đình</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={{ fontSize: 15, fontFamily: FontFamily.bold, color: colors.ink }}>
            Quyền riêng tư nhóm gia đình
          </Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>
            Chỉ giao dịch được bật &ldquo;Chia sẻ với nhóm&rdquo; (is_shared = true) mới hiển thị cho
            thành viên khác. Chi tiêu cá nhân luôn được giữ riêng tư.
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line, gap: 10 }]}>
          <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
            Tạo nhóm mới
          </Text>
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder="Tên nhóm (VD: Gia đình nhỏ)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.line }]}
          />
          <Pressable
            onPress={() => void handleCreate()}
            style={[styles.btn, { backgroundColor: colors.ink }]}
          >
            <Text style={{ color: colors.background, fontFamily: FontFamily.semiBold }}>Tạo nhóm</Text>
          </Pressable>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line, gap: 10 }]}>
          <Text style={{ fontSize: 14, fontFamily: FontFamily.bold, color: colors.ink }}>
            Tham gia bằng mã mời
          </Text>
          <TextInput
            value={inviteCode}
            onChangeText={setInviteCode}
            placeholder="Nhập mã mời (VD: BT-XXXXXX)"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.line }]}
          />
          <Pressable
            onPress={() => void handleJoin()}
            style={[styles.btn, { borderColor: colors.line, borderWidth: 1 }]}
          >
            <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>Tham gia</Text>
          </Pressable>
        </View>

        {households.map((hh) => (
          <View
            key={hh.id}
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line, gap: 8 }]}
          >
            <Text style={{ fontSize: 16, fontFamily: FontFamily.bold, color: colors.ink }}>
              {hh.name}
            </Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {hh.members.length} thành viên
            </Text>
            {hh.members.map((m) => (
              <Text key={m.userId} style={{ fontSize: 13, color: colors.ink }}>
                • {m.displayName ?? m.userId} ({m.role})
              </Text>
            ))}
          </View>
        ))}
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
  card: { padding: 16, borderRadius: AppRadius.card, borderWidth: 1 },
  input: {
    borderWidth: 1,
    borderRadius: AppRadius.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  btn: {
    paddingVertical: 12,
    borderRadius: AppRadius.control,
    alignItems: 'center',
  },
});
