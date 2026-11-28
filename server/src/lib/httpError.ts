/**
 * The one allowed re-export in `lib/`: gives actions and flows a single import path for
 * `HttpError` (`@lib/httpError`) so they never import the http-trigger package themselves.
 */
export { HttpError } from '@codeinkit/http-trigger/dist';
