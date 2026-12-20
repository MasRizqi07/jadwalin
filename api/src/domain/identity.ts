export type StaticWebAppPrincipal = {
  id: string;
  email: string;
  roles: string[];
};

type RawPrincipal = {
  identityProvider?: unknown;
  userId?: unknown;
  userDetails?: unknown;
  userRoles?: unknown;
};

export function readStaticWebAppPrincipal(encoded: string | null | undefined): StaticWebAppPrincipal | undefined {
  if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return undefined;
  try {
    const raw = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as RawPrincipal;
    if (typeof raw.identityProvider !== 'string' || typeof raw.userId !== 'string' || !raw.userId) return undefined;
    return {
      id: `${raw.identityProvider.toLowerCase()}:${raw.userId}`,
      email: typeof raw.userDetails === 'string' ? raw.userDetails : '',
      roles: Array.isArray(raw.userRoles) ? raw.userRoles.filter((role): role is string => typeof role === 'string') : []
    };
  } catch {
    return undefined;
  }
}

export function hasRole(principal: StaticWebAppPrincipal | undefined, role: string): boolean {
  return Boolean(principal?.roles.includes(role));
}
