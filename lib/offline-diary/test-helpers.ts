/**
 * Test-only stand-ins for the offline diary's native pieces: a real AES-256-GCM cipher on Node's
 * `crypto` shaped like `expo-crypto`, an in-memory SecureStore and an in-memory file system.
 * Imported only by `*.test.ts(x)` files.
 */
import { createExpoCryptoCipher, type ExpoCryptoLike, type OfflineDiaryCipher } from '@/lib/offline-diary/cipher';

type NodeCipher = {
  update: (data: Uint8Array) => Uint8Array;
  final: () => Uint8Array;
  getAuthTag: () => Uint8Array;
  setAuthTag: (tag: Uint8Array) => void;
};
type NodeBuffer = Uint8Array & { toString: (encoding: string) => string };
type NodeCrypto = {
  randomBytes: (n: number) => NodeBuffer;
  createCipheriv: (alg: string, key: Uint8Array, iv: Uint8Array) => NodeCipher;
  createDecipheriv: (alg: string, key: Uint8Array, iv: Uint8Array) => NodeCipher;
};
type BufferStatic = {
  from: (data: string | Uint8Array, encoding?: string) => NodeBuffer;
  concat: (list: Uint8Array[]) => NodeBuffer;
};

// The project has no @types/node (it is an Expo app); see lib/big-files.test.ts.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodeCrypto = require('crypto') as NodeCrypto;
const NodeBufferImpl = (globalThis as unknown as { Buffer: BufferStatic }).Buffer;

/** `expo-crypto`'s AES surface, done with Node's real AES-256-GCM. */
export function nodeExpoCrypto(): ExpoCryptoLike {
  type Key = { raw: NodeBuffer };
  type Sealed = { combinedBytes: NodeBuffer };
  return {
    AESEncryptionKey: {
      generate: async () => {
        const raw = nodeCrypto.randomBytes(32);
        return { encoded: async () => raw.toString('hex') };
      },
      import: async (input: string) => ({ raw: NodeBufferImpl.from(input, 'hex') }) satisfies Key,
    },
    AESSealedData: {
      fromCombined: (combined: string | Uint8Array) =>
        ({
          combinedBytes:
            typeof combined === 'string' ? NodeBufferImpl.from(combined, 'base64') : NodeBufferImpl.from(combined),
        }) satisfies Sealed,
    },
    aesEncryptAsync: async (plaintext: Uint8Array, key: never) => {
      const iv = nodeCrypto.randomBytes(12);
      const cipher = nodeCrypto.createCipheriv('aes-256-gcm', (key as Key).raw, iv);
      const body = NodeBufferImpl.concat([cipher.update(plaintext), cipher.final()]);
      const combined = NodeBufferImpl.concat([iv, body, cipher.getAuthTag()]);
      return { combined: async () => combined.toString('base64') };
    },
    aesDecryptAsync: async (sealed: never, key: never) => {
      const bytes = (sealed as Sealed).combinedBytes;
      const iv = bytes.subarray(0, 12);
      const tag = bytes.subarray(bytes.length - 16);
      const body = bytes.subarray(12, bytes.length - 16);
      const decipher = nodeCrypto.createDecipheriv('aes-256-gcm', (key as Key).raw, iv);
      decipher.setAuthTag(tag);
      return new Uint8Array(NodeBufferImpl.concat([decipher.update(body), decipher.final()]));
    },
  };
}

export function nodeCipher(): OfflineDiaryCipher {
  return createExpoCryptoCipher(nodeExpoCrypto());
}
