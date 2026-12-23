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
const ensure = ok => { if (!ok) throw new Failure('UNCERTAIN'); };
const positive = n => Number.isSafeInteger(n) && n > 0;
const ids = v => Array.isArray(v) && v.every(positive);
const optionalText = s => s === null || typeof s === 'string';
const validDate = s => typeof s === 'string' && Number.isFinite(Date.parse(s));
const statuses = ['active', 'suspended', 'deleted'];
const learner = id => {
  if (!positive(id)) throw new Failure('UNBOUND');
  return '/api/learners/' + id;
};
function course(row) {
  const { course_id: id, parent_course_id: parent, depth, name, name_ja: nameJa,
    description, lesson_count: count } = row ?? {};
  ensure(positive(id) && (parent === null || positive(parent)) && positive(depth) && depth <= 4 &&
    typeof name === 'string' && optionalText(nameJa) && optionalText(description) &&
    Number.isSafeInteger(count) && count >= 0);
  return { id, parent, depth, name, nameJa, description, count };
}
function lessons(row) {
  const { lesson_id: id, position, title, title_ja: titleJa } = row ?? {};
  ensure(positive(id) && positive(position) && typeof title === 'string' && optionalText(titleJa));
  return { id, position, title, titleJa };
}
export function mailLanguage(v) {
  return v === 'zh' ? 'zh-CN' : ['ja','vi','bn','th','zh-CN','zh-TW'].includes(v) ? v : 'en';
}
export function ippo({ origin, token, request = fetch, now = Date.now }) {
  const root = new URL(origin);
  const cache = new Map();
  async function readCached(key, load, fetched) {
    const item = cache.get(key);
    if (item && now() < item.until) return item.value;
    fetched?.();
    const value = await load();
    if (cache.size >= 96) cache.delete(cache.keys().next().value);
    cache.set(key,{value,until:now()+900000});
    return value;
  }
  if (root.protocol !== 'https:' || root.origin !== origin || !token?.trim())
    throw new Failure('CONFIG');
  const call = async (path, body) => {
    let res;
    try {
      res = await request(origin + path, {
        method: body === undefined ? 'GET' : 'POST',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/json', 'X-API-Token': token },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Failure('UNCERTAIN');
    }
    if (res.status === 404 && path.startsWith('/api/courses/')) { cache.clear(); throw new Failure('COURSE'); }
    if (res.status === 400 && path === '/api/sso/tickets' && body?.course_id) {
      cache.clear();
      throw new Failure('COURSE');
    }
    if (res.status === 409 && path.endsWith('/status')) throw new Failure('REVIEW');
    if (res.status !== 200)
      throw new Failure(
        {
          400: 'PROFILE',
          401: 'CONFIG',
          403: path.endsWith('/learning-results') ? 'CONSENT' : 'DISABLED',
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
    origin,
    async create({ email, name, nick, externalId, locale, visibleIds }) {
      const input = {
        email: mailbox(email),
        first_name: cleanName(name),
        display_name: cleanName(nick),
      };
      if (externalId !== undefined) {
        ensure(typeof externalId === 'string' && /^[!-~]{1,100}$/.test(externalId));
        input.external_user_id = externalId;
        input.mail_language = mailLanguage(locale);
        if (visibleIds != null) {
          ensure(ids(visibleIds) && visibleIds.length);
          input.visible_course_ids = visibleIds;
        }
      }
      const data = await call('/api/learners', input);
      if (
        !Number.isSafeInteger(data.learner_id) ||
        data.learner_id <= 0 ||
        (externalId === undefined ? data.created !== true :
          (data.external_user_id !== externalId || data.email !== input.email ||
            typeof data.created !== 'boolean' || !['active','suspended'].includes(data.status))) ||
        (data.email !== undefined && data.email !== input.email)
      )
        throw new Failure('UNCERTAIN');
      return externalId === undefined ? data.learner_id :
        { id: data.learner_id, status: data.status, created: data.created };
    },
    async enter(learnerId, courseId) {
      if (!Number.isSafeInteger(learnerId) || learnerId <= 0) throw new Failure('UNBOUND');
      if (courseId !== undefined && !positive(courseId)) throw new Failure('ACTION');
      const data = await call('/api/sso/tickets', { learner_id: learnerId, course_id: courseId });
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
      return { href: url.href, expiresAt, studyOrigin: origin };
    },
    async courses(fetched) {
      return readCached('list',async()=>{
        const { courses } = await call('/api/courses');
        ensure(Array.isArray(courses));
        return courses.map(course);
      },fetched);
    },
    async detail(id,fetched) {
      if (!positive(id)) throw new Failure('ACTION');
      return readCached(id,async()=>{
        const r = await call('/api/courses/' + id);
        ensure(r.course_id === id && ids(r.child_course_ids) && Array.isArray(r.lessons));
        return { ...course(r), children: r.child_course_ids, lessons: r.lessons.map(lessons) };
      },fetched);
    },
    async setCourses(id, visible) {
      if (visible !== null && !(ids(visible) && visible.length)) throw new Failure('ACTION');
      const r = await call(learner(id) + '/courses', { visible_course_ids: visible });
      ensure(r.learner_id === id && ids(r.visible_course_ids));
      return r.visible_course_ids;
    },
    async setStatus(id, { status, eventId, occurredAt }) {
      ensure(['suspended','active'].includes(status) && typeof eventId === 'string' &&
        /^[!-~]{1,100}$/.test(eventId) && Number.isSafeInteger(occurredAt));
      const r = await call(learner(id) + '/status', {
        status, event_id: eventId, occurred_at: new Date(occurredAt).toISOString(), send_mail: false,
      });
      ensure(r.learner_id === id && ['applied','duplicate','stale'].includes(r.result) &&
        ['active','suspended'].includes(r.status));
      return { status: r.status, result: r.result };
    },
    async remove(id) {
      const r = await call(learner(id) + '/delete', {});
      ensure(r.learner_id === id && r.status === 'deleted' && ['applied','duplicate'].includes(r.result));
    },
    async changes(since, cursor, limit = 100) {
      ensure(Number.isSafeInteger(since) && positive(limit) && limit <= 500);
      const query = new URLSearchParams({ changed_since: new Date(since).toISOString(), limit: String(limit) });
      if (cursor) query.set('cursor', cursor);
      const r = await call('/api/learners?' + query.toString());
      ensure(Array.isArray(r.learners) && optionalText(r.next_cursor));
      return { cursor: r.next_cursor, learners: r.learners.map(v => {
        ensure(positive(v.learner_id) && statuses.includes(v.status) && validDate(v.status_changed_at));
        return { id: v.learner_id, externalId: v.external_user_id, status: v.status,
          at: Date.parse(v.status_changed_at), lastEvent: v.last_event_id };
      }) };
    },
    async consent(id, value) {
      if (typeof value !== 'boolean') throw new Failure('ACTION');
      const r = await call(learner(id) + '/consent', { learning_data_consent: value });
      ensure(r.learner_id === id && r.learning_data_consent === value &&
        (value ? validDate(r.consented_at) : r.consented_at === null));
      return { consent: value, at: value ? Date.parse(r.consented_at) : null };
    },
    async results(id) {
      const r = await call(learner(id) + '/learning-results');
      ensure(r.learner_id === id && Number.isSafeInteger(r.total_study_minutes) &&
        r.total_study_minutes >= 0 && validDate(r.calculated_at));
      const p = r.jlpt_pass_prediction;
      if (p !== null) ensure(p && /^N[1-5]$/.test(p.target_level) &&
        [p.overall,p.vocab_grammar,p.reading,p.listening].every(n => Number.isInteger(n) && n >= 0 && n <= 90));
      return { minutes: r.total_study_minutes, calculatedAt: Date.parse(r.calculated_at),
        prediction: p === null ? null : { level: p.target_level, overall: p.overall,
          vocabulary: p.vocab_grammar, reading: p.reading, listening: p.listening } };
    },
  };
}
