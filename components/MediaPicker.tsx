import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { validateMediaUploadSize } from '@/lib/api-client';
import { MAX_MEDIA_BYTES } from '@/types/api';

import { triggerLightHaptic, triggerNoticeHaptic } from './mesh/haptics';
import { ACCENT, CANVAS, INK, LINE, MONO, SAFE, SLATE, SOS, SURFACE } from './mesh/theme';

export interface MediaAttachment {
  uri: string;
  fileName: string | null;
  mimeType: string | null;
  sizeBytes: number;
  width: number;
  height: number;
}

export interface MediaPickerProps {
  label?: string;
  disabled?: boolean;
  onChange?: (attachment: MediaAttachment | null) => void;
  onError?: (message: string | null) => void;
}

const MAX_MB_LABEL = (MAX_MEDIA_BYTES / (1024 * 1024)).toFixed(2);

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB';
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function resolveAssetByteSize(asset: ImagePicker.ImagePickerAsset): Promise<number> {
  if (typeof asset.fileSize === 'number' && Number.isFinite(asset.fileSize) && asset.fileSize > 0) {
    return asset.fileSize;
  }
  try {
    const info = await FileSystem.getInfoAsync(asset.uri);
    if (info.exists && typeof info.size === 'number' && Number.isFinite(info.size)) {
      return info.size;
    }
  } catch {
    // Fall through to 0 so size guard rejects unreadable files safely.
  }
  return 0;
}

/**
 * Offline-ready media attachment picker enforcing the <= 4 MB hard limit
 * before any photo is accepted for local mesh queuing or later uplink.
 */
export function MediaPicker({
  label = 'Attach Hazard Photo (Max 4 MB)',
  disabled = false,
  onChange,
  onError,
}: MediaPickerProps) {
  const [selected, setSelected] = useState<MediaAttachment | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPicking, setIsPicking] = useState(false);

  const reportError = useCallback(
    (message: string | null) => {
      setErrorMessage(message);
      onError?.(message);
    },
    [onError]
  );

  const handleAssetResult = useCallback(
    async (result: ImagePicker.ImagePickerResult) => {
      if (result.canceled) {
        return;
      }
      const asset = result.assets?.[0];
      if (!asset?.uri) {
        reportError('No image was returned. Please try again.');
        return;
      }

      const sizeBytes = await resolveAssetByteSize(asset);
      if (sizeBytes <= 0) {
        await triggerNoticeHaptic('warning');
        reportError('Unable to verify image size. Please select a different photo.');
        return;
      }

      const check = validateMediaUploadSize(sizeBytes);
      if (!check.valid) {
        await triggerNoticeHaptic('warning');
        reportError(
          `Selected photo is ${formatByteSize(sizeBytes)} — exceeds the ${MAX_MB_LABEL} MB max limit. Choose a smaller image.`
        );
        return;
      }

      const attachment: MediaAttachment = {
        uri: asset.uri,
        fileName: asset.fileName ?? null,
        mimeType: asset.mimeType ?? null,
        sizeBytes,
        width: asset.width,
        height: asset.height,
      };
      setSelected(attachment);
      reportError(null);
      onChange?.(attachment);
      await triggerNoticeHaptic('success');
    },
    [onChange, reportError]
  );

  const pickFromCamera = useCallback(async () => {
    if (disabled || isPicking) {
      return;
    }
    await triggerLightHaptic();
    setIsPicking(true);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        reportError('Camera permission is required to capture a hazard photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        allowsEditing: false,
      });
      await handleAssetResult(result);
    } catch {
      reportError('Unable to open the device camera right now.');
    } finally {
      setIsPicking(false);
    }
  }, [disabled, handleAssetResult, isPicking, reportError]);

  const pickFromGallery = useCallback(async () => {
    if (disabled || isPicking) {
      return;
    }
    await triggerLightHaptic();
    setIsPicking(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        reportError('Photo library permission is required to select an image.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        allowsEditing: false,
      });
      await handleAssetResult(result);
    } catch {
      reportError('Unable to open the photo library right now.');
    } finally {
      setIsPicking(false);
    }
  }, [disabled, handleAssetResult, isPicking, reportError]);

  const handleRemove = useCallback(async () => {
    if (disabled || isPicking) {
      return;
    }
    await triggerLightHaptic();
    setSelected(null);
    reportError(null);
    onChange?.(null);
  }, [disabled, isPicking, onChange, reportError]);

  const controlsLocked = disabled || isPicking;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{label}</Text>
        <View style={styles.limitBadge}>
          <Text style={styles.limitText}>{MAX_MB_LABEL} MB MAX</Text>
        </View>
      </View>

      {errorMessage ? (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      {selected ? (
        <View style={styles.previewCard}>
          <Image
            source={{ uri: selected.uri }}
            resizeMode="cover"
            accessibilityLabel="Selected hazard photo preview"
            style={styles.preview}
          />
          <View style={styles.metaRow}>
            <View style={styles.sizeBadge}>
              <Text style={styles.sizeText}>{formatByteSize(selected.sizeBytes)}</Text>
            </View>
            <Text style={styles.metaLabel} numberOfLines={1} ellipsizeMode="middle">
              {selected.fileName ?? `${selected.width}×${selected.height}`}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remove selected photo"
              disabled={controlsLocked}
              hitSlop={6}
              onPress={() => {
                void handleRemove();
              }}
              style={({ pressed }) => [
                styles.removeButton,
                controlsLocked ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text style={styles.removeText}>Remove</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Text style={styles.helper}>
          Offline photo capture works without cellular data. Oversized files (&gt; 4 MB) are rejected locally.
        </Text>
      )}

      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Capture photo with camera"
          disabled={controlsLocked}
          hitSlop={4}
          onPress={() => {
            void pickFromCamera();
          }}
          style={({ pressed }) => [
            styles.primaryButton,
            controlsLocked ? styles.disabled : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.primaryText}>
            {isPicking ? 'Opening...' : 'Camera'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose photo from gallery"
          disabled={controlsLocked}
          hitSlop={4}
          onPress={() => {
            void pickFromGallery();
          }}
          style={({ pressed }) => [
            styles.secondaryButton,
            controlsLocked ? styles.disabled : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.secondaryText}>Gallery</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  limitBadge: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: CANVAS,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  limitText: {
    fontFamily: MONO,
    fontSize: 11,
    fontWeight: '700',
    color: SLATE,
  },
  helper: {
    fontSize: 15,
    lineHeight: 21,
    color: SLATE,
  },
  errorBanner: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    padding: 10,
  },
  errorText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: '#991B1B',
  },
  previewCard: {
    gap: 8,
  },
  preview: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: CANVAS,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sizeBadge: {
    borderRadius: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  sizeText: {
    fontFamily: MONO,
    fontSize: 12,
    fontWeight: '700',
    color: SAFE,
  },
  metaLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    color: SLATE,
  },
  removeButton: {
    minHeight: 48,
    minWidth: 84,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  removeText: {
    fontSize: 15,
    fontWeight: '800',
    color: SOS,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  primaryButton: {
    flex: 1,
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: '800',
    color: SURFACE,
  },
  secondaryButton: {
    flex: 1,
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: CANVAS,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryText: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});
