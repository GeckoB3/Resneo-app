import * as FileSystem from 'expo-file-system/legacy';

/** Long enough for a 20 MB export on a slow connection; a stalled upload is cancelled after it. */
const UPLOAD_TIMEOUT_MS = 180_000;

/** The size of a picked file, when the picker did not say. */
export async function pickedFileSize(uri: string, stated?: number | null): Promise<number> {
  if (typeof stated === 'number' && stated > 0) return stated;
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists ? info.size : 0;
}

/**
 * Sends a picked file to the one-time storage address `upload-url` gave, straight from disk. False
 * when storage would not take it or the connection stalled.
 */
export async function putToStorage(signedUrl: string, uri: string, contentType: string): Promise<boolean> {
  const task = FileSystem.createUploadTask(signedUrl, uri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { 'Content-Type': contentType },
  });
  const timer = setTimeout(() => void task.cancelAsync(), UPLOAD_TIMEOUT_MS);
  try {
    const res = await task.uploadAsync();
    return Boolean(res && res.status >= 200 && res.status < 300);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
