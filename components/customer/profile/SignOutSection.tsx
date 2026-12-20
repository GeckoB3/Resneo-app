import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { useAuth } from '@/providers/AuthProvider';

/**
 * A plain "Sign out" for this phone only (portal review 20 Dec 2026). The customer side offered
 * only "Sign out on all devices", so somebody leaving a shared phone also signed themselves out
 * of every other device they use. Staff have had a plain one on Settings all along.
 */
export function SignOutSection() {
  const { signOut } = useAuth();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button label="Sign out" variant="secondary" onPress={() => setConfirming(true)} />
      <ConfirmSheet
        visible={confirming}
        title="Sign out?"
        message="You will be signed out on this phone only. You can sign back in with the same email."
        confirmLabel="Sign out"
        cancelLabel="Cancel"
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void signOut();
        }}
      />
    </>
  );
}
