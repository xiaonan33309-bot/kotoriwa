import { Failure, mailbox, cleanName, mailLanguage } from './ippo.mjs';
import { consentInForce, lifecycle, sameProvider } from './lifecycle.mjs';
import { Timestamp } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';

const day = 86400000,
  japan = 9 * 3600000;
export const month = (ms) => new Date(ms + japan).toISOString().slice(0, 7);
function bounds(ms) {
  const local = new Date(ms + japan);
  const y = local.getUTCFullYear(),
    m = local.getUTCMonth();
  return [Date.UTC(y, m, 1) - japan, Date.UTC(y, m + 1, 1) - japan];
}
export const nextMonth = ms => month(bounds(ms)[1]);
function millis(t) {
  return t instanceof Timestamp ? t.toMillis() : NaN;
}
function valid(uid) {
  if (
    !uid ||
    typeof uid !== 'string' ||
    uid.length > 128 ||
    /[\/\x00-\x1f]/.test(uid) ||
    uid === '.' ||
    uid === '..'
  )
    throw new Failure('AUTH');
}
// Synthetic billing must never unlock a production learner.
export function billingMode(project = process.env.GCLOUD_PROJECT) {
  // The same Firebase project can be retained after a deliberate server-side cutover.
  // Fail closed on a misspelled mode instead of accepting test receipts.
  if (project === 'kotoriwa-staging' && process.env.KOTORIWA_BILLING_MODE) {
    const mode=process.env.KOTORIWA_BILLING_MODE;
    return ['production','sandbox'].includes(mode) ? mode : null;
  }
  if (project === 'kotoriwa-production') return 'production';
  if (!project || project === 'kotoriwa-staging' || project.startsWith('demo-')) return 'sandbox';
  return null;
}
// On the shared project, isolate all live month rows, payment IDs and
// checkout keys from sandbox data without overwriting any previous order.
export function billingPaths(project=process.env.GCLOUD_PROJECT) {
  const live=project==='kotoriwa-staging' && billingMode(project)==='production';
  return live
    ? {months:'liveMemberships',orders:'liveSquareOrders',payments:'liveSquarePayments'}
    : {months:'memberships',orders:'squareOrders',payments:'squarePayments'};
}
export function configuredTenant(project=process.env.GCLOUD_PROJECT, explicit=process.env.IPPO_TENANT_ID) {
  const live=project==='kotoriwa-staging' && billingMode(project)==='production';
  if(explicit && !/^[A-Za-z0-9_-]{1,64}$/.test(explicit)) throw new Failure('CONFIG');
  // Separate credentials on a shared origin must not share a learner number.
  if(live) return 'live-'+(explicit||'default');
  return explicit ? 'site-'+explicit : null;
}
export function receipt(r, now, project = process.env.GCLOUD_PROJECT) {
  const mode = billingMode(project);
  if (!mode || (r?.store === 'square' ? r.mode !== mode : mode === 'production')) return null;
  const [first, end] = bounds(now);
  if (
    !r ||
    r.state !== 'paid' ||
    r.paymentVerified !== true ||
    r.currency !== 'JPY' ||
    (r.store === 'square' ? r.amountJPY !== 1000 : r.amountJPY !== 2000) ||
    (r.period !== undefined && r.period !== month(now)) ||
    typeof r.orderId !== 'string' ||
    !r.orderId.trim() ||
    !(millis(r.paidAt) <= now) ||
    r.revoked === true
  )
    return null;
  const start = Math.max(first,r.store==='square'?millis(r.paidAt):Math.floor((millis(r.paidAt)+japan)/day)*day-japan);
  if (!Number.isFinite(start) || now < start || now >= end) return null;
  return {
    start,
    end,
    period: month(now),
    id: r.orderId,
    yen: r.amountJPY,
    ...(r.store==='square'&&r.duration>1?{
      termStart:r.termStart, termEnd:r.termEnd, duration:r.duration, totalJPY:r.totalJPY,
      termSince:Math.max(Date.parse(r.termStart+'-01T00:00:00+09:00'),millis(r.paidAt))
    }:{}),
    days: Math.ceil((end - start) / day),
    daysInMonth: (end - first) / day,
  };
}
// This high-water mark is only a read hint. It never grants a month of access.
// The server writes and reverses every month of a Square term atomically.
export const trackedKey=()=>billingPaths().months+'TrackedThrough';
export const validPeriod=p=>typeof p==='string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(p);
export function shiftPeriod(period,n=1) {
  if(!validPeriod(period))throw new Failure('PERIOD');
  const [y,m]=period.split('-').map(Number);
  const key=new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);
  if(!validPeriod(key))throw new Failure('PERIOD');
  return key;
}
// Follow verified, consecutive purchases only. Skip each whole term rather than
// reading its months individually. Stop at gaps, refunds and unsettled orders.
export async function paidTail(tx,ref,at,current,limit,knownNext) {
  let last=current,through,latest;
  while(last){
    const end=last.termEnd??last.period;
    if(!validPeriod(end)||end<last.period||
       (last.duration>1&&(![3,6,12].includes(last.duration)||last.termStart>last.period||
         shiftPeriod(last.termStart,last.duration-1)!==end)))throw new Failure('REVIEW');
    through=end;
    latest={period:last.termStart??last.period,duration:last.duration??1,totalJPY:last.totalJPY??last.yen};
    if(through>=limit)break;
    const k=shiftPeriod(through);
    const row=k===nextMonth(at)&&knownNext!==undefined?knownNext:(await tx.getAll(ref(k)))[0].data();
    if(!row||row.period!==k||!(millis(row.paidAt)<=at))return {through,latest,unpaid:row};
    last=receipt(row,Date.parse(k+'-01T00:00:00+09:00'));
    if(!last)return {through,latest,unpaid:row};
  }
  return {through,latest};
}
export function makeService(db, provider, now = Date.now, removeIdentity) {
  if(!billingMode()) throw new Failure('CONFIG');
  if (provider.tenant && !/^[a-zA-Z0-9_-]{1,72}$/.test(provider.tenant)) throw new Failure('CONFIG');
  const root=billingPaths().months+'/';
  const docs = (uid) => {
    valid(uid);
    return {
      profile: db.doc('profiles/' + uid),
      link: db.doc('ippoBindings/' + uid),
      paid: db.doc(root + uid + '/months/' + month(now())),
    };
  };
  // Assigned learner seats are separate from orders. A fresh, authenticated
  // login renews a bounded lease. The nightly job suspends idle assignments.
  const matches = (p,who) => (!p?.seat && !who?.assigned) ||
    (!!p?.seat && p.seat.origin === provider.origin && (p.seat.tenant??null)===(provider.tenant??null) && !!provider.origin && (!who || who.assigned === true));
  function access(p, r, at) {
    if (!p?.seat) return receipt(r, at);
    const start = millis(p.seat.start), end = millis(p.seat.end);
    return matches(p) && start <= at && at < end && end - start <= 30 * day ? {start,end} : null;
  }
  // A future month's effective date is not the payment verification clock.
  function prepaid(row, start, at) {
    if (row?.period !== month(start) || !(millis(row.paidAt) <= at)) return null;
    return receipt(row, start);
  }
  // Thirty days can touch a third JST month only across a short February.
  // Require a verified uninterrupted chain. Hints only avoid unneeded reads.
  async function thirdWindow(who, account, current, follow, at, read, scope) {
    const limit = who.authTime + 30 * day;
    if (!current || !follow || current.end !== follow.start || !(limit > follow.end)) return;
    const period = month(follow.end);
    const hints = [account?.[trackedKey()], current.termEnd, follow.termEnd];
    if (!hints.some(p => validPeriod(p) && p >= period)) return;
    const row = await read(db.doc(root + who.uid + '/months/' + period));
    const extra = prepaid(row, follow.end, at);
    if (!extra || extra.start !== follow.end) return;
    // The account may remain signed in when the next course selection changes.
    // An existing study page, however, must end at the scope boundary.
    if (scope !== undefined && JSON.stringify(scope) !== JSON.stringify(row.visibleCourseIds ?? null)) return;
    return { start: extra.start, end: Math.min(extra.end, limit) };
  }
  const { sync, midnight, monthEnd, removePending } = lifecycle(db, provider, now, docs, access, month, bounds, removeIdentity);
  const allowed = (p, r, who) => {
    if (
      !p ||
      p.blocked === true ||
      p.closure ||
      !consentInForce(p, now()) ||
      !matches(p,who) || !access(p, r, now()) ||
      (who && p.email !== who.email)
    )
      throw new Failure('DENIED');
    return p;
  };
  async function profile(who, data = {}, portal = true) {
    const { profile, paid, link } = docs(who.uid);
    return db.runTransaction(async (tx) => {
      const [a, b] = await tx.getAll(profile, paid);
      const old = a.data(),
        email = mailbox(who.email);
      if (old && (old.email !== email || old.blocked || old.closure)) throw new Failure('DENIED');
      if (old && !matches(old, who)) throw new Failure('DENIED');
      if (who.assigned) {
        if (!provider.origin || !Number.isSafeInteger(who.authTime) || who.authTime > now()+30000 ||
            who.authTime + 30*day <= now()) throw new Failure('AUTH');
        const start = Math.min(now(), who.authTime);
        const seat = {origin:provider.origin, ...(provider.tenant ? {tenant:provider.tenant} : {}), start:Timestamp.fromMillis(start), end:Timestamp.fromMillis(start+30*day)};
        const account = old ?? {
          email, name:'Learner', nick:'Kotoriwa '+who.uid.slice(0,6), locale:'ja', registeredAt:Timestamp.fromMillis(now()), seat,
        };
        if (!old) tx.create(profile,account);
        else if (start > millis(old.seat.start)) {
          tx.update(profile,{seat});
          account.seat=seat;
        }
        const window=access(account,null,now());
        if (!window) throw new Failure('DENIED');
        return { profile:{name:account.name,nick:account.nick,email}, authTime:who.authTime,
          consented:consentInForce(account,now()), dataConsent:account.dataConsent===true,
          accessState:'active', assignedWindow:window };
      }
      if (!old && data.register !== true) throw new Failure('REGISTER');
      const at=now();
      if(paid.id!==month(at))throw new Failure('EXPIRED');
      const next = bounds(at)[1];
      // An unpaid order is a display hint only. It must never grant access.
      const nextPeriod = month(next);
      const tracked=old?.[trackedKey()];
      const nextRow = old?.nextPeriod === nextPeriod || old?.pendingNext === nextPeriod ||
        tracked >= nextPeriod || b.data()?.termEnd >= nextPeriod
        ? (await tx.get(db.doc(root + who.uid + '/months/' + nextPeriod))).data()
        : null;
      const upcoming = portal ? receipt(nextRow, next) : prepaid(nextRow, next, at);
      const order = receipt(b.data(), at);
      const extra = !portal && await thirdWindow(who, old, order, upcoming, at, async ref => {
        // Receipts do not identify the learning tenant. Check an existing
        // binding in the same read, without requiring the first handoff.
        const [third, linked] = await tx.getAll(ref, link);
        const bound = linked.data();
        if (bound && (bound.email !== email || !sameProvider(provider, bound, old))) return;
        return third.data();
      });
      // H5 can prepay repeatedly. The learner App only needs its bounded session window.
      const tail = portal && order ? await paidTail(tx,k=>db.doc(root+who.uid+'/months/'+k),at,order,
        tracked>nextPeriod?tracked:nextPeriod,nextRow??null) : {};
      const relevant = [b.data(),nextRow];
      if(tail.unpaid?.period>nextPeriod)relevant.push(tail.unpaid);
      const reviewPeriods=relevant.filter(r=>r?.state==='review').map(r=>r.period);
      const pendingPeriod=relevant.find(r=>r?.state==='squarePending')?.period;
      const pendingPlans = relevant.filter(r=>r?.state==='squarePending'||r?.state==='review')
        .map(r=>({period:r.period,termStart:r.termStart??r.period,duration:r.duration??1,totalJPY:r.totalJPY??1000}));

      const record = old ?? {
        email,
        name: cleanName(data.name),
        nick: cleanName(data.nick),
        locale: mailLanguage(data.locale),
        registeredAt: Timestamp.fromMillis(now()),
      };
      if (!old) tx.create(profile, record);
      return {
        profile: { name: record.name, nick: record.nick, email },
        order,
        upcoming,
        ...(extra ? {extraWindow:extra} : {}),
        ...(pendingPlans.length?{pendingPlans}:{}),
        ...(tail.through?{paidThrough:tail.through,lastPurchase:tail.latest}:{}),
        ...(reviewPeriods.length?{reviewPeriods}:{}),
        ...(pendingPeriod?{pendingPeriod}:{}),
        accessState: order ? 'active' : upcoming ? 'future' :
          b.data()?.state==='review' ? 'review' :
          (b.data()?.revoked || b.data()?.state === 'refunded') ? 'revoked' : 'inactive',
        consented: consentInForce(record,at),
        dataConsent: record.dataConsent === true,
        authTime: who.authTime,
      };
    });
  }
  // The external ID survives timeouts. Never attach a provider identity by email.
  async function binding(uid, who, acceptSharing = false, ticket = true, courseId) {
    const { profile, link, paid } = docs(uid);
    const claim = randomUUID();
    const plan = await db.runTransaction(async (tx) => {
      const [a, b, c] = await tx.getAll(profile, paid, link);
      const stored = a.data();
      const consent = stored && who && acceptSharing === true && !consentInForce(stored,now());
      const p = allowed(
        consent ? { ...stored, sharingAt: Timestamp.fromMillis(now()) } : stored,
        b.data(),
        who,
      );
      if (paid.id !== month(now())) throw new Failure('DENIED');
      if (consent) tx.update(profile, { sharingAt: p.sharingAt });
      const current = c.data();
      if (current && !sameProvider(provider,current,stored)) throw new Failure('REVIEW');
      // Claim a short issuance window inside the existing payment check. Event
      // deliveries never issue tickets or consume a learner's window.
      const attempt = who && ticket ? { lastAttempt: Timestamp.fromMillis(now()) } : {};
      if (current?.state === 'enabled' && current.email === p.email) {
        if (who && ticket && !current.pending &&
            JSON.stringify(current.scope ?? null)===JSON.stringify(b.data()?.visibleCourseIds ?? null) &&
            current.scope!=null && Array.isArray(current.visible) && courseId!==undefined &&
            !current.visible.includes(courseId)) throw new Failure('COURSE');
        if (who && ticket && millis(current.lastAttempt) + 10000 > now()) throw new Failure('LIMIT');
        if (who && ticket) tx.update(link, attempt);
        return { id: current.learnerId, needsSync: current.providerStatus==='suspended' ||
          !!current.pending || millis(current.nextAt) <= now() ||
          JSON.stringify(current.scope ?? null)!==JSON.stringify(b.data()?.visibleCourseIds ?? null) ||
          (current.scope != null && !Array.isArray(current.visible)) };
      }
      const retry = current?.externalId && current.email===p.email &&
        ['syncing','retry'].includes(current.state) && millis(current.claimedAt)+60000<=now();
      if (current && !retry)
        throw new Failure(
          current.state === 'conflict'
            ? 'CONFLICT'
            : ['syncing','retry'].includes(current.state)
              ? 'SYNCING'
              : 'REVIEW',
        );
      // Using an existing assigned seat does not authorize a new billable ID.
      if (p.seat && who?.canProvision !== true) throw new Failure('DENIED');
      const externalId = current?.externalId ?? randomUUID();
      const scope = b.data()?.visibleCourseIds ?? null;
      tx.set(link, {
        ...attempt,
        ...(provider.origin ? {providerOrigin:provider.origin} : {}),
        ...(provider.tenant ? {providerTenant:provider.tenant} : {}),
        externalId,
        scope,
        claim,
        state: 'syncing',
        email: p.email,
        claimedAt: Timestamp.fromMillis(now()),
        lookupSince: current?.lookupSince ?? current?.claimedAt ?? Timestamp.fromMillis(now()),
        intendedEnd: Timestamp.fromMillis(access(p,b.data(),now()).end),
      });
      return { profile: { ...p, externalId, visibleIds: scope }, end:access(p,b.data(),now()).end };
    });
    if (plan.id) {
      if (plan.needsSync) await sync(uid);
      return { id: plan.id, created: plan.needsSync, period: paid.id };
    }
    let id, status;
    try {
      const response = await provider.create(plan.profile);
      id = response.id ?? response;
      status = response.status ?? 'active';
    } catch (e) {
      const state = e instanceof Failure && e.message === 'CONFLICT' ? 'conflict' :
        ['UNCERTAIN','LIMIT'].includes(e.message) ? 'retry' : 'review';
      await db.runTransaction(async (tx) => {
        const old = (await tx.get(link)).data();
        if (old?.claim === claim && old.state === 'syncing') tx.update(link, { state });
      });
      throw new Failure(state === 'conflict' ? 'CONFLICT' : state === 'retry' ? 'SYNCING' : 'REVIEW');
    }
    await db.runTransaction(async (tx) => {
      const old = (await tx.get(link)).data();
      if (old?.claim !== claim || old.state !== 'syncing') throw new Failure('REVIEW');
      const end=Timestamp.fromMillis(plan.end);
      // A retry can find an existing account that IPPO has placed on hold.
      // There is no confirmed local suspension to undo on this path.
      tx.update(link, { learnerId: id, state: status==='active'?'enabled':'review',
        providerStatus:status, nextAt:status==='active'?end:null, entitledUntil:end });
    });
    if (status!=='active') throw new Failure('REVIEW');
    await sync(uid);
    return { id, created: true, period: paid.id };
  }
  async function provision(uid) {
    return (await binding(uid)).id;
  }
  async function changed(uid, eventTime) {
    const { link } = docs(uid);
    const b = (await link.get()).data();
    if (b?.learnerId) return sync(uid,eventTime);
    // Creating a learner is billable even without a login. A receipt alone
    // never provisions an ID. The learner must request the authorized handoff.
  }
  async function close(who, removeAuth) {
    const { profile, link } = docs(who.uid);
    const request = db.doc('closureRequests/' + who.uid);
    const id = randomUUID();
    const result = await db.runTransaction(async tx => {
      const [p, b, r] = await tx.getAll(profile, link, request);
      const account = p.data(), binding = b.data();
      if (r.exists && account?.closure === r.data().requestId) return r.data();
      if (!account || !matches(account,who) || account.email !== who.email || r.exists) throw new Failure('DENIED');
      if (binding && !sameProvider(provider,binding,account)) throw new Failure('REVIEW');
      // Do not race a provider call that may still return a new learner ID.
      if ((binding?.state === 'syncing' && millis(binding.claimedAt) + 60000 > now()) ||
        millis(binding?.claimUntil) > now())
        throw new Failure('SYNCING');
      const entry = {
        ...(provider.origin ? {providerOrigin:provider.origin} : {}),
        ...(provider.tenant ? {providerTenant:provider.tenant} : {}),
        requestId: id, requestedAt: Timestamp.fromMillis(now()), authPending: true,
        providerPending: b.exists && binding.state !== 'conflict' && binding.providerStatus!=='deleted',
        ...(b.exists && !binding.learnerId && binding.state !== 'conflict' ? {
          needsReview:true, reason:'missingLearnerId',
          ...(binding.externalId ? { externalId:binding.externalId } : {})
        } : {}),
        ...(binding?.learnerId && binding.providerStatus!=='deleted' ? { learnerId: binding.learnerId } : {}),
      };
      // A non-identifying lock prevents stale tokens and in-flight registrations
      // from re-creating a profile. No learner name, email or ticket is retained here.
      tx.set(profile, { blocked: true, closure: id });
      if (b.exists) tx.delete(link);
      tx.create(request, entry);
      return entry;
    });
    const providerPending = await removePending(request,result);
    let authPending = result.authPending;
    if (authPending) {
      try {
        await removeAuth();
        await request.update({ authPending: false, authRemovedAt: Timestamp.fromMillis(now()) });
        authPending = false;
      } catch {
        // The private queue remains actionable even if the auth service is unavailable.
        // Do not leak a provider error or let the old credentials regain access.
      }
    }
    return { requestId: result.requestId, providerPending, authPending };
  }
  async function enter(who, acceptSharing = false, courseId) {
    if (courseId !== undefined && (!Number.isSafeInteger(courseId) || courseId < 1))
      throw new Failure('ACTION');
    const uid = who.uid;
    const { id, created, period } = await binding(uid, who, acceptSharing, true, courseId);
    const { profile, paid, link } = docs(uid);
    if (period !== paid.id) throw new Failure('DENIED');
    async function check(snapshot) {
      const [a, b, c] = await (snapshot ?? db).getAll(profile, paid, link);
      allowed(a.data(), b.data(), who);
      if (paid.id !== month(now()) || !sameProvider(provider,c.data(),a.data()) || c.data()?.learnerId !== id || c.data()?.state !== 'enabled' ||
          c.data()?.pending || c.data()?.providerStatus==='suspended')
        throw new Failure('DENIED');
      const scope=b.data()?.visibleCourseIds ?? null;
      const bound=c.data();
      if(bound.email!==who.email || JSON.stringify(bound.scope??null)!==JSON.stringify(scope) ||
          (scope!==null && !Array.isArray(bound.visible))) throw new Failure('SYNCING');
      if(scope!==null && courseId!==undefined && !bound.visible.includes(courseId)) throw new Failure('COURSE');
      const at = now();
      const current = access(a.data(), b.data(), at);
      if (!current || paid.id !== month(at)) throw new Failure('DENIED');
      if (snapshot && !a.data().seat && current.end < who.authTime + 30 * day &&
          (a.data().nextPeriod===month(current.end)||b.data()?.termEnd>=month(current.end)||
           a.data()[trackedKey()]>=month(current.end))) {
        const [future] = await snapshot.getAll(db.doc(root + uid + '/months/' + month(current.end)));
        const follow = prepaid(future.data(), current.end, at);
        // Never extend the viewer across a change in course scope.
        if (follow && follow.start === current.end &&
            JSON.stringify(scope) === JSON.stringify(future.data()?.visibleCourseIds ?? null)) {
          const extra = await thirdWindow(who, a.data(), current, follow, at,
            async ref => (await snapshot.getAll(ref))[0].data(), scope);
          return extra?.end ?? follow.end;
        }
      }
      return current.end;
    }
    // A bound account just passed all three checks in the transaction. Only
    // creation has a network gap before issuance. Always re-check after issuance.
    if (created) await check();
    const ticket = await provider.enter(id,courseId);
    // Keep the external call outside Firestore. Read all required months at
    // one revision so a concurrent reversal cannot create a fictitious term.
    const verifiedEnd = await db.runTransaction(check, { readOnly: true });
    const until = Math.min(verifiedEnd, who.authTime + 30 * day);
    if (until <= now() || ticket.expiresAt <= now() + 1000) throw new Failure('EXPIRED');
    return { ...ticket, until };
  }
  async function studyAccess(who, allowRevocation=false, recover=true) {
    const {profile, paid, link} = docs(who.uid);
    const [p,r,b] = await db.getAll(profile, paid, link);
    const user=p.data(), row=b.data();
    if (row && (!sameProvider(provider,row,user) || row.email!==who.email)) throw new Failure('REVIEW');
    // A bounded seat can be renewed by signing in after an idle suspension.
    // Only recover automatic holds. Provider-side manual holds stay in review.
    if (recover && !allowRevocation && user?.seat && who.assigned && row?.state==='enabled' && row.learnerId &&
        row.providerStatus==='suspended' && !row.pending && consentInForce(user,now()) &&
        !user.blocked && !user.closure && matches(user,who) && user.email===who.email &&
        paid.id===month(now()) && access(user,r.data(),now())){
      await sync(who.uid);
      return studyAccess(who,false,false);
    }
    if (!user || user.blocked || user.closure || user.email!==who.email || !matches(user,who) ||
      (!allowRevocation && (!access(user,r.data(),now()) || paid.id!==month(now()) ||
        (row && (row.state!=='enabled'||row.pending||row.providerStatus==='suspended')))))
      throw new Failure('DENIED');
    return {user, row, scope:r.data()?.visibleCourseIds ?? null, end:access(user,r.data(),now())?.end};
  }
  async function catalog(who, courseId) {
    const { user,row,scope,end } = await studyAccess(who);
    // Re-read only the entitlement after uncached provider I/O. Cached course
    // hits and ordinary wake events do not add a second Firestore read.
    let pendingIO=false;
    const fetched=()=>{pendingIO=true};
    async function confirmAccess(){
      if(!(end>now()))throw new Failure('DENIED');
      if(!pendingIO)return;
      const refs=docs(who.uid);
      if(user.seat){
        const account=(await refs.profile.get()).data();
        if(!account?.seat || account.blocked || account.closure || account.email!==who.email ||
            !access(account,null,now()))throw new Failure('DENIED');
      } else {
        const latest=(await refs.paid.get()).data();
        if(!(end>now())||!receipt(latest,now()))throw new Failure('DENIED');
        if(JSON.stringify(latest.visibleCourseIds??null)!==JSON.stringify(scope))throw new Failure('SYNCING');
      }
    }
    const list = await provider.courses(fetched);
    if (!(end>now())) throw new Failure('DENIED');
    // A pending change must not expose the previous set of courses.
    const matched = JSON.stringify(row?.scope ?? null) === JSON.stringify(scope);
    if (row && !matched) throw new Failure('SYNCING');
    const restricted = scope == null ? null : (row?.visible ?? scope);
    const allowedIds = restricted && new Set(restricted);
    if (allowedIds && !row?.visible) {
      // Before provisioning, infer only ancestors and the descendants of
      // explicitly selected nodes. An inferred ancestor never grants siblings.
      const chosen = new Set(scope);
      const byId = new Map(list.map(c=>[c.id,c]));
      for (const c of list) {
        let p = c;
        for (let level=0; p && level<4; level++,p=byId.get(p.parent)) {
          if (chosen.has(c.id)) allowedIds.add(p.id);
          if (chosen.has(p.id)) allowedIds.add(c.id);
        }
      }
    }
    const courses = allowedIds ? list.filter(c=>allowedIds.has(c.id)) : list;
    if (courseId === undefined) { await confirmAccess(); return {courses}; }
    if (!courses.some(c=>c.id===courseId)) throw new Failure('COURSE');
    const detail=await provider.detail(courseId,fetched);
    await confirmAccess();
    return {course:{...detail, children:detail.children.filter(i=>courses.some(c=>c.id===i))}};
  }
  async function dataConsent(who,value,acceptSharing=false) {
    if (typeof value!=='boolean') throw new Failure('ACTION');
    if (value) await binding(who.uid,who,acceptSharing,false);
    const {row}=await studyAccess(who,!value);
    if(!row?.learnerId) throw new Failure('UNBOUND');
    const result=await provider.consent(row.learnerId,value);
    const {profile,link}=docs(who.uid);
    await db.runTransaction(async tx=>{
      const [p,b]=await tx.getAll(profile,link);
      if(!sameProvider(provider,b.data(),p.data()) || p.data()?.email!==who.email || b.data()?.learnerId!==row.learnerId) throw new Failure('DENIED');
      tx.update(profile,{dataConsent:value, dataConsentAt:Timestamp.fromMillis(now())});
    });
    return result;
  }
  async function results(who) {
    const {row,user}=await studyAccess(who);
    if(!row?.learnerId || !user.dataConsent) throw new Failure('CONSENT');
    const previous=millis(user.dataConsentAt);
    let report;
    try { report=await provider.results(row.learnerId); }
    catch (err) {
      if (err instanceof Failure && err.message==='CONSENT') {
        // The provider stopped sharing. Do not overwrite a newer user choice.
        const refs=docs(who.uid);
        await db.runTransaction(async tx=>{
          const [p,b]=await tx.getAll(refs.profile,refs.link);
          if(p.data()?.dataConsent && p.data().email===who.email && b.data()?.learnerId===row.learnerId &&
             b.data().email===who.email && sameProvider(provider,b.data(),p.data()) &&
             Object.is(previous,millis(p.data().dataConsentAt)))
            tx.update(refs.profile,{dataConsent:false,dataConsentAt:Timestamp.fromMillis(now())});
        });
      }
      throw err;
    }
    const latest=await studyAccess(who,false,false);
    if (!latest.user.dataConsent || !Object.is(previous,millis(latest.user.dataConsentAt)) || latest.row?.learnerId!==row.learnerId)
      throw new Failure('CONSENT');
    return {results:report};
  }
  return { profile, provision, enter, close, catalog, dataConsent, results, changed, midnight, monthEnd };
}
