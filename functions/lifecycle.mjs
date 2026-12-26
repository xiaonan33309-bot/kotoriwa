import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { Failure } from './ippo.mjs';

const stamp = t => Timestamp.fromMillis(t);
const day = 86400000;
const deferred = e => e instanceof Failure && ['UNCERTAIN','LIMIT','CONFIG'].includes(e.message);

// Match the grant checks used at entry. A malformed or future consent is not a grant.
export function consentInForce(profile, at) {
  return profile?.sharingAt instanceof Timestamp && profile.sharingAt.toMillis() <= at;
}

// IDs are only meaningful within one IPPO tenant. Legacy records without
// site metadata require an explicit migration mapping. Never infer their
// ownership from the current API destination.
export function sameProvider(provider,row,profile) {
  const origin = provider.origin ?? null;
  const tenant = provider.tenant ?? null;
  if (profile?.seat && (profile.seat.tenant ?? null) !== tenant) return false;
  if ((row?.providerTenant ?? profile?.seat?.tenant ?? null) !== tenant) return false;
  const seat = profile?.seat?.origin;
  if (seat && seat !== origin) return false;
  const recorded = row?.providerOrigin ?? seat ?? process.env.IPPO_LEGACY_ORIGIN ?? null;
  return recorded === origin;
}

// No client can nominate a learner, change their entitlement, or trigger a batch.
export function lifecycle(db, provider, now, docs, access, month, bounds, removeIdentity) {
  const links = () => db.collection('ippoBindings');
  const closures = () => db.collection('closureRequests');
  async function removePending(ref, row) {
    if (!row?.providerPending || !row.learnerId) return !!row?.providerPending;
    if (!sameProvider(provider,row)) return true;
    try {
      await provider.remove(row.learnerId);
      await ref.update({ providerPending: false, learnerId: null, providerRemovedAt: stamp(now()) });
      return false;
    } catch {
      // Authentication deletion must proceed even when IPPO is unavailable.
      return true;
    }
  }

  // Claim and persist an event *before* sending. A retry uses the same event ID and time.
  async function sync(uid, changedAt = now()) {
    const { profile, paid, link } = docs(uid);
    const work = await db.runTransaction(async tx => {
      const [p, r, b] = await tx.getAll(profile, paid, link);
      const row = b.data(), user = p.data(), order = r.data();
      if (!row?.learnerId || row.state !== 'enabled') return;
      if (!sameProvider(provider,row,user)) throw new Failure('REVIEW');
      const t = now();
      if (month(t) !== paid.id) throw new Failure('SYNCING');
      const current = consentInForce(user,t) && !user.blocked && !user.closure &&
        user.email === row.email && access(user, order, t);
      const status = current ? 'active' : 'suspended';
      const next = current ? stamp(current.end) : null;
      const visible = current ? order?.visibleCourseIds ?? null : null;
      const coursesChanged = !!current && (JSON.stringify(row.scope ?? null) !== JSON.stringify(visible) ||
        (visible !== null && !Array.isArray(row.visible)));
      if (row.pending && row.claimUntil?.toMillis() > t) throw new Failure('SYNCING');
      if (!row.pending && !coursesChanged && (row.providerStatus ?? 'active') === status) {
        if ((row.nextAt?.toMillis() ?? null) !== (next?.toMillis() ?? null))
          tx.update(link, { nextAt: next, entitledUntil:next });
        return;
      }
      const change = current ? Math.max(user.sharingAt.toMillis(),
        user.seat ? current.start : Math.max(bounds(t)[0], order.paidAt.toMillis())) :
        (row.entitledUntil?.toMillis() <= t ? row.entitledUntil.toMillis() : changedAt);
      // A timed-out request may already have reached IPPO. Supersede an obsolete
      // suspension on renewal just as we supersede an obsolete grant on refund.
      // Repeating an unchanged operation still uses its original event and time.
      const override = row.pending && row.pending.status !== status;
      if (override && row.pending.occurredAt >= t) throw new Failure('SYNCING');
      const previous=Math.max(row.lastStatusAt?.toMillis()??0,override?row.pending.occurredAt:0);
      const pending = !override && row.pending ? row.pending : {
        status, eventId: randomUUID(), occurredAt: Math.min(t, Math.max(change,previous+1)),
        changeStatus: !!override || (row.providerStatus ?? 'active') !== status, coursesChanged, visible };
      const claim = randomUUID();
      tx.update(link, { ...(provider.origin ? {providerOrigin:provider.origin} : {}), pending, syncClaim: claim, claimUntil: stamp(t+35000), nextAt: stamp(t+36000) });
      return { pending, claim, assigned:!!user?.seat, email:row.email, id: row.learnerId, stale: pending.status !== status ||
        (pending.coursesChanged && JSON.stringify(pending.visible) !== JSON.stringify(visible)), next,
        priorEnd:row.entitledUntil?.toMillis() };
    });
    if (!work) return;
    const { pending, id, claim, next } = work;
    let result, visible;
    try {
      if (pending.coursesChanged && !work.stale)
        visible = await provider.setCourses(id, pending.visible);
      if (pending.changeStatus) result = await provider.setStatus(id, pending);
    } catch (e) {
      await db.runTransaction(async tx => {
        const row = (await tx.get(link)).data();
        if (row?.syncClaim === claim) tx.update(link, {
          claimUntil: null, nextAt: stamp(now()+60000), ...(deferred(e) ? {} : { state:'review' }),
        });
      });
      throw e;
    }
    // A stale acknowledgement says nothing about who currently owns a hold.
    const mismatch = result && (result.status !== pending.status ||
      (result.status==='suspended' && result.result==='stale'));
    const observed = now();
    await db.runTransaction(async tx => {
      const row = (await tx.get(link)).data();
      if (row?.syncClaim !== claim) throw new Failure('REVIEW');
      tx.update(link, { providerStatus: result?.status ?? pending.status,
        ...(result && !mismatch ? { lastEvent: pending.eventId, lastStatusAt:stamp(pending.occurredAt) } : {}),
        // This is the response observation time, not IPPO's billing timestamp.
        // Do not infer a free month from a backdated occurred_at or a retry.
        ...(result?.status==='suspended' && !mismatch ? {
          suspensionObservedAt:stamp(observed),
          ...(month(observed)!==month(pending.occurredAt) ||
             (work.priorEnd && observed>=work.priorEnd && month(observed)!==month(work.priorEnd-1))
            ? {billingCheckMonth:month(observed)} : {}),
        } : {}),
        ...(visible ? { scope: pending.visible, visible: pending.visible ? visible : null } : {}),
        pending:null, claimUntil:null, syncClaim:null, entitledUntil:next,
        state: mismatch ? 'review' : 'enabled',
        nextAt: mismatch ? null : work.stale ? stamp(now()) : next });
    });
    if (mismatch) throw new Failure('REVIEW');
    if (work.stale) return sync(uid);
    // A refund or renewal may have arrived while IPPO was processing the request.
    const latest = docs(uid);
    const value = work.assigned ? null : (await latest.paid.get()).data();
    const owner=work.assigned || access(null,value,now()) ? (await latest.profile.get()).data() : null;
    const purchase=consentInForce(owner,now()) && !owner.blocked && !owner.closure &&
      owner.email===work.email && access(owner,value,now());
    if (!!purchase !== (pending.status === 'active') || latest.paid.id !== paid.id) return sync(uid);
  }

  // A missing create response must not leave an untracked, billable learner.
  // Look up server-generated references only. Never retry creation from a job.
  async function recoverCreation(doc, candidate, start) {
    const old=doc.data();
    if (!candidate) {
      // An eventually visible row may still carry the original creation time.
      // Retain this reference's search window without rewinding other tenants.
      if (!old.needsReview)
        await doc.ref.update({needsReview:true}, {lastUpdateTime:doc.updateTime});
      return;
    }
    const restored=await db.runTransaction(async tx=>{
      const row=(await tx.get(doc.ref)).data();
      if (!row || row.learnerId || row.claim!==old.claim || row.state!==old.state ||
          row.externalId!==old.externalId || !sameProvider(provider,row)) return false;
      const occupied=candidate.ambiguous || (await tx.get(links().where('learnerId','==',candidate.id)))
        .docs.some(other=>other.id!==doc.id && sameProvider(provider,other.data()));
      if (occupied || candidate.status!=='active') {
        tx.update(doc.ref,{state:'review',needsReview:true,nextAt:null});
        return false;
      }
      tx.update(doc.ref,{learnerId:candidate.id,state:'enabled',providerStatus:'active',
        nextAt:stamp(start),entitledUntil:row.intendedEnd??null,needsReview:false});
      return true;
    });
    // Re-read the paid window and consent. A refund may have arrived in flight.
    if (restored) await sync(doc.id);
  }
  async function reconcile(start, recoveryOnly=false) {
    const waiting=new Map();
    let earliest=start;
    for (const doc of (await links().where('state','in',['retry','syncing']).get()).docs) {
      const row=doc.data();
      if (!['retry','syncing'].includes(row.state) || row.learnerId || !sameProvider(provider,row) ||
          !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(row.externalId) ||
          !(row.claimedAt instanceof Timestamp) || row.claimedAt.toMillis()+60000>start) continue;
      const group=waiting.get(row.externalId)??{docs:[]};
      group.docs.push(doc);
      waiting.set(row.externalId,group);
      earliest=Math.min(earliest,(row.lookupSince??row.claimedAt).toMillis());
    }
    if (recoveryOnly && !waiting.size) return;
    const marker = db.doc('ippoJobs/audit'+(provider.origin ? '-'+new URL(provider.origin).hostname+(provider.tenant?':'+provider.tenant:'') : ''));
    const last = recoveryOnly ? start : (await marker.get()).data()?.checkedAt?.toMillis();
    const since = Math.min(earliest,last??start-day) - 300000;
    let cursor;
    const cursors=new Set();
    do {
      if (now()-start>1250000) throw new Failure('SYNCING');
      const page = await provider.changes(since, cursor, 500);
      for(const v of page.learners){
        const group=waiting.get(v.externalId);
        if (!group) continue;
        if (group.docs.length!==1 || (group.match &&
            (group.match.id!==v.id || group.match.status!==v.status))) group.match={ambiguous:true};
        else group.match=v;
      }
      for (let i=0; !recoveryOnly && i<page.learners.length; i+=30) {
        const batch = page.learners.slice(i, i+30);
        const matches = await links().where('learnerId','in',batch.map(v=>v.id)).get();
        for (const doc of matches.docs) {
          const row = doc.data(), change = batch.find(v=>v.id===row.learnerId);
          if (row.state !== 'enabled' || row.pending || !change || !sameProvider(provider,row)) continue;
          if (row.externalId && row.externalId !== change.externalId) {
            await doc.ref.update({state:'review', nextAt:null}, {lastUpdateTime:doc.updateTime});
            continue;
          }
          if ((row.providerStatus ?? 'active') === change.status) {
            if (change.status==='suspended' && change.lastEvent && row.lastEvent!==change.lastEvent)
              await doc.ref.update({state:'review',needsReview:true,nextAt:null},{lastUpdateTime:doc.updateTime});
            continue;
          }
          // A suspension in the provider console must not be undone by the app.
          const manualHold = change.status !== 'active';
          await doc.ref.update({state:manualHold?'review':'enabled', providerStatus:change.status,
            nextAt:manualHold?null:stamp(now())}, {lastUpdateTime:doc.updateTime});
          if (!manualHold) await sync(doc.id, start);
        }
      }
      cursor = page.cursor;
      if (cursor && cursors.has(cursor)) throw new Failure('UNCERTAIN');
      if (cursor) cursors.add(cursor);
    } while (cursor);
    // Act only after reading every page, including any conflicting matches.
    let failed=false;
    for(const group of waiting.values()) for(const doc of group.docs){
      try { await recoverCreation(doc,group.match,start); }
      catch { failed=true; }
    }
    if (failed) throw new Failure('SYNCING');
    if (!recoveryOnly) await marker.set({checkedAt:stamp(start)});
  }
  async function drainDue(start) {
    let errors = 0;
    let after;
    for (;;) {
      if (now()-start > 1250000) throw new Failure('SYNCING');
      let query = links().where('nextAt','>',stamp(0)).where('nextAt','<=',stamp(start))
        .orderBy('nextAt');
      if (after) query=query.startAfter(after);
      const due = await query.limit(50).get();
      if (due.empty) break;
      for (const doc of due.docs) {
        const row=doc.data();
        try {
          if (!sameProvider(provider,row)) {
            // A legacy assigned seat has its trusted origin in the profile.
            if (row.providerOrigin || !sameProvider(provider,row,(await docs(doc.id).profile.get()).data())) continue;
          }
          if (row.state !== 'enabled' || !row.learnerId) {
            await doc.ref.update({nextAt:null},{lastUpdateTime:doc.updateTime});
            continue;
          }
          await sync(doc.id);
        } catch { errors++; }
      }
      // Snapshot cursor includes document ID, so equal timestamps and a
      // transient failure on any row cannot starve the remaining pages.
      after=due.docs.at(-1);
      if (due.docs.length < 50) break;
    }
    return errors;
  }
  // A last-day pass only retries work that is ALREADY due. Never turn a
  // precautionary sweep into a shorter membership or an assumed billing waiver.
  async function monthEnd() {
    const start = now();
    if (month(start) === month(start+3600000)) return;
    const errors=await drainDue(start);
    await reconcile(start,true);
    if (errors) throw new Failure('SYNCING');
  }
  async function midnight() {
    const start = now();
    // Bootstrap pre-v2 bindings once. Subsequent days only touch due accounts and changes.
    const marker = db.doc('ippoJobs/bootstrap'+(provider.tenant?':'+provider.tenant:''));
    if (!(await marker.get()).exists) {
      for (const entry of (await links().where('state','==','enabled').get()).docs) {
        if (sameProvider(provider,entry.data()) && !Object.hasOwn(entry.data(),'nextAt'))
          await entry.ref.update({nextAt:stamp(start)}, {lastUpdateTime:entry.updateTime});
      }
      await marker.set({at:stamp(start)});
    }
    let errors = await drainDue(start);
    for (const doc of (await closures().where('providerPending','==',true).get()).docs) {
      const r=doc.data();
      if (!sameProvider(provider,r)) continue;
      if (r.learnerId) {
        if (await removePending(doc.ref,r)) errors++;
      } else if (!r.needsReview) {
        await doc.ref.update({needsReview:true, reason:'missingLearnerId'});
      }
    }
    // Only the private scheduler may retry identity cleanup. Confirm that the
    // same deletion request still owns the tombstone before contacting Auth.
    if (removeIdentity) {
      for (const doc of (await closures().where('authPending','==',true).get()).docs) {
        const request=doc.data();
        const locked=(await docs(doc.id).profile.get()).data();
        if (!request.requestId || locked?.blocked!==true || locked.closure!==request.requestId) {
          await doc.ref.update({needsReview:true,reason:'closureMismatch'});
          continue;
        }
        try {
          await removeIdentity(doc.id);
          await doc.ref.update({authPending:false,authRemovedAt:stamp(now())});
        } catch { errors++; }
      }
    }
    await reconcile(start);
    if (errors) throw new Failure('SYNCING');
  }
  return { sync, midnight, monthEnd, removePending };
}
