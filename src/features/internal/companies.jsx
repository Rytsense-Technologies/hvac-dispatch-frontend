
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

const PAGE_SIZE = 20;

function CreateCompanyDialog({ onClose, onCreated }) {
  const [companyName, setCompanyName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { company_name: companyName.trim(), admin_name: adminName.trim(), admin_email: adminEmail.trim(), reason: reason.trim() };
      const out = await internalApi('/companies', { method: 'POST', body });
      setResult(out);
      onCreated?.();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  if (result) {
    const email = result.admin?.email || adminEmail;
    return (
      <Dialog title={result.email_sent ? 'Company created' : 'Link ready'} onClose={onClose}>
        <div className="stack">
          <p>
            {result.email_sent
              ? `Created. An invitation was emailed to ${email}. They choose their own password; the link works for 24 hours.`
              : 'Created. No email server is set up. Send this one-time link to the admin yourself.'}
          </p>
          {!result.email_sent && result.link ? (
            <div className="row" style={{ gap: 8 }}>
              <input type="text" readOnly value={result.link} onFocus={(ev) => ev.target.select()} style={{ flex: 1 }} />
              <Button className="btn btn--outline btn--small" onClick={() => navigator.clipboard?.writeText(result.link)}>Copy</Button>
            </div>
          ) : null}
          <div className="right"><Button className="btn btn--primary btn--small" onClick={onClose}>Done</Button></div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Create company" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field"><label htmlFor="ccName">Company name</label><input id="ccName" type="text" required minLength={2} maxLength={120} value={companyName} onChange={(e) => setCompanyName(e.target.value)} /></div>
        <div className="field"><label htmlFor="ccAdminName">Main admin's name</label><input id="ccAdminName" type="text" required minLength={2} value={adminName} onChange={(e) => setAdminName(e.target.value)} /></div>
        <div className="field"><label htmlFor="ccEmail">Email</label><input id="ccEmail" type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} /></div>
        <p className="muted small" style={{ margin: 0 }}>The main admin chooses their own password with the link that is emailed to them.</p>
        <div className="field">
          <label htmlFor="ccReason">Reason (kept in the audit trail)</label>
          <textarea id="ccReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create company'}</Button></div>
      </form>
    </Dialog>
  );
}

// A reason box (3-600 chars) plus a submit button, used by every People-tab action below.
function ReasonForm({ confirmLabel, danger, onSubmit, onClose }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSubmit(reason.trim());
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="stack">
      <div className="field">
        <label htmlFor="reasonBox">Reason (kept in the audit trail)</label>
        <textarea id="reasonBox" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      {error ? <p className="note-line" role="alert">{error}</p> : null}
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <Button className="btn btn--outline btn--small" type="button" onClick={onClose}>Cancel</Button>
        <Button className={`btn btn--small ${danger ? 'btn--danger' : 'btn--primary'}`} type="submit" disabled={busy}>
          {busy ? 'Sending…' : confirmLabel}
        </Button>
      </div>
    </form>
  );
}

// Shows a one-time emailed link with Copy, when the server could not send the email itself.
function LinkResult({ email, link, onDone }) {
  return (
    <div className="stack">
      {link ? (
        <>
          <p>No email server is set up. Send this one-time link to {email || 'them'} yourself.</p>
          <div className="row" style={{ gap: 8 }}>
            <input type="text" readOnly value={link} onFocus={(ev) => ev.target.select()} style={{ flex: 1 }} />
            <Button className="btn btn--outline btn--small" onClick={() => navigator.clipboard?.writeText(link)}>Copy</Button>
          </div>
        </>
      ) : (
        <p>Done. An email was sent to {email || 'them'}.</p>
      )}
      <div className="right"><Button className="btn btn--primary btn--small" onClick={onDone}>Done</Button></div>
    </div>
  );
}

function AddAdminDialog({ companyId, onClose, onDone }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { email: email.trim(), name: name.trim(), role: 'admin', reason: reason.trim() };
      if (phone.trim()) body.phone = phone.trim();
      const out = await internalApi(`/companies/${companyId}/users`, { method: 'POST', body });
      setResult(out);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  if (result) {
    return (
      <Dialog title={result.email_sent ? 'Admin added' : 'Link ready'} onClose={() => { onClose(); onDone(); }}>
        <LinkResult email={result.user?.email || email} link={result.email_sent ? null : result.link} onDone={() => { onClose(); onDone(); }} />
      </Dialog>
    );
  }

  return (
    <Dialog title="Add admin" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field"><label htmlFor="addEmail">Email</label><input id="addEmail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="addName">Name</label><input id="addName" type="text" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="addPhone">Phone (optional)</label><input id="addPhone" type="text" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="addReason">Reason (kept in the audit trail)</label>
          <textarea id="addReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add admin'}</Button></div>
      </form>
    </Dialog>
  );
}

function EditPersonDialog({ companyId, person, onClose, onDone }) {
  const [name, setName] = useState(person.name || '');
  const [phone, setPhone] = useState(person.phone || '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const body = { reason: reason.trim() };
    if (name.trim() !== (person.name || '')) body.name = name.trim();
    if (phone.trim() !== (person.phone || '')) body.phone = phone.trim();
    if (!('name' in body) && !('phone' in body)) { setError('Nothing to change.'); return; }
    setBusy(true);
    try {
      await internalApi(`/companies/${companyId}/users/${person.id}`, { method: 'PATCH', body });
      onClose(); onDone();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <Dialog title={`Edit ${person.name}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field"><label htmlFor="editName">Name</label><input id="editName" type="text" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="editPhone">Phone</label><input id="editPhone" type="text" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="editReason">Reason (kept in the audit trail)</label>
          <textarea id="editReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button></div>
      </form>
    </Dialog>
  );
}

function statusBadge(status, locked) {
  if (locked) return <span className="admin-badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>Locked</span>;
  if (status === 'active') return <span className="admin-badge admin-badge--active">Active</span>;
  if (status === 'invited') return <span className="admin-badge admin-badge--trial">Waiting for password</span>;
  if (status === 'disabled') return <span className="admin-badge" style={{ background: '#f1f5f9', color: '#64748b' }}>Disabled</span>;
  return <span className="admin-badge">{status || '—'}</span>;
}

function PeopleTab({ company, companyId, canManage, onChanged }) {
  const [dialog, setDialog] = useState(null); // {kind, person} | null
  const people = company.users || [];

  const closeDialog = () => setDialog(null);
  const afterAction = () => { closeDialog(); onChanged(); };

  const runAction = async (path, body) => {
    const out = await internalApi(path, { method: body.method, body: body.body });
    if (out && out.email_sent === false) {
      setDialog({ kind: 'link', email: out.user?.email, link: out.link });
    } else {
      if (out && out.email_sent) toast('Sent.');
      afterAction();
    }
  };

  return (
    <div className="stack">
      {canManage ? (
        <div className="right"><Button className="btn btn--primary btn--small" onClick={() => setDialog({ kind: 'add' })}>Add admin</Button></div>
      ) : null}

      {people.length === 0 ? (
        <p className="muted">No one has been added yet.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th">NAME</th>
                <th className="admin-th">ROLE</th>
                <th className="admin-th">STATUS</th>
                <th className="admin-th">LAST SIGN-IN</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td className="admin-td">
                    <div style={{ fontWeight: 500, color: '#0f172a' }}>{p.name}</div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{p.email}</div>
                    {canManage ? (
                      <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
                        {p.status === 'invited' ? (
                          <button type="button" className="admin-action-btn" onClick={() => setDialog({ kind: 'resend', person: p })}>Resend</button>
                        ) : null}
                        {p.status === 'active' ? (
                          <button type="button" className="admin-action-btn" onClick={() => setDialog({ kind: 'reset', person: p })}>Reset password</button>
                        ) : null}
                        <button type="button" className="admin-action-btn" onClick={() => setDialog({ kind: 'edit', person: p })}>Edit</button>
                        <button type="button" className="admin-action-btn" onClick={() => setDialog({ kind: p.status === 'disabled' ? 'enable' : 'disable', person: p })}>
                          {p.status === 'disabled' ? 'Switch on' : 'Switch off'}
                        </button>
                      </div>
                    ) : null}
                  </td>
                  <td className="admin-td" style={{ color: '#334155', textTransform: 'capitalize' }}>{p.role}</td>
                  <td className="admin-td">{statusBadge(p.status, p.locked)}</td>
                  <td className="admin-td" style={{ color: '#334155' }}>{p.last_login_at ? new Date(p.last_login_at).toLocaleString() : 'Never'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dialog?.kind === 'add' ? <AddAdminDialog companyId={companyId} onClose={closeDialog} onDone={onChanged} /> : null}

      {dialog?.kind === 'edit' ? (
        <EditPersonDialog companyId={companyId} person={dialog.person} onClose={closeDialog} onDone={onChanged} />
      ) : null}

      {dialog?.kind === 'resend' ? (
        <Dialog title={`Resend invitation to ${dialog.person.name}`} onClose={closeDialog}>
          <ReasonForm
            confirmLabel="Resend invitation"
            onClose={closeDialog}
            onSubmit={(reason) => runAction(`/companies/${companyId}/users/${dialog.person.id}/invite`, { method: 'POST', body: { reason } })}
          />
        </Dialog>
      ) : null}

      {dialog?.kind === 'reset' ? (
        <Dialog title={`Reset password for ${dialog.person.name}`} onClose={closeDialog}>
          <ReasonForm
            confirmLabel="Reset password"
            onClose={closeDialog}
            onSubmit={(reason) => runAction(`/companies/${companyId}/users/${dialog.person.id}/reset-password`, { method: 'POST', body: { reason } })}
          />
        </Dialog>
      ) : null}

      {dialog?.kind === 'disable' ? (
        <Dialog title={`Switch off ${dialog.person.name}`} onClose={closeDialog}>
          <p className="muted">Their sessions end at once.</p>
          <ReasonForm
            confirmLabel="Switch off"
            danger
            onClose={closeDialog}
            onSubmit={(reason) => runAction(`/companies/${companyId}/users/${dialog.person.id}`, { method: 'PATCH', body: { status: 'disabled', reason } })}
          />
        </Dialog>
      ) : null}

      {dialog?.kind === 'enable' ? (
        <Dialog title={`Switch on ${dialog.person.name}`} onClose={closeDialog}>
          <ReasonForm
            confirmLabel="Switch on"
            onClose={closeDialog}
            onSubmit={(reason) => runAction(`/companies/${companyId}/users/${dialog.person.id}`, { method: 'PATCH', body: { status: 'active', reason } })}
          />
        </Dialog>
      ) : null}

      {dialog?.kind === 'link' ? (
        <Dialog title="Link ready" onClose={afterAction}>
          <LinkResult email={dialog.email} link={dialog.link} onDone={afterAction} />
        </Dialog>
      ) : null}
    </div>
  );
}

function EditCompanyDialog({ company, onClose, onDone }) {
  const [name, setName] = useState(company.name || '');
  const [phone, setPhone] = useState(company.office?.phone || '');
  const [email, setEmail] = useState(company.office?.email || '');
  const [address, setAddress] = useState(company.office?.address || '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const body = { reason: reason.trim() };
    if (name.trim() !== (company.name || '')) body.name = name.trim();
    if (phone.trim() !== (company.office?.phone || '')) body.office_phone = phone.trim();
    if (email.trim() !== (company.office?.email || '')) body.office_email = email.trim();
    if (address.trim() !== (company.office?.address || '')) body.office_address = address.trim();
    if (!('name' in body) && !('office_phone' in body) && !('office_email' in body) && !('office_address' in body)) {
      setError('Nothing to change.');
      return;
    }
    setBusy(true);
    try {
      await internalApi(`/companies/${company.id}`, { method: 'PATCH', body });
      onClose(); onDone();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <Dialog title="Edit company details" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field"><label htmlFor="ecName">Company name</label><input id="ecName" type="text" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><label htmlFor="ecPhone">Office phone</label><input id="ecPhone" type="text" value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
        <div className="field"><label htmlFor="ecEmail">Office email</label><input id="ecEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="ecAddress">Office address</label><input id="ecAddress" type="text" value={address} onChange={(e) => setAddress(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="ecReason">Reason (kept in the audit trail)</label>
          <textarea id="ecReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button></div>
      </form>
    </Dialog>
  );
}

function SuspendDialog({ company, onClose, onDone }) {
  return (
    <Dialog title={`Suspend ${company.name}`} onClose={onClose}>
      <p className="muted">Its people can no longer sign in.</p>
      <ReasonForm
        confirmLabel="Suspend"
        danger
        onClose={onClose}
        onSubmit={async (reason) => {
          await internalApi(`/companies/${company.id}/suspend`, { method: 'POST', body: { reason } });
          onClose(); onDone();
        }}
      />
    </Dialog>
  );
}

function ReactivateDialog({ company, onClose, onDone }) {
  return (
    <Dialog title={`Reactivate ${company.name}`} onClose={onClose}>
      <ReasonForm
        confirmLabel="Reactivate"
        onClose={onClose}
        onSubmit={async (reason) => {
          await internalApi(`/companies/${company.id}/reactivate`, { method: 'POST', body: { reason } });
          onClose(); onDone();
        }}
      />
    </Dialog>
  );
}

function stateOptionsForPlan(plan) {
  return plan === 'free' ? ['trial', 'cancelled'] : ['active', 'past_due', 'cancelled'];
}

function ChangePlanDialog({ company, onClose, onDone }) {
  const [plan, setPlan] = useState(company.plan?.id || 'free');
  const [state, setState] = useState(company.plan?.state || stateOptionsForPlan(company.plan?.id || 'free')[0]);
  const [startedAt, setStartedAt] = useState('');
  const [trialEndsAt, setTrialEndsAt] = useState('');
  const [note, setNote] = useState('');
  const [calls, setCalls] = useState('');
  const [monthlyPrice, setMonthlyPrice] = useState('');
  const [extraCallPrice, setExtraCallPrice] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const stateOptions = stateOptionsForPlan(plan);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { plan, state, reason: reason.trim() };
      // A bare date (no time zone) is compared as a date-less value on the backend and can 500 -
      // fixed server-side after its next deploy, but sending an explicit UTC midnight is safe now too.
      if (startedAt) body.started_at = `${startedAt}T00:00:00Z`;
      if (trialEndsAt) body.trial_ends_at = `${trialEndsAt}T00:00:00Z`;
      if (note.trim()) body.note = note.trim();
      if (plan === 'enterprise') {
        const limits = {};
        if (calls !== '') limits.calls = Number(calls);
        if (monthlyPrice !== '') limits.monthly_minor = Math.round(Number(monthlyPrice) * 100);
        if (extraCallPrice !== '') limits.extra_call_minor = Math.round(Number(extraCallPrice) * 100);
        if (Object.keys(limits).length) body.limits = limits;
      }
      await internalApi(`/companies/${company.id}/plan`, { method: 'PUT', body });
      onClose(); onDone();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <Dialog title={`Change plan · ${company.name}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="cpPlan">Plan</label>
          <select
            id="cpPlan"
            className="admin-select"
            value={plan}
            onChange={(e) => {
              const next = e.target.value;
              setPlan(next);
              const opts = stateOptionsForPlan(next);
              if (!opts.includes(state)) setState(opts[0]);
            }}
          >
            <option value="free">Free</option>
            <option value="starter">Starter</option>
            <option value="pro">Pro</option>
            <option value="enterprise">Enterprise</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="cpState">State</label>
          <select id="cpState" className="admin-select" value={state} onChange={(e) => setState(e.target.value)}>
            {stateOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="cpStarted">Started at (optional)</label><input id="cpStarted" type="date" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} /></div>
        <div className="field"><label htmlFor="cpTrial">Trial ends at (optional)</label><input id="cpTrial" type="date" value={trialEndsAt} onChange={(e) => setTrialEndsAt(e.target.value)} /></div>
        <div className="field"><label htmlFor="cpNote">Note (optional)</label><input id="cpNote" type="text" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        {plan === 'enterprise' ? (
          <div className="stack" style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
            <strong style={{ fontSize: '0.85rem' }}>Enterprise limits</strong>
            <div className="field"><label htmlFor="cpCalls">Calls</label><input id="cpCalls" type="number" min="0" value={calls} onChange={(e) => setCalls(e.target.value)} /></div>
            <div className="field"><label htmlFor="cpMinutes">Monthly price ($)</label><input id="cpMinutes" type="number" min="0" step="0.01" value={monthlyPrice} onChange={(e) => setMonthlyPrice(e.target.value)} /></div>
            <div className="field"><label htmlFor="cpExtra">Price per extra call ($)</label><input id="cpExtra" type="number" min="0" step="0.01" value={extraCallPrice} onChange={(e) => setExtraCallPrice(e.target.value)} /></div>
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="cpReason">Reason (kept in the audit trail)</label>
          <textarea id="cpReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change plan'}</Button></div>
      </form>
    </Dialog>
  );
}

function SeatLimitDialog({ company, onClose, onDone }) {
  const [seats, setSeats] = useState(company.members?.limit ?? '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (seats !== '' && Number(seats) < 1) {
      setError('Seats must be at least 1.');
      return;
    }
    setBusy(true);
    try {
      await internalApi(`/companies/${company.id}/seats`, { method: 'PUT', body: { seats: seats === '' ? null : Number(seats), reason: reason.trim() } });
      onClose(); onDone();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <Dialog title={`Seat limit · ${company.name}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="slSeats">Seats</label>
          <input id="slSeats" type="number" min={1} placeholder="No limit of its own" value={seats} onChange={(e) => setSeats(e.target.value)} />
        </div>
        <p className="muted small" style={{ margin: 0 }}>Leave empty to remove the company's own limit, so its plan's limit applies.</p>
        <div className="field">
          <label htmlFor="slReason">Reason (kept in the audit trail)</label>
          <textarea id="slReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save seat limit'}</Button></div>
      </form>
    </Dialog>
  );
}

function CompanyDetail({ companyId, onClose }) {
  const [state, setState] = useState({ status: 'loading' });
  const [tab, setTab] = useState('summary');
  const [action, setAction] = useState(null); // 'edit' | 'suspend' | 'reactivate' | 'plan' | 'seats' | null
  const canSeePeople = canInternal('users.read');
  const canManagePeople = canInternal('users.manage');
  const canManageCompany = canInternal('companies.manage');
  const canManageBilling = canInternal('billing.manage');

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/companies/${companyId}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId]);

  const c = state.status === 'ready' ? state.data : null;

  return (
    <Dialog title={c ? `Inspect Workspace · ${c.name}` : 'Inspect Workspace'} onClose={onClose}>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {c ? (
        <div style={{ padding: '4px 0' }}>
          <div className="row" style={{ gap: 8, marginBottom: 14, borderBottom: '1px solid #f1f5f9' }}>
            <button type="button" className={`admin-action-btn ${tab === 'summary' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('summary')}>Summary</button>
            {canSeePeople ? (
              <button type="button" className={`admin-action-btn ${tab === 'people' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('people')}>People</button>
            ) : null}
          </div>

          {tab === 'summary' ? (
            <div className="stack">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <div>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Workspace ID</span>
                  <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#0f172a' }}>{c.id}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Status</span>
                  <div>{c.status === 'suspended' ? <span className="admin-badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>Suspended</span> : <span className="admin-badge admin-badge--active">Active</span>}</div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Plan</span>
                  <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>{c.plan ? `${c.plan.label} · ${c.plan.state}` : 'No plan'}</div>
                  {c.plan && c.plan.allowed === false ? <div style={{ fontSize: '0.78rem', color: '#b91c1c', marginTop: 2 }}>Calls stopped: {c.plan.message}</div> : null}
                </div>
                <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Members</span>
                  <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                    {c.members ? `${c.members.used} / ${c.members.limit ?? 'No limit'}` : '—'}
                  </div>
                </div>
              </div>
              {c.contact ? (
                <div>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Primary contact</span>
                  <div style={{ fontSize: '0.88rem', color: '#0f172a', fontWeight: 500 }}>{c.contact.name} · {c.contact.email}</div>
                </div>
              ) : null}
              {c.office ? (
                <div>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Office</span>
                  <div style={{ fontSize: '0.88rem', color: '#0f172a' }}>{[c.office.phone, c.office.email, c.office.address].filter(Boolean).join(' · ')}</div>
                </div>
              ) : null}
              {c.suspension ? (
                <div>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Suspended</span>
                  <div style={{ fontSize: '0.85rem', color: '#b91c1c' }}>{c.suspension.reason}</div>
                </div>
              ) : null}

              {canManageCompany || canManageBilling ? (
                <div className="row wrap" style={{ gap: 8, borderTop: '1px solid #f1f5f9', paddingTop: 12 }}>
                  {canManageCompany ? <button type="button" className="admin-action-btn" onClick={() => setAction('edit')}>Edit details</button> : null}
                  {canManageCompany && c.status === 'suspended' ? (
                    <button type="button" className="admin-action-btn" onClick={() => setAction('reactivate')}>Reactivate</button>
                  ) : null}
                  {canManageCompany && c.status !== 'suspended' ? (
                    <button type="button" className="admin-action-btn" onClick={() => setAction('suspend')}>Suspend</button>
                  ) : null}
                  {canManageBilling ? <button type="button" className="admin-action-btn" onClick={() => setAction('plan')}>Change plan</button> : null}
                  {canManageCompany ? <button type="button" className="admin-action-btn" onClick={() => setAction('seats')}>Seat limit</button> : null}
                </div>
              ) : null}

              <div className="right"><Button className="btn btn--outline btn--small" onClick={onClose}>Close</Button></div>
            </div>
          ) : null}

          {tab === 'people' && canSeePeople ? (
            <PeopleTab company={c} companyId={companyId} canManage={canManagePeople} onChanged={load} />
          ) : null}
        </div>
      ) : null}

      {c && action === 'edit' ? <EditCompanyDialog company={c} onClose={() => setAction(null)} onDone={load} /> : null}
      {c && action === 'suspend' ? <SuspendDialog company={c} onClose={() => setAction(null)} onDone={load} /> : null}
      {c && action === 'reactivate' ? <ReactivateDialog company={c} onClose={() => setAction(null)} onDone={load} /> : null}
      {c && action === 'plan' ? <ChangePlanDialog company={c} onClose={() => setAction(null)} onDone={load} /> : null}
      {c && action === 'seats' ? <SeatLimitDialog company={c} onClose={() => setAction(null)} onDone={load} /> : null}
    </Dialog>
  );
}

function SignupsList() {
  const [days, setDays] = useState(14);
  const [list, setList] = useState({ status: 'loading' });

  const load = () => {
    setList({ status: 'loading' });
    internalApi('/signups', { params: { days } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [days]);

  const newCompanies = list.status === 'ready' ? (list.data.new_companies || []) : [];
  const pending = list.status === 'ready' ? (list.data.pending_confirmation || []) : [];

  return (
    <div className="stack">
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">New companies</h2>
          <div className="admin-filter-group">
            <label className="admin-filter-label">Period</label>
            <select className="admin-select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={7}>Last 7 days</option>
              <option value={14}>Last 14 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </div>
        </div>

        {list.status === 'loading' ? <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p> : null}
        {list.status === 'error' ? (
          <div className="stack" style={{ padding: '24px 14px' }}>
            <p className="note-line" role="alert">{list.error.message}</p>
            <Button className="btn btn--outline btn--small" onClick={load}>Retry</Button>
          </div>
        ) : null}

        {list.status === 'ready' ? (
          newCompanies.length === 0 ? (
            <p className="muted" style={{ padding: '24px 14px' }}>No new companies in this period.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th className="admin-th">COMPANY</th>
                    <th className="admin-th">PLAN</th>
                    <th className="admin-th">CONTACT</th>
                    <th className="admin-th">SIGNED UP</th>
                  </tr>
                </thead>
                <tbody>
                  {newCompanies.map((s, i) => (
                    <tr key={`${s.name}-${i}`}>
                      <td className="admin-td" style={{ fontWeight: 500, color: '#0f172a' }}>{s.name}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>{s.plan ? s.plan.label : '—'}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>
                        {s.contact ? `${s.contact.name}${s.contact.email ? ` · ${s.contact.email}` : ''}` : '—'}
                      </td>
                      <td className="admin-td" style={{ color: '#334155' }}>{s.created_at ? new Date(s.created_at).toLocaleString() : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>

      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Pending confirmation</h2>
        </div>

        {list.status === 'ready' ? (
          pending.length === 0 ? (
            <p className="muted" style={{ padding: '24px 14px' }}>Nothing is waiting on confirmation.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th className="admin-th">COMPANY</th>
                    <th className="admin-th">CONTACT</th>
                    <th className="admin-th">REQUESTED</th>
                    <th className="admin-th">EXPIRES</th>
                  </tr>
                </thead>
                <tbody>
                  {pending.map((p, i) => (
                    <tr key={`${p.company_name}-${i}`}>
                      <td className="admin-td" style={{ fontWeight: 500, color: '#0f172a' }}>{p.company_name}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>{p.contact_name}{p.email ? ` · ${p.email}` : ''}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>{p.requested_at ? new Date(p.requested_at).toLocaleString() : ''}</td>
                      <td className="admin-td">
                        {p.expired ? (
                          <span className="admin-badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>Expired</span>
                        ) : (
                          <span style={{ color: '#334155' }}>{p.expires_at ? new Date(p.expires_at).toLocaleString() : ''}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}

export default function Companies() {
  const [tab, setTab] = useState('companies');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [plan, setPlan] = useState('all');
  const [status, setStatus] = useState('all');
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState({ status: 'loading' });
  const [inspectId, setInspectId] = useState(null);
  const [creating, setCreating] = useState(false);

  const canRead = canInternal('companies.read');

  const load = () => {
    if (!canRead) return;
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/companies', { params: { q, plan: plan === 'all' ? undefined : plan, status: status === 'all' ? undefined : status, limit: PAGE_SIZE, offset } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  // Debounce the search box: wait ~300ms after the last keystroke before it affects `q` (and refetches).
  useEffect(() => {
    const t = setTimeout(() => { setOffset(0); setQ(qInput); }, 300);
    return () => clearTimeout(t);
  }, [qInput]);

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, q, plan, status, offset]);

  const resetFilters = () => {
    setQInput(''); setQ(''); setPlan('all'); setStatus('all'); setOffset(0);
    toast('Filters reset.');
  };

  if (!canRead) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="Companies" />
        <p className="muted" style={{ padding: 24 }}>Your role cannot see this.</p>
      </div>
    );
  }

  const items = list.status === 'ready' ? (list.data.items || []) : [];
  const total = list.status === 'ready' ? (list.data.total ?? items.length) : 0;

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Companies" />

      <div className="admin-filters-bar">
        <div className="admin-filter-group">
          <label className="admin-filter-label">Plan</label>
          <select className="admin-select" value={plan} onChange={(e) => { setOffset(0); setPlan(e.target.value); }}>
            <option value="all">All plans</option>
            <option value="free">Free</option>
            <option value="starter">Starter</option>
            <option value="pro">Pro</option>
            <option value="enterprise">Enterprise</option>
          </select>
        </div>
        <div className="admin-filter-group">
          <label className="admin-filter-label">Status</label>
          <select className="admin-select" value={status} onChange={(e) => { setOffset(0); setStatus(e.target.value); }}>
            <option value="all">All companies</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
        <button type="button" className="admin-reset-btn" onClick={resetFilters}>Reset filters</button>
      </div>

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">Companies</h1>
        </div>
        <p className="admin-subtitle">Inspect account health, product usage, and customer configuration.</p>
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          {canInternal('companies.manage') ? (
            <button type="button" className="admin-reset-btn" onClick={() => setCreating(true)}>
              + Create company
            </button>
          ) : null}
        </div>
      </div>

      {creating ? <CreateCompanyDialog onClose={() => setCreating(false)} onCreated={load} /> : null}

      <div className="row" style={{ gap: 8, marginBottom: 14 }}>
        <button type="button" className={`admin-action-btn ${tab === 'companies' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('companies')}>Companies</button>
        <button type="button" className={`admin-action-btn ${tab === 'signups' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('signups')}>Sign-ups</button>
      </div>

      {tab === 'signups' ? <SignupsList /> : null}

      {tab === 'companies' ? (
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Customer workspaces</h2>
          <div className="admin-search-wrap">
            <span className="admin-search-label">Search</span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Name, id, or admin"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
          </div>
        </div>

        {list.status === 'loading' ? <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p> : null}
        {list.status === 'error' ? (
          <div className="stack" style={{ padding: '24px 14px' }}>
            <p className="note-line" role="alert">{list.error.message}</p>
            <Button className="btn btn--outline btn--small" onClick={load}>Retry</Button>
          </div>
        ) : null}

        {list.status === 'ready' ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-th" style={{ width: 280 }}>COMPANY</th>
                  <th className="admin-th" style={{ width: 140 }}>PLAN</th>
                  <th className="admin-th" style={{ width: 130 }}>MEMBERS</th>
                  <th className="admin-th" style={{ width: 120 }}>STATUS</th>
                  <th className="admin-th" style={{ width: 180 }}>CONTACT</th>
                  <th className="admin-th" style={{ width: 90 }}></th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No companies match your filters.</td></tr>
                ) : (
                  items.map((c) => (
                    <tr key={c.id}>
                      <td className="admin-td">
                        <a href="#inspect" className="admin-company-link" onClick={(e) => { e.preventDefault(); setInspectId(c.id); }}>{c.name}</a>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>{c.id}</div>
                      </td>
                      <td className="admin-td" style={{ color: '#334155' }}>{c.plan ? c.plan.label : 'No plan'}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>
                        {c.members ? `${c.members.used} / ${c.members.limit ?? 'No limit'}` : '—'}
                      </td>
                      <td className="admin-td">
                        {c.status === 'suspended' ? (
                          <span className="admin-badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>Suspended</span>
                        ) : (
                          <span className="admin-badge admin-badge--active">Active</span>
                        )}
                      </td>
                      <td className="admin-td" style={{ color: '#334155' }}>{c.contact ? c.contact.name : '—'}</td>
                      <td className="admin-td" style={{ textAlign: 'right' }}>
                        <button type="button" className="admin-action-btn" onClick={() => setInspectId(c.id)}>Inspect</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : null}

        {list.status === 'ready' && total > PAGE_SIZE ? (
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <span className="muted small">{offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}</span>
            <button type="button" className="admin-action-btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Prev</button>
            <button type="button" className="admin-action-btn" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</button>
          </div>
        ) : null}
      </div>
      ) : null}

      {inspectId ? <CompanyDetail companyId={inspectId} onClose={() => setInspectId(null)} /> : null}
    </div>
  );
}
