export type TenantIdentity = { principalId: string; tenantId?: string; role?: 'owner' | 'staff' };

export function requireTenantMembership(identity: TenantIdentity, requestedTenantId: string) {
  if (!identity.tenantId || identity.tenantId !== requestedTenantId) throw new Error('Forbidden');
  if (!identity.role) throw new Error('Forbidden');
  return true;
}
