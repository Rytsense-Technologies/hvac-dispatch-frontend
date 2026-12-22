// The staff console's shell: sign in (email + password), register the first admin, forgot password,
// the menu (by role) and moving between sections. The server answers sign-in with an HttpOnly cookie
// this script cannot read, plus a CSRF token kept in memory. See FRONTEND_LOGIN.md for the full flow.
// The sections themselves (what they are, which role may open them) live in ./routes.js.
import { Component, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { api, setCsrf, onSessionExpired, onSuspended } from '../lib/api.js';
import { setZone } from '../lib/format.js';
import { session, can, SECTION_ROLES } from '../lib/session.js';
import { Badge, Icon, SectionTabs, Toasts } from '../components/index.js';
import {
  MOBILE_MORE,
  MOBILE_PRIMARY,
  NAV_ITEMS,
  SECTION_TABS,
  findSection,
  sectionIdFromPath,
} from './routes.js';
import { usePathname, navigate } from './router.js';
import InternalShell from './InternalShell.jsx';
import { internalApi, onInternalSessionExpired, setInternalCsrf } from '../lib/internalApi.js';
import { internalSession } from './internalSession.js';
import { InternalLoginScreen, InternalTwoFactorCodeForm, InternalTwoFactorRequiredScreen, InternalSetPasswordScreen } from './InternalAuth.jsx';
import { isCompanyAccountNotFoundError } from '../lib/authFallback.js';

const allowedIn = (section) => !SECTION_ROLES[section.id] || can(...SECTION_ROLES[section.id]);

function currentSection() {
  return findSection(sectionIdFromPath(location.pathname));
}

function crumbFor(section) {
  const root = section.group === 'manage' ? 'Manage' : 'Workspace';
  // Reference crumb: "Workspace / Work / Tasks" (or Appointments).
  if (section.sectionGroup === 'work') return { root, strong: `Work / ${section.label}` };
  if (section.sectionGroup === 'calls') {
    if (section.id === 'numbers') return { root, strong: 'Calls / Phone numbers' };
    if (section.id === 'callers') return { root, strong: 'Calls / Registered callers' };
    return { root, strong: 'Calls' };
  }
  if (section.id === 'automation') return { root, strong: 'Settings / Admin automation' };
  if (section.id === 'usage') return { root, strong: 'Settings / Usage & Billing' };
  if (section.id === 'payments') return { root, strong: 'Settings / Payments' };
  if (section.id === 'approvals') return { root, strong: 'Work / Approvals' };
  if (section.id === 'users') return { root, strong: 'Team & dispatch / Accounts' };
  return { root, strong: section.label };
}

function navIsActive(item, sectionId) {
  return (item.match || [item.id]).includes(sectionId);
}

/** True if any section id this nav entry covers is allowed for the signed-in role. */
function itemAllowed(item) {
  return (item.match || [item.id]).some((id) => {
    const s = findSection(id);
    return s && allowedIn(s);
  });
}

// A section whose code could not be loaded (or that crashed) shows the same message the original console did.
class SectionBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  retry = () => this.setState({ error: null });
  render() {
    if (this.state.error) {
      return (
        <div className="note note--bad" role="alert">
          <p>{`${this.props.label ? `${this.props.label}: ` : ''}This section could not be loaded.`}</p>
          <p className="muted small">{this.state.error.message}</p>
          <button type="button" className="btn btn--outline btn--small" onClick={this.retry}>Retry</button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ---------- sign in ----------

// On plain http at an address that is not this computer the server does not mark the sign-in cookie Secure (a browser would drop it), so signing in works, but nothing is encrypted:
// say so on the sign-in page. (https and localhost are secure contexts: no notice.)
const INSECURE_ADDRESS = typeof window !== 'undefined' && window.isSecureContext === false;

function LoginForm({ message, setupOpen, signupOpen, onSignedIn, onRegister, onSignup, onForgot, onInternalSignedIn, onInternalTwoFactorRequired }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [text, setText] = useState(message || '');
  const [techLink, setTechLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = useRef(null);

  useEffect(() => { setText(message || ''); field.current?.focus(); }, [message]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setText('');
    setTechLink(false);
    const typedPassword = password;
    try {
      const data = await api('/v1/auth/login', { method: 'POST', body: { email: email.trim(), password: typedPassword } });
      if (data.identity?.role === 'technician') {
        setPassword('');
        session.role = 'technician';
        session.user = data.user || { name: data.identity?.name || 'Technician' };
        const techSession = await api('/v1/tech/session').catch(() => null);
        session.photosRequired = !!techSession?.photos_required;
        onSignedIn(data);
        navigate('/tech');
        return;
      }
      if (data.identity?.role !== 'admin') {
        // Any other role is not for this console.
        try { await api('/v1/auth/session', { method: 'DELETE' }); } catch { /* best effort */ }
        setPassword('');
        setText('That sign-in is for a technician.');
        setTechLink(true);
        return;
      }
      setPassword('');
      onSignedIn(data);
    } catch (error) {
      // A super admin (and other internal staff) signs in on this same form - no separate page to
      // find - by retrying the same typed credentials against the internal staff login, but only
      // when this company login failed because there is no company account with this email at all
      // (see lib/authFallback.js for why that's the only safe trigger, and why it is inert today).
      if (isCompanyAccountNotFoundError(error)) {
        try {
          const staffData = await internalApi('/auth/login', { method: 'POST', body: { email: email.trim(), password: typedPassword } });
          setPassword('');
          if (staffData.two_factor_required) {
            onInternalTwoFactorRequired(staffData.challenge);
          } else {
            setInternalCsrf(staffData.csrf_token);
            onInternalSignedIn();
          }
          return;
        } catch {
          // Fall through to the company error below - showing two different messages for the
          // same form would itself hint at which system recognized the email.
        }
      }
      setPassword(''); // never leave a password in the field after a failure
      setText(error.message);
    } finally { setBusy(false); }
  };

  return (
    <form id="loginForm" className="login__box" onSubmit={submit}>
      <h1>Welcome back</h1>
      <p className="muted">Sign in to your workspace.</p>
      <div className="field">
        <label htmlFor="loginEmail">Email address</label>
        <input id="loginEmail" ref={field} type="email" autoComplete="username" required maxLength={255} placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field">
        <div className="login__field-head">
          <label htmlFor="loginPassword">Password</label>
          <a href="#" className="login__forgot" onClick={(e) => { e.preventDefault(); onForgot(); }}>Forgot password?</a>
        </div>
        <div className="login__password-wrap">
          <input
            id="loginPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            maxLength={256}
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="button" className="login__show-btn" onClick={() => setShowPassword((v) => !v)}>
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>
      {INSECURE_ADDRESS ? <p id="insecureNote" className="note" role="note">This page is not encrypted (plain http). That is fine for testing, but anyone on the network can read what you type: use an <strong>https</strong> address for real use.</p> : null}
      <p id="loginMessage" className="note-line" role="alert">{text}{techLink ? <> <a href="/tech">Open the technician page</a>.</> : null}</p>
      <button className="btn btn--primary" type="submit" disabled={busy}>Sign in</button>
      {setupOpen ? <p className="muted small"><a href="#" onClick={(e) => { e.preventDefault(); onRegister(); }}>Register the first admin</a></p> : null}
      {signupOpen ? <p className="muted small">New company? <a href="#" onClick={(e) => { e.preventDefault(); onSignup(); }}>Create your company</a></p> : null}
      <p className="muted small">Test the phone assistant: <a href="/test">Test</a> (or <a href="call.html">call.html</a>)</p>
      <p className="login__superadmin muted small">
        Rytsense internal team? <a href="/internal/login">Super admin access →</a>
        <br />Uses the separate internal site's access controls.
      </p>
    </form>
  );
}

// 12-128 characters is the one rule a form can check without the server; the rest (not all digits, five
// distinct characters, not a common password, not containing the email) is enforced server-side and its
// message is shown as-is.
function RegisterForm({ codeRequired, onRegistered, onBack }) {
  const [f, setF] = useState({ name: '', email: '', password: '', confirm: '', setup_code: '' });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const bind = (key) => ({ value: f[key], onChange: (e) => setF({ ...f, [key]: e.target.value }) });

  const submit = async (event) => {
    event.preventDefault();
    setText('');
    if (f.password.length < 8 || f.password.length > 128) { setText('The password must be 8 to 128 characters.'); return; }
    if (f.password !== f.confirm) { setText('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const body = { name: f.name.trim(), email: f.email.trim(), password: f.password };
      if (codeRequired) body.setup_code = f.setup_code.trim();
      const data = await api('/v1/auth/register', { method: 'POST', body });
      onRegistered(data);
    } catch (error) {
      setText(error.message);
    } finally { setBusy(false); }
  };

  return (
    <form className="login__box" autoComplete="off" onSubmit={submit}>
      <h1>Register the first admin</h1>
      <p className="muted">This sets up the console. It only works once - as soon as an admin exists, this page closes for good.</p>
      <div className="field"><label htmlFor="regName">Name</label><input id="regName" type="text" required maxLength={160} {...bind('name')} /></div>
      <div className="field"><label htmlFor="regEmail">Email</label><input id="regEmail" type="email" autoComplete="username" required maxLength={255} {...bind('email')} /></div>
      <div className="field"><label htmlFor="regPassword">Password</label><input id="regPassword" type="password" autoComplete="new-password" required maxLength={128} {...bind('password')} /><small className="muted">8 to 128 characters, not all digits, and not a common password.</small></div>
      <div className="field"><label htmlFor="regConfirm">Password again</label><input id="regConfirm" type="password" autoComplete="new-password" required maxLength={128} {...bind('confirm')} /></div>
      {codeRequired ? <div className="field"><label htmlFor="regCode">Setup code</label><input id="regCode" type="text" required maxLength={200} {...bind('setup_code')} /></div> : null}
      <p className="note-line" role="alert">{text}</p>
      <button className="btn btn--primary" type="submit" disabled={busy}>Register and sign in</button>
      <p className="muted small"><a href="#" onClick={(e) => { e.preventDefault(); onBack(); }}>Back to sign in</a></p>
    </form>
  );
}

// A company signs itself up: its name, and the first admin. Nothing is created until the emailed link is opened (the server says so, and so does this screen).
function SignupForm({ onBack }) {
  const [f, setF] = useState({ company: '', name: '', email: '', password: '', confirm: '' });
  const [text, setText] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const bind = (key) => ({ value: f[key], onChange: (e) => setF({ ...f, [key]: e.target.value }) });

  const submit = async (event) => {
    event.preventDefault();
    setText('');
    if (f.password.length < 8 || f.password.length > 128) { setText('The password must be 8 to 128 characters.'); return; }
    if (f.password !== f.confirm) { setText('The passwords do not match.'); return; }
    setBusy(true);
    try {
      const data = await api('/v1/auth/signup', { method: 'POST', body: { company_name: f.company.trim(), name: f.name.trim(), email: f.email.trim(), password: f.password } });
      setF({ company: '', name: '', email: '', password: '', confirm: '' });
      setDone(data.message || 'Check your email. We sent a link to confirm your company.');
    } catch (error) {
      setF({ ...f, password: '', confirm: '' }); // never leave a password in the field after a failure
      setText(error.message);
    } finally { setBusy(false); }
  };

  if (done) {
    return (
      <div className="login__box">
        <h1>Check your email</h1>
        <p role="status">{done}</p>
        <p className="muted small"><a href="#" onClick={(e) => { e.preventDefault(); onBack(); }}>Back to sign in</a></p>
      </div>
    );
  }
  return (
    <form className="login__box" autoComplete="off" onSubmit={submit}>
      <h1>Create your company</h1>
      <p className="muted">Your company gets its own private space: its people and its data are never shown to any other company. We email you a link to confirm; nothing is created until you open it.</p>
      <div className="field"><label htmlFor="suCompany">Company name</label><input id="suCompany" type="text" autoComplete="organization" required maxLength={120} {...bind('company')} /></div>
      <div className="field"><label htmlFor="suName">Your name</label><input id="suName" type="text" autoComplete="name" required maxLength={160} {...bind('name')} /></div>
      <div className="field"><label htmlFor="suEmail">Your email (this is your username)</label><input id="suEmail" type="email" autoComplete="username" required maxLength={255} {...bind('email')} /></div>
      <div className="field"><label htmlFor="suPassword">Password</label><input id="suPassword" type="password" autoComplete="new-password" required maxLength={128} {...bind('password')} /><small className="muted">8 to 128 characters, not all digits, and not a common password.</small></div>
      <div className="field"><label htmlFor="suConfirm">Password again</label><input id="suConfirm" type="password" autoComplete="new-password" required maxLength={128} {...bind('confirm')} /></div>
      <p className="note-line" role="alert">{text}</p>
      <button className="btn btn--primary" type="submit" disabled={busy}>Create my company</button>
      <p className="muted small"><a href="#" onClick={(e) => { e.preventDefault(); onBack(); }}>Back to sign in</a></p>
    </form>
  );
}

function ForgotForm({ onBack }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setText('');
    try {
      await api('/v1/auth/forgot-password', { method: 'POST', body: { email: email.trim() } });
      setSent(true); // always the same message - the server never says whether the address exists
    } catch (error) {
      setText(error.message);
    } finally { setBusy(false); }
  };

  return (
    <form className="login__box" autoComplete="off" onSubmit={submit}>
      <h1>Forgot your password?</h1>
      {sent ? (
        <p>If that email has an account, a reset link is on its way. It works once, for 24 hours.</p>
      ) : (
        <>
          <p className="muted">Enter the email you sign in with.</p>
          <div className="field"><label htmlFor="forgotEmail">Email</label><input id="forgotEmail" type="email" autoComplete="username" required maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <p className="note-line" role="alert">{text}</p>
          <button className="btn btn--primary" type="submit" disabled={busy}>Send the link</button>
        </>
      )}
      <p className="muted small"><a href="#" onClick={(e) => { e.preventDefault(); onBack(); }}>Back to sign in</a></p>
    </form>
  );
}

// A 403 said the company itself is suspended - at sign-in or mid-session. A full-page notice, not a
// form error: nothing about the company (or anyone's data) is shown behind it.
function SuspendedScreen({ message, onSignOut }) {
  return (
    <main className="login">
      <div className="login__panel" style={{ gridColumn: '1 / -1' }}>
        <div className="login__box">
          <h1>Account suspended</h1>
          <p>{message || 'This account is suspended. Please contact Rytsense support.'}</p>
          <button className="btn btn--primary" type="button" onClick={onSignOut}>Sign out</button>
        </div>
      </div>
    </main>
  );
}

// Decides which of the three forms to show, and whether "Register the first admin" is offered at all.
function AuthScreen({ message, onSignedIn, onInternalSignedIn }) {
  const [view, setView] = useState('login');
  const [setup, setSetup] = useState(null);
  const [signupOpen, setSignupOpen] = useState(false);
  // Set only when this same form's password check already matched an internal staff account
  // that needs its 2FA code next (see LoginForm's submit) - entirely separate from the company
  // setup/signup/forgot views above; no company session exists yet at this point.
  const [internalChallenge, setInternalChallenge] = useState(null);

  useEffect(() => {
    let live = true;
    api('/v1/auth/setup-status').then((data) => { if (live) setSetup(data); }).catch(() => { if (live) setSetup({ open: false, code_required: false }); });
    return () => { live = false; };
  }, []);

  // Offer "Create your company" only while the server says sign-up is open (switched on, email works, today's limit not used up).
  useEffect(() => {
    let live = true;
    api('/v1/auth/signup-status').then((data) => { if (live) setSignupOpen(!!data.open); }).catch(() => { if (live) setSignupOpen(false); });
    return () => { live = false; };
  }, []);

  return (
    <main id="login" className="login">
      <div className="login__aside">
        <div className="login__brand"><span className="login__brand-glyph" aria-hidden="true">◈</span><span className="login__brand-name">rytsense</span></div>
        <div className="login__eyebrow">HOME SERVICES, CONNECTED</div>
        <h1 className="login__headline">Your team.<br />In sync.</h1>
        <p className="login__tagline">One place for every call, customer and service visit.</p>
        <div className="login__mock" aria-hidden="true">
          <div className="login__mock-head">
            <strong>A well-planned day</strong>
            <span className="login__mock-tag">Sample schedule</span>
          </div>
          <div className="login__mock-row">
            <span className="login__mock-bar login__mock-bar--green" />
            <span>
              <strong>AC maintenance</strong>
              <small>Mike · Scheduled</small>
            </span>
          </div>
          <div className="login__mock-row">
            <span className="login__mock-bar login__mock-bar--amber" />
            <span>
              <strong>Customer callback</strong>
              <small>Office team · Ready for review</small>
            </span>
          </div>
        </div>
        <p className="login__foot-tagline">Built for the people behind every service.</p>
      </div>
      <div className="login__panel">
        {view === 'login' && (
          <LoginForm
            message={message}
            setupOpen={!!setup?.open}
            signupOpen={signupOpen}
            onSignedIn={onSignedIn}
            onRegister={() => setView('register')}
            onSignup={() => setView('signup')}
            onForgot={() => setView('forgot')}
            onInternalSignedIn={onInternalSignedIn}
            onInternalTwoFactorRequired={(challenge) => { setInternalChallenge(challenge); setView('internal-2fa'); }}
          />
        )}
        {view === 'signup' && <SignupForm onBack={() => setView('login')} />}
        {view === 'register' && <RegisterForm codeRequired={!!setup?.code_required} onRegistered={onSignedIn} onBack={() => setView('login')} />}
        {view === 'forgot' && <ForgotForm onBack={() => setView('login')} />}
        {view === 'internal-2fa' && (
          <InternalTwoFactorCodeForm
            challenge={internalChallenge}
            onSignedIn={onInternalSignedIn}
            onStartOver={() => { setInternalChallenge(null); setView('login'); }}
          />
        )}
      </div>
    </main>
  );
}

// ---------- the signed-in shell ----------

function getInitials(name) {
  if (!name) return 'JM';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function Shell({ timezone, onSignOut }) {
  const path = usePathname();
  const [agents, setAgents] = useState(null); // {active, total} once /v1/agents answers; stays null (hidden counts) on any failure
  // null until GET /v1/care/due answers. 404 means care is off: hide the nav item and do not mount the page.
  // 403 is a role refusal, not "off". Probe due (any staff), not settings (a viewer gets 403).
  const [careOn, setCareOn] = useState(null);
  // Registered callers stay hidden until GET /v1/callers says phone_callers_mode === "registered".
  // A missing field, open mode, or a failed probe hides the tab and does not show an error.
  const [callersRegistered, setCallersRegistered] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const menuRef = useRef(null);
  const moreRef = useRef(null);
  const page = useRef(null);
  useEffect(() => { setMoreOpen(false); }, [path]);

  // Quiet status pill — real counts from /v1/agents, once per sign-in. Never invent numbers.
  // A technician session cannot read this (or any other staff-only endpoint) - skip it so /tech never logs a 401 for it.
  useEffect(() => {
    if (session.role === 'technician') return undefined;
    let live = true;
    api('/v1/agents')
      .then((data) => {
        if (live) setAgents({ active: data.active, total: data.total });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (session.role === 'technician') return undefined;
    let live = true;
    api('/v1/care/due')
      .then(() => { if (live) setCareOn(true); })
      .catch((error) => {
        if (!live) return;
        setCareOn(error.status !== 404);
      });
    return () => {
      live = false;
    };
  }, [path]);

  useEffect(() => {
    if (careOn === false && findSection(sectionIdFromPath(path.split('?')[0])).id === 'care') {
      navigate('/overview', { replace: true });
    }
  }, [careOn, path]);

  useEffect(() => {
    if (session.role === 'technician') return undefined;
    let live = true;
    api('/v1/callers')
      .then((data) => {
        if (live) setCallersRegistered(data?.phone_callers_mode === 'registered');
      })
      .catch(() => { if (live) setCallersRegistered(false); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!menuOpen && !moreOpen) return;
    const onDocClick = (e) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
      if (moreOpen && moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [menuOpen, moreOpen]);

  const section = currentSection();
  const allowed = allowedIn(section);
  const View = section.view;
  const crumb = crumbFor(section);
  const sectionTabs = section.sectionGroup ? SECTION_TABS[section.sectionGroup] : null;

  useEffect(() => { page.current?.focus({ preventScroll: true }); }, [path]);

  const displayName = session.user?.name || session.actor || 'Technician';
  const initials = getInitials(displayName);

  // Dedicated technician view without admin sidebar, matching reference layout.
  // A staff session (admin, dispatcher, ...) has no technician identity - every /v1/tech/* call
  // would just 401. Send staff to the Schedule instead of ever mounting the technician app for them.
  if (section.id === 'tech') {
    if (session.role && session.role !== 'technician') {
      return (
        <div id="tech-shell" className="tech-shell" style={{ minHeight: '100vh', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div className="card" style={{ maxWidth: 420, textAlign: 'center' }}>
            <h1 style={{ fontSize: '1.15rem', margin: '0 0 8px 0' }}>Technician app is for technicians</h1>
            <p className="muted" style={{ margin: '0 0 16px 0' }}>Open the Schedule to see their jobs.</p>
            <a href="/work/schedule" className="btn btn--primary">Open Schedule</a>
          </div>
        </div>
      );
    }
    return (
      <div id="tech-shell" className="tech-shell" style={{ minHeight: '100vh', background: '#f8fafc' }}>
        <header className="tech-topbar">
          <div className="tech-brand">
            <span className="tech-brand-badge" aria-hidden="true">T</span>
            <span className="tech-brand-label">My jobs</span>
          </div>
          <div className="tech-topbar-right">
            <span className="tech-topbar-user">{displayName}</span>
            <button
              type="button"
              className="tech-topbar-signout"
              onClick={onSignOut}
            >
              Sign out
            </button>
          </div>
        </header>
        <main id="page" className="page" tabIndex={-1} ref={page} style={{ padding: 0 }}>
          <SectionBoundary key={`${section.id}${path}`} label={section.label}>
            <Suspense fallback={null}><View /></Suspense>
          </SectionBoundary>
        </main>
      </div>
    );
  }

  const careVisible = (item) => item.id !== 'care' || careOn === true;
  const visibleNav = NAV_ITEMS.filter(itemAllowed).filter(careVisible);
  const workspaceNav = visibleNav.filter((item) => item.group !== 'manage');
  const manageNav = visibleNav.filter((item) => item.group === 'manage');
  const mobilePrimary = MOBILE_PRIMARY.filter(itemAllowed);
  const mobileMore = MOBILE_MORE.filter(itemAllowed).filter(careVisible);
  const moreActive = mobileMore.some((item) => item.id === section.id || (item.id === 'settings' && (section.id === 'automation' || section.id === 'usage' || section.id === 'payments')));
  const visibleSectionTabs = sectionTabs
    ? sectionTabs.filter((tab) => {
      if (tab.id === 'callers' && !callersRegistered) return false;
      return allowedIn(findSection(tab.id));
    })
    : null;

  const navLink = (item) => {
    const on = navIsActive(item, section.id);
    return (
      <a key={item.id} href={item.href} className={`menu-item ${on ? 'menu-item--on' : ''}`} aria-current={on ? 'page' : undefined}>
        <span className="menu-item__icon" aria-hidden="true"><Icon name={item.icon} /></span>
        <span>{item.label}</span>
      </a>
    );
  };

  return (
    <div id="shell" className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand__glyph" aria-hidden="true">◈</span><span className="brand__name">rytsense</span></div>
        <nav id="menu" className="menu" aria-label="Sections">
          <div className="menu-group-label">WORKSPACE</div>
          {workspaceNav.map(navLink)}
          {manageNav.length ? <div className="menu-group-label">MANAGE</div> : null}
          {manageNav.map(navLink)}
        </nav>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="topbar__crumb"><span>{crumb.root}</span><span aria-hidden="true">/</span><strong>{crumb.strong}</strong></div>
          <div className="topbar__right">
            <a href="/agents" className="topbar__status-pill" title="AI agents">
              <span className="topbar__status-dot" aria-hidden="true" />
              <span>
                {agents
                  ? `${agents.active} of ${agents.total} AI agents active`
                  : 'AI team active'}
              </span>
            </a>
            <a href="/team" className="topbar__icon-btn" title="Team & dispatch" aria-label="Team & dispatch">
              <Icon name="team" />
            </a>
            <div className="identity-wrap" ref={menuRef}>
              <button
                type="button"
                className={`identity ${menuOpen ? 'identity--open' : ''}`}
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="true"
                data-testid="identity"
              >
                <span className="identity__avatar" aria-hidden="true">{initials}</span>
                <span className="identity__name">
                  {displayName}
                  <svg className="identity__chevron" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2.5 4.5l3.5 3.5 3.5-3.5" />
                  </svg>
                </span>
              </button>
              {menuOpen && (
                <div className="identity__menu" role="menu">
                  <div className="identity__menu-header">
                    <strong>{displayName}</strong>
                    <Badge text={session.role || 'admin'} tone="info" />
                    <small className="block muted">{`${session.actor || ''} · ${timezone || ''}`}</small>
                  </div>
                  <a href="/settings" className="identity__menu-item" role="menuitem" onClick={() => setMenuOpen(false)}>
                    <Icon name="settings" />
                    <span>Settings</span>
                  </a>
                  <button type="button" className="identity__menu-item identity__menu-item--danger" role="menuitem" onClick={() => { setMenuOpen(false); onSignOut(); }}>
                    <Icon name="signOut" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="page" className="page" tabIndex={-1} ref={page}>
          {/* Work owns section tabs inside the page (after PageHeader) for reference order. */}
          {visibleSectionTabs?.length && section.sectionGroup !== 'work' ? (
            <SectionTabs
              options={visibleSectionTabs.map((tab) => [tab.id, tab.label, tab.href])}
              value={section.id}
            />
          ) : null}
          {section.id === 'care' && careOn !== true ? (
            careOn === false ? null : <p className="loading" role="status">Loading…</p>
          ) : allowed ? (
            <SectionBoundary key={`${section.id}${path}`} label={section.label}>
              <Suspense fallback={null}><View /></Suspense>
            </SectionBoundary>
          ) : (
            <div className="panel"><h1>Not available for your role</h1><p className="muted">Ask an administrator if you need this section.</p></div>
          )}
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Primary">
        {mobilePrimary.map((item) => {
          const on = navIsActive(item, section.id);
          return (
            <a key={item.id} href={item.href} className={`mobile-nav__item ${on ? 'mobile-nav__item--on' : ''}`} aria-current={on ? 'page' : undefined}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </a>
          );
        })}
        {mobileMore.length ? (
          <div className="mobile-nav__more" ref={moreRef}>
            <button
              type="button"
              className={`mobile-nav__item ${moreActive || moreOpen ? 'mobile-nav__item--on' : ''}`}
              aria-expanded={moreOpen}
              aria-haspopup="true"
              onClick={() => setMoreOpen((o) => !o)}
            >
              <Icon name="more" />
              <span>More</span>
            </button>
            {moreOpen ? (
              <div className="mobile-more" role="menu">
                {mobileMore.map((item) => (
                  <a key={item.id} href={item.href} className="mobile-more__item" role="menuitem" onClick={() => setMoreOpen(false)}>{item.label}</a>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </nav>
    </div>
  );
}

export default function App() {
  // 'checking' until the first session lookup answers; then 'in' or 'out'.
  const [state, setState] = useState({ phase: 'checking', message: '', timezone: '' });
  const path = usePathname();
  const pathOnly = path.split('?')[0];
  // /super-admin/... is an older address kept only as a redirect to /internal/...; no bare aliases
  // (/companies, /dispatch, /ai, ...) any more - those words can collide with real company pages.
  const isSuperAdminPath = pathOnly === '/super-admin' || pathOnly.startsWith('/super-admin/');
  const isInternalPath = isSuperAdminPath || pathOnly === '/internal' || pathOnly.startsWith('/internal/');
  const isSetPasswordPath = pathOnly === '/internal/set-password' || pathOnly === '/super-admin/set-password';

  useEffect(() => {
    if (isSuperAdminPath) navigate(`/internal${pathOnly.slice('/super-admin'.length)}${location.search}`, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdminPath, pathOnly]);

  // The internal (super admin) console's own session - entirely separate from the company console's.
  // phase: checking | out | needs2fa | in | unavailable (server has INTERNAL_ENABLED off)
  const [internalPhase, setInternalPhase] = useState('checking');

  const bootstrapInternal = useCallback(async () => {
    setInternalPhase('checking');
    try {
      const data = await internalApi('/auth/me');
      // Merge, don't overwrite: /auth/me doesn't carry fields only the login reply sends (e.g.
      // recovery_codes_left), and replacing the whole object would silently drop them on refresh.
      internalSession.staff = { ...internalSession.staff, ...data };
      setInternalCsrf(data.csrf_token);
      setInternalPhase(data.must_set_up_two_factor ? 'needs2fa' : 'in');
    } catch (error) {
      internalSession.staff = null;
      setInternalCsrf(null);
      setInternalPhase(error.status === 404 ? 'unavailable' : 'out');
    }
  }, []);

  // Called once the common login form's own call to /internal/v1/auth/login (password, then its
  // 2FA code if one was required) has fully succeeded. Re-checks /auth/me - exactly like a direct
  // visit to /internal/login already does - so a forced first-time 2FA setup is still honored,
  // then moves the address to /internal so isInternalPath takes over the render from here.
  const onInternalSignedIn = useCallback(async () => {
    await bootstrapInternal();
    navigate('/internal');
  }, [bootstrapInternal]);

  useEffect(() => {
    if (!isInternalPath || isSetPasswordPath) return;
    bootstrapInternal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInternalPath, isSetPasswordPath]);

  useEffect(() => {
    let expiredShown = false;
    onInternalSessionExpired(() => {
      if (!internalSession.staff || expiredShown) return;
      expiredShown = true;
      internalSession.staff = null;
      setInternalPhase('out');
      setTimeout(() => { expiredShown = false; }, 1000);
    });
  }, []);

  const leave = useCallback((message) => {
    session.role = session.actor = session.tenant = session.user = null;
    setCsrf(null);
    setState({ phase: 'out', message: message || '', timezone: '' });
  }, []);

  const enter = useCallback((data) => {
    session.role = data.identity.role;
    session.actor = data.identity.actor_id;
    session.tenant = data.identity.tenant_id;
    session.user = data.user || null;
    setCsrf(data.csrf_token);
    setZone(data.timezone);
    setState({ phase: 'in', message: '', timezone: data.timezone });
  }, []);

  useEffect(() => {
    // Super admin pages (including /internal/set-password) have no company session at all and use
    // their own sign-in check (internalApi('/auth/me')) - calling the company one here too would
    // just log a 401 on every super admin page for no reason.
    if (isInternalPath) return;
    // A 403 saying the company itself is suspended - at sign-in or mid-session - replaces the whole
    // page with a full-page notice, never a form error or the data behind it.
    onSuspended((message) => {
      session.role = session.actor = session.tenant = session.user = null;
      setCsrf(null);
      setState({ phase: 'suspended', message, timezone: '' });
    });
    // A 401 anywhere else means the session ended (timed out, disabled, or the password was reset
    // elsewhere) - including a technician's own /v1/tech/* calls, which should send them back to sign in.
    let expiredShown = false;
    onSessionExpired(() => {
      if (!session.role || expiredShown) return;
      expiredShown = true;
      leave('Your session ended. Sign in again.');
      setTimeout(() => { expiredShown = false; }, 1000);
    });
    // A refresh keeps the server-side session: ask once whether there is one. (/v1/auth/me only ever
    // answers for an admin session - a technician's session cannot use this console at all.)
    api('/v1/auth/me')
      .then(enter)
      .catch(async () => {
        // If visiting /tech, allow technician portal without bouncing to admin login.
        // This 401 is expected here (a technician session cannot use /v1/auth/me) - handled quietly, no fake name.
        if (location.pathname === '/tech' || location.pathname.startsWith('/tech/')) {
          // The real technician session (and its own CSRF token) lives here, not in /v1/auth/me.
          // Without this, every POST/DELETE the technician makes would 401 for a missing CSRF header.
          let techSession;
          try {
            techSession = await api('/v1/tech/session');
            session.role = 'technician';
            session.photosRequired = !!techSession?.photos_required;
            setCsrf(techSession?.csrf_token || null);
          } catch {
            // No valid technician session either: show the technician sign-in, not a default name.
            leave('');
            return;
          }
          if (!session.user) {
            try {
              const profile = await api('/v1/tech/profile');
              session.user = { name: profile?.name || 'Technician', email: profile?.email, phone: profile?.phone };
            } catch {
              session.user = { name: 'Technician' };
            }
          }
          // Visit windows must show on the company's clock, as for staff: GET /v1/tech/session reports it.
          // An older server that leaves it out still gets the phone's own zone rather than UTC.
          const timezone = techSession?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
          setZone(timezone);
          setState({ phase: 'in', message: '', timezone });
          return;
        }
        leave('');
      });
  }, [enter, leave, isInternalPath]);

  const signOut = async () => {
    try { await api('/v1/auth/session', { method: 'DELETE' }); } catch { /* signing out locally is enough */ }
    session.photosRequired = false;
    leave('You are signed out.');
  };

  // The Internal (super admin) console: its own session, its own login (with 2FA), entirely separate
  // from the company console above.
  if (isSetPasswordPath) {
    return (
      <>
        <InternalSetPasswordScreen />
        <Toasts />
      </>
    );
  }
  if (isInternalPath) {
    if (internalPhase === 'unavailable') {
      return (
        <>
          <main className="login"><div className="login__panel" style={{ gridColumn: '1 / -1' }}><div className="login__box"><h1>The internal console is not available</h1></div></div></main>
          <Toasts />
        </>
      );
    }
    if (internalPhase === 'checking') {
      return <><div className="login" /><Toasts /></>;
    }
    if (internalPhase === 'out') {
      return (
        <>
          <InternalLoginScreen onSignedIn={() => bootstrapInternal()} />
          <Toasts />
        </>
      );
    }
    if (internalPhase === 'needs2fa') {
      return (
        <>
          <InternalTwoFactorRequiredScreen onDone={() => bootstrapInternal()} />
          <Toasts />
        </>
      );
    }
    const section = findSection(sectionIdFromPath(pathOnly));
    return (
      <>
        <InternalShell
          section={section}
          SectionBoundary={SectionBoundary}
          path={path}
          onSignedOut={() => { internalSession.staff = null; setInternalPhase('out'); }}
        />
        <Toasts />
      </>
    );
  }

  return (
    <>
      {state.phase === 'out' && <AuthScreen message={state.message} onSignedIn={enter} onInternalSignedIn={onInternalSignedIn} />}
      {state.phase === 'suspended' && <SuspendedScreen message={state.message} onSignOut={signOut} />}
      {state.phase === 'in' && <Shell timezone={state.timezone} onSignOut={signOut} />}
      <Toasts />
    </>
  );
}
