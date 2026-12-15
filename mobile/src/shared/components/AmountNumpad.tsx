import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, TypeScale } from '@/core/theme/tokens';
import { toVnd } from '@/core/utils/money';

interface AmountNumpadProps {
  readonly amount: number;
  readonly onAmountChanged: (val: number) => void;
  readonly maxDigits?: number;
}

const ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['000', '0', 'BACKSPACE'],
];

// Bàn phím số nhập tiền VND nhanh có phản hồi xúc giác (haptic) và phím "000"
// Giới hạn mặc định maxDigits = 11 chữ số (tối đa hàng chục tỷ VND)
export function AmountNumpad({
  amount,
  onAmountChanged,
  maxDigits = 11,
}: AmountNumpadProps) {
  const { colors } = useAppTheme();

  const handleKeyPress = (key: string) => {
    if (key === 'BACKSPACE') {
      void Haptics.selectionAsync().catch(() => {});
      const s = String(Math.floor(amount));
      if (s.length <= 1) {
        onAmountChanged(0);
      } else {
        onAmountChanged(Number.parseInt(s.slice(0, -1), 10) || 0);
      }
      return;
    }

    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    // Phím "000" chỉ hoạt động khi số tiền hiện tại khác 0 để tránh dãy số 0 vô nghĩa
    if (key === '000' && amount === 0) return;

    const currentStr = amount === 0 ? '' : String(Math.floor(amount));
    const nextStr = currentStr + key;
    if (nextStr.length > maxDigits) return;
    const nextVal = Number.parseInt(nextStr, 10);
    if (Number.isFinite(nextVal)) {
      onAmountChanged(nextVal);
    }
  };

  const handleBackspaceLongPress = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onAmountChanged(0);
  };

  return (
    <View>
      <View style={styles.displayBox}>
        <Text style={[TypeScale.labelMedium, { color: colors.muted, marginBottom: 4 }]}>
          Số tiền
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            TypeScale.displayMedium,
            { color: amount === 0 ? colors.muted : colors.ink },
          ]}
        >
          {amount === 0 ? '0đ' : toVnd(amount)}
        </Text>
      </View>

      <View style={styles.grid}>
        {ROWS.map((row, rIdx) => (
          <View key={rIdx} style={styles.row}>
            {row.map((key) => {
              const isBack = key === 'BACKSPACE';
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={isBack ? 'Xóa số' : `Phím ${key}`}
                  onPress={() => handleKeyPress(key)}
                  onLongPress={isBack ? handleBackspaceLongPress : undefined}
                  style={({ pressed }) => [
                    styles.keyBtn,
                    {
                      borderColor: 'rgba(158, 158, 158, 0.196)',
                      backgroundColor: pressed ? colors.highlight : 'transparent',
                    },
                  ]}
                >
                  {isBack ? (
                    <MaterialIcons name="backspace" size={22} color={colors.ink} />
                  ) : (
                    <Text
                      style={[
                        key === '000'
                          ? { fontSize: 16, fontFamily: FontFamily.semiBold }
                          : key === '0'
                            ? { fontSize: 20, fontFamily: FontFamily.semiBold }
                            : { fontSize: 22, fontFamily: FontFamily.semiBold },
                        { color: colors.ink },
                      ]}
                    >
                      {key}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  displayBox: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  grid: {
    paddingHorizontal: 24,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  keyBtn: {
    flex: 1,
    height: 54,
    borderRadius: AppRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
