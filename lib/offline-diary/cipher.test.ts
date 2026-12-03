import { base64ToBytes, createExpoCryptoCipher, type ExpoCryptoLike } from '@/lib/offline-diary/cipher';

// Jest runs in Node, where Buffer exists; the app's types do not include Node's.
declare const Buffer: {
  from(input: string | Uint8Array, encoding?: string): Iterable<number> & { toString(encoding: string): string };
};

function bytesOf(text: string): number[] {
  return Array.from(Buffer.from(text, 'utf8'));
}

describe('base64ToBytes', () => {
  it.each(['', 'a', 'ab', 'abc', 'abcd', 'Hello, diary', 'Ünïcødé £25.00 ✓'])('decodes %j as Node does', (text) => {
    const b64 = Buffer.from(text, 'utf8').toString('base64');
    expect(Array.from(base64ToBytes(b64))).toEqual(bytesOf(text));
  });

  it('decodes every byte value', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(Array.from(base64ToBytes(Buffer.from(all).toString('base64')))).toEqual(Array.from(all));
  });
});

describe('createExpoCryptoCipher', () => {
  // Found on a phone (3 Dec 2026): Android's native fromCombined throws when given the base64 text,
  // so the cipher must hand it bytes. This stand-in fails the same way the native module does.
  function fakeCrypto(): ExpoCryptoLike & { received: unknown[] } {
    const received: unknown[] = [];
    return {
      received,
      AESEncryptionKey: {
        generate: async () => ({ encoded: async () => 'ab'.repeat(32) }),
        import: async () => ({}),
      },
      AESSealedData: {
        fromCombined: (combined: unknown) => {
          received.push(combined);
          if (!(combined instanceof Uint8Array)) {
            throw new Error("Cannot convert value to a Kotlin type. Value is a string, expected an Object");
          }
          return { bytes: combined };
        },
      },
      aesEncryptAsync: async (plaintext: Uint8Array) => ({
        combined: async () => Buffer.from(plaintext).toString('base64'),
      }),
      aesDecryptAsync: async (sealed: never) => (sealed as unknown as { bytes: Uint8Array }).bytes,
    } as unknown as ExpoCryptoLike & { received: unknown[] };
  }

  it('hands the native module bytes when opening a saved copy, and round-trips the text', async () => {
    const crypto = fakeCrypto();
    const cipher = createExpoCryptoCipher(crypto);
    const key = await cipher.generateKey();
    const sealed = await cipher.encrypt('{"days":["Fri 4 Dec"],"name":"Zoë"}', key);
    await expect(cipher.decrypt(sealed, key)).resolves.toBe('{"days":["Fri 4 Dec"],"name":"Zoë"}');
    expect(crypto.received).toHaveLength(1);
    expect(crypto.received[0]).toBeInstanceOf(Uint8Array);
  });
});
