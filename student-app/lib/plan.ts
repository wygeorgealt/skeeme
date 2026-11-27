/**
 * Single source of truth for Pro entitlement checks across the mobile app.
 * Prevents any screen from accidentally treating a paid user as Free or showing
 * upgrade prompts to Pro users.
 */
export function isProUser(
    user:
        | {
              plan_name?: string | null;
              is_premium?: boolean | null;
              is_guest?: boolean | null;
          }
        | null
        | undefined,
    isGuest?: boolean,
): boolean {
    if (!user || isGuest || user.is_guest === true) return false;
    if (user.is_premium === true) return true;
    const plan = (user.plan_name || '').trim().toLowerCase();
    return plan !== '' && plan !== 'free' && plan !== 'guest';
}
