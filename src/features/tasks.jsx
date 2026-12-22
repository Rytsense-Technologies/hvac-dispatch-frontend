// Work → Tasks: metric cards + unassigned / assigned / office follow-up panels.
// Visual parity with the Rytsense reference; assign + review wired to live APIs.
// Sample rows appear only in explicit Sample workspace (demo) mode.
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { timeAgo } from '../lib/format.js';
import { can } from '../lib/session.js';
import { useEvery } from '../lib/hooks.js';
import {
  Spinner, ErrorBox, Note, Badge, StatGrid, Dialog, Field, DataTable, FilterChips, Select,
  ActionButton, Button, toast, Panel, PanelHead, Row,
} from '../components/index.js';
import { WorkChrome, WorkFoot } from './workChrome.jsx';

const DEFAULT_REASON = 'Picked from the Tasks assignment dialog.';

const SAMPLE_UNASSIGNED = [
  {
    id: 'sample-u1',
    isSample: true,
    title: 'AC repair · Sarah Mitchell',
    place: 'Wed, Nov 11 · 1 PM–3 PM · Austin, TX · Urgent · Unassigned',
    priority: { code: 'urgent', label: 'Urgent' },
    status: 'unassigned',
  },
  {
    id: 'sample-u2',
    isSample: true,
    title: 'Plumbing inspection · William Brooks',
    place: 'Thu, Nov 12 · 9 AM–10 AM · Round Rock, TX · Standard · Unassigned',
    priority: { code: 'standard', label: 'Standard' },
    status: 'unassigned',
  },
];

const SAMPLE_FOLLOWUPS = [
  { id: 'sample-f1', isSample: true, title: 'Invoice follow-up', subject: { name: 'Sarah Mitchell' }, status_hint: 'Needs approval' },
  { id: 'sample-f2', isSample: true, title: 'Customer record update', subject: { name: 'David Rodriguez' }, status_hint: 'Needs review' },
  { id: 'sample-f3', isSample: true, title: 'Job documentation', subject: { name: 'William Brooks' }, status_hint: 'Needs review' },
  { id: 'sample-f4', isSample: true, title: 'Estimate follow-up', subject: { name: 'Jessica Taylor' }, status_hint: 'Needs approval' },
];

// Exported so Work / Schedule's "Unassigned work" panel (same items, same choices/assign APIs) can reuse these.
export function technicianName(t) {
  if (!t) return '';
  if (typeof t === 'object') return t.name || '';
  return String(t);
}

export function jobSubtitle(item) {
  if (item.place) return item.place;
  const bits = [];
  if (item.when) bits.push(item.when);
  if (item.city || item.address) bits.push(item.city || item.address);
  if (item.priority?.label) bits.push(item.priority.label);
  bits.push(item.status === 'assigned' ? (technicianName(item.technician) || 'Assigned') : 'Unassigned');
  return bits.filter(Boolean).join(' · ');
}

function followUpSubtitle(item) {
  const name = item.subject?.name || item.customer || '';
  const hint = item.status_hint
    || (item.kind === 'text_reply' ? 'Needs approval' : null)
    || item.detail
    || 'Needs review';
  return [name, hint].filter(Boolean).join(' · ');
}

export function jobIdOf(item) {
  return item.job_id || item.id || null;
}

/** Resolve choices + assign URLs from hypermedia or OpenAPI fallbacks. */
function assignmentEndpoints(item) {
  const jobId = jobIdOf(item);
  const choices = item.api?.choices || (jobId ? `/v1/tasks/jobs/${jobId}/choices` : null);
  const assign = item.api?.assign || (jobId ? `/v1/dispatch/jobs/${jobId}/assign` : null);
  return { choices, assign, jobId };
}

export function canAssignJob(item) {
  if (!can('admin', 'dispatcher')) return false;
  if (item.isSample) return true;
  if (item.status === 'assigned') return false;
  return Boolean(assignmentEndpoints(item).choices);
}

function cancelEndpoint(item) {
  const jobId = jobIdOf(item);
  return item.api?.cancel || (jobId ? `/v1/dispatch/jobs/${jobId}/cancel` : null);
}

export function canCancelJob(item) {
  if (!can('admin', 'dispatcher')) return false;
  if (item.isSample) return false;
  return Boolean(cancelEndpoint(item));
}

// Every job task (unassigned, assigned or emergency) may carry these; shown wherever the job is listed.
export function JobBadges({ item }) {
  if (!item) return null;
  return (
    <>
      {item.emergency ? <Badge text="Emergency" tone="bad" /> : null}
      {item.address_status === 'unverified' ? <Badge text="Address to confirm" tone="warn" /> : null}
      {item.address_status === 'confirmed' ? <Badge text="Address confirmed" tone="neutral" /> : null}
    </>
  );
}

function followUpEndpoints(item) {
  const kind = item.kind;
  const sourceId = item.source_id || item.id;
  const base = (kind && sourceId) ? `/v1/tasks/follow-ups/${kind}/${sourceId}` : null;
  return {
    approve: item.api?.approve || (base ? `${base}/approve` : null),
    dismiss: item.api?.dismiss || (base ? `${base}/dismiss` : null),
    edit: item.api?.edit || (base ? `${base}/edit` : null),
    cancelVisit: item.api?.cancel_visit || null,
  };
}

function hasCancelVisitAction(item) {
  return (item.actions || []).some((a) => a?.id === 'cancel_visit') && Boolean(followUpEndpoints(item).cancelVisit);
}

function visitChoiceLabel(visit) {
  return [visit.service, visit.when, visit.technician].filter(Boolean).join(' · ') || visit.job_id;
}

// ---------- assign dialog ----------

export function AssignDialog({ job, onClose, onDone }) {
  const [state, setState] = useState({ phase: 'loading' });
  const endpoints = assignmentEndpoints(job);

  useEffect(() => {
    let current = true;
    const { choices: choicesUrl } = assignmentEndpoints(job);
    if (job.isSample) {
      setState({ phase: 'sample' });
      return () => { current = false; };
    }
    if (!choicesUrl) {
      setState({ phase: 'unavailable' });
      return () => { current = false; };
    }
    (async () => {
      try {
        const choices = await api(choicesUrl);
        if (current) setState({ phase: 'ready', choices });
      } catch (error) {
        if (current) setState({ phase: 'error', error });
      }
    })();
    return () => { current = false; };
  }, [job]);

  let body;
  if (state.phase === 'loading') body = <Spinner text="Working out who can take this job…" />;
  else if (state.phase === 'error') body = <ErrorBox error={state.error} />;
  else if (state.phase === 'unavailable') {
    body = <p className="muted">Assignment choices are not available for this job yet.</p>;
  } else if (state.phase === 'sample') {
    body = (
      <div className="stack">
        <p className="muted">Sample workspace · no live technicians to assign.</p>
        <Button
          className="btn btn--primary"
          onClick={() => {
            toast('Sample assignment only — nothing was scheduled.');
            onDone();
          }}
        >
          Confirm sample assignment
        </Button>
      </div>
    );
  } else {
    const technicians = state.choices.technicians || [];
    if (!technicians.length) {
      body = <p className="muted">No technician can be shown for this job.</p>;
    } else {
      body = (
        <ul className="plain stack">
          {technicians.map((t) => (
            <li className="line" key={t.technician_id}>
              <div className="between">
                <span>
                  <strong>{t.name}</strong>{' '}
                  <Badge text={t.verdict === 'matches' ? 'Matches' : 'Warning'} tone={t.verdict === 'matches' ? 'good' : 'warn'} />
                  {t.recommended ? <>{' '}<Badge text="Recommended" tone="info" /></> : null}
                  <small className="block muted">{t.text}</small>
                  {t.reasons?.length ? <small className="block muted">{t.reasons.join(', ')}</small> : null}
                </span>
                {can('admin', 'dispatcher') ? (
                  <ActionButton
                    className="btn btn--primary"
                    disabled={t.eligible === false || !endpoints.assign}
                    action={async () => {
                      await api(endpoints.assign, {
                        method: 'POST',
                        body: { technician_id: t.technician_id, arrival: t.arrival, reason: DEFAULT_REASON },
                      });
                      toast('Assigned.');
                      onDone();
                    }}
                  >
                    Choose
                  </ActionButton>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      );
    }
  }

  return (
    <Dialog title={`Assign: ${job.title || job.text || 'Job'}`} onClose={onClose} wide>
      <div className="stack">{body}</div>
      <p className="work-sample-label">
        {job.isSample
          ? 'No real job is scheduled and no notification is sent for sample rows.'
          : 'Choosing a technician submits a real assignment request.'}
      </p>
    </Dialog>
  );
}

// ---------- follow-up review dialog ----------

function FollowUpReview({ item, onClose, onDone }) {
  const [text, setText] = useState(item.proposed?.text || '');
  const visits = Array.isArray(item.visits) ? item.visits : [];
  const [jobId, setJobId] = useState(visits[0]?.job_id || '');
  const [cancelError, setCancelError] = useState(null);
  const isReply = item.kind === 'text_reply';
  // Each action is {id, label} - match and display the label, never the raw object.
  const approveLabel = (item.actions || []).find((a) => /send|approve/i.test(a?.label || ''))?.label || (isReply ? 'Send reply' : 'Mark handled');
  const endpoints = followUpEndpoints(item);
  const showCancelVisit = can('admin', 'dispatcher') && hasCancelVisitAction(item);

  if (item.isSample) {
    return (
      <Dialog title={item.title || 'Review'} onClose={onClose}>
        <p className="muted">{followUpSubtitle(item)}</p>
        <p>{item.text || 'Sample follow-up for the design workspace.'}</p>
        <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
          <Button className="btn btn--primary" onClick={() => { toast('Sample review only.'); onDone(); }}>Approve sample</Button>
          <Button className="btn btn--ghost" onClick={onClose}>Close</Button>
        </div>
        <p className="work-sample-label">Sample changes stay in this browser session.</p>
      </Dialog>
    );
  }

  return (
    <Dialog title={item.title || 'Review'} onClose={onClose}>
      {item.subject?.name ? (
        <p className="muted">{item.subject.name}{item.subject.phone ? ` · ${item.subject.phone}` : ''}</p>
      ) : null}
      {item.text ? <p>{item.text}</p> : null}
      {item.detail ? <p className="muted small">{item.detail}</p> : null}
      {isReply ? (
        <Field label="Proposed reply">
          <textarea maxLength={1000} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      ) : null}
      {showCancelVisit && visits.length > 1 ? (
        <Field label="Visit to cancel">
          <Select
            options={visits.map((visit) => [visit.job_id, visitChoiceLabel(visit)])}
            value={jobId}
            aria-label="Visit to cancel"
            onChange={(e) => setJobId(e.target.value)}
          />
        </Field>
      ) : null}
      {cancelError ? <ErrorBox error={cancelError} /> : null}
      {can('admin', 'dispatcher') ? (
        <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
          {showCancelVisit ? (
            <ActionButton
              className="btn btn--secondary"
              action={async () => {
                if (!window.confirm('Are you sure?')) return;
                setCancelError(null);
                const body = visits.length > 1 && jobId ? { job_id: jobId } : {};
                try {
                  await api(endpoints.cancelVisit, { method: 'POST', body });
                } catch (error) {
                  setCancelError(error);
                  throw error;
                }
                toast('Visit cancelled.');
                onDone();
              }}
            >
              Cancel visit
            </ActionButton>
          ) : null}
          {isReply && endpoints.edit ? (
            <ActionButton
              className="btn btn--secondary"
              action={async () => {
                await api(endpoints.edit, { method: 'POST', body: { text: text.trim() } });
                toast('Saved.');
                onDone();
              }}
            >
              Save edit
            </ActionButton>
          ) : null}
          {endpoints.approve ? (
            <ActionButton
              className="btn btn--primary"
              action={async () => {
                await api(endpoints.approve, { method: 'POST', body: isReply ? { text: text.trim() } : {} });
                toast('Done.');
                onDone();
              }}
            >
              {approveLabel}
            </ActionButton>
          ) : null}
          {endpoints.dismiss ? (
            <ActionButton
              className="btn btn--ghost"
              action={async () => {
                await api(endpoints.dismiss, { method: 'POST', body: {} });
                toast('Dismissed.');
                onDone();
              }}
            >
              Dismiss
            </ActionButton>
          ) : null}
          {!endpoints.approve && !endpoints.dismiss ? (
            <p className="muted">Follow-up actions are not available for this item.</p>
          ) : null}
        </div>
      ) : null}
      <p className="muted small" style={{ marginTop: 12 }}>{item.age || timeAgo(item.created_at)}</p>
    </Dialog>
  );
}

function FollowUpHistory({ items }) {
  if (!items.length) return <p className="muted work-empty">No history yet.</p>;
  return (
    <DataTable
      head={['Task', 'Status', 'Result', 'Decided by', 'When']}
      rows={items.map((h) => [
        h.title,
        h.status,
        h.sent_text || h.note || '-',
        h.decided_by || '-',
        h.decided_at ? timeAgo(h.decided_at) : '-',
      ])}
      label="Follow-up history"
    />
  );
}

// ---------- page ----------

const FOLLOW_KINDS = [
  ['', 'All kinds'],
  ['text_reply', 'Text reply'],
  ['change_request', 'Change request'],
  ['book_visit', 'Book visit'],
  ['call_back_lead', 'Call-back lead'],
  ['record_update', 'Record update'],
  ['job_notes', 'Job notes'],
  ['job_blocker', 'Job blocker'],
  ['missing_details', 'Missing details'],
  ['needs_person', 'Needs person'],
];

export default function Tasks() {
  const [demoMode, setDemoMode] = useState(false);
  const [state, setState] = useState({ status: 'loading' });
  const [followSub, setFollowSub] = useState('open');
  const [followKind, setFollowKind] = useState('');
  const [followUps, setFollowUps] = useState({ status: 'loading', items: [] });
  const [assigning, setAssigning] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const tasksLatest = useRef(0);
  const followLatest = useRef(0);

  const loadTasks = async (quiet) => {
    tasksLatest.current += 1;
    const mine = tasksLatest.current;
    if (!quiet) setState({ status: 'loading' });
    try {
      const data = await api('/v1/tasks');
      if (mine === tasksLatest.current) setState({ status: 'ready', data });
    } catch (error) {
      if (mine === tasksLatest.current) setState({ status: 'error', error });
    }
  };

  const loadFollowUps = async (quiet) => {
    followLatest.current += 1;
    const mine = followLatest.current;
    if (!quiet) setFollowUps((prev) => ({ ...prev, status: 'loading' }));
    try {
      const data = await api('/v1/tasks/follow-ups', {
        params: {
          status: followSub,
          ...(followKind ? { kind: followKind } : {}),
        },
      });
      if (mine === followLatest.current) {
        setFollowUps({ status: 'ready', items: data.items || [] });
      }
    } catch (error) {
      if (mine !== followLatest.current) return;
      if (!quiet) setFollowUps({ status: 'error', items: [], error });
      // Quiet poll failure: keep prior items; do not invent samples.
    }
  };

  useEffect(() => {
    loadTasks();
    return () => { tasksLatest.current += 1; };
  }, []);

  useEffect(() => {
    loadFollowUps();
    return () => { followLatest.current += 1; };
  }, [followSub, followKind]);

  useEvery(() => {
    if (demoMode) return;
    loadTasks(true);
    loadFollowUps(true);
  }, 30000);

  const chrome = (body) => (
    <WorkChrome
      tab="tasks"
      eyebrow="Your work queue"
      subtitle="See work that needs attention and assign the right person."
      demoMode={demoMode}
      onToggleDemo={() => setDemoMode((v) => !v)}
    >
      {body}
    </WorkChrome>
  );

  if (!can('admin', 'dispatcher', 'approver')) {
    return chrome(<Note text="Not available for your role." tone="warn" />);
  }

  if (!demoMode && state.status === 'loading' && followUps.status === 'loading') {
    return chrome(<Spinner />);
  }

  if (!demoMode && state.status === 'error') {
    return chrome(<ErrorBox error={state.error} />);
  }

  const data = state.data || {};
  const apiUnassigned = data.unassigned_work?.items || [];
  const apiAssigned = data.assigned_work?.items || [];
  const apiFollowUps = followUps.items || [];

  const unassigned = demoMode ? SAMPLE_UNASSIGNED : apiUnassigned;
  const assigned = demoMode ? [] : apiAssigned;
  const officeItems = demoMode && followSub === 'open' ? SAMPLE_FOLLOWUPS : (demoMode ? [] : apiFollowUps);

  const counters = data.counters || {};
  const unassignedCount = demoMode
    ? unassigned.length
    : (counters.unassigned_work?.value ?? unassigned.length);
  const assignedCount = demoMode
    ? assigned.length
    : (counters.assigned_jobs?.value ?? assigned.length);
  const followUpCount = demoMode
    ? (followSub === 'open' ? officeItems.length : 0)
    : (followSub === 'open'
      ? (counters.office_follow_ups?.value ?? officeItems.length)
      : officeItems.length);
  const emergencyCount = demoMode ? 0 : (counters.emergency_work?.value ?? 0);
  const emergencyWork = demoMode ? { total: 0, items: [] } : (data.emergency_work || { total: 0, items: [] });

  const cancelJob = async (item) => {
    if (!window.confirm('Cancel this visit? The customer will need to be told.')) return;
    await api(cancelEndpoint(item), { method: 'POST', body: {} });
    toast('Visit cancelled.');
    loadTasks(true);
  };

  return chrome(
    <>
      <StatGrid
        className="work-metrics"
        items={[
          ['Unassigned work', unassignedCount, 'Ready for assignment'],
          ['Assigned jobs', assignedCount, demoMode ? 'In this example queue' : 'Currently assigned'],
          ['Office follow-ups', followUpCount, demoMode ? 'Sample tasks' : (followSub === 'open' ? 'Awaiting review' : 'Past decisions')],
          ['Emergency work', emergencyCount, counters.emergency_work?.text || 'Emergencies not finished', null, 'bad'],
        ]}
      />

      <div className="work-panels">
        {emergencyWork.total > 0 ? (
          <Panel className="panel--emergency">
            <PanelHead title="Emergency work" subtitle="Needs action now">
              <Badge text={`${emergencyWork.total} total`} tone="bad" />
            </PanelHead>
            {(emergencyWork.items || []).map((item) => (
              item.status === 'needs_visit' ? (
                <Row
                  key={item.service_request_id || item.id}
                  leading="▲"
                  title={item.title || 'Emergency'}
                  subtitle={[item.customer?.name, item.place, item.when, item.description || item.text].filter(Boolean).join(' · ')}
                  trailing={(
                    <>
                      <Badge text="Emergency" tone="bad" />
                      <Badge text="Needs visit" tone="warn" />
                      {item.customer?.phone ? (
                        <a className="btn btn--secondary" href={`tel:${item.customer.phone}`}>Call customer</a>
                      ) : null}
                    </>
                  )}
                />
              ) : (
                <Row
                  key={item.id || item.title}
                  leading="▲"
                  title={item.title || item.text || 'Job'}
                  subtitle={jobSubtitle(item)}
                  trailing={(
                    <>
                      <JobBadges item={item} />
                      <Badge
                        text={item.status === 'assigned' ? (technicianName(item.technician) || 'Assigned') : 'Unassigned'}
                        tone={item.status === 'assigned' ? 'good' : 'warn'}
                      />
                      {canAssignJob(item) ? (
                        <Button className="btn btn--secondary" onClick={() => setAssigning(item)}>
                          Assign technician →
                        </Button>
                      ) : null}
                      {canCancelJob(item) ? (
                        <ActionButton className="btn btn--ghost" action={() => cancelJob(item)}>Cancel</ActionButton>
                      ) : null}
                    </>
                  )}
                />
              )
            ))}
          </Panel>
        ) : null}

        <Panel>
          <PanelHead title="Unassigned work" subtitle="Assign a technician directly from the task">
            <Badge text={`${unassignedCount} unassigned`} tone="warn" />
          </PanelHead>
          {unassigned.length ? (
            unassigned.map((item) => (
              <Row
                key={item.id || item.title}
                leading="▣"
                title={item.title || item.text || 'Job'}
                subtitle={jobSubtitle(item)}
                trailing={(
                  <>
                    <JobBadges item={item} />
                    <Badge text="Unassigned" tone="warn" />
                    {canAssignJob(item) ? (
                      <Button className="btn btn--secondary" onClick={() => setAssigning(item)}>
                        Assign technician →
                      </Button>
                    ) : null}
                    {canCancelJob(item) ? (
                      <ActionButton className="btn btn--ghost" action={() => cancelJob(item)}>Cancel</ActionButton>
                    ) : null}
                  </>
                )}
              />
            ))
          ) : (
            <p className="muted work-empty">No unassigned work right now.</p>
          )}
        </Panel>

        <Panel>
          <PanelHead
            title="Assigned work"
            subtitle={demoMode ? 'Sample jobs with a technician' : 'Jobs with a technician'}
          />
          {assigned.length ? (
            assigned.map((item) => (
              <Row
                key={item.id || item.title}
                leading="▣"
                title={item.title || item.text || 'Job'}
                subtitle={jobSubtitle(item)}
                trailing={(
                  <>
                    <JobBadges item={item} />
                    <Badge text={technicianName(item.technician) || 'Assigned'} tone="good" />
                    {canCancelJob(item) ? (
                      <ActionButton className="btn btn--ghost" action={() => cancelJob(item)}>Cancel</ActionButton>
                    ) : null}
                  </>
                )}
              />
            ))
          ) : (
            <p className="muted work-empty">Assigned jobs will appear here.</p>
          )}
        </Panel>

        <Panel>
          <PanelHead
            title="Office follow-ups"
            subtitle="AI actions awaiting review and campaign callbacks"
          >
            <div className="work-follow-filters">
              <FilterChips
                label="Follow-up view"
                value={followSub}
                onChange={setFollowSub}
                options={[['open', 'Open'], ['history', 'History']]}
              />
              {!demoMode ? (
                <Select
                  options={FOLLOW_KINDS}
                  value={followKind}
                  aria-label="Follow-up kind"
                  onChange={(e) => setFollowKind(e.target.value)}
                />
              ) : null}
            </div>
          </PanelHead>

          {demoMode && followSub === 'history' ? (
            <p className="muted work-empty">No history yet.</p>
          ) : null}

          {!demoMode && followUps.status === 'loading' ? <Spinner /> : null}
          {!demoMode && followUps.status === 'error' ? <ErrorBox error={followUps.error} /> : null}

          {(!demoMode && followUps.status === 'ready' && followSub === 'history') ? (
            <FollowUpHistory items={officeItems} />
          ) : null}

          {(demoMode || followUps.status === 'ready') && followSub === 'open' ? (
            officeItems.length ? (
              officeItems.map((item) => (
                <Row
                  key={item.id || item.title}
                  leading="✦"
                  title={item.title}
                  subtitle={followUpSubtitle(item)}
                  trailing={(
                    <Button
                      className="btn btn--secondary"
                      onClick={() => setReviewing(item)}
                      aria-label={`Review ${item.title}${item.subject?.name ? ` for ${item.subject.name}` : ''}`}
                    >
                      Review
                    </Button>
                  )}
                />
              ))
            ) : (
              <p className="muted work-empty">No AI actions need review.</p>
            )
          ) : null}
        </Panel>
      </div>

      <WorkFoot>
        {demoMode
          ? 'Design concept · Assignments are sample data and last only for this browser session.'
          : 'Live workspace · Choosing Assign submits a real technician assignment.'}
      </WorkFoot>

      {assigning ? (
        <AssignDialog
          job={assigning}
          onClose={() => setAssigning(null)}
          onDone={() => { setAssigning(null); if (!demoMode) loadTasks(true); }}
        />
      ) : null}
      {reviewing ? (
        <FollowUpReview
          item={reviewing}
          onClose={() => setReviewing(null)}
          onDone={() => {
            setReviewing(null);
            if (!demoMode) {
              loadFollowUps(true);
              loadTasks(true);
            }
          }}
        />
      ) : null}
    </>,
  );
}
