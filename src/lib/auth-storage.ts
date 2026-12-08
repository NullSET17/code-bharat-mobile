import * as SecureStore from 'expo-secure-store';

const AUTH_TOKEN_KEY = 'hackathon_app_auth_token';

/**
 * Persists an authentication token using hardware-backed / OS-encrypted storage
 * via expo-secure-store (never plain AsyncStorage).
 */
export async function saveToken(token: string): Promise<boolean> {
  const trimmed = token.trim();
  if (!trimmed) {
    return false;
  }

  try {
    const available = await SecureStore.isAvailableAsync();
    if (!available) {
      return false;
    }
    await SecureStore.setItemAsync(AUTH_TOKEN_KEY, trimmed);
    return true;
  } catch {
    return false;
  }
}

/**
 * Retrieves the persisted authentication token from expo-secure-store.
 */
export async function getToken(): Promise<string | null> {
  try {
    const available = await SecureStore.isAvailableAsync();
    if (!available) {
      return null;
    }
    return await SecureStore.getItemAsync(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/**
 * Deletes the persisted authentication token from expo-secure-store.
 */
export async function clearToken(): Promise<void> {
  try {
    const available = await SecureStore.isAvailableAsync();
    if (!available) {
      return;
    }
    await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY);
  } catch {
    // Ignore storage cleanup errors on sign-out.
  }
}
