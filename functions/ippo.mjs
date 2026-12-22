// Server only. Never log request bodies, provider responses, or login links.
export class Failure extends Error {
  constructor(code) {
    super(code);
    this.name = 'Failure';
  }
}
export function cleanName(s) {
  if (typeof s !== 'string' || !s.trim() || [...s.trim()].length > 50 || /[\x00-\x1f]/.test(s))
    throw new Failure('PROFILE');
  return s.trim();
}
export function mailbox(s) {
  if (
    typeof s !== 'string' ||
    s.length > 254 ||
    !/^\S+@[^\s@]+\.[^\s@]+$/.test(s.trim()) ||
    s.split('@').length !== 2
  )
    throw new Failure('PROFILE');
  return s.trim().toLowerCase();
}
export function ippo({ origin, token, request = fetch, now = Date.now }) {
  const root = new URL(origin);
  if (root.protocol !== 'https:' || root.origin !== origin || !token?.trim())
    throw new Failure('CONFIG');
  const post = async (path, body) => {
    let res;
    try {
      res = await request(origin + path, {
        method: 'POST',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/json', 'X-API-Token': token },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Failure('UNCERTAIN');
    }
    if (res.status !== 200)
      throw new Failure(
        {
          400: 'PROFILE',
          401: 'CONFIG',
          403: 'DISABLED',
          404: 'UNBOUND',
          409: 'CONFLICT',
          429: 'LIMIT',
        }[res.status] ?? 'UNCERTAIN',
      );
    if (!/^application\/json\b/i.test(res.headers.get('content-type') || ''))
      throw new Failure('UNCERTAIN');
    const result = await res.json().catch(() => null);
    if (result?.status !== 200 || !result.data) throw new Failure('UNCERTAIN');
    return result.data;
  };
  return {
    async create({ email, name, nick }) {
      const input = {
        email: mailbox(email),
        first_name: cleanName(name),
        display_name: cleanName(nick),
      };
      const data = await post('/api/learners', input);
      if (
        !Number.isSafeInteger(data.learner_id) ||
        data.learner_id <= 0 ||
        data.created !== true ||
        (data.email !== undefined && data.email !== input.email)
      )
        throw new Failure('UNCERTAIN');
      return data.learner_id;
    },
    async enter(learnerId) {
      if (!Number.isSafeInteger(learnerId) || learnerId <= 0) throw new Failure('UNBOUND');
      const data = await post('/api/sso/tickets', { learner_id: learnerId });
      const expiresAt = Date.parse(data.expires_at);
      const ttl = expiresAt - now();
      if (
        !Number.isFinite(ttl) ||
        ttl <= 1000 ||
        ttl > 65000 ||
        typeof data.ticket !== 'string' ||
        !data.ticket.trim() ||
        data.ticket.length > 4096
      )
        throw new Failure('EXPIRED');
      const url = new URL('/sso/login', origin);
      url.searchParams.set('ticket', data.ticket);
      return { href: url.href, expiresAt };
    },
  };
}
