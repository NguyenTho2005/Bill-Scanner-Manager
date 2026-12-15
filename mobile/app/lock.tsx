import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppLockStore } from '@/core/security/appLockStore';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily } from '@/core/theme/tokens';

// Màn hình khóa ứng dụng hỗ trợ xác thực sinh trắc học (vân tay/Face ID) và mã PIN dự phòng
export default function LockScreen() {
  // Khởi tạo state
  const { colors } = useAppTheme();
  const unlock = useAppLockStore((s) => s.unlock);
  const [pin, setPin] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [showPinFallback, setShowPinFallback] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  // Xử lý nghiệp vụ xác thực sinh trắc học khi người dùng yêu cầu hoặc mới mở màn hình
  const tryBiometric = useCallback(async () => {
    const { securityService } = await getAppContainer();
    const avail = await securityService.isBiometricAvailable();
    setBiometricAvailable(avail);
    if (!avail) {
      setShowPinFallback(true);
      return;
    }
    const res = await securityService.authenticateWithBiometric();
    if (res.status === 'success') {
      unlock();
    } else {
      setShowPinFallback(true);
    }
  }, [unlock]);

  useEffect(() => {
    let active = true;
    void getAppContainer().then(async ({ securityService }) => {
      const avail = await securityService.isBiometricAvailable();
      if (!active) return;
      setBiometricAvailable(avail);
      if (!avail) {
        setShowPinFallback(true);
        return;
      }
      const res = await securityService.authenticateWithBiometric();
      if (!active) return;
      if (res.status === 'success') {
        unlock();
      } else {
        setShowPinFallback(true);
      }
    });
    return () => {
      active = false;
    };
  }, [unlock]);

  // Xử lý sự kiện nhập từng chữ số PIN và đối chiếu hash khi đủ 4 số
  // Độ dài mã PIN khóa màn hình cố định 4 chữ số
  const handleDigit = async (digit: string) => {
    if (pin.length >= 4) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const next = pin + digit;
    setPin(next);
    setErrorText(null);

    if (next.length === 4) {
      const { securityService } = await getAppContainer();
      const ok = await securityService.verifyPin(next);
      if (ok) {
        unlock();
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setErrorText('Mã PIN không đúng');
        setPin('');
      }
    }
  };

  const handleBackspace = () => {
    if (pin.length > 0) {
      setPin((p) => p.slice(0, -1));
      setErrorText(null);
    }
  };

  // Hiển thị giao diện
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.headerBlock}>
        <View style={[styles.logoBox, { backgroundColor: colors.surfaceAlt }]}>
          <MaterialIcons name="account-balance-wallet" size={40} color={colors.ink} />
        </View>
        <Text style={[styles.title, { color: colors.ink }]}>BillTracker</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          {showPinFallback ? 'Nhập mã PIN' : 'Xác thực để tiếp tục'}
        </Text>
      </View>

      <View style={{ flex: 1 }} />

      {!showPinFallback ? (
        <View style={styles.bioSection}>
          <Pressable
            onPress={() => void tryBiometric()}
            style={[styles.bioButton, { backgroundColor: colors.ink }]}
          >
            <MaterialIcons name="fingerprint" size={22} color={colors.background} />
            <Text style={[styles.bioBtnText, { color: colors.background }]}>Xác thực</Text>
          </Pressable>
          <Pressable onPress={() => setShowPinFallback(true)} style={{ marginTop: 16 }}>
            <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
              Nhập mã PIN thay thế
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.pinSection}>
          <View style={styles.dotsRow}>
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length;
              return (
                <View
                  key={idx}
                  style={[
                    styles.dot,
                    {
                      borderColor: errorText ? colors.error : colors.ink,
                      backgroundColor: filled
                        ? errorText
                          ? colors.error
                          : colors.ink
                        : 'transparent',
                    },
                  ]}
                />
              );
            })}
          </View>
          {errorText ? (
            <Text style={[styles.errorText, { color: colors.error }]}>{errorText}</Text>
          ) : null}

          <View style={styles.numpad}>
            {[
              ['1', '2', '3'],
              ['4', '5', '6'],
              ['7', '8', '9'],
              ['', '0', 'DEL'],
            ].map((row, rIdx) => (
              <View key={rIdx} style={styles.padRow}>
                {row.map((key, cIdx) => {
                  if (!key) return <View key={cIdx} style={styles.padPlaceholder} />;
                  if (key === 'DEL') {
                    return (
                      <Pressable
                        key={cIdx}
                        onPress={handleBackspace}
                        style={styles.padPlaceholder}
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

          {biometricAvailable ? (
            <Pressable
              onPress={() => {
                setShowPinFallback(false);
                void tryBiometric();
              }}
              style={styles.bioSwitch}
            >
              <MaterialIcons name="fingerprint" size={20} color={colors.ink} />
              <Text style={{ color: colors.ink, fontFamily: FontFamily.semiBold }}>
                Dùng sinh trắc học
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 24, paddingBottom: 32 },
  headerBlock: { alignItems: 'center', marginTop: 48 },
  logoBox: {
    width: 80,
    height: 80,
    borderRadius: AppRadius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 22, fontFamily: FontFamily.bold, marginTop: 20 },
  subtitle: { fontSize: 16, fontFamily: FontFamily.regular, marginTop: 8 },
  bioSection: { alignItems: 'center', marginBottom: 48 },
  bioButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 24,
    paddingVertical: 15,
    borderRadius: AppRadius.control,
  },
  bioBtnText: { fontSize: 15, fontFamily: FontFamily.semiBold },
  pinSection: { alignItems: 'center', marginBottom: 16 },
  dotsRow: { flexDirection: 'row', marginBottom: 16 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, marginHorizontal: 8 },
  errorText: { fontSize: 14, marginBottom: 12, textAlign: 'center' },
  numpad: { gap: 12, marginTop: 12 },
  padRow: { flexDirection: 'row', gap: 20, justifyContent: 'center' },
  padKey: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padPlaceholder: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padText: { fontSize: 20, fontFamily: FontFamily.semiBold },
  bioSwitch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 24,
    paddingVertical: 8,
  },
});
