import * as FileSystem from 'expo-file-system/legacy';

/** Long enough for a 20 MB export on a slow connection; a stalled upload is cancelled after it. */
const UPLOAD_TIMEOUT_MS = 180_000;

/** The size of a picked file, when the picker did not say. Nought when it cannot be read. */
export async function pickedFileSize(uri: string, stated?: number | null): Promise<number> {
  if (typeof stated === 'number' && stated > 0) return stated;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists ? info.size : 0;
  } catch {
    return 0;
  }
}

/**
 * Sends a picked file to the one-time storage address `upload-url` gave. False when storage would not
 * take it or the connection stalled.
 *
 * React Native's own networking streams a `{ uri }` body straight from disk. `expo-file-system`'s
 * upload task refuses the document picker's copy in Expo Go ("isn't readable"), and the app's `fetch`
 * is Expo's, which takes no `{ uri }`.
 */
export function putToStorage(signedUrl: string, uri: string, contentType: string): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUrl);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.ontimeout = () => resolve(false);
    xhr.onabort = () => resolve(false);
    xhr.send({ uri } as unknown as XMLHttpRequestBodyInit);
  });
}
