import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'BillTracker',
  slug: 'billtracker',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'billtracker',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'com.billtracker.billTracker',
    infoPlist: {
      NSCameraUsageDescription:
        'BillTracker cần quyền camera để chụp ảnh sản phẩm và quét hóa đơn trên thiết bị.',
      NSPhotoLibraryUsageDescription:
        'BillTracker cần quyền thư viện ảnh để chọn ảnh sản phẩm hoặc hóa đơn.',
      NSFaceIDUsageDescription:
        'BillTracker sử dụng Face ID để mở khóa ứng dụng bảo mật.',
    },
  },
  android: {
    package: 'com.billtracker.app',
    adaptiveIcon: {
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    permissions: [
      'android.permission.CAMERA',
      'android.permission.USE_BIOMETRIC',
      'android.permission.USE_FINGERPRINT',
      'android.permission.POST_NOTIFICATIONS',
    ],
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    'expo-font',
    [
      'expo-local-authentication',
      {
        faceIDPermission: 'Cho phép BillTracker dùng Face ID để mở khóa ứng dụng.',
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Cho phép BillTracker dùng camera để quét mã VietQR và chụp ảnh.',
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: 'Cho phép BillTracker chọn ảnh từ thư viện.',
        cameraPermission: 'Cho phép BillTracker dùng camera để chụp món đồ và hóa đơn.',
        microphonePermission: false,
      },
    ],
    'expo-notifications',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? 'development',
  },
});
