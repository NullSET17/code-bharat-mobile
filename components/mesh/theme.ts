import { Platform } from 'react-native';

export const CANVAS = '#F8FAFC';
export const SURFACE = '#FFFFFF';
export const LINE = '#E2E8F0';
export const ACCENT = '#2563EB';
export const INK = '#0F172A';
export const SLATE = '#475569';
export const MUTED = '#64748B';
export const SOS = '#DC2626';
export const SAFE = '#059669';
export const MAP_WASH = '#E8F2FB';

export const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});
