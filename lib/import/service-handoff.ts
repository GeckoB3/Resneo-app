/**
 * The import opens the Services screen's own form (edit a service, or the full form for a new one)
 * rather than keeping a second copy of it. The request waits here while the screen changes; the form
 * takes it, reports a new service back, and returns to the import when it closes.
 */
export type ServiceFormRequest =
  | { kind: 'edit'; serviceId: string }
  | { kind: 'create'; name: string; duration: string; price: string; calendarIds: string[]; onCreated: (serviceId: string) => void };

/** The route that opens the form for the request waiting here. */
export const SERVICE_FORM_FOR_IMPORT = '/manage/services?for=import';

let waiting: ServiceFormRequest | null = null;

export function handOffToServiceForm(request: ServiceFormRequest): void {
  waiting = request;
}

/** The request, once: a screen opened again later finds nothing waiting. */
export function takeServiceFormRequest(): ServiceFormRequest | null {
  const request = waiting;
  waiting = null;
  return request;
}
