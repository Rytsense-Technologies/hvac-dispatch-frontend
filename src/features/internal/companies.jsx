// Super-admin (Internal Control) Companies - wired to the real /internal/v1/companies API.
// Styling matches the earlier reference design (media_1795001877334_58fd9b75.png &
// media_1795001892947_eef2cd19.png); the data underneath is now real, not sample rows.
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
      <Dialog title="Company created" onClose={onClose}>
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
      <Dialog title="Admin added" onClose={() => { onClose(); onDone(); }}>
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
                {canManage ? <th className="admin-th"></th> : null}
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td className="admin-td">
                    <div style={{ fontWeight: 500, color: '#0f172a' }}>{p.name}</div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{p.email}</div>
                  </td>
                  <td className="admin-td" style={{ color: '#334155', textTransform: 'capitalize' }}>{p.role}</td>
                  <td className="admin-td">{statusBadge(p.status, p.locked)}</td>
                  <td className="admin-td" style={{ color: '#334155' }}>{p.last_login_at ? new Date(p.last_login_at).toLocaleString() : 'Never'}</td>
                  {canManage ? (
                    <td className="admin-td" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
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
                    </td>
                  ) : null}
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
        <Dialog title="Sent" onClose={afterAction}>
          <LinkResult email={dialog.email} link={dialog.link} onDone={afterAction} />
        </Dialog>
      ) : null}
    </div>
  );
}

function CompanyDetail({ companyId, onClose }) {
  const [state, setState] = useState({ status: 'loading' });
  const [tab, setTab] = useState('summary');
  const canSeePeople = canInternal('users.read');
  const canManagePeople = canInternal('users.manage');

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
              <div className="right"><Button className="btn btn--outline btn--small" onClick={onClose}>Close</Button></div>
            </div>
          ) : null}

          {tab === 'people' && canSeePeople ? (
            <PeopleTab company={c} companyId={companyId} canManage={canManagePeople} onChanged={load} />
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}

export default function Companies() {
  const [q, setQ] = useState('');
  const [plan, setPlan] = useState('all');
  const [status, setStatus] = useState('all');
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState({ status: 'loading' });
  const [inspectId, setInspectId] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/companies', { params: { q, plan: plan === 'all' ? undefined : plan, status: status === 'all' ? undefined : status, limit: PAGE_SIZE, offset } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [q, plan, status, offset]);

  const resetFilters = () => {
    setQ(''); setPlan('all'); setStatus('all'); setOffset(0);
    toast('Filters reset.');
  };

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
        {canInternal('companies.manage') ? (
          <button type="button" className="admin-reset-btn" style={{ marginTop: 10 }} onClick={() => setCreating(true)}>
            + Create company
          </button>
        ) : null}
      </div>

      {creating ? <CreateCompanyDialog onClose={() => setCreating(false)} onCreated={load} /> : null}

      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Customer workspaces</h2>
          <div className="admin-search-wrap">
            <span className="admin-search-label">Search</span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Name, id, or admin"
              value={q}
              onChange={(e) => { setOffset(0); setQ(e.target.value); }}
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

      {inspectId ? <CompanyDetail companyId={inspectId} onClose={() => setInspectId(null)} /> : null}
    </div>
  );
}
