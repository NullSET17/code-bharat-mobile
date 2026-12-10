import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBoundary } from '@components/ErrorBoundary';
import { MeshProvider } from '@components/mesh/MeshContext';
import { CANVAS } from '@components/mesh/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [sessionKey, setSessionKey] = useState(0);

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  const handleReset = useCallback(() => {
    setSessionKey((prev) => prev + 1);
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary key={sessionKey} onReset={handleReset}>
        <MeshProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: CANVAS },
            }}
          />
        </MeshProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
