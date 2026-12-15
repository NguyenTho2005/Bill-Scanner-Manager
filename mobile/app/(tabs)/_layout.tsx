import React from 'react';
import { Tabs } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { FontFamily } from '@/core/theme/tokens';

// Thanh điều hướng 4 tab chính: Giao dịch, Ngân sách, Báo cáo và Cài đặt
export default function TabsLayout() {
  const { colors } = useAppTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.line,
          borderTopWidth: 1,
          elevation: 0,
          height: 68,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontFamily: FontFamily.semiBold,
          fontSize: 12,
        },
      }}
    >
      <Tabs.Screen
        name="feed"
        options={{
          title: 'Giao dịch',
          tabBarIcon: ({ color }) => (
            <MaterialIcons name="photo-library" size={24} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="budget"
        options={{
          title: 'Ngân sách',
          tabBarIcon: ({ color }) => (
            <MaterialIcons name="pie-chart" size={24} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: 'Báo cáo',
          tabBarIcon: ({ color }) => (
            <MaterialIcons name="bar-chart" size={24} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Cài đặt',
          tabBarIcon: ({ color }) => (
            <MaterialIcons name="settings" size={24} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
