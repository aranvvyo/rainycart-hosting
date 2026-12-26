/**
 * Pure staff-role rules, kept free of database imports so they can be tested directly.
 * A caller may grant or change Super Admin only when the caller is a Super Admin.
 * Other staff permissions (for example admins.manage) do not override this.
 */
export function mayGrantOrChangeRoles(callerRoleKey: string, touchedRoleKeys: Array<string | null | undefined>): boolean {
  if (!touchedRoleKeys.includes('SUPER_ADMIN')) return true;
  return callerRoleKey === 'SUPER_ADMIN';
}
