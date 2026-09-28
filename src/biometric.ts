/**
 * Biometric gate — REAL device biometrics via expo-local-authentication.
 * Falls back to device passcode; denied/errored approvals never reach the API.
 */
import * as LocalAuthentication from 'expo-local-authentication';

export interface GateResult {
  ok: boolean;
  reason?: string;
}

export async function hasBiometrics(): Promise<boolean> {
  const has = await LocalAuthentication.hasHardwareAsync();
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  return has && enrolled;
}

export async function requestApprovalGate(reason: string): Promise<GateResult> {
  const has = await LocalAuthentication.hasHardwareAsync();
  if (!has) return { ok: false, reason: 'No biometric hardware on this device' };
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  if (!enrolled) return { ok: false, reason: 'No biometrics enrolled — set up fingerprint/face first' };
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: reason,
      fallbackLabel: 'Use passcode',
      cancelLabel: 'Cancel',
    });
    if (result.success) return { ok: true };
    return { ok: false, reason: result.error === 'user_cancel' ? 'Cancelled' : 'Authentication failed' };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'Authentication error' };
  }
}
