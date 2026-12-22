import { FollowOnStep, type FollowOnStepSection } from '@/components/booking-wizard/FollowOnStep';
import { dedupeCatalogServices } from '@/components/booking-wizard/ServicePickerStep';
import { formatPence } from '@/lib/format';
import type { AppointmentCatalogPractitioner, AppointmentCatalogResponse } from '@/types/appointment-catalog';

/** The follow-on step with its cards read from the catalogue the booking is made from. */
export function FollowOnFlowStep({
  catalog,
  visit,
  sections,
  picks,
  onChangePicks,
  person,
  onContinue,
}: {
  catalog: AppointmentCatalogResponse | undefined;
  /** The visit's services with the picks in place. */
  visit: string[];
  sections: FollowOnStepSection[];
  picks: Record<string, string[]>;
  onChangePicks: (update: (prev: Record<string, string[]>) => Record<string, string[]>) => void;
  /** Staff-first: the person chosen, whose services the others are "with someone else" to. */
  person: AppointmentCatalogPractitioner | null;
  onContinue: () => void;
}) {
  const rows = dedupeCatalogServices(catalog);
  const rowOf = (id: string) => rows.find((r) => r.option.serviceId === id);
  return (
    <FollowOnStep
      sections={sections}
      picks={picks}
      onToggle={(groupId, serviceId, single) =>
        onChangePicks((prev) => {
          const had = prev[groupId] ?? [];
          const next = had.includes(serviceId)
            ? had.filter((id) => id !== serviceId)
            : single
              ? [serviceId]
              : [...had, serviceId];
          return { ...prev, [groupId]: next };
        })
      }
      serviceCard={(serviceId) => {
        const row = rowOf(serviceId);
        const amount = row?.fromPricePence != null ? formatPence(row.fromPricePence) ?? '' : '';
        return {
          name: row?.option.serviceName ?? '',
          durationMinutes: row?.option.durationMinutes ?? null,
          priceLabel: amount && row && (row.multiplePractitioners || row.optionPricesVary) ? `from ${amount}` : amount,
          description: row?.option.description ?? null,
        };
      }}
      optionState={(serviceId) =>
        person && !person.services.some((svc) => svc.id === serviceId) ? { note: 'with someone else' } : {}
      }
      visitLabel={(groupId) =>
        visit // the visit so far, without the question on screen's own picks
          .filter((id) => !(picks[groupId] ?? []).includes(id))
          .map((id) => rowOf(id)?.option.serviceName)
          .filter(Boolean)
          .join(' · ')
      }
      visitCount={visit.length}
      onContinue={onContinue}
    />
  );
}
