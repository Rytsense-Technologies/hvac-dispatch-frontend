// Reviews and maintenance care plans. Staff side of docs/CARE.md.
// This is not the nightly dispatch planner (src/features/plan.jsx).
// Every /v1/care route answers 404 when CARE_ENABLED is off or the company turned Reviews & care plans off.
// A 403 is a role refusal, not "care is off".
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { formatDateTime, formatDay, parseMoney, short, todayIn } from '../lib/format.js';
import { can } from '../lib/session.js';
import {
  ActionButton, Badge, Button, DataTable, Dialog, Empty, ErrorBox, Field, Note, PageHeader, Panel,
  PanelHead, Select, Spinner, StatGrid, Tabs, toast,
} from '../components/index.js';

const GOOGLE_RULES = 'Every customer is asked; we never filter by rating (Google\'s rules). Customers who texted STOP are never texted.';
const REVIEW_LINK_HELP = 'In Google Business Profile, choose Ask for reviews and copy the link.';
const VISITS = [1, 2, 3, 4, 6, 12];
const SKIP_REASON = {
  opted_out: 'Opted out (STOP)',
  no_phone: 'No phone on file',
  asked_recently: 'Asked in the last 90 days',
  provider: 'Text provider failed',
  open_problem: 'Open problem on file',
};
const REVIEW_STATUS = { sent: 'Sent', not_sent: 'Not sent', skipped: 'Skipped', sending: 'Sending' };

const canReadSettings = () => can('admin', 'dispatcher', 'approver');
const canSaveSettings = () => can('admin');
const canEditPlans = () => can('approver', 'admin');
const canManageMembers = () => can('dispatcher', 'admin');

const dayText = (value) => {
  if (!value) return '-';
  const raw = String(value);
  return formatDay(raw.length <= 10 ? `${raw}T12:00:00Z` : raw);
};

const visitsLabel = (plan) => {
  const visits = plan.visits_per_year;
  const every = plan.every_months || (visits ? 12 / visits : null);
  if (!visits) return '';
  const cadence = every === 12 ? 'once a year' : `every ${every} months`;
  return `${visits} visit${visits === 1 ? '' : 's'} a year (${cadence})`;
};

const phoneMask = (suffix) => (suffix ? `•••• ${suffix}` : '-');

async function listPlans(filter) {
  if (filter === 'all') {
    const [on, off] = await Promise.all([
      api('/v1/care/plans'),
      api('/v1/care/plans', { params: { active: false } }),
    ]);
    const seen = new Set();
    return [...(on.plans || []), ...(off.plans || [])].filter((plan) => {
      if (seen.has(plan.id)) return false;
      seen.add(plan.id);
      return true;
    });
  }
  const data = await api('/v1/care/plans', { params: filter === 'stopped' ? { active: false } : undefined });
  return data.plans || [];
}

async function listMembers({ status, customerId } = {}) {
  if (status === 'all') {
    const [active, cancelled] = await Promise.all([
      api('/v1/care/members', { params: { status: 'active', customer_id: customerId, limit: 500 } }),
      api('/v1/care/members', { params: { status: 'cancelled', customer_id: customerId, limit: 500 } }),
    ]);
    return [...(active.members || []), ...(cancelled.members || [])];
  }
  const data = await api('/v1/care/members', {
    params: { status: status || 'active', customer_id: customerId, limit: 500 },
  });
  return data.members || [];
}

async function finishedJobs(customerId) {
  const data = await api('/v1/appointments/schedule', {
    params: { scope: 'past', customer_id: customerId, limit: 200 },
  });
  return (data.appointments || []).filter((visit) => visit.job_id && visit.job_status === 'completed');
}

function FieldError({ text }) {
  return text ? <p className="note note--bad" role="alert">{text}</p> : null;
}

// ---------- settings ----------

function SettingsTab() {
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [linkError, setLinkError] = useState('');
  const [busy, setBusy] = useState(false);
  const writable = canSaveSettings();

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api('/v1/care/settings');
      setForm({
        review_requests_on: !!data.review_requests_on,
        review_url: data.review_url || '',
        review_delay_hours: String(data.review_delay_hours ?? 2),
        plan_reminders_on: !!data.plan_reminders_on,
        plan_reminder_days_before: String(data.plan_reminder_days_before ?? 14),
      });
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (event) => {
    event.preventDefault();
    if (!writable) return;
    setLinkError('');
    setBusy(true);
    try {
      const delay = Number(form.review_delay_hours);
      const days = Number(form.plan_reminder_days_before);
      const saved = await api('/v1/care/settings', {
        method: 'PUT',
        body: {
          review_requests_on: form.review_requests_on,
          review_url: form.review_url.trim() || null,
          review_delay_hours: delay,
          plan_reminders_on: form.plan_reminders_on,
          plan_reminder_days_before: days,
        },
      });
      setForm({
        review_requests_on: !!saved.review_requests_on,
        review_url: saved.review_url || '',
        review_delay_hours: String(saved.review_delay_hours ?? 2),
        plan_reminders_on: !!saved.plan_reminders_on,
        plan_reminder_days_before: String(saved.plan_reminder_days_before ?? 14),
      });
      toast('Care settings saved.');
    } catch (err) {
      if (err.status === 422) setLinkError(err.message);
      else toast(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBox error={error} />;
  if (!form) return <Spinner text="Loading care settings…" />;

  return (
    <Panel>
      <PanelHead title="Customer care" subtitle="Review requests and plan visit reminders." />
      <form className="stack" onSubmit={save}>
        <label className="row" style={{ gap: 8 }}>
          <input
            type="checkbox"
            checked={form.review_requests_on}
            disabled={!writable}
            onChange={(e) => setForm({ ...form, review_requests_on: e.target.checked })}
          />
          Ask customers for a review after each finished job
        </label>
        <Field label="Your review link (https://…)" hint={REVIEW_LINK_HELP}>
          <input
            type="url"
            maxLength={500}
            value={form.review_url}
            disabled={!writable}
            onChange={(e) => { setForm({ ...form, review_url: e.target.value }); setLinkError(''); }}
            placeholder="https://"
          />
        </Field>
        <FieldError text={linkError} />
        <Field label="Hours after the job is finished" hint="1 to 72 hours">
          <input
            type="number"
            min={1}
            max={72}
            value={form.review_delay_hours}
            disabled={!writable}
            onChange={(e) => setForm({ ...form, review_delay_hours: e.target.value })}
          />
        </Field>
        <label className="row" style={{ gap: 8 }}>
          <input
            type="checkbox"
            checked={form.plan_reminders_on}
            disabled={!writable}
            onChange={(e) => setForm({ ...form, plan_reminders_on: e.target.checked })}
          />
          Remind plan customers before each maintenance visit
        </label>
        <Field label="Days before" hint="1 to 60 days">
          <input
            type="number"
            min={1}
            max={60}
            value={form.plan_reminder_days_before}
            disabled={!writable}
            onChange={(e) => setForm({ ...form, plan_reminder_days_before: e.target.value })}
          />
        </Field>
        <Note text={GOOGLE_RULES} />
        {writable ? (
          <div className="row">
            <Button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</Button>
          </div>
        ) : (
          <Note text="Only an admin can change these settings." tone="warn" />
        )}
      </form>
    </Panel>
  );
}

// ---------- reviews ----------

function ReviewsTab() {
  const [days, setDays] = useState(30);
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    let live = true;
    setState({ loading: true });
    api('/v1/care/reviews', { params: { days, limit: 50 } })
      .then((data) => { if (live) setState({ data }); })
      .catch((error) => { if (live) setState({ error }); });
    return () => { live = false; };
  }, [days]);

  if (state.loading) return <Spinner text="Loading review requests…" />;
  if (state.error) return <ErrorBox error={state.error} />;

  const data = state.data || {};
  const reasons = data.reasons || {};
  const latest = data.latest || [];
  const tiles = [
    ['Sent', String(data.sent ?? 0)],
    ['Not sent', String(data.not_sent ?? 0)],
    ['Skipped', String(data.skipped ?? 0)],
  ];
  if (data.sending) tiles.push(['Sending', String(data.sending)]);

  return (
    <div className="stack">
      <Field label="Last days">
        <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value) || 30)} />
      </Field>
      <StatGrid items={tiles} />
      <Panel>
        <PanelHead title="Why a text was not sent" />
        {Object.keys(reasons).length ? (
          <ul className="plain">
            {Object.entries(reasons).map(([code, count]) => (
              <li key={code}>{`${SKIP_REASON[code] || code.replaceAll('_', ' ')}: ${count}`}</li>
            ))}
          </ul>
        ) : <Empty text="No skip reasons in this period." />}
      </Panel>
      <Panel>
        <PanelHead title="Latest requests" />
        {latest.length ? (
          <DataTable
            label="Review requests"
            head={['Date', 'Job', 'Status', 'Reason', 'Phone']}
            rows={latest.map((row) => [
              row.created_at ? formatDateTime(row.created_at) : '-',
              row.job_id ? <a href="/work/appointments">{short(row.job_id)}</a> : '-',
              REVIEW_STATUS[row.status] || row.status || '-',
              row.reason ? (SKIP_REASON[row.reason] || row.reason.replaceAll('_', ' ')) : '-',
              phoneMask(row.phone_suffix),
            ])}
          />
        ) : <Empty text="No review requests yet." />}
      </Panel>
    </div>
  );
}

// ---------- plans ----------

function PlanEditor({ plan, onClose, onSaved }) {
  const editing = !!plan;
  const [form, setForm] = useState({
    name: plan?.name || '',
    visits_per_year: String(plan?.visits_per_year || 2),
    price: plan?.price_minor === undefined ? '' : `${Math.floor(plan.price_minor / 100)}.${String(plan.price_minor % 100).padStart(2, '0')}`,
    period: plan?.period || 'year',
    description: plan?.description || '',
    discount_percent: String(plan?.discount_percent ?? 0),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    setError('');
    const price = parseMoney(form.price);
    const discount = Number(form.discount_percent);
    if (!form.name.trim()) { setError('A plan needs a name.'); return; }
    if (price === null) { setError('Enter a price with up to two decimals, like 189 or 189.00.'); return; }
    if (!Number.isInteger(discount) || discount < 0 || discount > 50) { setError('Members\' discount on jobs must be a whole number from 0 to 50.'); return; }
    setBusy(true);
    try {
      const body = {
        name: form.name.trim(),
        visits_per_year: Number(form.visits_per_year),
        price_minor: price,
        period: form.period,
        description: form.description.trim() || null,
        discount_percent: discount,
      };
      if (editing) await api(`/v1/care/plans/${plan.id}`, { method: 'PUT', body });
      else await api('/v1/care/plans', { method: 'POST', body });
      toast(editing ? 'Plan saved.' : 'Plan created.');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={editing ? 'Edit plan' : 'New plan'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Name"><input type="text" maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Visits a year">
          <Select options={VISITS.map((n) => [String(n), String(n)])} value={form.visits_per_year} onChange={(e) => setForm({ ...form, visits_per_year: e.target.value })} />
        </Field>
        <Field label="Price"><input type="text" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="0.00" /></Field>
        <Field label="Period">
          <Select options={[['year', 'Year'], ['month', 'Month']]} value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} />
        </Field>
        <Field label="Description"><textarea rows={3} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Members' discount on jobs (%)" hint="0 to 50. Taken off a member's job sheet.">
          <input type="number" min={0} max={50} value={form.discount_percent} onChange={(e) => setForm({ ...form, discount_percent: e.target.value })} />
        </Field>
        <FieldError text={error} />
        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          <Button className="btn btn--outline" type="button" onClick={onClose}>Cancel</Button>
          <Button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save plan'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function PlansTab() {
  const [filter, setFilter] = useState('active');
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState(null);
  const [editor, setEditor] = useState(null);
  const writable = canEditPlans();

  const load = useCallback(async () => {
    setError(null);
    try {
      setPlans(await listPlans(filter));
    } catch (err) {
      setError(err);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const stopOffering = async (plan) => {
    if (!window.confirm(`Stop offering "${plan.name}"? Members already on it keep the plan.`)) return;
    try {
      await api(`/v1/care/plans/${plan.id}`, { method: 'PUT', body: { active: false } });
      toast('Plan is no longer offered.');
      load();
    } catch (err) {
      toast(err.message, 'bad');
    }
  };

  const offerAgain = async (plan) => {
    try {
      await api(`/v1/care/plans/${plan.id}`, { method: 'PUT', body: { active: true } });
      toast('Plan is offered again.');
      load();
    } catch (err) {
      toast(err.message, 'bad');
    }
  };

  return (
    <div className="stack">
      <div className="row wrap" style={{ justifyContent: 'space-between' }}>
        <Tabs
          label="Plan list"
          options={[['active', 'Active'], ['stopped', 'Stopped'], ['all', 'All']]}
          value={filter}
          onChange={setFilter}
        />
        {writable ? <Button className="btn btn--primary" onClick={() => setEditor({})}>New plan</Button> : null}
      </div>
      {error ? <ErrorBox error={error} /> : null}
      {!plans && !error ? <Spinner text="Loading plans…" /> : null}
      {plans && !plans.length ? <Empty text="No plans in this list." /> : null}
      {plans?.length ? (
        <div className="cards">
          {plans.map((plan) => (
            <article key={plan.id} className="card stack">
              <div className="row wrap" style={{ justifyContent: 'space-between' }}>
                <strong>{plan.name}</strong>
                <Badge text={plan.active ? 'Active' : 'Stopped'} tone={plan.active ? 'good' : 'neutral'} />
              </div>
              <p className="muted">{visitsLabel(plan)}</p>
              <p>{`${plan.price} / ${plan.period}`}</p>
              {plan.discount_percent > 0 ? <p>{`${plan.discount_percent}% off jobs`}</p> : null}
              {plan.description ? <p className="muted">{plan.description}</p> : null}
              {writable ? (
                <div className="row wrap">
                  <Button className="btn btn--outline btn--small" onClick={() => setEditor(plan)}>Edit</Button>
                  {plan.active ? (
                    <Button className="btn btn--ghost btn--small" onClick={() => stopOffering(plan)}>Stop offering</Button>
                  ) : (
                    <Button className="btn btn--ghost btn--small" onClick={() => offerAgain(plan)}>Offer again</Button>
                  )}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
      {editor ? <PlanEditor plan={editor.id ? editor : null} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); load(); }} /> : null}
    </div>
  );
}

// ---------- members ----------

function EnrollDialog({ customerId, customerName, onClose, onSaved }) {
  const today = todayIn();
  const [plans, setPlans] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({
    customer_id: customerId ? String(customerId) : '',
    plan_id: '',
    started_on: today,
    first_visit_due: today,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listPlans('active').then((rows) => {
      setPlans(rows);
      setForm((f) => ({ ...f, plan_id: f.plan_id || rows[0]?.id || '' }));
    }).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (customerId) return undefined;
    const timer = setTimeout(() => {
      api('/v1/customers', { params: { search, limit: 20 } })
        .then((data) => setCustomers(data.customers || []))
        .catch(() => setCustomers([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [search, customerId]);

  const save = async (event) => {
    event.preventDefault();
    setError('');
    const id = Number(form.customer_id);
    if (!id) { setError('Pick a customer.'); return; }
    if (!form.plan_id) { setError('Pick a plan.'); return; }
    setBusy(true);
    try {
      await api('/v1/care/members', {
        method: 'POST',
        body: {
          customer_id: id,
          plan_id: form.plan_id,
          started_on: form.started_on || undefined,
          first_visit_due: form.first_visit_due || undefined,
        },
      });
      toast('Customer added to the plan.');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={customerName ? `Add ${customerName} to a plan` : 'Add to a plan'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {customerId ? null : (
          <>
            <Field label="Find a customer">
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, address, or service" />
            </Field>
            <Field label="Customer">
              <Select
                options={[['', 'Choose a customer'], ...customers.map((c) => [String(c.id), `${c.name || 'Unknown'}${c.phone ? ` · ${c.phone}` : ''}`])]}
                value={form.customer_id}
                onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
              />
            </Field>
          </>
        )}
        <Field label="Plan">
          <Select options={plans.length ? plans.map((p) => [p.id, p.name]) : [['', 'No active plans']]} value={form.plan_id} onChange={(e) => setForm({ ...form, plan_id: e.target.value })} />
        </Field>
        <Field label="Start date"><input type="date" value={form.started_on} onChange={(e) => setForm({ ...form, started_on: e.target.value })} /></Field>
        <Field label="First visit due"><input type="date" value={form.first_visit_due} onChange={(e) => setForm({ ...form, first_visit_due: e.target.value })} /></Field>
        <FieldError text={error} />
        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          <Button className="btn btn--outline" type="button" onClick={onClose}>Cancel</Button>
          <Button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Add to a plan'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function VisitDialog({ member, onClose, onSaved }) {
  const [jobs, setJobs] = useState(null);
  const [jobId, setJobId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    finishedJobs(member.customer_id)
      .then((rows) => {
        setJobs(rows);
        setJobId(rows[0]?.job_id || '');
      })
      .catch((err) => { setJobs([]); setError(err.message); });
  }, [member.customer_id]);

  const save = async (event) => {
    event.preventDefault();
    if (!jobId) { setError('Pick a finished job.'); return; }
    setBusy(true);
    setError('');
    try {
      await api(`/v1/care/members/${member.id}/visits`, { method: 'POST', body: { job_id: jobId } });
      toast('Visit recorded.');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="Record a visit" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <p className="muted">Tune-up jobs count by themselves. Record a visit here only for other finished jobs.</p>
        {jobs === null ? <Spinner text="Loading finished jobs…" /> : null}
        {jobs && !jobs.length ? <Empty text="No finished jobs for this customer." /> : null}
        {jobs?.length ? (
          <Field label="Finished job">
            <Select
              options={jobs.map((job) => [job.job_id, `${job.service || 'Job'} · ${job.when || dayText(job.start_at)} · ${short(job.job_id)}`])}
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
            />
          </Field>
        ) : null}
        <FieldError text={error} />
        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          <Button className="btn btn--outline" type="button" onClick={onClose}>Cancel</Button>
          <Button className="btn btn--primary" type="submit" disabled={busy || !jobId}>{busy ? 'Saving…' : 'Record visit'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function CancelDialog({ member, onClose, onSaved }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    if (!reason.trim()) { setError('Say why the plan is cancelled.'); return; }
    setBusy(true);
    setError('');
    try {
      await api(`/v1/care/members/${member.id}/cancel`, { method: 'POST', body: { reason: reason.trim() } });
      toast('Plan cancelled.');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="Cancel plan" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Reason"><textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <FieldError text={error} />
        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          <Button className="btn btn--outline" type="button" onClick={onClose}>Keep plan</Button>
          <Button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Cancel plan'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function memberSummary(member) {
  const used = member.visits_used ?? 0;
  const total = member.plan?.visits_per_year;
  return [
    member.next_visit_due ? `Next visit due ${dayText(member.next_visit_due)}` : null,
    total ? `${used} of ${total} visits used` : null,
    member.renews_on ? `Renews ${dayText(member.renews_on)}` : null,
  ].filter(Boolean).join(' · ');
}

function MemberActions({ member, onChanged }) {
  const [visit, setVisit] = useState(false);
  const [cancel, setCancel] = useState(false);
  if (!canManageMembers() || member.status !== 'active') return null;

  const renew = async () => {
    if (!window.confirm('Starts a new year: visits count from 0')) return;
    try {
      await api(`/v1/care/members/${member.id}/renew`, { method: 'POST' });
      toast('Plan renewed.');
      onChanged();
    } catch (err) {
      toast(err.message, 'bad');
    }
  };

  return (
    <>
      <div className="row wrap">
        <Button className="btn btn--outline btn--small" onClick={() => setVisit(true)}>Record a visit</Button>
        <Button className="btn btn--outline btn--small" onClick={renew}>Renew</Button>
        <Button className="btn btn--ghost btn--small" onClick={() => setCancel(true)}>Cancel plan</Button>
      </div>
      {visit ? <VisitDialog member={member} onClose={() => setVisit(false)} onSaved={() => { setVisit(false); onChanged(); }} /> : null}
      {cancel ? <CancelDialog member={member} onClose={() => setCancel(false)} onSaved={() => { setCancel(false); onChanged(); }} /> : null}
    </>
  );
}

function MembersTab() {
  const [status, setStatus] = useState('active');
  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);
  const [enroll, setEnroll] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setMembers(await listMembers({ status }));
    } catch (err) {
      setError(err);
    }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="stack">
      <div className="row wrap" style={{ justifyContent: 'space-between' }}>
        <Tabs label="Members" options={[['active', 'Active'], ['cancelled', 'Cancelled'], ['all', 'All']]} value={status} onChange={setStatus} />
        {canManageMembers() ? <Button className="btn btn--primary" onClick={() => setEnroll(true)}>Add to a plan</Button> : null}
      </div>
      {error ? <ErrorBox error={error} /> : null}
      {!members && !error ? <Spinner text="Loading members…" /> : null}
      {members && !members.length ? <Empty text="No members in this list." /> : null}
      {members?.length ? (
        <DataTable
          label="Plan members"
          head={['Customer', 'Plan', 'Next visit', 'Visits', 'Renews', 'Status', '']}
          rows={members.map((member) => [
            member.customer?.name || `Customer ${member.customer_id}`,
            member.plan?.name || '-',
            dayText(member.next_visit_due),
            member.plan?.visits_per_year ? `${member.visits_used ?? 0} of ${member.plan.visits_per_year}` : String(member.visits_used ?? 0),
            dayText(member.renews_on),
            <Badge key={`${member.id}-status`} text={member.status} tone={member.status === 'active' ? 'good' : 'neutral'} />,
            <MemberActions key={member.id} member={member} onChanged={load} />,
          ])}
        />
      ) : null}
      {enroll ? <EnrollDialog onClose={() => setEnroll(false)} onSaved={() => { setEnroll(false); load(); }} /> : null}
    </div>
  );
}

// ---------- due ----------

function DueTab() {
  const [days, setDays] = useState('');
  const [state, setState] = useState({ loading: true });
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    setState({ loading: true });
    try {
      const params = {};
      if (days !== '' && days !== null) params.days = Number(days);
      const data = await api('/v1/care/due', { params });
      if (n === seq.current) setState({ data });
    } catch (error) {
      if (n === seq.current) setState({ error });
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);

  const renew = async (member) => {
    if (!window.confirm('Starts a new year: visits count from 0')) return;
    try {
      await api(`/v1/care/members/${member.id}/renew`, { method: 'POST' });
      toast('Plan renewed.');
      load();
    } catch (err) {
      toast(err.message, 'bad');
    }
  };

  if (state.loading) return <Spinner text="Loading who is due…" />;
  if (state.error) return <ErrorBox error={state.error} />;

  const data = state.data || {};
  const visits = data.visits_due || [];
  const renewals = data.renewals_due || [];

  return (
    <div className="stack">
      <Field label="Days ahead" hint="Leave blank to use the company's reminder days. 0 to 120.">
        <input type="number" min={0} max={120} value={days} onChange={(e) => setDays(e.target.value)} />
      </Field>
      <Panel>
        <PanelHead title="Visits due" subtitle={data.days_ahead != null ? `Within ${data.days_ahead} days, including overdue visits.` : null} />
        {visits.length ? visits.map((member) => (
          <article key={member.id} className="card stack">
            <div className="row wrap" style={{ justifyContent: 'space-between' }}>
              <strong>{member.customer?.name || `Customer ${member.customer_id}`}</strong>
              {member.overdue_days > 0 ? <Badge text={`Overdue ${member.overdue_days} days`} tone="bad" /> : null}
            </div>
            <p className="muted">{[member.plan?.name, member.next_visit_due ? `Due ${dayText(member.next_visit_due)}` : null, member.customer?.address].filter(Boolean).join(' · ')}</p>
            {member.customer?.phone ? <p><a href={`tel:${member.customer.phone}`}>{member.customer.phone}</a></p> : null}
            <div className="row wrap">
              <a className="btn btn--outline btn--small" href="/customers">Open customer</a>
              <a className="btn btn--primary btn--small" href="/work/schedule">Book visit</a>
            </div>
          </article>
        )) : <Empty text="No visits due." />}
      </Panel>
      <Panel>
        <PanelHead title="Renewals due" />
        {renewals.length ? renewals.map((member) => (
          <article key={member.id} className="card stack">
            <strong>{member.customer?.name || `Customer ${member.customer_id}`}</strong>
            <p className="muted">{[member.plan?.name, member.renews_on ? `Renews ${dayText(member.renews_on)}` : null].filter(Boolean).join(' · ')}</p>
            {canManageMembers() ? <ActionButton className="btn btn--outline btn--small" action={() => renew(member)}>Renew</ActionButton> : null}
          </article>
        )) : <Empty text="No renewals due." />}
      </Panel>
    </div>
  );
}

// ---------- customer drawer plan box ----------

export function CustomerPlanBox({ customerId, customerName }) {
  const [state, setState] = useState({ loading: true });
  const [enroll, setEnroll] = useState(false);

  const load = useCallback(async () => {
    setState({ loading: true });
    try {
      const members = await listMembers({ status: 'active', customerId });
      setState({ member: members[0] || null });
    } catch (error) {
      if (error.status === 404) setState({ off: true });
      else setState({ error });
    }
  }, [customerId]);

  useEffect(() => { load(); }, [load]);

  if (state.off) return null;
  if (state.loading) return <Spinner text="Loading plan…" />;
  if (state.error) return <ErrorBox error={state.error} />;

  const member = state.member;
  return (
    <>
      <h3>Plan</h3>
      {member ? (
        <div className="stack">
          <p><strong>{member.plan?.name || 'Plan'}</strong></p>
          <p className="muted">{memberSummary(member)}</p>
          <MemberActions member={member} onChanged={load} />
        </div>
      ) : (
        <div className="stack">
          <Empty text="This customer is not on a plan." />
          {canManageMembers() ? <Button className="btn btn--outline" onClick={() => setEnroll(true)}>Add to a plan</Button> : null}
        </div>
      )}
      {enroll ? (
        <EnrollDialog
          customerId={customerId}
          customerName={customerName}
          onClose={() => setEnroll(false)}
          onSaved={() => { setEnroll(false); load(); }}
        />
      ) : null}
    </>
  );
}

export default function Care() {
  const tabs = [
    ...(canReadSettings() ? [['settings', 'Settings']] : []),
    ['reviews', 'Reviews sent'],
    ['plans', 'Plans'],
    ['members', 'Members'],
    ['due', 'Due'],
  ];
  const [tab, setTab] = useState(tabs[0][0]);

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Workspace"
        title="Care"
        subtitle="Review requests after finished jobs, and maintenance plans."
      />
      <Tabs label="Care" options={tabs} value={tab} onChange={setTab} />
      {tab === 'settings' ? <SettingsTab /> : null}
      {tab === 'reviews' ? <ReviewsTab /> : null}
      {tab === 'plans' ? <PlansTab /> : null}
      {tab === 'members' ? <MembersTab /> : null}
      {tab === 'due' ? <DueTab /> : null}
    </div>
  );
}
