import { makeVariantDraft } from '@/components/manage/VariantsEditor';
import type { ServiceFormRequest } from '@/lib/import/service-handoff';
import type { ServiceFormValues } from '@/lib/services/service-form';
import type { SetupServiceForm } from '@/lib/services-setup/drafts';

/** What a new service's form opens with over a blank one, from a Set up with AI draft ("More settings"). */
export function setupFormValues(draftKey: string, form: SetupServiceForm): Partial<ServiceFormValues> {
  return {
    name: form.name,
    description: form.description,
    duration: String(form.duration_minutes),
    processingFitDuration: form.duration_minutes,
    buffer: String(form.buffer_minutes),
    price: form.price,
    deposit: form.deposit,
    paymentReq: form.payment_requirement,
    colour: form.colour,
    categoryId: form.category_id,
    practitionerIds: [...form.practitioner_ids],
    variantDrafts: form.variants.map((v, i) => ({
      ...makeVariantDraft(`setup-${draftKey}-${i}`, {
        duration: String(v.duration_minutes),
        buffer: String(v.buffer_minutes),
        price: v.price,
        deposit: v.deposit,
      }),
      name: v.name,
      description: v.description,
    })),
  };
}

/** The same from a data import: the file's name for the service, with its usual length, price and who offers it. */
export function importFormValues(request: Extract<ServiceFormRequest, { kind: 'create' }>): Partial<ServiceFormValues> {
  return {
    name: request.name,
    duration: request.duration,
    processingFitDuration: Number(request.duration) || 60,
    price: request.price,
    practitionerIds: [...request.calendarIds],
  };
}
