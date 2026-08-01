/**
 * Constants are exposed as getter actions, not as free-floating exported objects — that keeps
 * them swappable in a flow and consistent with the "everything is an action" rule.
 */
import { ACCOUNT_ROLES, type AccountRole } from '@type/account';

export async function getRoles(data: {}) {
    return { ...data, roles: ACCOUNT_ROLES };
}

export async function getAdminRole(data: {}) {
    const adminRole: AccountRole = 'admin';
    return { ...data, adminRole };
}
