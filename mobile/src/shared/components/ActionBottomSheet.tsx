import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, withHexAlpha } from '@/core/theme/tokens';

interface SheetOption {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly icon: keyof typeof MaterialIcons.glyphMap;
  readonly iconColor: string;
  readonly onPress: () => void;
}

// Bottom sheet chọn phương thức thêm giao dịch (VietQR, đa giao dịch, chụp ảnh, quét hóa đơn, thủ công)
export function ActionBottomSheet({
  visible,
  title,
  options,
  onClose,
}: {
  readonly visible: boolean;
  readonly title: string;
  readonly options: readonly SheetOption[];
  readonly onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.background,
              paddingBottom: Math.max(24, insets.bottom + 12),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.line }]} />
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
          <View style={{ gap: 10 }}>
            {options.map((opt) => (
              <Pressable
                key={opt.id}
                onPress={opt.onPress}
                style={({ pressed }) => [
                  styles.optionCard,
                  {
                    backgroundColor: pressed
                      ? colors.highlight
                      : withHexAlpha(colors.surfaceAlt, 0.35),
                  },
                ]}
              >
                <View
                  style={[
                    styles.iconCircle,
                    { backgroundColor: withHexAlpha(opt.iconColor, 0.12) },
                  ]}
                >
                  <MaterialIcons name={opt.icon} size={24} color={opt.iconColor} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optTitle, { color: colors.ink }]}>{opt.title}</Text>
                  <Text style={[styles.optSubtitle, { color: colors.muted }]}>
                    {opt.subtitle}
                  </Text>
                </View>
                <MaterialIcons name="chevron-right" size={22} color={colors.muted} />
              </Pressable>
            ))}
          </View>
          <Pressable onPress={onClose} style={styles.cancelBtn}>
            <Text style={[styles.cancelText, { color: colors.muted }]}>Hủy</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: AppRadius.sheet,
    borderTopRightRadius: AppRadius.sheet,
    paddingTop: 12,
    paddingHorizontal: 16,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    textAlign: 'center',
    marginBottom: 16,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: AppRadius.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optTitle: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
  },
  optSubtitle: {
    fontSize: 12,
    marginTop: 2,
    fontFamily: FontFamily.regular,
  },
  cancelBtn: {
    marginTop: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
  },
});
