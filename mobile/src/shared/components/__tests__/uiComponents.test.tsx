import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@/core/theme/ThemeProvider';
import { ActionBottomSheet } from '../ActionBottomSheet';
import { AmountNumpad } from '../AmountNumpad';
import { CategoryPicker } from '../CategoryPicker';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(async () => {}),
  impactAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

const mockReact = React;
const mockText = Text;
jest.mock('@expo/vector-icons', () => ({
  MaterialIcons: ({ name }: { name: string }) => mockReact.createElement(mockText, null, name),
}));

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('UI components', () => {
  test('AmountNumpad renders formatted VND and updates amount on digit and backspace press', async () => {
    const onChanged = jest.fn();
    const { getByText, getByLabelText } = await renderWithProviders(
      <AmountNumpad amount={45} onAmountChanged={onChanged} />,
    );

    expect(getByText('45đ')).toBeTruthy();

    await fireEvent.press(getByLabelText('Phím 000'));
    expect(onChanged).toHaveBeenCalledWith(45000);

    await fireEvent.press(getByLabelText('Xóa số'));
    expect(onChanged).toHaveBeenCalledWith(4);
  });

  test('CategoryPicker renders categories and triggers selection callback', async () => {
    const onSelected = jest.fn();
    const categories = [
      {
        id: 'food_drinks',
        name: 'Ăn uống',
        icon: 'restaurant',
        colorValue: 0xffe65100,
        isSystem: true,
        sortOrder: 1,
        revision: 0,
        syncState: 'synced' as const,
      },
      {
        id: 'transport',
        name: 'Di chuyển',
        icon: 'directions-car',
        colorValue: 0xff1e88e5,
        isSystem: true,
        sortOrder: 2,
        revision: 0,
        syncState: 'synced' as const,
      },
    ];
    const { getByLabelText } = await renderWithProviders(
      <CategoryPicker
        categories={categories}
        selectedCategoryId="food_drinks"
        onCategorySelected={onSelected}
      />,
    );

    await fireEvent.press(getByLabelText('Di chuyển'));
    expect(onSelected).toHaveBeenCalledWith(expect.objectContaining({ id: 'transport' }));
  });

  test('ActionBottomSheet renders options and triggers option/close actions', async () => {
    const onOption = jest.fn();
    const onClose = jest.fn();
    const { getByText } = await renderWithProviders(
      <ActionBottomSheet
        visible
        title="Chọn nguồn"
        onClose={onClose}
        options={[
          {
            id: 'cam',
            title: 'Chụp ảnh',
            subtitle: 'Camera',
            icon: 'camera-alt',
            iconColor: '#E65100',
            onPress: onOption,
          },
        ]}
      />,
    );

    await fireEvent.press(getByText('Chụp ảnh'));
    expect(onOption).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByText('Hủy'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
