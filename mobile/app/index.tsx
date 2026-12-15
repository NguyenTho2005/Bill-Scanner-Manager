import React from 'react';
import { Redirect } from 'expo-router';

// Điểm vào mặc định chuyển hướng sang tab Giao dịch chính
export default function IndexRedirect() {
  return <Redirect href="/(tabs)/feed" />;
}
