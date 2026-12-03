import { useNetInfo } from '@react-native-community/netinfo';

/**
 * True only when the device says it has no connection. `isConnected` is null until the first
 * reading, which is not treated as offline (AP-7: the banner and the payment guard never flash on
 * launch).
 */
export function useIsOffline(): boolean {
  return useNetInfo().isConnected === false;
}
