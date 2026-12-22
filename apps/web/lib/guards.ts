/** Where a visitor of /admin goes: null to stay, or a path to redirect to. */
export const adminRedirect = (isAdmin: boolean): string | null => (isAdmin ? null : "/biblioteca");
