import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppLockStore } from '@/core/security/appLockStore';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily } from '@/core/theme/tokens';

// Màn hình thiết lập mới hoặc đổi mã PIN 4 chữ số (nhập 2 lần để xác nhận)
export default function SetupPinScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const router = useRouter();
  const setLockEnabled = useAppLockStore((s) => s.setLockEnabled);
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [firstPin, setFirstPin] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Xử lý sự kiện nhập mã PIN qua 2 bước (nhập mới và xác nhận lại) rồi lưu vào SecureStore
  const handleDigit = async (digit: string) => {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError(null);

    if (next.length === 4) {
      if (step === 'enter') {
        setFirstPin(next);
        setPin('');
        setStep('confirm');
      } else {
        if (next !== firstPin) {
          setError('Mã PIN xác nhận không khớp. Vui lòng thử lại.');
          setFirstPin('');
          setPin('');
          setStep('enter');
          return;
        }
        const { securityService } = await getAppContainer();
        await securityService.setPin(next);
        await securityService.setLockEnabled(true);
        setLockEnabled(true);
        Alert.alert('Thành công', 'Đã thiết lập mã PIN 4 chữ số.');
        router.back();
      }
    }
  };

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.appBar, { borderBottomColor: colors.line }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <MaterialIcons name="close" size={24} color={colors.ink} />
        </Pressable>
        <Text style={[styles.appBarTitle, { color: colors.ink }]}>Thiết lập mã PIN</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.body}>
        <Text style={[styles.prompt, { color: colors.ink }]}>
          {step === 'enter' ? 'Nhập mã PIN 4 chữ số mới' : 'Nhập lại mã PIN để xác nhận'}
        </Text>
        <View style={styles.dotsRow}>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  borderColor: error ? colors.error : colors.ink,
                  backgroundColor: i < pin.length ? colors.ink : 'transparent',
                },
              ]}
            />
          ))}
        </View>
        {error ? <Text style={{ color: colors.error, marginBottom: 16 }}>{error}</Text> : null}

        <View style={styles.numpad}>
          {[
            ['1', '2', '3'],
            ['4', '5', '6'],
            ['7', '8', '9'],
            ['', '0', 'DEL'],
          ].map((row, rIdx) => (
            <View key={rIdx} style={styles.padRow}>
              {row.map((key, cIdx) => {
                if (!key) return <View key={cIdx} style={styles.padEmpty} />;
                if (key === 'DEL') {
                  return (
                    <Pressable
                      key={cIdx}
                      onPress={() => setPin((p) => p.slice(0, -1))}
                      style={styles.padEmpty}
                    >
                      <MaterialIcons name="backspace" size={24} color={colors.ink} />
                    </Pressable>
                  );
                }
                return (
                  <Pressable
                    key={cIdx}
                    onPress={() => void handleDigit(key)}
                    style={[styles.padKey, { backgroundColor: colors.surfaceAlt }]}
                  >
                    <Text style={[styles.padText, { color: colors.ink }]}>{key}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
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
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  appBarTitle: { fontSize: 18, fontFamily: FontFamily.bold },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  prompt: { fontSize: 16, fontFamily: FontFamily.semiBold, marginBottom: 24 },
  dotsRow: { flexDirection: 'row', gap: 16, marginBottom: 24 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  numpad: { gap: 12, marginTop: 12 },
  padRow: { flexDirection: 'row', gap: 20, justifyContent: 'center' },
  padKey: {
    width: 72,
    height: 72,
    borderRadius: AppRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padEmpty: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  padText: { fontSize: 20, fontFamily: FontFamily.semiBold },
});
