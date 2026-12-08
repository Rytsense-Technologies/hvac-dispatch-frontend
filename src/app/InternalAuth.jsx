// Sign-in, the 2FA challenge, the forced/voluntary 2FA setup flow, and the set-password page for the
// Rytsense internal (super admin) console. Entirely separate from the company console's own login.
import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { internalApi, setInternalCsrf } from '../lib/internalApi.js';

function cooldownText(seconds) {
  return seconds === 1 ? 'Try again in 1 minute.' : `Try again in ${seconds} minute(s).`;
}

// ---------- sign in (password, then 2FA if the account needs it) ----------

export function InternalLoginScreen({ onSignedIn, message }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState('password'); // 'password' | '2fa' | 'forgot'
  const [challenge, setChallenge] = useState(null);
  const [twoFaMessage, setTwoFaMessage] = useState('');
  const [text, setText] = useState(message || '');
  const [busy, setBusy] = useState(false);
  const field = useRef(null);

  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotText, setForgotText] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotNextAllowedAt, setForgotNextAllowedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => { field.current?.focus(); }, [step]);

  // Keeps the "send again" cooldown countdown live without needing any other state change.
  useEffect(() => {
    if (step !== 'forgot' || !forgotNextAllowedAt) return undefined;
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, [step, forgotNextAllowedAt]);

  const submitForgot = async (e) => {
    e.preventDefault();
    setForgotBusy(true);
    try {
      const data = await internalApi('/auth/forgot-password', { method: 'POST', body: { email: forgotEmail.trim() } });
      setForgotText(data.message || 'If that email has an account, a reset link is on its way.');
      setForgotNextAllowedAt(Date.now() + 5 * 60 * 1000);
    } catch (error) {
      if (error.status === 404) {
        setForgotText('The internal console is not available');
      } else if (error.status === 429) {
        setForgotText(error.message);
        setForgotNextAllowedAt(Date.now() + (error.retryAfter ? error.retryAfter * 1000 : 60 * 1000));
      } else {
        setForgotText(error.message);
      }
    } finally {
      setForgotBusy(false);
      setNow(Date.now());
    }
  };

  const forgotCooldownLeft = Math.max(0, Math.ceil((forgotNextAllowedAt - now) / 60000));

  const submitPassword = async (e) => {
    e.preventDefault();
    setBusy(true);
    setText('');
    try {
      const data = await internalApi('/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      setPassword('');
      if (data.two_factor_required) {
        setChallenge(data.challenge);
        setTwoFaMessage(data.message || '');
        setStep('2fa');
      } else {
        setInternalCsrf(data.csrf_token);
        onSignedIn(data.staff);
      }
    } catch (error) {
      setPassword('');
      setText(error.retryAfter ? cooldownText(Math.ceil(error.retryAfter / 60)) : error.message);
    } finally { setBusy(false); }
  };

  return (
    <main className="login">
      <div className="login__panel" style={{ gridColumn: '1 / -1' }}>
        {step === 'password' ? (
          <form className="login__box" onSubmit={submitPassword}>
            <h1>Internal console</h1>
            <p className="muted">Rytsense staff sign-in.</p>
            <div className="field">
              <label htmlFor="intEmail">Email</label>
              <input id="intEmail" ref={field} type="email" autoComplete="username" required maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="intPassword">Password</label>
              <input id="intPassword" type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <p className="note-line" role="alert">{text}</p>
            <button className="btn btn--primary" type="submit" disabled={busy}>Sign in</button>
            <p className="muted small">
              <a href="#" onClick={(e) => { e.preventDefault(); setForgotText(''); setStep('forgot'); }}>Forgot password?</a>
            </p>
            <p className="muted small"><a href="/overview">Back to the company console</a></p>
          </form>
        ) : step === 'forgot' ? (
          <form className="login__box" onSubmit={submitForgot}>
            <h1>Reset your password</h1>
            <p className="muted">Enter your email and we'll send a reset link if an account matches.</p>
            <div className="field">
              <label htmlFor="forgotEmail">Email</label>
              <input id="forgotEmail" ref={field} type="email" autoComplete="username" required maxLength={255} value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} />
            </div>
            {forgotText ? <p role="status" style={{ margin: 0 }}>{forgotText}</p> : null}
            <button className="btn btn--primary" type="submit" disabled={forgotBusy || forgotCooldownLeft > 0}>
              {forgotCooldownLeft > 0 ? `Sent — try again in ${forgotCooldownLeft} minute${forgotCooldownLeft === 1 ? '' : 's'}` : (forgotBusy ? 'Sending…' : 'Send reset link')}
            </button>
            <p className="muted small">The link works once, for 1 hour.</p>
            <p className="muted small">Two-factor sign-in stays on: keep your authenticator app or a recovery code ready.</p>
            {forgotCooldownLeft > 0 ? <p className="muted small">If nothing arrives, ask a super admin.</p> : null}
            <p className="muted small"><a href="#" onClick={(e) => { e.preventDefault(); setStep('password'); setText(''); }}>Back to sign in</a></p>
          </form>
        ) : (
          <InternalTwoFactorCodeForm
            challenge={challenge}
            message={twoFaMessage}
            onSignedIn={onSignedIn}
            onStartOver={(msg) => { setStep('password'); setChallenge(null); setText(msg || ''); }}
          />
        )}
      </div>
    </main>
  );
}

// The 2FA code-entry step on its own, as a form fragment with no outer page chrome - reused both
// by the step==='2fa' branch above (a direct /internal/login visit) and by the common login form
// in App.jsx (which already did the password step itself, via the internal login endpoint, and
// just needs this one step next - that form has its own <main>/page wrapper, so this can't embed
// InternalLoginScreen's, which renders one of its own).
export function InternalTwoFactorCodeForm({ challenge, message, onSignedIn, onStartOver }) {
  const [code, setCode] = useState('');
  const [text, setText] = useState(message || '');
  const [busy, setBusy] = useState(false);
  const field = useRef(null);

  useEffect(() => { field.current?.focus(); }, []);

  const submitCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    setText('');
    try {
      const data = await internalApi('/auth/login/2fa', { method: 'POST', body: { challenge, code: code.trim() } });
      setInternalCsrf(data.csrf_token);
      onSignedIn(data.staff);
    } catch (error) {
      if (error.status === 401 && /expired/i.test(error.message)) {
        setCode('');
        onStartOver(error.message);
      } else {
        setCode('');
        setText(error.retryAfter ? cooldownText(Math.ceil(error.retryAfter / 60)) : error.message);
      }
    } finally { setBusy(false); }
  };

  return (
    <form className="login__box" onSubmit={submitCode}>
      <h1>Check your authenticator app</h1>
      <p className="muted">{text || 'Enter the 6-digit code, or a recovery code.'}</p>
      <div className="field">
        <label htmlFor="intCode">Code</label>
        <input id="intCode" ref={field} type="text" autoComplete="one-time-code" required maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      <button className="btn btn--primary" type="submit" disabled={busy}>Verify</button>
      <p className="muted small"><a href="#" onClick={(e) => { e.preventDefault(); onStartOver(''); }}>Start again</a></p>
    </form>
  );
}

// ---------- 2FA setup (forced on first sign-in, or voluntary from My account) ----------

export function TwoFactorSetup({ onDone, forced = false }) {
  const [phase, setPhase] = useState('start'); // start | enroll | codes
  const [setup, setSetup] = useState(null); // {secret, otpauth_uri, issuer, account}
  const [qr, setQr] = useState(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const begin = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await internalApi('/auth/2fa/setup', { method: 'POST' });
      setSetup(data);
      setQr(await QRCode.toDataURL(data.otpauth_uri, { width: 220 }));
      setPhase('enroll');
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  const confirmCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await internalApi('/auth/2fa/enable', { method: 'POST', body: { code: code.trim() } });
      setCodes(data.recovery_codes);
      setPhase('codes');
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  const codesText = (codes || []).join('\n');

  return (
    <div className="stack">
      {phase === 'start' ? (
        <>
          {forced ? <p>Two-factor sign-in is required for your team. Set it up to continue.</p> : null}
          {error ? <p className="note-line" role="alert">{error}</p> : null}
          <button type="button" className="btn btn--primary" disabled={busy} onClick={begin}>Set up two-factor</button>
        </>
      ) : null}

      {phase === 'enroll' && setup ? (
        <form onSubmit={confirmCode} className="stack">
          <p>Scan this with your authenticator app, or enter the key by hand.</p>
          {qr ? <img src={qr} alt="Two-factor QR code" width={220} height={220} /> : null}
          <div className="field">
            <label>Setup key</label>
            <input type="text" readOnly value={setup.secret} onFocus={(e) => e.target.select()} />
          </div>
          <div className="field">
            <label htmlFor="tfaCode">6-digit code from the app</label>
            <input id="tfaCode" type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          {error ? <p className="note-line" role="alert">{error}</p> : null}
          <button className="btn btn--primary" type="submit" disabled={busy}>Turn on two-factor</button>
        </form>
      ) : null}

      {phase === 'codes' && codes ? (
        <div className="stack">
          <p><strong>Save these recovery codes.</strong> Each works once, if you lose access to your authenticator app. They are shown only this one time.</p>
          <pre style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: 12, fontSize: '0.9rem' }}>{codesText}</pre>
          <div className="row wrap" style={{ gap: 8 }}>
            <button type="button" className="btn btn--outline" onClick={() => navigator.clipboard?.writeText(codesText)}>Copy</button>
            <button
              type="button"
              className="btn btn--outline"
              onClick={() => {
                const blob = new Blob([codesText], { type: 'text/plain' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url; a.download = 'rytsense-internal-recovery-codes.txt'; a.click();
                URL.revokeObjectURL(url);
              }}
            >Download</button>
          </div>
          <label className="check">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            I saved these recovery codes
          </label>
          <button type="button" className="btn btn--primary" disabled={!saved} onClick={() => onDone?.()}>Continue</button>
        </div>
      ) : null}
    </div>
  );
}

export function InternalTwoFactorRequiredScreen({ onDone }) {
  return (
    <main className="login">
      <div className="login__panel" style={{ gridColumn: '1 / -1' }}>
        <div className="login__box">
          <h1>Set up two-factor sign-in</h1>
          <TwoFactorSetup forced onDone={onDone} />
        </div>
      </div>
    </main>
  );
}

// ---------- set-password page: /internal/set-password?token=... ----------

export function InternalSetPasswordScreen() {
  const token = new URLSearchParams(location.search).get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [text, setText] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setText('');
    if (password.length < 8 || password.length > 128) { setText('Use at least 8 characters.'); return; }
    if (password !== confirm) { setText('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const data = await internalApi('/auth/set-password', { method: 'POST', body: { token, password } });
      setDone(data.message || 'Your password is set. You can sign in now.');
    } catch (error) {
      setText(error.message);
    } finally { setBusy(false); }
  };

  return (
    <main className="login">
      <div className="login__panel" style={{ gridColumn: '1 / -1' }}>
        <div className="login__box">
          <h1>Set your password</h1>
          {done ? (
            <>
              <p role="status">{done}</p>
              <a className="btn btn--primary" href="/internal">Sign in</a>
            </>
          ) : (
            <form onSubmit={submit}>
              <div className="field">
                <label htmlFor="newPw">New password</label>
                <input id="newPw" type="password" autoComplete="new-password" required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="newPw2">Password again</label>
                <input id="newPw2" type="password" autoComplete="new-password" required maxLength={128} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </div>
              <p className="note-line" role="alert">{text}</p>
              <button className="btn btn--primary" type="submit" disabled={busy}>Set password</button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
