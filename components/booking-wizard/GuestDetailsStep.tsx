import { useRef } from 'react';
import { StyleSheet } from 'react-native';

import {
  GuestDetailsForm,
  type GuestDetails,
  type GuestDetailsFormProps,
  type GuestFormHandle,
} from '@/components/booking-wizard/GuestDetailsForm';
import { WizardFormScroll } from '@/components/booking-wizard/WizardFormScroll';
import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme/index';

export type { GuestDetails };

type GuestDetailsStepProps = Omit<GuestDetailsFormProps, 'ref' | 'title' | 'collapsePicked'> & {
  onContinue: () => void;
};

/**
 * The client's details as a step of its own, with Continue: classes, events, resources and groups.
 * An appointment shows the same form on the screen that creates the booking (UX audit AD-2).
 */
export function GuestDetailsStep({ onContinue, ...form }: GuestDetailsStepProps) {
  const formRef = useRef<GuestFormHandle>(null);
  return (
    <WizardFormScroll contentStyle={styles.container}>
      <GuestDetailsForm {...form} ref={formRef} />
      <Button
        label="Continue"
        fullWidth
        onPress={() => {
          if (formRef.current?.validate()) onContinue();
        }}
      />
    </WizardFormScroll>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
});
