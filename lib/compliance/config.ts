import { z } from 'zod';

/**
 * Venue-level compliance general settings — the app-side port of the web
 * `src/lib/compliance/config.ts` (single source of truth). Persisted in
 * `venues.feature_flags.compliance` (a nested object alongside the boolean
 * `compliance_records_enabled` flag). All fields carry sensible defaults so an
 * absent/partial object resolves to a complete config.
 *
 * NOTE: the retired venue-wide `auto_send_on_booking` toggle is deliberately
 * absent (the web schema `.strip()`s it); that behaviour moved to the
 * per-requirement `online_collection` field. `reminder_cadence_days` defaults
 * to 0 (no reminder) to match the web.
 */

export const COMPLIANCE_FORM_LINK_CHANNELS = ['email', 'sms'] as const;
export type ComplianceFormLinkChannel = (typeof COMPLIANCE_FORM_LINK_CHANNELS)[number];

/** Platform default form-link expiry when neither type nor venue overrides it. */
export const COMPLIANCE_PLATFORM_DEFAULT_LINK_EXPIRY_DAYS = 14;

export const complianceConfigSchema = z
  .object({
    /** Default channel for sending form links. */
    default_form_link_channel: z.enum(COMPLIANCE_FORM_LINK_CHANNELS).default('email'),
    /** Days before a record's expiry to remind the client (0 = no reminder). */
    reminder_cadence_days: z.number().int().min(0).max(90).default(0),
    /** Hours before a booking the client must complete required forms (default for new requirements). */
    lock_period_hours: z.number().int().min(0).max(720).default(0),
    /** Venue-level form-link expiry override (days). Per-type override still wins. */
    form_link_expiry_days: z
      .number()
      .int()
      .min(1)
      .max(90)
      .default(COMPLIANCE_PLATFORM_DEFAULT_LINK_EXPIRY_DAYS),
  })
  // `.strip()` also drops the retired `default_capture_method` and `incomplete_behaviour` (WEAK-16,
  // WEAK-17, 2 Dec 2026): nothing read them, so a stored copy goes on the venue's next save.
  .strip();

export type ComplianceConfig = z.infer<typeof complianceConfigSchema>;

/** Fully-defaulted config (all keys present). */
export const DEFAULT_COMPLIANCE_CONFIG: ComplianceConfig = complianceConfigSchema.parse({});

/**
 * Resolve the venue's compliance config from feature flags, filling defaults for
 * any missing keys. Reads `compliance` defensively as unknown so a partial or
 * malformed stored sub-object yields the full defaults rather than throwing.
 */
export function parseComplianceConfig(
  flags: { compliance?: unknown } | null | undefined,
): ComplianceConfig {
  const raw = flags?.compliance;
  if (raw == null) return { ...DEFAULT_COMPLIANCE_CONFIG };
  const parsed = complianceConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : { ...DEFAULT_COMPLIANCE_CONFIG };
}

/**
 * Resolve the effective form-link expiry in days for a type, in priority order:
 * per-type override, then venue general setting, then platform default (14).
 */
export function resolveFormLinkExpiryDays(
  typeOverrideDays: number | null | undefined,
  config: ComplianceConfig,
): number {
  if (typeof typeOverrideDays === 'number' && typeOverrideDays > 0) return typeOverrideDays;
  if (typeof config.form_link_expiry_days === 'number' && config.form_link_expiry_days > 0) {
    return config.form_link_expiry_days;
  }
  return COMPLIANCE_PLATFORM_DEFAULT_LINK_EXPIRY_DAYS;
}
