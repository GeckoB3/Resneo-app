/**
 * What the New booking screen and the booking flow inside it tell each other (UX audit AD-1, AD-2).
 *
 * The screen owns the ways out (the X, Android Back, the swipe down); the flow knows whether there
 * is a half-made booking to lose, and what "back a page" means. So the flow reports both, and is
 * given `close`, which the Done button uses once the booking is made.
 *
 * With no screen around it (a test, or a flow drawn elsewhere) everything here does nothing.
 */
import { createContext, useContext, useEffect } from 'react';

export type BookingFormReport = {
  /** A service or a client has been chosen and the booking is not made yet: leaving would lose it. */
  started: boolean;
  /** Back one page within the form, or null on its first page. */
  back: (() => void) | null;
};

export type BookingFormShell = {
  report: (report: BookingFormReport) => void;
  /** The booking exists: leaving loses nothing, and Back must not reopen the filled-in form. */
  setMade: (made: boolean) => void;
  /**
   * The booking has been sent and not answered yet. Leaving the page then would lose the answer, and
   * the booking could be made twice, so Back waits.
   */
  creating: boolean;
  setCreating: (creating: boolean) => void;
  /** Closes the form. Null where there is no screen to close. */
  close: (() => void) | null;
};

const BookingFormShellContext = createContext<BookingFormShell>({
  report: () => {},
  setMade: () => {},
  creating: false,
  setCreating: () => {},
  close: null,
});

export const BookingFormShellProvider = BookingFormShellContext.Provider;

/** Called by each booking flow. Null while another flow inside it (a group) does the reporting. */
export function useReportBookingForm(report: BookingFormReport | null) {
  const shell = useContext(BookingFormShellContext);
  // Every render: `back` closes over the page the flow is on.
  useEffect(() => {
    if (report) shell.report(report);
  });
}

/** Called where the confirmation shows, while it shows. */
export function useBookingMade(made: boolean) {
  const { setMade } = useContext(BookingFormShellContext);
  useEffect(() => {
    if (!made) return;
    setMade(true);
    return () => setMade(false);
  }, [made, setMade]);
}

/** Called where the booking is created, with whether an answer is awaited. */
export function useReportCreating(creating: boolean) {
  const { setCreating } = useContext(BookingFormShellContext);
  useEffect(() => {
    if (!creating) return;
    setCreating(true);
    return () => setCreating(false);
  }, [creating, setCreating]);
}

/** Whether a booking is being created, for the buttons that would leave the page. */
export function useCreatingBooking(): boolean {
  return useContext(BookingFormShellContext).creating;
}

/** Closes the New booking screen, or null where there is none. */
export function useCloseBookingForm(): (() => void) | null {
  return useContext(BookingFormShellContext).close;
}
