// Super-admin (Internal Control) Internal access - wired to the real /internal/v1 staff/roles API.
// Styling matches the earlier reference design (media_1795005885257_bd6911a3.png); the data
// underneath is now real, not sample rows.
import { useEffect, useState } from 'react';
import { Dialog, Button } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { internalSession, canInternal } from '../../app/internalSession.js';

const ROLE_OPTIONS = [
  ['super_admin', 'Super admin'],
  ['support_admin', 'Support admin'],
  ['finance_viewer', 'Finance viewer'],
  ['operations_viewer', 'Operations viewer'],
];

const EVENT_LABEL = {
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in',
  'auth.password_changed': 'Password changed',
  'auth.password_set': 'Password set',
  'auth.2fa_enabled': 'Two-factor turned on',
  'auth.2fa_disabled': 'Two-factor turned off',
  'auth.2fa_reset': 'Two-factor reset by a super admin',
  'auth.recovery_code_used': 'Recovery code used',
  'auth.recovery_codes_renewed': 'New recovery codes',
  'auth.session_ended': 'Session ended',
  'auth.signed_out_everywhere': 'Signed out everywhere',
  'auth.reset_requested': 'Reset link requested',
};

function eventLabel(e) {
  return EVENT_LABEL[e.event] || e.event;
}

function browserLabel(ua) {
  if (!ua) return 'Unknown browser';
  const parts = [];
  if (/edg\//i.test(ua)) parts.push('Edge');
  else if (/chrome\//i.test(ua)) parts.push('Chrome');
  else if (/firefox\//i.test(ua)) parts.push('Firefox');
  else if (/safari\//i.test(ua)) parts.push('Safari');
  if (/windows/i.test(ua)) parts.push('Windows');
  else if (/mac os/i.test(ua)) parts.push('macOS');
  else if (/android/i.test(ua)) parts.push('Android');
  else if (/iphone|ipad/i.test(ua)) parts.push('iOS');
  return parts.length ? parts.join(' · ') : ua.slice(0, 40);
}

function statusBadge(status) {
  if (status === 'active') return <span className="admin-badge admin-badge--active">Active</span>;
  if (status === 'invited') return <span className="admin-badge admin-badge--trial">Waiting for password</span>;
  if (status === 'disabled') return <span className="admin-badge" style={{ background: '#fee2e2', color: '#b91c1c' }}>Disabled</span>;
  return <span className="admin-badge">{status || '—'}</span>;
}

// A reason box (3-600 chars) plus a submit button, used by every staff action below.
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
        <label htmlFor="accessReason">Reason (kept in the audit trail)</label>
        <textarea id="accessReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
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

function InviteDialog({ onClose, onDone }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('support_admin');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const out = await internalApi('/staff', { method: 'POST', body: { email: email.trim(), name: name.trim(), role, reason: reason.trim() } });
      setResult(out);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  if (result) {
    return (
      <Dialog title="Team member added" onClose={() => { onClose(); onDone(); }}>
        <LinkResult email={result.staff?.email || email} link={result.email_sent ? null : result.link} onDone={() => { onClose(); onDone(); }} />
      </Dialog>
    );
  }

  return (
    <Dialog title="Add a team member" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field"><label htmlFor="invEmail">Email</label><input id="invEmail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="invName">Name</label><input id="invName" type="text" required minLength={2} maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="invRole">Role</label>
          <select id="invRole" className="admin-select" value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLE_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="invReason">Reason (kept in the audit trail)</label>
          <textarea id="invReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add team member'}</Button></div>
      </form>
    </Dialog>
  );
}

function EditRoleStatusDialog({ person, onClose, onDone }) {
  const [role, setRole] = useState(person.role);
  const [status, setStatus] = useState(person.status === 'disabled' ? 'disabled' : 'active');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const body = { reason: reason.trim() };
    if (role !== person.role) body.role = role;
    if (status !== (person.status === 'disabled' ? 'disabled' : 'active')) body.status = status;
    if (!('role' in body) && !('status' in body)) { setError('Nothing to change.'); return; }
    setBusy(true);
    try {
      await internalApi(`/staff/${person.id}`, { method: 'PATCH', body });
      onClose(); onDone();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <Dialog title={`Edit ${person.name}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="editRole">Role</label>
          <select id="editRole" className="admin-select" value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLE_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        {person.status === 'invited' ? (
          <p className="muted small" style={{ margin: 0 }}>They have not chosen a password yet, so their status cannot be changed here. Use "New password link" to resend their invitation.</p>
        ) : (
          <div className="field">
            <label htmlFor="editStatus">Status</label>
            <select id="editStatus" className="admin-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
        )}
        <p className="muted small" style={{ margin: 0 }}>Their sessions end at once if you change their role or status.</p>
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

function StaffDetail({ person, canManage, onClose, onChanged }) {
  const [dialog, setDialog] = useState(null); // 'edit' | 'reset' | 'reset2fa' | 'signout' | {kind:'link', ...} | null
  const [sessions, setSessions] = useState({ status: 'loading' });
  const [history, setHistory] = useState({ status: 'loading' });
  const isSelf = internalSession.staff?.id === person.id;

  useEffect(() => {
    internalApi(`/staff/${person.id}/sessions`).then((d) => setSessions({ status: 'ready', items: d.sessions || [] })).catch((e) => setSessions({ status: 'error', error: e }));
    internalApi(`/staff/${person.id}/login-history`, { params: { limit: 50 } }).then((d) => setHistory({ status: 'ready', items: d.events || [] })).catch((e) => setHistory({ status: 'error', error: e }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person.id]);

  const close = () => setDialog(null);
  const done = () => { close(); onChanged(); };

  return (
    <Dialog title={`Team member · ${person.name}`} onClose={onClose}>
      <div className="stack">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#0f172a' }}>{person.name}</div>
            <div style={{ fontSize: '0.82rem', color: '#64748b' }}>{person.email}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div>{statusBadge(person.status)}</div>
            <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 2 }}>{person.role_label}</div>
          </div>
        </div>

        {canManage && !isSelf ? (
          <div className="row wrap" style={{ gap: 8 }}>
            <Button className="btn btn--outline btn--small" onClick={() => setDialog({ kind: 'edit' })}>Change role / status</Button>
            <Button className="btn btn--outline btn--small" onClick={() => setDialog({ kind: 'reset' })}>New password link</Button>
            <Button className="btn btn--outline btn--small" onClick={() => setDialog({ kind: 'reset2fa' })}>Reset two-factor</Button>
            <Button className="btn btn--outline btn--small" onClick={() => setDialog({ kind: 'signout' })}>Sign out everywhere</Button>
          </div>
        ) : null}

        <div>
          <h3 style={{ fontSize: '0.88rem', margin: '10px 0 6px 0' }}>Sessions</h3>
          {sessions.status === 'loading' ? <p className="muted small">Loading…</p> : null}
          {sessions.status === 'error' ? <p className="note-line" role="alert">{sessions.error.message}</p> : null}
          {sessions.status === 'ready' ? (
            sessions.items.length ? (
              <div className="stack">
                {sessions.items.map((s) => (
                  <div key={s.id} style={{ fontSize: '0.82rem', color: '#334155', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                    {browserLabel(s.user_agent)} · {s.ip || ''} · last seen {s.last_seen_at ? new Date(s.last_seen_at).toLocaleString() : '-'}
                  </div>
                ))}
              </div>
            ) : <p className="muted small">No active sessions.</p>
          ) : null}
        </div>

        <div>
          <h3 style={{ fontSize: '0.88rem', margin: '10px 0 6px 0' }}>Sign-in history</h3>
          {history.status === 'loading' ? <p className="muted small">Loading…</p> : null}
          {history.status === 'error' ? <p className="note-line" role="alert">{history.error.message}</p> : null}
          {history.status === 'ready' ? (
            history.items.length ? (
              <div className="stack">
                {history.items.map((e, i) => (
                  <div key={i} style={{ fontSize: '0.82rem', color: '#334155', borderBottom: '1px solid #f1f5f9', paddingBottom: 4 }}>
                    {eventLabel(e)} · {e.at ? new Date(e.at).toLocaleString() : ''}{e.ip ? ` · ${e.ip}` : ''}
                  </div>
                ))}
              </div>
            ) : <p className="muted small">No sign-in history yet.</p>
          ) : null}
        </div>

        <div className="right"><Button className="btn btn--outline btn--small" onClick={onClose}>Close</Button></div>
      </div>

      {dialog?.kind === 'edit' ? <EditRoleStatusDialog person={person} onClose={close} onDone={done} /> : null}

      {dialog?.kind === 'reset' ? (
        <Dialog title={`Send a new password link to ${person.name}`} onClose={close}>
          <ReasonForm
            confirmLabel="Send link"
            onClose={close}
            onSubmit={async (reason) => {
              const out = await internalApi(`/staff/${person.id}/reset`, { method: 'POST', body: { reason } });
              setDialog({ kind: 'link', email: out.staff?.email || person.email, link: out.email_sent ? null : out.link });
            }}
          />
        </Dialog>
      ) : null}

      {dialog?.kind === 'reset2fa' ? (
        <Dialog title={`Reset two-factor for ${person.name}`} onClose={close}>
          <p className="muted">Their sessions end at once.</p>
          <ReasonForm
            confirmLabel="Reset two-factor"
            danger
            onClose={close}
            onSubmit={async (reason) => { await internalApi(`/staff/${person.id}/reset-2fa`, { method: 'POST', body: { reason } }); done(); }}
          />
        </Dialog>
      ) : null}

      {dialog?.kind === 'signout' ? (
        <Dialog title={`Sign out ${person.name} everywhere`} onClose={close}>
          <ReasonForm
            confirmLabel="Sign out everywhere"
            danger
            onClose={close}
            onSubmit={async (reason) => { await internalApi(`/staff/${person.id}/sign-out`, { method: 'POST', body: { reason } }); done(); }}
          />
        </Dialog>
      ) : null}

      {dialog?.kind === 'link' ? (
        <Dialog title="Sent" onClose={done}>
          <LinkResult email={dialog.email} link={dialog.link} onDone={done} />
        </Dialog>
      ) : null}
    </Dialog>
  );
}

export default function InternalAccess() {
  const canRead = canInternal('staff.read');
  const canManage = canInternal('staff.manage');
  const [roles, setRoles] = useState({ status: 'loading' });
  const [staff, setStaff] = useState({ status: 'loading' });
  const [selectedPerson, setSelectedPerson] = useState(null);
  const [selectedRole, setSelectedRole] = useState(null);
  const [inviting, setInviting] = useState(false);

  const loadRoles = () => {
    setRoles({ status: 'loading' });
    internalApi('/roles').then((d) => setRoles({ status: 'ready', items: d.roles || [] })).catch((e) => setRoles({ status: 'error', error: e }));
  };
  const loadStaff = () => {
    setStaff({ status: 'loading' });
    internalApi('/staff').then((d) => setStaff({ status: 'ready', items: d.staff || [] })).catch((e) => setStaff({ status: 'error', error: e }));
  };

  useEffect(() => { loadRoles(); loadStaff(); }, []);

  if (!canRead) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="Internal access" />
        <div className="admin-card"><p className="muted">Your role cannot see this.</p></div>
      </div>
    );
  }

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Internal access" />

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">Internal access</h1>
        </div>
        <p className="admin-subtitle">Separate platform administration from customer workspace roles.</p>
      </div>

      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 14 }}>
          <h2 className="admin-card-title">Internal team roles</h2>
        </div>

        {roles.status === 'loading' ? <p className="muted">Loading…</p> : null}
        {roles.status === 'error' ? (
          <div className="stack">
            <p className="note-line" role="alert">{roles.error.message}</p>
            <Button className="btn btn--outline btn--small" onClick={loadRoles}>Retry</Button>
          </div>
        ) : null}

        {roles.status === 'ready' ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-th" style={{ width: 220 }}>ROLE</th>
                  <th className="admin-th" style={{ width: 380 }}>INTENDED ACCESS</th>
                  <th className="admin-th">RESTRICTIONS</th>
                </tr>
              </thead>
              <tbody>
                {roles.items.map((r) => (
                  <tr key={r.id}>
                    <td className="admin-td">
                      <a href="#inspect" style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); setSelectedRole(r); }}>{r.label}</a>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.intended_access}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.restrictions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between' }}>
          <h2 className="admin-card-title">Our team</h2>
          {canManage ? <Button className="btn btn--primary btn--small" onClick={() => setInviting(true)}>Add a team member</Button> : null}
        </div>

        {staff.status === 'loading' ? <p className="muted">Loading…</p> : null}
        {staff.status === 'error' ? (
          <div className="stack">
            <p className="note-line" role="alert">{staff.error.message}</p>
            <Button className="btn btn--outline btn--small" onClick={loadStaff}>Retry</Button>
          </div>
        ) : null}

        {staff.status === 'ready' ? (
          staff.items.length === 0 ? (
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
                  {staff.items.map((p) => (
                    <tr key={p.id}>
                      <td className="admin-td">
                        <a href="#inspect" style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); setSelectedPerson(p); }}>{p.name}</a>
                        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{p.email}</div>
                      </td>
                      <td className="admin-td" style={{ color: '#334155' }}>{p.role_label}</td>
                      <td className="admin-td">{statusBadge(p.status)}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>{p.last_login_at ? new Date(p.last_login_at).toLocaleString() : 'Never'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}

        <div style={{ marginTop: 18, padding: '12px 16px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6 }}>
          <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b', lineHeight: 1.45 }}>
            Every change here is kept in the audit trail with the reason given.
          </p>
        </div>
      </div>

      {inviting ? <InviteDialog onClose={() => setInviting(false)} onDone={loadStaff} /> : null}

      {selectedPerson ? (
        <StaffDetail
          person={selectedPerson}
          canManage={canManage}
          onClose={() => setSelectedPerson(null)}
          onChanged={() => { loadStaff(); setSelectedPerson(null); }}
        />
      ) : null}

      {selectedRole && (
        <Dialog title={`Role definition · ${selectedRole.label}`} onClose={() => setSelectedRole(null)}>
          <div style={{ padding: '4px 0' }}>
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Intended access</span>
              <div style={{ fontSize: '0.88rem', color: '#0f172a', marginTop: 2 }}>{selectedRole.intended_access}</div>
            </div>
            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Capabilities</span>
              <div style={{ fontSize: '0.85rem', color: '#334155', marginTop: 2 }}>{(selectedRole.capabilities || []).join(', ') || '—'}</div>
            </div>
            <div style={{ padding: '12px 14px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', marginBottom: 16 }}>
              <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>Restrictions</strong>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b', lineHeight: 1.4 }}>{selectedRole.restrictions}</p>
            </div>
            <div className="right"><Button className="btn btn--primary btn--small" onClick={() => setSelectedRole(null)}>Done</Button></div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
