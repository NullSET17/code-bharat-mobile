import { Tabs } from 'expo-router';
import React from 'react';

import { OpsNav } from '@components/mesh/OpsNav';
import { CANVAS } from '@components/mesh/theme';

export default function OpsLayout() {
  return (
    <Tabs
      tabBar={(props) => (
        <OpsNav state={props.state} onSelect={props.navigateToTab} />
      )}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: CANVAS },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Radar' }} />
      <Tabs.Screen name="mesh" options={{ title: 'Mesh' }} />
      <Tabs.Screen name="command" options={{ title: 'Command' }} />
    </Tabs>
  );
}
