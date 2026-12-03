/**
 * Encryption for the offline diary (AP-7): AES-256-GCM through `expo-crypto`.
 *
 * Why `expo-crypto`: it is in the Expo SDK, it has native AES-GCM (iOS CryptoKit, Android
 * javax.crypto) and a secure random source, and the app had no crypto library before. Hermes has
 * no `crypto.subtle` or `getRandomValues`, so neither a key nor a cipher can be made safely in
 * plain JavaScript.
 *
 * It is a NATIVE module, so it exists only in builds made after it was added. An over-the-air
 * update can reach an older build, where `require('expo-crypto')` would throw at import. So it is
 * loaded lazily, only after checking the native modules are there; without them the offline diary
 * is simply off (nothing is saved, nothing is shown) rather than the app crashing.
 */
import { Platform } from 'react-native';

/** What the store needs from a cipher. Keys and sealed data travel as strings. */
export type OfflineDiaryCipher = {
  /** A fresh random 256-bit key, hex encoded. */
  generateKey: () => Promise<string>;
  /** Encrypt UTF-8 text; returns base64 of IV + ciphertext + tag. */
  encrypt: (plainText: string, keyHex: string) => Promise<string>;
  /** The reverse of `encrypt`. Throws when the key is wrong or the data was changed. */
  decrypt: (sealedBase64: string, keyHex: string) => Promise<string>;
};

/** The slice of `expo-crypto` used here (so a test can hand in a stand-in). */
export type ExpoCryptoLike = {
  AESEncryptionKey: {
    generate: (size?: number) => Promise<{ encoded: (encoding: 'hex' | 'base64') => Promise<string> }>;
    import: (input: string, encoding: 'hex' | 'base64') => Promise<unknown>;
  };
  AESSealedData: {
    fromCombined: (combined: Uint8Array) => unknown;
  };
  aesEncryptAsync: (
    plaintext: Uint8Array,
    key: never,
  ) => Promise<{ combined: (encoding: 'base64') => Promise<string> }>;
  aesDecryptAsync: (sealed: never, key: never, options: { output: 'bytes' }) => Promise<Uint8Array>;
};

/** UTF-8 encode (Hermes' `TextEncoder` is polyfilled in lib/polyfills.ts). */
export function utf8Encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** UTF-8 decode. Hermes has no `TextDecoder`, so this is done by hand. */
export function utf8Decode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    let code: number;
    if (b0 < 0x80) {
      code = b0;
    } else if (b0 >= 0xf0) {
      code = ((b0 & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
    } else if (b0 >= 0xe0) {
      code = ((b0 & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f);
    } else {
      code = ((b0 & 0x1f) << 6) | (bytes[i++] & 0x3f);
    }
    out += String.fromCodePoint(code);
  }
  return out;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Base64 to bytes, by hand (no reliance on `atob`). The sealed copy is saved as base64 text, but
 * Android's native `AESSealedData.fromCombined` accepts only bytes: given the text it throws
 * "Cannot convert ... to a Kotlin type", so every saved diary failed to open (found on a phone,
 * 3 Dec 2026; the unit tests use a stand-in cipher and could not see it).
 */
export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let n = 0;
  for (let i = 0; i < clean.length; i++) {
    buffer = (buffer << 6) | BASE64_ALPHABET.indexOf(clean[i]);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (buffer >> bits) & 0xff;
    }
  }
  return n === out.length ? out : out.slice(0, n);
}

/** The cipher built on `expo-crypto` (or a stand-in with the same shape). */
export function createExpoCryptoCipher(crypto: ExpoCryptoLike): OfflineDiaryCipher {
  return {
    async generateKey() {
      const key = await crypto.AESEncryptionKey.generate(256);
      return key.encoded('hex');
    },
    async encrypt(plainText, keyHex) {
      const key = await crypto.AESEncryptionKey.import(keyHex, 'hex');
      const sealed = await crypto.aesEncryptAsync(utf8Encode(plainText), key as never);
      return sealed.combined('base64');
    },
    async decrypt(sealedBase64, keyHex) {
      const key = await crypto.AESEncryptionKey.import(keyHex, 'hex');
      // Bytes, not the base64 text: Android's native module rejects a string here.
      const sealed = crypto.AESSealedData.fromCombined(base64ToBytes(sealedBase64));
      const bytes = await crypto.aesDecryptAsync(sealed as never, key as never, { output: 'bytes' });
      return utf8Decode(bytes);
    },
  };
}

let override: OfflineDiaryCipher | null | undefined;
let loaded: OfflineDiaryCipher | null | undefined;

/** The native modules `expo-crypto` needs are in this build. */
function nativeCryptoPresent(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { requireOptionalNativeModule } = require('expo') as {
      requireOptionalNativeModule: (name: string) => unknown;
    };
    return Boolean(requireOptionalNativeModule('ExpoCrypto') && requireOptionalNativeModule('ExpoCryptoAES'));
  } catch {
    return false;
  }
}

/** The cipher, or null when this build cannot encrypt (then nothing is saved or shown). */
export function getOfflineDiaryCipher(): OfflineDiaryCipher | null {
  if (override !== undefined) return override;
  if (loaded !== undefined) return loaded;
  if (Platform.OS === 'web' || !nativeCryptoPresent()) {
    loaded = null;
    return loaded;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    loaded = createExpoCryptoCipher(require('expo-crypto') as ExpoCryptoLike);
  } catch {
    loaded = null;
  }
  return loaded;
}

/** Test seam: a cipher to use instead (null: as if this build had none). `undefined` resets. */
export function __setOfflineDiaryCipherForTests(cipher: OfflineDiaryCipher | null | undefined): void {
  override = cipher;
  loaded = undefined;
}
