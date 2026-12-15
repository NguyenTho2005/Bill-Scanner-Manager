import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/core/theme/ThemeProvider';
import { AppRadius, FontFamily, intColorToHex, withHexAlpha } from '@/core/theme/tokens';
import type { Category } from '@/features/transaction/domain/entities/types';
import { CategoryIcon } from './CategoryIcon';

interface CategoryPickerProps {
  readonly categories: readonly Category[];
  readonly selectedCategoryId?: string | null;
  readonly onCategorySelected: (cat: Category) => void;
}

// Thanh chọn danh mục chi tiêu cuộn ngang kèm biểu tượng và màu đặc trưng
export function CategoryPicker({
  categories,
  selectedCategoryId,
  onCategorySelected,
}: CategoryPickerProps) {
  const { colors } = useAppTheme();

  return (
    <FlatList
      horizontal
      showsHorizontalScrollIndicator={false}
      data={categories}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.listContent}
      ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
      renderItem={({ item }) => {
        const selected = item.id === selectedCategoryId;
        const catHex = intColorToHex(item.colorValue);
        const tintBg = withHexAlpha(catHex, 0.157);
        return (
          <Pressable
            onPress={() => onCategorySelected(item)}
            accessibilityRole="button"
            accessibilityLabel={item.name}
            style={[
              styles.itemCard,
              {
                backgroundColor: selected ? tintBg : 'transparent',
                borderColor: selected ? catHex : 'transparent',
              },
            ]}
          >
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: selected ? catHex : tintBg },
              ]}
            >
              <CategoryIcon
                icon={item.icon}
                size={22}
                color={selected ? '#FFFFFF' : catHex}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: selected ? catHex : colors.ink,
                  fontFamily: selected ? FontFamily.semiBold : FontFamily.medium,
                },
              ]}
            >
              {item.name}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  // Chiều rộng mỗi thẻ danh mục (72px) và chiều cao danh sách cuộn ngang (90px)
  listContent: {
    paddingHorizontal: 16,
    height: 90,
    alignItems: 'center',
  },
  itemCard: {
    width: 72,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: AppRadius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    textAlign: 'center',
  },
});
