export type ServiceId = 'catalogue' | 'scores';
export const SERVICE_NAMES: Record<ServiceId, string> = { catalogue: 'Streaming Availability', scores: 'MDBList' };

/** "keychain": there is no key that MovieFinder can read. "internal": the problem is not the service's fault. */
export type Reason = 'offline' | 'key' | 'keychain' | 'limit' | 'busy' | 'cursor' | 'data' | 'internal';
const TEXTS: Record<Exclude<Reason, 'internal'>, string> = {
  offline: 'cannot be reached. Check the network connection',
  key: 'refused the key',
  keychain: 'needs a key that MovieFinder can read from the Keychain',
  limit: 'has no free requests left for now',
  busy: 'is not answering. Try again later',
  cursor: 'does not know the saved position any more',
  data: 'sent an answer that MovieFinder cannot read',
};

export const describeProblem = (service: ServiceId, reason: Reason) =>
  reason === 'internal'
    ? 'MovieFinder had an unexpected problem. Its log has the details'
    : `${SERVICE_NAMES[service]} ${TEXTS[reason]}`;

/** Its text is shown to the user, and `detail` goes to the log. Neither ever contains a query or a key. */
export class ServiceError extends Error {
  readonly service: ServiceId;
  readonly reason: Reason;
  readonly detail: string;
  constructor(service: ServiceId, reason: Reason, detail = '') {
    super(describeProblem(service, reason));
    this.name = 'ServiceError';
    this.service = service;
    this.reason = reason;
    this.detail = detail;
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

interface Failure {
  reason: Reason;
  detail: string;
  /** How often to try again. */
  retries: number;
  /** Replaces the usual pause before the next try, in milliseconds. */
  pause?: number;
}
type Attempt = { answer: unknown } | Failure;

function limitReached(response: Response, detail: string): Failure {
  const seconds = Number(response.headers.get('Retry-After') ?? NaN);
  if (seconds <= LONGEST_WAIT) return { reason: 'limit', detail, retries: 3, pause: seconds * 1000 };
  // It may only have been too many requests in one second, so one more try tells the difference.
  return { reason: 'limit', detail, retries: 1, pause: LONGEST_WAIT * 1000 };
}

function judge(response: Response, url: URL): Failure {
  const { status } = response;
  const detail = `${url.pathname} answered ${status}`;
  if (status === 401 || status === 403) return { reason: 'key', detail, retries: 0 };
  if (status === 429) return limitReached(response, detail);
  if (status >= 500 || status === 408 || status === 425) return { reason: 'busy', detail, retries: 3 };
  return { reason: status === 400 && url.searchParams.has('cursor') ? 'cursor' : 'data', detail, retries: 0 };
}

function read(text: string, url: URL): Attempt {
  try {
    return { answer: JSON.parse(text) };
  } catch {
    return { reason: 'data', detail: `${url.pathname} answered ${text.length} characters that are not JSON`, retries: 1 };
  }
}

async function attempt({ url, init, fetch }: Request): Promise<Attempt> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
    // The connection can also break while the text arrives, so this belongs to the attempt.
    return response.ok ? read(await response.text(), url) : judge(response, url);
  } catch (error) {
    const code = ((error as Error).cause as { code?: string } | undefined)?.code ?? '';
    const detail = `${url.pathname} failed: ${code || (error as Error).name}`;
    return NO_NETWORK.includes(code) ? { reason: 'offline', detail, retries: 0 } : { reason: 'busy', detail, retries: 3 };
  }
}

export async function requestJson(request: Request): Promise<unknown> {
  for (let tries = 0; ; tries++) {
    const result = await attempt(request);
    if ('answer' in result) return result.answer;
    if (tries >= result.retries) throw new ServiceError(request.service, result.reason, result.detail);
    await request.wait(result.pause ?? PAUSES[tries] ?? 0);
  }
}
