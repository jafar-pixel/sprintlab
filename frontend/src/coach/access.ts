/** Strict allow-list for the separate coach tools application. */
export function canUseCoachTools(role: string | null | undefined): boolean {
  return role === 'coach' || role === 'admin';
}
