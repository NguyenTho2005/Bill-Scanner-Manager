import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { generateId } from '@/core/utils/id';

export interface StoredImageResult {
  readonly originalPath: string | null;
  readonly compressedPath: string;
  readonly thumbnailPath: string;
  readonly hash: string;
  readonly width: number;
  readonly height: number;
  readonly fileSizeBytes: number;
}

export class LocalImageStorageService {
  private getImagesDir(): string {
    const base = FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? '';
    return `${base}bill_tracker_images`;
  }

  async ensureImagesDir(): Promise<string> {
    const dir = this.getImagesDir();
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
    return dir;
  }

  async processAndStoreImage(params: {
    readonly sourceUri: string;
    readonly filePrefix: 'product' | 'receipt';
    readonly keepOriginal?: boolean;
    readonly maxDimension?: number;
    readonly thumbnailSize?: number;
  }): Promise<StoredImageResult> {
    const dir = await this.ensureImagesDir();
    const fileId = `${params.filePrefix}_${generateId()}`;
    const maxDim = params.maxDimension ?? 2048;
    const thumbSize = params.thumbnailSize ?? 200;

    let originalPath: string | null = null;
    if (params.keepOriginal) {
      const destOrig = `${dir}/${fileId}_orig.jpg`;
      await FileSystem.copyAsync({ from: params.sourceUri, to: destOrig });
      originalPath = destOrig;
    }

    // EXIF auto-orient + resize max dimension to 2048px
    const compressed = await ImageManipulator.manipulateAsync(
      params.sourceUri,
      [{ resize: { width: maxDim } }],
      { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
    );
    const compressedPath = `${dir}/${fileId}.jpg`;
    await FileSystem.moveAsync({ from: compressed.uri, to: compressedPath });

    // 200x200 thumbnail
    const thumb = await ImageManipulator.manipulateAsync(
      compressedPath,
      [{ resize: { width: thumbSize, height: thumbSize } }],
      { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG },
    );
    const thumbnailPath = `${dir}/${fileId}_thumb.jpg`;
    await FileSystem.moveAsync({ from: thumb.uri, to: thumbnailPath });

    const info = await FileSystem.getInfoAsync(compressedPath);
    const base64 = await FileSystem.readAsStringAsync(compressedPath, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, base64);

    return {
      originalPath,
      compressedPath,
      thumbnailPath,
      hash,
      width: compressed.width,
      height: compressed.height,
      fileSizeBytes: info.exists && 'size' in info ? (info.size ?? 0) : 0,
    };
  }

  async getStorageStats(): Promise<{ imagesCount: number; imagesSizeBytes: number }> {
    // expo-file-system is not available on web; report an empty cache there.
    if (Platform.OS === 'web') {
      return { imagesCount: 0, imagesSizeBytes: 0 };
    }
    const dir = this.getImagesDir();
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) return { imagesCount: 0, imagesSizeBytes: 0 };
    const entries = await FileSystem.readDirectoryAsync(dir);
    let totalBytes = 0;
    for (const name of entries) {
      const fInfo = await FileSystem.getInfoAsync(`${dir}/${name}`);
      if (fInfo.exists && 'size' in fInfo) {
        totalBytes += fInfo.size ?? 0;
      }
    }
    return { imagesCount: entries.length, imagesSizeBytes: totalBytes };
  }

  async deleteAllImages(): Promise<void> {
    if (Platform.OS === 'web') return;
    const dir = this.getImagesDir();
    const info = await FileSystem.getInfoAsync(dir);
    if (info.exists) {
      await FileSystem.deleteAsync(dir, { idempotent: true });
    }
  }
}
