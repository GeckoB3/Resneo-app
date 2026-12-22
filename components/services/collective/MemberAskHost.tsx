import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChoiceRow } from '@/components/linked/setup/ChoiceRow';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Text } from '@/components/ui/Text';
import { areaCopy } from '@/lib/collective-area/copy';
import { useSuggestServices } from '@/lib/queries/useCollectiveCurate';
import { refusalText, useSuggestService } from '@/lib/queries/useCollectiveServiceTools';
import { isParked, type VenueCollective } from '@/lib/services/collective-service';
import { radius, spacing } from '@/theme/index';
import { useTheme } from '@/theme/useTheme';
import type { ManagedService } from '@/types/services-manage';

/**
 * A member asking its host to add services to the collective page, from the Services screen (web
 * `MemberAskHost.tsx`, CO-5, 2026-12-21).
 *
 * A member's new service is not on the page until the host adds it, and once the page takes
 * bookings for the business nobody can book the service until then. The Add form says so and asks
 * the host by default, the services Set up with AI brings in get the same question in one go, and
 * a card's "Suggest to {host}" asks for one. Manage Collective has the full list.
 */
export function useMemberAskHost(input: {
  /** The collective this admin's venue is a member of; null for a host, for staff, and outside one. */
  collective: VenueCollective | null;
  services: readonly ManagedService[];
  /** The services already waiting for the host. */
  suggestedIds: ReadonlySet<string>;
  /** Set up with AI is open. */
  setupOpen: boolean;
}) {
  const { collective, services, suggestedIds, setupOpen } = input;
  const suggestOne = useSuggestService();
  const suggestMany = useSuggestServices();
  /** The Add form's box: asked for unless unticked. */
  const [ask, setAsk] = useState(true);
  /** The service a card's "Suggest to {host}" is asking about. */
  const [question, setQuestion] = useState<ManagedService | null>(null);
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  // What Set up with AI added: whatever was not here when it opened. Nothing shows while it is open.
  const [before, setBefore] = useState<ReadonlySet<string> | null>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (setupOpen !== wasOpen) {
    setWasOpen(setupOpen);
    if (setupOpen) setBefore(new Set(services.map((s) => s.id)));
  }
  const toAskFor = useMemo(
    () =>
      collective && before && !setupOpen
        ? services.filter((s) => !before.has(s.id) && isParked(s) && !suggestedIds.has(s.id)).map((s) => s.id)
        : [],
    [collective, before, setupOpen, services, suggestedIds],
  );

  const host = collective?.hostVenueName;

  /** After the Add form saves a new service: ask for it, if the box is ticked. The service is saved either way. */
  const askForCreated = async (serviceId: string) => {
    if (!collective) {
      // A venue's first service: the screen learns of its collective from its services, so it could
      // not say so in the form. The question comes above the list instead.
      setBefore(new Set(services.map((s) => s.id)));
      return;
    }
    if (!ask) return;
    setNote(null);
    try {
      await suggestOne.mutateAsync({ collectiveId: collective.id, serviceId });
      setNote({ tone: 'ok', text: areaCopy('svc.member.add.done', { host }) });
    } catch {
      setNote({ tone: 'error', text: areaCopy('svc.member.add.failed', { host }) });
    }
  };

  const askForAll = () => {
    if (!collective || toAskFor.length === 0) return;
    setNote(null);
    suggestMany.mutate(
      { collectiveId: collective.id, serviceIds: toAskFor },
      {
        onSuccess: () => {
          setBefore(null);
          setNote({ tone: 'ok', text: areaCopy('svc.member.addMany.done', { host }) });
        },
      },
    );
  };

  const confirmQuestion = () => {
    if (!question || !collective) return;
    suggestOne.mutate(
      { collectiveId: collective.id, serviceId: question.id },
      {
        onSuccess: () => {
          setQuestion(null);
          setNote({ tone: 'ok', text: areaCopy('svc.member.suggest.done', { host }) });
        },
        onError: (error) => {
          setQuestion(null);
          setNote({ tone: 'error', text: refusalText(error, SEND_FAILED, SEND_OFFLINE) });
        },
      },
    );
  };

  return {
    collective,
    ask,
    setAsk,
    note,
    setNote,
    askForCreated,
    question,
    setQuestion,
    confirmQuestion,
    asking: suggestOne.isPending,
    toAskFor,
    askForAll,
    askingForAll: suggestMany.isPending,
    allError: suggestMany.isError ? refusalText(suggestMany.error, SEND_FAILED, SEND_OFFLINE) : null,
    dismissAll: () => {
      suggestMany.reset();
      setBefore(null);
    },
  };
}

const SEND_FAILED = 'Could not send the suggestion. Please try again.';
const SEND_OFFLINE = 'Could not send the suggestion. Please check your connection.';

export type MemberAskHost = ReturnType<typeof useMemberAskHost>;

/** In a member's Add form: when clients can book the service, and whether to ask the host now. */
export function MemberAddServiceBox({ member, disabled }: { member: MemberAskHost; disabled: boolean }) {
  const { collective } = member;
  if (!collective) return null;
  const words = { host: collective.hostVenueName, collective: collective.name };
  return (
    <ChoiceRow
      kind="checkbox"
      selected={member.ask}
      title={areaCopy('svc.member.add.ask', words)}
      summary={areaCopy(collective.heldBack ? 'svc.member.add.note' : 'svc.member.add.noteOpen', words)}
      disabled={disabled}
      onPress={() => member.setAsk((on) => !on)}
    />
  );
}

/** Above the list: what the last ask did, and the question after Set up with AI. */
export function MemberAskHostNotes({ member }: { member: MemberAskHost }) {
  const { colors } = useTheme();
  const { collective, note, toAskFor } = member;
  const words = { host: collective?.hostVenueName, collective: collective?.name };
  return (
    <>
      {note ? (
        <View
          accessibilityRole={note.tone === 'error' ? 'alert' : 'summary'}
          accessibilityLiveRegion="polite"
          style={[
            styles.box,
            note.tone === 'error'
              ? { backgroundColor: colors.dangerSurface, borderColor: colors.danger }
              : { backgroundColor: colors.successSurface, borderColor: colors.success },
          ]}>
          <Text variant="bodySmall">{note.text}</Text>
        </View>
      ) : null}
      {collective && toAskFor.length > 0 ? (
        <View style={[styles.box, { backgroundColor: colors.infoSurface, borderColor: colors.brand }]}>
          <Text variant="bodySmall">
            {areaCopy(collective.heldBack ? 'svc.member.addMany.note' : 'svc.member.addMany.noteOpen', words)}
          </Text>
          {member.allError ? (
            <View accessibilityRole="alert">
              <Text variant="bodySmall" tone="danger">
                {member.allError}
              </Text>
            </View>
          ) : null}
          <Button
            label={areaCopy('svc.member.addMany.ask', words)}
            loading={member.askingForAll}
            onPress={member.askForAll}
          />
          <Button
            label={areaCopy('svc.member.addMany.later')}
            variant="ghost"
            disabled={member.askingForAll}
            onPress={member.dismissAll}
          />
        </View>
      ) : null}
    </>
  );
}

/** The question before a service is suggested from its card (web "Suggest to {host}", N25). */
export function MemberSuggestSheet({ member }: { member: MemberAskHost }) {
  const { collective, question } = member;
  const words = { host: collective?.hostVenueName, service: question?.name, collective: collective?.name };
  const open = question !== null && collective !== null;
  return (
    <ConfirmSheet
      visible={open}
      title={open ? areaCopy('svc.member.suggest.title', words) : ''}
      message={open ? areaCopy('svc.member.suggest.message', words) : undefined}
      confirmLabel={areaCopy('svc.member.suggest.confirm')}
      destructive={false}
      loading={member.asking}
      onClose={() => {
        if (!member.asking) member.setQuestion(null);
      }}
      onConfirm={member.confirmQuestion}
    />
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
