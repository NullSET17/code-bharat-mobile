import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { triggerLightHaptic } from './haptics';
import { ACCENT, CANVAS, INK, LINE, MUTED, SURFACE } from './theme';

const LABELS: Record<string, string> = {
  index: 'Radar',
  mesh: 'Mesh',
  command: 'Command',
};

interface OpsNavProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  onSelect: (routeKey: string) => void;
}

export function OpsNav({ state, onSelect }: OpsNavProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {state.routes.map((route, index) => {
        const active = state.index === index;
        const label = LABELS[route.name] ?? route.name;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: active }}
            hitSlop={4}
            onPress={() => {
              if (active) {
                return;
              }
              void triggerLightHaptic();
              onSelect(route.key);
            }}
            style={({ pressed }) => [
              styles.tab,
              active ? styles.tabActive : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={[styles.label, active ? styles.labelActive : null]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: SURFACE,
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CANVAS,
    borderWidth: 1,
    borderColor: LINE,
  },
  tabActive: {
    backgroundColor: '#EFF6FF',
    borderColor: ACCENT,
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
    color: MUTED,
  },
  labelActive: {
    color: INK,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});
