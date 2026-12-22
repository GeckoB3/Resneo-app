import { useCallback, useRef, useState } from 'react';

import { ApiError } from '@/lib/api/client';
import { findFreeNow, type PersonNow, type SlotCheckAnswer } from '@/lib/booking/free-now';

/** The page a walk-in shows while it is finding, or asking, who is free now. */
export type WalkInStep = {
  status: 'checking' | 'nobody' | 'failed' | 'choose';
  /** Which service of the visit is being asked about. */
  index: number;
  serviceName: string;
  asked: PersonNow[];
};

type Run = {
  todayIso: string;
  /** HH:mm at the business, when Start Now was pressed. */
  time: string;
  /** A chosen person's id, or null for "any": one for the visit, or one per service. */
  choices: (string | null)[];
  /** Someone was chosen over what they are doing now. */
  anyway: boolean;
};

export type WalkInFound = Run & {
  people: string[];
  /** What it overrides, when someone busy was chosen. */
  warnings: string[] | null;
};

type WalkInDeps = {
  serviceNameAt: (index: number) => string;
  candidatesFor: (index: number, before: readonly string[]) => { id: string; name: string }[];
  /** Whether the last of `people` can take their part from `time`, given the people before them. */
  check: (people: readonly string[], run: { todayIso: string; time: string }) => Promise<SlotCheckAnswer>;
  /** Everyone is settled: put the walk-in together. */
  onFound: (found: WalkInFound) => void;
};

/**
 * "Start Now" for "Any available" (UX audit AD-3): asks the server who is free this minute, books
 * the first who is and says who, and asks staff when nobody is or it could not be checked.
 */
export function useWalkInNow({ serviceNameAt, candidatesFor, check, onFound }: WalkInDeps) {
  const [step, setStep] = useState<WalkInStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const runRef = useRef<Run | null>(null);
  /** The last answer, for "Choose someone else" on the confirm step. */
  const askedRef = useRef<{ index: number; asked: PersonNow[] } | null>(null);
  // An answer for a run staff have left (Back, another service) is not acted on.
  const token = useRef(0);

  const find = useCallback(
    async (run: Run) => {
      runRef.current = run;
      token.current += 1;
      const mine = token.current;
      const index = run.choices.findIndex((c) => c === null);
      setError(null);
      if (index >= 0) setStep({ status: 'checking', index, serviceName: serviceNameAt(index), asked: [] });
      try {
        const answer = await findFreeNow({
          choices: run.choices,
          candidatesFor,
          check: (people) => check(people, run),
        });
        if (token.current !== mine) return;
        if (answer.kind === 'nobody') {
          setStep({
            status: 'nobody',
            index: answer.index,
            serviceName: serviceNameAt(answer.index),
            asked: answer.asked,
          });
          return;
        }
        let warnings: string[] | null = null;
        if (run.anyway) {
          // Everyone's part again, now that it is known who has each.
          warnings = [];
          for (let i = 0; i < answer.people.length; i += 1) {
            const part = await check(answer.people.slice(0, i + 1), run);
            if (token.current !== mine) return;
            if (!part.ok) {
              setError(part.error);
              return;
            }
            const service = answer.people.length > 1 ? `${serviceNameAt(i)}: ` : '';
            warnings.push(...part.warnings.map((w) => `${service}${w}`));
          }
        }
        if (index >= 0) askedRef.current = { index, asked: answer.asked };
        setStep(null);
        onFound({ ...run, people: answer.people, warnings });
      } catch (e) {
        if (token.current !== mine) return;
        if (index < 0) {
          // A choice was made and could not be checked: the list stays, with what went wrong.
          setError(e instanceof ApiError ? e.message : 'Could not check that. Try again.');
          return;
        }
        setStep({
          status: 'failed',
          index,
          serviceName: serviceNameAt(index),
          asked: candidatesFor(index, run.choices.slice(0, index) as string[]).map((p) => ({
            ...p,
            free: false,
            warnings: [],
            refused: null,
          })),
        });
      }
    },
    [serviceNameAt, candidatesFor, check, onFound],
  );

  const choose = useCallback(
    async (person: PersonNow) => {
      const run = runRef.current;
      if (!run || !step) return;
      setChoosing(true);
      await find({
        ...run,
        choices: run.choices.map((c, i) => (i === step.index ? person.id : c)),
        // Not checked is not busy: that walk-in is booked as one always was.
        anyway: run.anyway || (step.status !== 'failed' && !person.free),
      });
      setChoosing(false);
    },
    [find, step],
  );

  return {
    step,
    error,
    choosing,
    start: (todayIso: string, time: string, choices: (string | null)[]) =>
      void find({ todayIso, time, choices, anyway: false }),
    choose: (person: PersonNow) => void choose(person),
    retry: () => {
      if (runRef.current) void find(runRef.current);
    },
    /** "Choose someone else" for the walk-in just found. Null when there is nobody else. */
    askWho: () => {
      const last = askedRef.current;
      const run = runRef.current;
      if (!last || !run) return;
      runRef.current = { ...run, choices: run.choices.map((c, i) => (i === last.index ? null : c)), anyway: false };
      setError(null);
      setStep({ status: 'choose', serviceName: serviceNameAt(last.index), ...last });
    },
    othersAsked: () => (askedRef.current?.asked.length ?? 0) > 1,
    clear: () => {
      token.current += 1;
      setStep(null);
      setError(null);
      setChoosing(false);
    },
  };
}
