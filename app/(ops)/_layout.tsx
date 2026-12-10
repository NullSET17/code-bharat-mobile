import { Tabs, usePathname, useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { OpsNav } from '@components/mesh/OpsNav';
import { CANVAS } from '@components/mesh/theme';

const ROUTES = [
  { key: 'index', name: 'index' },
  { key: 'mesh', name: 'mesh' },
  { key: 'command', name: 'command' },
] as const;

export default function OpsLayout() {
  const pathname = usePathname();
  const router = useRouter();

  const activeRoute =
    pathname === '/mesh'
      ? 'mesh'
      : pathname === '/command'
        ? 'command'
        : 'index';

  const handleSelect = (routeName: string) => {
    if (routeName === 'mesh') {
      router.replace('/mesh');
      return;
    }
    if (routeName === 'command') {
      router.replace('/command');
      return;
    }
    router.replace('/');
  };

  return (
    <View style={styles.root}>
      <OpsNav activeRoute={activeRoute} routes={ROUTES} onSelect={handleSelect} />
      <Tabs
        tabBar={() => null}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: CANVAS },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Tactical Radar' }} />
        <Tabs.Screen name="mesh" options={{ title: 'Mesh Relay' }} />
        <Tabs.Screen name="command" options={{ title: 'Rescue Command' }} />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: CANVAS,
  },
});
