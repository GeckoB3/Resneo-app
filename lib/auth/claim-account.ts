import type { SupabaseClient } from '@supabase/supabase-js';

import { queryKeys } from '@/lib/queries/keys';
import { queryClient } from '@/lib/queries/queryClient';

/**
 * Link the bookings and staff rows held under this person's email to their login, as the web does
 * after every sign-in. Best effort: it never blocks signing in. The customer screens may already
 * have loaded (the session arrives first), so they are asked again once the rows are linked;
 * without this a client who signed in with the emailed code saw no bookings (R1223 AP-1).
 */
export async function claimUserAccount(supabase: SupabaseClient, where: string): Promise<void> {
  try {
    const { error } = await supabase.rpc('claim_user_account');
    if (error) {
      console.warn(`[${where}] claim_user_account:`, error.message);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.customer.all() });
  } catch (caught) {
    console.warn(`[${where}] claim_user_account threw:`, caught instanceof Error ? caught.message : caught);
  }
}
