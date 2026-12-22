import { findFreeNow, walkInLine, type SlotCheckAnswer } from '@/lib/booking/free-now';

const people = [
  { id: 'a', name: 'Ann' },
  { id: 'b', name: 'Ben' },
  { id: 'c', name: 'Cat' },
];
const says =
  (warnings: Record<string, string[]>) =>
  async (ids: readonly string[]): Promise<SlotCheckAnswer> => ({ ok: true, warnings: warnings[ids[ids.length - 1]!] ?? [] });

describe('findFreeNow', () => {
  it('takes the first person who is free, not the first on the list', async () => {
    const answer = await findFreeNow({
      choices: [null],
      candidatesFor: () => people,
      check: says({ a: ['Conflicts with another booking'] }),
    });
    expect(answer).toMatchObject({ kind: 'found', people: ['b'] });
    expect(answer.asked.map((p) => p.free)).toEqual([false, true, true]);
  });

  it('does not count a service’s notice against someone for a walk-in', async () => {
    const check = says({ a: ['Past minimum notice window'] });
    expect(await findFreeNow({ choices: [null], candidatesFor: () => people, check })).toMatchObject({ people: ['a'] });
  });

  it('answers nobody, with what each is doing and who cannot be booked at all', async () => {
    const answer = await findFreeNow({
      choices: [null],
      candidatesFor: () => people.slice(0, 2),
      check: async ([id]) =>
        id === 'a' ? { ok: true, warnings: ['Blocked time'] } : { ok: false, error: 'Not active.' },
    });
    expect(answer).toMatchObject({
      kind: 'nobody',
      asked: [{ warnings: ['Blocked time'], refused: null }, { refused: 'Not active.' }],
    });
  });

  it('keeps chosen people, and the person already with the client where it can', async () => {
    const seen: string[][] = [];
    const answer = await findFreeNow({
      choices: ['c', null],
      candidatesFor: () => people,
      check: async (ids) => {
        seen.push([...ids]);
        return { ok: true, warnings: [] };
      },
    });
    expect(answer).toMatchObject({ kind: 'found', people: ['c', 'c'] });
    // Asked about the second service only, each told who has the first.
    expect(seen).toEqual([['c', 'a'], ['c', 'b'], ['c', 'c']]);
  });

  it('lets a failed check reach the caller rather than calling somebody busy', async () => {
    await expect(
      findFreeNow({ choices: [null], candidatesFor: () => people, check: () => Promise.reject(new Error('offline')) }),
    ).rejects.toThrow('offline');
  });
});

it('walkInLine names who it is with, and says free now only when that was asked', () => {
  expect(walkInLine(['Ella', 'Ella'], true)).toBe('Ella is free now, so this walk-in is with Ella.');
  expect(walkInLine(['Ella'], false)).toBe('This walk-in is with Ella.');
  expect(walkInLine(['Ella', 'Sam'], true)).toBe('Ella and Sam are free now, so this walk-in is with them.');
  expect(walkInLine([], true)).toBeNull();
});
