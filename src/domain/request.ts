/** The services that need a key. */
export type ServiceId = 'catalogue' | 'scores';
export type ServiceName = ServiceId | 'drive';
export const SERVICE_NAMES: Record<ServiceName, string> = { catalogue: 'Streaming Availability', scores: 'MDBList', drive: 'Google Drive' };

/** "keychain": there is no key that MovieFinder can read. "internal": the problem is not the service's fault. */
export type Reason = 'offline' | 'key' | 'keychain' | 'limit' | 'busy' | 'cursor' | 'full' | 'data' | 'internal';
const TEXTS: Record<Exclude<Reason, 'internal'>, string> = {
  offline: 'cannot be reached. Check the network connection',
  key: 'refused the key',
  keychain: 'needs a key that MovieFinder can read from the Keychain',
  limit: 'has no free requests left for now',
  busy: 'is not answering. Try again later',
  cursor: 'does not know the saved position any more',
  full: 'has no space left',
  data: 'sent an answer that MovieFinder cannot read',
};

/** Google Drive has a sign-in instead of a key. */
const DRIVE_TEXTS: typeof TEXTS = {
  ...TEXTS,
  key: 'needs you to sign in again',
  keychain: 'needs a sign-in that MovieFinder can read from the Keychain',
  limit: 'is busy. Try again later',
};

export function describeProblem(service: ServiceName, reason: Reason): string {
  if (reason === 'internal') return 'MovieFinder had an unexpected problem. Its log has the details';
  return `${SERVICE_NAMES[service]} ${(service === 'drive' ? DRIVE_TEXTS : TEXTS)[reason]}`;
}

/** Its text is shown to the user, and `detail` goes to the log. Neither ever contains a query or a key. */
export class ServiceError<Name extends ServiceName = ServiceId> extends Error {
  readonly service: Name;
  readonly reason: Reason;
  readonly detail: string;
  constructor(service: Name, reason: Reason, detail = '', text = describeProblem(service, reason)) {
    super(text);
    this.name = 'ServiceError';
    this.service = service;
    this.reason = reason;
    this.detail = detail;
  }
}

export interface Request<Name extends ServiceName = ServiceId, Answer = unknown> {
  service: Name;
  url: URL;
  init?: RequestInit;
  fetch(url: URL, init: RequestInit): Promise<Response>;
  wait(ms: number): Promise<void>;
  /** Reads a good answer. Without it, the answer must be JSON. */
  read?(response: Response): Promise<Answer>;
  /** Knows more about a refusal than its number says. */
  judge?(response: Response, detail: string): Promise<Failure | null>;
  /** For large files, in milliseconds. */
  timeout?: number;
}

const PAUSES = [1000, 3000, 9000];
const LONGEST_WAIT = 10;
const NO_NETWORK = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN'];

export interface Failure {
  reason: Reason;
  detail: string;
  /** Replaces the usual text for the user. */
  text?: string;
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

async function refusal({ url, judge: ask }: Request<ServiceName>, response: Response): Promise<Failure> {
  return (await ask?.(response, `${url.pathname} answered ${response.status}`)) ?? judge(response, url);
}

async function attempt(request: Request<ServiceName>): Promise<Attempt> {
  const { url, init, fetch, timeout = 30_000 } = request;
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
    // The connection can also break while the text arrives, so this belongs to the attempt.
    if (!response.ok) return await refusal(request, response);
    return request.read ? { answer: await request.read(response) } : read(await response.text(), url);
  } catch (error) {
    const code = ((error as Error).cause as { code?: string } | undefined)?.code ?? '';
    const detail = `${url.pathname} failed: ${code || (error as Error).name}`;
    return NO_NETWORK.includes(code) ? { reason: 'offline', detail, retries: 0 } : { reason: 'busy', detail, retries: 3 };
  }
}

/** Tries again where that helps. The answer is JSON, unless the request reads it itself. */
export async function request<Name extends ServiceName, Answer>(given: Request<Name, Answer>): Promise<Answer> {
  for (let tries = 0; ; tries++) {
    const result = await attempt(given);
    if ('answer' in result) return result.answer as Answer;
    if (tries >= result.retries) throw new ServiceError(given.service, result.reason, result.detail, result.text);
    await given.wait(result.pause ?? PAUSES[tries] ?? 0);
  }
}

export const requestJson = (json: Omit<Request, 'read'>): Promise<unknown> => request(json);
