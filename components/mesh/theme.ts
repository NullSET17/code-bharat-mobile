import { Platform } from 'react-native';

export const CANVAS = '#090D16';
export const SURFACE = '#0F172A';
export const GLASS = 'rgba(15, 23, 42, 0.85)';
export const GLASS_STRONG = 'rgba(15, 23, 42, 0.94)';
export const LINE = 'rgba(148, 163, 184, 0.15)';
export const LINE_STRONG = 'rgba(148, 163, 184, 0.28)';

// Semantic Signal Colors
export const ACCENT = '#06B6D4'; // Cell Tower / Mesh Uplink (Electric Cyan)
export const SOS = '#EF4444'; // SOS / Distress (Crisp Crimson)
export const SAFE = '#10B981'; // Safe Zone / Rescue Center (High-visibility Emerald)
export const WARN = '#F59E0B'; // Relaying / Warning (Amber)

// Typography Palette
export const INK = '#F8FAFC';
export const SLATE = '#CBD5E1';
export const MUTED = '#94A3B8';
export const MAP_WASH = '#0B1120';

export const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});
