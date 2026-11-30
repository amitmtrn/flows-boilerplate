/**
 * Loads the job named by `data.params.id`, scoped to the signed-in account, onto `data.job`.
 *
 * A job of another account answers 404, not 403 (same reasoning as loadOwnedNote).
 * Requires `data.account` (the projection getUser returns).
 */
import { HttpError } from '@lib/httpError';
import type { Unsafe } from '@infra/unsafe';

export async function loadOwnedJob(
    data: { params?: Record<string, string>; account?: { _id: string } },
    unsafe: Pick<Unsafe, 'jobs'>,
) {
    const id = data.params?.id;
    if (!id) throw new HttpError(400, 'a job id is required');

    const job = await unsafe.jobs.get(id);

    if (!job || !data.account || job.accountId !== data.account._id) {
        throw new HttpError(404, 'job not found');
    }

    return { ...data, job };
}
