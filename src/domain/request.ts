export type ServiceId = 'catalogue' | 'scores';
export const SERVICE_NAMES: Record<ServiceId, string> = { catalogue: 'Streaming Availability', scores: 'MDBList' };

export type Reason = 'offline' | 'key' | 'limit' | 'busy' | 'cursor' | 'data';
const TEXTS: Record<Reason, string> = {
  offline: 'cannot be reached. Check the network connection',
  key: 'refused the key',
  limit: 'has no free requests left for now',
  busy: 'is not answering. Try again later',
  cursor: 'does not know the saved position any more',
  data: 'sent an answer that MovieFinder cannot read',
};

/** Its text is shown to the user, so it never contains an address or a key. */
export class ServiceError extends Error {
  readonly service: ServiceId;
  readonly reason: Reason;
  constructor(service: ServiceId, reason: Reason) {
    super(`${SERVICE_NAMES[service]} ${TEXTS[reason]}`);
    this.name = 'ServiceError';
    this.service = service;
    this.reason = reason;
  }
}

export interface Request {
  service: ServiceId;
  url: URL;
  init?: RequestInit;
  fetch(url: URL, init: RequestInit): Promise<Response>;
  wait(ms: number): Promise<void>;
}

const PAUSES = [1000, 3000, 9000];
const LONGEST_WAIT = 10;
const NO_NETWORK = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN'];

/** Either the answer, or why there is none. `pause` replaces the usual pause before the next try. */
type Attempt = { response: Response } | { reason: Reason; again: boolean; pause?: number };

function judge(response: Response, url: URL): Attempt {
  const { status } = response;
  if (response.ok) return { response };
  if (status === 401 || status === 403) return { reason: 'key', again: false };
  if (status === 429) {
    const seconds = Number(response.headers.get('Retry-After') ?? NaN);
    return seconds <= LONGEST_WAIT
      ? { reason: 'limit', again: true, pause: seconds * 1000 }
      : { reason: 'limit', again: false };
  }
  if (status >= 500) return { reason: 'busy', again: true };
  return { reason: url.searchParams.has('cursor') ? 'cursor' : 'data', again: false };
}

async function attempt({ url, init, fetch }: Request): Promise<Attempt> {
  try {
    return judge(await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }), url);
  } catch (error) {
    const code = ((error as Error).cause as { code?: string } | undefined)?.code ?? '';
    return NO_NETWORK.includes(code) ? { reason: 'offline', again: false } : { reason: 'busy', again: true };
  }
}

export async function requestJson(request: Request): Promise<unknown> {
  for (let tries = 0; ; tries++) {
    const result = await attempt(request);
    if ('response' in result) {
      return result.response.json().catch(() => {
        throw new ServiceError(request.service, 'data');
      });
    }
    const pause = PAUSES[tries];
    if (!result.again || pause === undefined) throw new ServiceError(request.service, result.reason);
    await request.wait(result.pause ?? pause);
  }
}
