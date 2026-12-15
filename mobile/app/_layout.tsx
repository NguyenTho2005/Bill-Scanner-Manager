import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, type AppStateStatus, View } from 'react-native';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Inter_900Black,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getAppContainer } from '@/core/di/container';
import { useAppLockStore } from '@/core/security/appLockStore';
import { ThemeProvider, useAppTheme } from '@/core/theme/ThemeProvider';

// Điều hướng gốc: kiểm tra khóa bảo mật, thực thi lịch định kỳ và đồng bộ trạng thái AppState
function RootNavigator() {
  const { isDark, colors } = useAppTheme();
  const router = useRouter();
  const segments = useSegments();
  const { isUnlocked, initialized, setInitialized, lock } = useAppLockStore();
  const [ready, setReady] = useState(false);

  // Khởi tạo ứng dụng: kiểm tra trạng thái khóa, chạy quy tắc định kỳ và cảnh báo ngân sách
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const container = await getAppContainer();
        const lockEnabled = await container.securityService.isLockEnabled();
        if (!cancelled) {
          setInitialized(!lockEnabled, lockEnabled);
          setReady(true);
        }
        // Idempotently execute due recurring rules on startup (PRD §4.9)
        await container.recurringExecutor.checkAndRunDueRules().catch(() => 0);
        // Check budget alerts on startup
        await container.budgetRepo.checkAndTriggerAlerts().catch(() => {});
      } catch {
        if (!cancelled) {
          setInitialized(true, false);
          setReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setInitialized]);

  // Xử lý vòng đời ứng dụng: tự khóa khi vào nền và chạy quy tắc định kỳ khi quay lại
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        const container = await getAppContainer().catch(() => null);
        if (container && (await container.securityService.isLockEnabled())) {
          lock();
        }
      } else if (nextState === 'active') {
        const container = await getAppContainer().catch(() => null);
        if (container) {
          await container.recurringExecutor.checkAndRunDueRules().catch(() => 0);
        }
      }
    });
    return () => sub.remove();
  }, [lock]);

  // Điều hướng giữa màn hình khóa và luồng chính dựa trên trạng thái mở khóa
  useEffect(() => {
    if (!ready || !initialized) return;
    const inLock = segments[0] === 'lock';
    if (!isUnlocked && !inLock) {
      router.replace('/lock');
    } else if (isUnlocked && inLock) {
      router.replace('/(tabs)/feed');
    }
  }, [ready, initialized, isUnlocked, segments, router]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator color={colors.ink} size="large" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="lock" options={{ gestureEnabled: false }} />
        <Stack.Screen name="setup-pin" options={{ presentation: 'modal' }} />
        <Stack.Screen name="product-snap" />
        <Stack.Screen name="receipt-scan" />
        <Stack.Screen name="qr-scan" />
        <Stack.Screen name="multi-expense" />
        <Stack.Screen name="transaction/[id]" />
        <Stack.Screen name="transaction/edit" />
        <Stack.Screen name="budget/edit" />
        <Stack.Screen name="households" />
        <Stack.Screen name="recurring/index" />
        <Stack.Screen name="recurring/edit" />
      </Stack>
    </>
  );
}

// Component gốc nạp font chữ Inter và bọc SafeAreaProvider / ThemeProvider
export default function RootLayout() {
  useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
  });

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <RootNavigator />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
