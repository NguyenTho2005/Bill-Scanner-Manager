import React from 'react';
import { MaterialIcons } from '@expo/vector-icons';

const ICON_MAP: Record<string, keyof typeof MaterialIcons.glyphMap> = {
  restaurant: 'restaurant',
  directions_car: 'directions-car',
  shopping_bag: 'shopping-bag',
  movie: 'movie',
  medical_services: 'medical-services',
  school: 'school',
  receipt: 'receipt-long',
  work: 'work',
  flight: 'flight',
  more_horiz: 'category',
};

// Ánh xạ tên icon danh mục trong DB sang glyph của MaterialIcons
export function CategoryIcon({
  icon,
  size = 22,
  color,
}: {
  readonly icon: string;
  readonly size?: number;
  readonly color: string;
}) {
  const glyph = ICON_MAP[icon] ?? 'category';
  return <MaterialIcons name={glyph} size={size} color={color} />;
}
