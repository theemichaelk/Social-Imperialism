import { auth, type ApiError } from '@/lib/api';

export type MeUser = { id?: string; email?: string; name?: string; isAdmin?: boolean };

export type AdminCheckStatus = 'authorized' | 'forbidden' | 'unauthenticated' | 'error';

/**
 * Checks whether the current signed-in user is a Platform Administrator.
 * Distinguishes forbidden (non-admin) from unauthenticated (401) and transient network errors
 * so a brief dev-server reconnect never silently kicks an admin off /dashboard/admin.
 */
export async function checkPlatformAdminDetailed(): Promise<{ status: AdminCheckStatus; message?: string }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const me = (await auth.me()) as { user?: MeUser };
      if (!me?.user) return { status: 'unauthenticated' };
      return { status: me.user.isAdmin ? 'authorized' : 'forbidden' };
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr?.status === 401) {
        return { status: 'unauthenticated' };
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      return { status: 'error', message: apiErr?.message || 'Unable to reach API to verify administrator access.' };
    }
  }
  return { status: 'error', message: 'Unable to verify administrator access.' };
}

/** Returns true only for platform administrators (THEE_MICHAEL authorized emails). */
export async function checkPlatformAdmin(): Promise<boolean> {
  const res = await checkPlatformAdminDetailed();
  return res.status === 'authorized';
}
