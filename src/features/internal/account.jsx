// My account: change password, two-factor sign-in, sessions and sign-in history - for whoever is
// signed in to the internal console. Reachable by every role.
import { useEffect, useState } from 'react';
import { internalApi, setInternalCsrf } from '../../lib/internalApi.js';
import { internalSession } from '../../app/internalSession.js';
import { TwoFactorSetup } from '../../app/InternalAuth.jsx';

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
  if (e.event === 'auth.login' && e.detail?.two_factor) return 'Signed in with two-factor';
  if (e.event === 'auth.login_failed') {
    if (e.detail?.step === 'two_factor') return 'Failed sign-in (wrong code)';
    if (e.detail?.status === 429) return 'Failed sign-in (locked)';
  }
  if (e.event === 'auth.recovery_code_used' && e.detail?.left !== undefined) return `Recovery code used (${e.detail.left} left)`;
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

function ChangePasswordCard({ onChanged }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [text, setText] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setText(''); setOk(false);
    if (next !== confirm) { setText('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const data = await internalApi('/auth/change-password', { method: 'POST', body: { current_password: current, new_password: next } });
      setInternalCsrf(data.csrf_token);
      setText(data.message || 'Password changed. Your other sessions have ended.');
      setOk(true);
      setCurrent(''); setNext(''); setConfirm('');
      onChanged?.();
    } catch (error) {
      setText(error.message);
      setOk(false);
    } finally { setBusy(false); }
  };

  return (
    <section className="card stack">
      <h2>Change password</h2>
      <p className="muted small">Every other session of yours ends. This browser stays signed in.</p>
      <form onSubmit={submit} className="stack">
        <div className="field"><label htmlFor="curPw">Current password</label><input id="curPw" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
        <div className="field"><label htmlFor="nextPw">New password</label><input id="nextPw" type="password" autoComplete="new-password" required maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} /></div>
        <div className="field"><label htmlFor="nextPw2">New password again</label><input id="nextPw2" type="password" autoComplete="new-password" required maxLength={128} value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
        {text ? <p role={ok ? 'status' : 'alert'} style={{ margin: 0, color: ok ? '#16a34a' : '#b91c1c' }}>{text}</p> : null}
        <div className="right"><button className="btn btn--primary" type="submit" disabled={busy}>Change password</button></div>
      </form>
    </section>
  );
}

function TwoFactorCard({ staff, onChanged }) {
  const [mode, setMode] = useState(null); // null | 'setup' | 'disable' | 'recovery'
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [newCodes, setNewCodes] = useState(null);

  const disable = async (e) => {
    e.preventDefault();
    setText(''); setBusy(true);
    try {
      await internalApi('/auth/2fa/disable', { method: 'POST', body: { password, code } });
      setMode(null); setPassword(''); setCode('');
      onChanged();
    } catch (error) { setText(error.message); } finally { setBusy(false); }
  };

  const renewCodes = async (e) => {
    e.preventDefault();
    setText(''); setBusy(true);
    try {
      const data = await internalApi('/auth/2fa/recovery-codes', { method: 'POST', body: { password, code } });
      setNewCodes(data.recovery_codes);
    } catch (error) { setText(error.message); } finally { setBusy(false); }
  };

  if (mode === 'setup') {
    return (
      <section className="card stack">
        <h2>Set up two-factor sign-in</h2>
        <TwoFactorSetup onDone={() => { setMode(null); onChanged(); }} />
      </section>
    );
  }

  return (
    <section className="card stack">
      <h2>Two-factor sign-in</h2>
      {staff.two_factor ? (
        <>
          <p className="muted">Two-factor sign-in is on for your account.</p>
          {typeof staff.recovery_codes_left === 'number' ? (
            <p className={staff.recovery_codes_left <= 2 ? 'note note--warn' : 'muted small'}>{`${staff.recovery_codes_left} recovery codes left`}</p>
          ) : null}
          {newCodes ? (
            <div className="stack">
              <p><strong>New recovery codes.</strong> The old ones stop working. Save these now - shown once.</p>
              <pre style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: 12 }}>{newCodes.join('\n')}</pre>
              <button type="button" className="btn btn--outline" onClick={() => navigator.clipboard?.writeText(newCodes.join('\n'))}>Copy</button>
            </div>
          ) : mode === 'disable' || mode === 'recovery' ? (
            <form onSubmit={mode === 'disable' ? disable : renewCodes} className="stack">
              <div className="field"><label>Password</label><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
              <div className="field"><label>Current 6-digit code</label><input type="text" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} /></div>
              <p className="note-line" role="alert">{text}</p>
              <div className="row wrap" style={{ gap: 8 }}>
                <button className="btn btn--primary" type="submit" disabled={busy}>{mode === 'disable' ? 'Turn off two-factor' : 'Get new recovery codes'}</button>
                <button type="button" className="btn btn--outline" onClick={() => { setMode(null); setText(''); setPassword(''); setCode(''); }}>Cancel</button>
              </div>
            </form>
          ) : (
            <div className="row wrap" style={{ gap: 8 }}>
              {!staff.two_factor_required ? <button type="button" className="btn btn--outline" onClick={() => setMode('disable')}>Turn off</button> : null}
              <button type="button" className="btn btn--outline" onClick={() => setMode('recovery')}>Get new recovery codes</button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted">Two-factor sign-in is off.</p>
          <button type="button" className="btn btn--primary" onClick={() => setMode('setup')}>Set up two-factor</button>
        </>
      )}
    </section>
  );
}

function SessionsCard() {
  const [state, setState] = useState({ status: 'loading' });
  const [actionError, setActionError] = useState('');

  const load = async () => {
    setState({ status: 'loading' });
    try {
      const data = await internalApi('/auth/sessions');
      setState({ status: 'ready', sessions: data.sessions || [] });
    } catch (error) { setState({ status: 'error', error }); }
  };
  useEffect(() => { load(); }, []);

  const revokeOthers = async () => {
    setActionError('');
    try {
      const out = await internalApi('/auth/sessions/revoke-others', { method: 'POST' });
      alert(`${out.ended} session${out.ended === 1 ? '' : 's'} ended.`);
      load();
    } catch (error) { setActionError(error.message); }
  };

  const endSession = async (id) => {
    setActionError('');
    try {
      await internalApi(`/auth/sessions/${id}`, { method: 'DELETE' });
      load();
    } catch (error) { setActionError(error.message); }
  };

  return (
    <section className="card stack">
      <div className="between">
        <h2>My sessions</h2>
        <button type="button" className="btn btn--outline" onClick={revokeOthers}>Sign out all other sessions</button>
      </div>
      {actionError ? <p className="note-line" role="alert">{actionError}</p> : null}
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? <p className="note-line" role="alert">{state.error.message}</p> : null}
      {state.status === 'ready' ? (
        <div className="stack">
          {state.sessions.map((s) => (
            <div key={s.id} className="row between" style={{ borderBottom: '1px solid #eef2f6', paddingBottom: 8 }}>
              <div>
                <strong>{s.current ? 'This browser' : browserLabel(s.user_agent)}</strong>
                <small className="block muted">{`${s.ip || ''} · last seen ${s.last_seen_at ? new Date(s.last_seen_at).toLocaleString() : '-'}`}</small>
              </div>
              {!s.current ? (
                <button
                  type="button"
                  className="btn btn--outline btn--small"
                  onClick={() => endSession(s.id)}
                >End</button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function HistoryCard({ reloadKey }) {
  const [state, setState] = useState({ status: 'loading' });
  useEffect(() => {
    setState({ status: 'loading' });
    internalApi('/auth/login-history', { params: { limit: 50 } })
      .then((data) => setState({ status: 'ready', events: data.events || [] }))
      .catch((error) => setState({ status: 'error', error }));
  }, [reloadKey]);

  return (
    <section className="card stack">
      <h2>My sign-in history</h2>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? <p className="note-line" role="alert">{state.error.message}</p> : null}
      {state.status === 'ready' ? (
        state.events.length ? (
          <div className="stack">
            {state.events.map((e, i) => (
              <div key={i} style={{ borderBottom: '1px solid #eef2f6', paddingBottom: 6 }}>
                <strong>{eventLabel(e)}</strong>
                <small className="block muted">{`${e.at ? new Date(e.at).toLocaleString() : ''}${e.ip ? ` · ${e.ip}` : ''}${e.reason ? ` · ${e.reason}` : ''}`}</small>
              </div>
            ))}
          </div>
        ) : <p className="muted">No sign-in history yet.</p>
      ) : null}
    </section>
  );
}

export default function InternalAccount() {
  const [staff, setStaff] = useState(internalSession.staff);
  const [historyKey, setHistoryKey] = useState(0);

  const refresh = async () => {
    try {
      const data = await internalApi('/auth/me');
      internalSession.staff = { ...internalSession.staff, ...data };
      setStaff(internalSession.staff);
    } catch { /* ignore */ }
  };

  if (!staff) return <p className="muted">Loading…</p>;

  return (
    <div className="internal-page">
      <h1 className="internal-page-title">My account</h1>
      <p className="internal-page-sub">{`${staff.name} · ${staff.email} · ${staff.role_label}`}</p>
      <div className="stack">
        <ChangePasswordCard onChanged={() => setHistoryKey((k) => k + 1)} />
        <TwoFactorCard staff={staff} onChanged={refresh} />
        <SessionsCard />
        <HistoryCard reloadKey={historyKey} />
      </div>
    </div>
  );
}
