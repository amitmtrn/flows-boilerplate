import type { AccountRole } from '@type/account';

/** Every role an account can hold. Pure constant; the Account schema uses it as its enum. */
export const ACCOUNT_ROLES: readonly AccountRole[] = ['user', 'admin'];
