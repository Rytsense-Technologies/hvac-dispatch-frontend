// Settings extras: transfer numbers, lead-consent wording, retention dry run, weekly report send,
// dispatch rules (with source), and the company service area. Admin Settings page only.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { toast } from '../components/index.js';

const boxStyle = { padding: '10px 12px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' };
const inputStyle = { width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', boxSizing: 'border-box' };
const saveBtn = { background: '#0284c7', color: '#ffffff', borderColor: '#0284c7' };
const WORLD = [-90, -180, 90, 180];

const SOURCE_LABEL = {
  company: 'Your company',
  server: 'The server',
  default: 'The built-in default',
};

const WEEKLY_RESULT = {
  sent: { text: 'Last week’s summary was sent to your admins.', tone: 'ok' },
  already: { text: 'Last week’s summary was already sent this week.', tone: 'ok' },
  no_admins: { text: 'No admin email is set up to receive the summary.', tone: 'warn' },
  failed: { text: 'The summary could not be sent.', tone: 'warn' },
};

function splitList(value) {
  return String(value || '').split(',').map((s) => s.trim()).filter(Boolean);
}

function isWorldArea(area) {
  const b = area?.bounds;
  return area?.code === 'all' && Array.isArray(b) && b.length === 4 && WORLD.every((n, i) => Number(b[i]) === n);
}

function ruleToDraft(name, rule) {
  const areas = (rule?.areas || []).filter((a) => !isWorldArea(a)).map((a) => ({
    code: a.code || '',
    south: a.bounds?.[0] ?? '',
    west: a.bounds?.[1] ?? '',
    north: a.bounds?.[2] ?? '',
    east: a.bounds?.[3] ?? '',
  }));
  return {
    name,
    duration_minutes: rule?.duration_minutes ?? 60,
    skills: Array.isArray(rule?.skills) ? rule.skills.join(', ') : '',
    credentials: Array.isArray(rule?.credentials) ? rule.credentials.join(', ') : '',
    windows: Array.isArray(rule?.arrival_windows) && rule.arrival_windows.length
      ? rule.arrival_windows.map((w) => ({ start: w.start || '08:00', end: w.end || '17:00' }))
      : [{ start: '08:00', end: '17:00' }],
    areas,
  };
}

function draftsFromPayload(payload) {
  const source = payload?.source;
  const services = payload?.services && typeof payload.services === 'object' ? payload.services : {};
  const rows = Object.entries(services).map(([name, rule]) => {
    const shown = source === 'default' && name === 'default' ? '*' : name;
    return ruleToDraft(shown, rule);
  });
  if (!rows.some((r) => r.name === '*') && rows.length) {
    rows.push({ ...rows[0], name: '*', skills: rows[0].skills });
  }
  if (!rows.length) rows.push(ruleToDraft('*', { duration_minutes: 60, arrival_windows: [{ start: '08:00', end: '17:00' }] }));
  return rows;
}

function clock(value) {
  const text = String(value || '').trim();
  return text.length >= 5 ? text.slice(0, 5) : text;
}

function draftToRule(row) {
  const duration = Number.parseInt(row.duration_minutes, 10);
  const rule = {
    duration_minutes: duration,
    skills: splitList(row.skills),
    credentials: splitList(row.credentials),
    arrival_windows: (row.windows || []).map((w) => ({ start: clock(w.start), end: clock(w.end) })),
  };
  const areas = (row.areas || []).filter((a) => String(a.code || '').trim()).map((a) => ({
    code: String(a.code).trim(),
    bounds: [Number(a.south), Number(a.west), Number(a.north), Number(a.east)],
  }));
  if (areas.length) rule.areas = areas;
  return rule;
}

function officeAddress(profile) {
  if (profile?.address) return profile.address;
  const d = profile?.documents || {};
  return [d.address_street, d.address_city, d.address_state, d.address_zip, d.address_country].filter(Boolean).join(', ');
}

function LoadState({ load, onRetry }) {
  if (load.status === 'loading') return <p className="muted" style={{ margin: 0 }}>Loading…</p>;
  if (load.status === 'error') {
    return (
      <div>
        <p style={{ color: '#b91c1c', margin: '0 0 8px 0' }}>{load.error?.message}</p>
        {onRetry ? <button type="button" className="settings-btn" onClick={onRetry}>Retry</button> : null}
      </div>
    );
  }
  return null;
}

function CardHead({ title, sub }) {
  return (
    <div className="settings-card-head">
      <div>
        <h2 className="settings-card-title">{title}</h2>
        {sub ? <p className="settings-card-sub">{sub}</p> : null}
      </div>
    </div>
  );
}

export default function SettingsExtras({ profile, onSetupReload }) {
  const [transfer, setTransfer] = useState({ status: 'loading' });
  const [transferNumbers, setTransferNumbers] = useState([]);
  const [newTransfer, setNewTransfer] = useState('');
  const [transferSaving, setTransferSaving] = useState(false);

  const [consent, setConsent] = useState({ status: 'loading' });
  const [consentText, setConsentText] = useState('');
  const [consentSaving, setConsentSaving] = useState(false);

  const [retention, setRetention] = useState({ status: 'loading' });

  const [weeklyBusy, setWeeklyBusy] = useState(false);
  const [weeklyResult, setWeeklyResult] = useState(null);

  const [rules, setRules] = useState({ status: 'loading' });
  const [ruleDrafts, setRuleDrafts] = useState([]);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [rulesError, setRulesError] = useState('');

  const [area, setArea] = useState({ status: 'loading' });
  const [areaAddress, setAreaAddress] = useState('');
  const [areaMiles, setAreaMiles] = useState('30');
  const [areaSaving, setAreaSaving] = useState(false);
  const [areaError, setAreaError] = useState('');

  const loadTransfer = async () => {
    setTransfer({ status: 'loading' });
    try {
      const res = await api('/v1/settings/transfer');
      setTransfer({ status: 'ready', data: res });
      setTransferNumbers(Array.isArray(res?.numbers) ? res.numbers : []);
    } catch (error) {
      setTransfer({ status: 'error', error });
    }
  };

  const loadConsent = async () => {
    setConsent({ status: 'loading' });
    try {
      const res = await api('/v1/settings/lead-consent');
      setConsent({ status: 'ready', data: res });
      setConsentText(res?.text || '');
    } catch (error) {
      setConsent({ status: 'error', error });
    }
  };

  const loadRetention = async () => {
    setRetention({ status: 'loading' });
    try {
      const res = await api('/v1/settings/retention');
      setRetention({ status: 'ready', data: res });
    } catch (error) {
      setRetention({ status: 'error', error });
    }
  };

  const loadRules = async () => {
    setRules({ status: 'loading' });
    setRulesError('');
    try {
      const res = await api('/v1/settings/dispatch-rules');
      setRules({ status: 'ready', data: res });
      setRuleDrafts(draftsFromPayload(res));
    } catch (error) {
      setRules({ status: 'error', error });
    }
  };

  const loadArea = async () => {
    setArea({ status: 'loading' });
    setAreaError('');
    try {
      const res = await api('/v1/settings/dispatch-rules/service-area');
      const sa = res?.service_area || {};
      setArea({ status: 'ready', data: sa });
      if (sa.set && sa.radius_miles != null) setAreaMiles(String(sa.radius_miles));
      else setAreaMiles((prev) => prev || '30');
    } catch (error) {
      setArea({ status: 'error', error });
    }
  };

  useEffect(() => {
    loadTransfer();
    loadConsent();
    loadRetention();
    loadRules();
    loadArea();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const next = officeAddress(profile);
    if (next) setAreaAddress((prev) => prev || next);
  }, [profile]);

  const addTransferNumber = () => {
    const v = newTransfer.trim();
    if (!v) return;
    if (transferNumbers.length >= 5) { toast('At most 5 phone numbers ring at once.', 'bad'); return; }
    setTransferNumbers((prev) => (prev.includes(v) ? prev : [...prev, v]));
    setNewTransfer('');
  };

  const saveTransfer = async () => {
    setTransferSaving(true);
    try {
      const res = await api('/v1/settings/transfer', { method: 'PUT', body: { numbers: transferNumbers } });
      setTransfer({ status: 'ready', data: res });
      setTransferNumbers(Array.isArray(res?.numbers) ? res.numbers : transferNumbers);
      toast('Transfer numbers saved.');
    } catch (error) {
      toast(error.message, 'bad');
    } finally {
      setTransferSaving(false);
    }
  };

  const saveConsent = async () => {
    setConsentSaving(true);
    try {
      const res = await api('/v1/settings/lead-consent', { method: 'PUT', body: { text: consentText } });
      setConsent({ status: 'ready', data: res });
      setConsentText(res?.text || '');
      toast(consentText.trim() ? 'Consent wording saved.' : 'Consent wording cleared.');
    } catch (error) {
      toast(error.message, 'bad');
    } finally {
      setConsentSaving(false);
    }
  };

  const sendWeekly = async () => {
    setWeeklyBusy(true);
    setWeeklyResult(null);
    try {
      const res = await api('/v1/settings/weekly-report/send', { method: 'POST' });
      const result = res?.result;
      const mapped = WEEKLY_RESULT[result] || { text: result ? `Result: ${result}` : 'The server did not say what happened.', tone: result === 'sent' || result === 'already' ? 'ok' : 'warn' };
      setWeeklyResult(mapped);
      toast(mapped.text, mapped.tone === 'ok' ? undefined : 'bad');
    } catch (error) {
      setWeeklyResult({ text: error.message, tone: 'warn' });
      toast(error.message, 'bad');
    } finally {
      setWeeklyBusy(false);
    }
  };

  const updateDraft = (index, patch) => {
    setRuleDrafts((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const saveRules = async () => {
    setRulesSaving(true);
    setRulesError('');
    const services = {};
    for (const row of ruleDrafts) {
      const name = String(row.name || '').trim();
      if (!name) { setRulesError('Each job type needs a name, or * for anything else.'); setRulesSaving(false); return; }
      if (services[name]) { setRulesError(`'${name}' appears twice.`); setRulesSaving(false); return; }
      services[name] = draftToRule(row);
    }
    if (!services['*'] && Object.keys(services).length) {
      const first = ruleDrafts[0];
      services['*'] = draftToRule({ ...first, name: '*' });
    }
    try {
      const res = await api('/v1/settings/dispatch-rules', { method: 'PUT', body: { services } });
      setRules({ status: 'ready', data: res });
      setRuleDrafts(draftsFromPayload(res));
      toast('Dispatch rules saved.');
    } catch (error) {
      setRulesError(error.message);
      toast(error.message, 'bad');
    } finally {
      setRulesSaving(false);
    }
  };

  const resetRules = async () => {
    if (!window.confirm('Go back to the default dispatch rules? Your saved job types will be forgotten. The service area is kept.')) return;
    setRulesSaving(true);
    setRulesError('');
    try {
      const res = await api('/v1/settings/dispatch-rules', { method: 'DELETE' });
      setRules({ status: 'ready', data: res });
      setRuleDrafts(draftsFromPayload(res));
      toast('Dispatch rules went back to the default.');
    } catch (error) {
      setRulesError(error.message);
      toast(error.message, 'bad');
    } finally {
      setRulesSaving(false);
    }
  };

  const saveArea = async () => {
    setAreaSaving(true);
    setAreaError('');
    try {
      const res = await api('/v1/settings/dispatch-rules/service-area', {
        method: 'PUT',
        body: { address: areaAddress.trim(), radius_miles: Number(areaMiles) },
      });
      const sa = res?.service_area || {};
      setArea({ status: 'ready', data: sa });
      if (sa.radius_miles != null) setAreaMiles(String(sa.radius_miles));
      toast('Service area saved.');
      onSetupReload?.();
    } catch (error) {
      setAreaError(error.message);
      toast(error.message, 'bad');
    } finally {
      setAreaSaving(false);
    }
  };

  const removeArea = async () => {
    setAreaSaving(true);
    setAreaError('');
    try {
      const res = await api('/v1/settings/dispatch-rules/service-area', { method: 'PUT', body: { radius_miles: null } });
      setArea({ status: 'ready', data: res?.service_area || { set: false, radius_miles: null, center: null } });
      toast('Service area limit removed.');
      onSetupReload?.();
    } catch (error) {
      setAreaError(error.message);
      toast(error.message, 'bad');
    } finally {
      setAreaSaving(false);
    }
  };

  const transferData = transfer.data || {};
  const consentData = consent.data || {};
  const retentionData = retention.data || {};
  const rulesData = rules.data || {};
  const areaData = area.data || {};
  const due = retentionData.due || {};
  const logDue = due.logs && typeof due.logs === 'object' ? due.logs : {};
  const dueRows = [
    ['Requests', due.requests],
    ['Jobs', due.jobs],
    ['Appointments', due.appointments],
    ['Customers', due.customers],
    ['Leads', due.leads],
  ];

  return (
    <>
      <div className="settings-card" id="job-types">
        <CardHead title="Job types & service area" sub="How long each kind of job takes, which skill it needs, and where you work." />
        <div style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <LoadState load={rules} onRetry={loadRules} />
          {rules.status === 'ready' ? (
            <>
              <p style={{ margin: 0 }}>
                Rules come from <strong>{SOURCE_LABEL[rulesData.source] || rulesData.source}</strong>
                {' '}(<code>{rulesData.source || 'unknown'}</code>).
                {rulesData.source === 'default' ? ' Saving replaces the built-in default for this company. Keep * so unmatched jobs still have a rule.' : null}
                {rulesData.source === 'server' ? ' Saving replaces the server’s rules for this company; they are not merged.' : null}
              </p>
              {rulesError ? <p role="alert" style={{ color: '#b91c1c', margin: 0 }}>{rulesError}</p> : null}
              {ruleDrafts.map((row, index) => (
                <div key={`${row.name}-${index}`} style={{ ...boxStyle, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <label className="label" style={{ margin: 0 }}>{row.name === '*' ? 'Anything else (*)' : 'Job type'}</label>
                    {ruleDrafts.length > 1 ? (
                      <button type="button" className="settings-btn" onClick={() => setRuleDrafts((prev) => prev.filter((_, i) => i !== index))}>Remove</button>
                    ) : null}
                  </div>
                  {row.name === '*' ? (
                    <p className="muted small" style={{ margin: 0 }}>Used when no named job type matches.</p>
                  ) : (
                    <input type="text" value={row.name} onChange={(e) => updateDraft(index, { name: e.target.value })} style={inputStyle} maxLength={80} placeholder="AC repair" />
                  )}
                  <div>
                    <label className="label">Visit length (minutes)</label>
                    <input type="number" min={15} max={600} value={row.duration_minutes} onChange={(e) => updateDraft(index, { duration_minutes: e.target.value })} style={inputStyle} />
                  </div>
                  <div>
                    <label className="label">Skills (comma separated)</label>
                    <input type="text" value={row.skills} onChange={(e) => updateDraft(index, { skills: e.target.value })} style={inputStyle} placeholder="hvac" />
                  </div>
                  <div>
                    <label className="label">Credentials (comma separated)</label>
                    <input type="text" value={row.credentials} onChange={(e) => updateDraft(index, { credentials: e.target.value })} style={inputStyle} />
                  </div>
                  <div>
                    <label className="label">Arrival windows</label>
                    {(row.windows || []).map((w, wi) => (
                      <div key={wi} className="row wrap" style={{ gap: 8, marginTop: 6, alignItems: 'center' }}>
                        <input type="time" value={w.start} onChange={(e) => updateDraft(index, { windows: row.windows.map((x, j) => (j === wi ? { ...x, start: e.target.value } : x)) })} style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                        <span>to</span>
                        <input type="time" value={w.end} onChange={(e) => updateDraft(index, { windows: row.windows.map((x, j) => (j === wi ? { ...x, end: e.target.value } : x)) })} style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                        {row.windows.length > 1 ? (
                          <button type="button" className="settings-btn" onClick={() => updateDraft(index, { windows: row.windows.filter((_, j) => j !== wi) })}>Remove</button>
                        ) : null}
                      </div>
                    ))}
                    {row.windows.length < 8 ? (
                      <button type="button" className="settings-btn" style={{ marginTop: 8 }} onClick={() => updateDraft(index, { windows: [...row.windows, { start: '08:00', end: '12:00' }] })}>Add window</button>
                    ) : null}
                  </div>
                  <div>
                    <label className="label">Named service areas (optional)</label>
                    <p className="muted small" style={{ margin: '0 0 6px 0' }}>Leave empty to cover everywhere, or the distance you set below. A named area needs that code on the technician.</p>
                    {(row.areas || []).map((a, ai) => (
                      <div key={ai} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr auto', gap: 6, marginBottom: 6 }}>
                        <input type="text" placeholder="Code" value={a.code} onChange={(e) => updateDraft(index, { areas: row.areas.map((x, j) => (j === ai ? { ...x, code: e.target.value } : x)) })} style={inputStyle} />
                        <input type="number" placeholder="South" value={a.south} onChange={(e) => updateDraft(index, { areas: row.areas.map((x, j) => (j === ai ? { ...x, south: e.target.value } : x)) })} style={inputStyle} />
                        <input type="number" placeholder="West" value={a.west} onChange={(e) => updateDraft(index, { areas: row.areas.map((x, j) => (j === ai ? { ...x, west: e.target.value } : x)) })} style={inputStyle} />
                        <input type="number" placeholder="North" value={a.north} onChange={(e) => updateDraft(index, { areas: row.areas.map((x, j) => (j === ai ? { ...x, north: e.target.value } : x)) })} style={inputStyle} />
                        <input type="number" placeholder="East" value={a.east} onChange={(e) => updateDraft(index, { areas: row.areas.map((x, j) => (j === ai ? { ...x, east: e.target.value } : x)) })} style={inputStyle} />
                        <button type="button" className="settings-btn" onClick={() => updateDraft(index, { areas: row.areas.filter((_, j) => j !== ai) })}>Remove</button>
                      </div>
                    ))}
                    {(row.areas || []).length < 20 ? (
                      <button type="button" className="settings-btn" onClick={() => updateDraft(index, { areas: [...(row.areas || []), { code: '', south: '', west: '', north: '', east: '' }] })}>Add area</button>
                    ) : null}
                  </div>
                </div>
              ))}
              <div className="row wrap" style={{ gap: 8 }}>
                {ruleDrafts.length < 30 ? (
                  <button type="button" className="settings-btn" onClick={() => setRuleDrafts((prev) => [...prev, ruleToDraft('', { duration_minutes: 60, arrival_windows: [{ start: '08:00', end: '17:00' }] })])}>Add job type</button>
                ) : null}
                <button type="button" className="settings-btn" style={saveBtn} disabled={rulesSaving} onClick={saveRules}>{rulesSaving ? 'Saving…' : 'Save rules'}</button>
                <button type="button" className="settings-btn" disabled={rulesSaving} onClick={resetRules}>Go back to defaults</button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="settings-card" id="where-you-work">
        <CardHead title="Where you work" sub="How far from the office the assistant offers visits." />
        <div style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <LoadState load={area} onRetry={loadArea} />
          {area.status === 'ready' ? (
            <>
              {areaData.set ? (
                <p style={{ margin: 0 }}>
                  Visits are booked within <strong>{areaData.radius_miles}</strong> miles of the address you gave. A caller further away is told we do not cover their address, and you get a task to call them.
                  {areaData.center ? ` Centre: ${areaData.center.latitude}, ${areaData.center.longitude}.` : ''}
                </p>
              ) : (
                <p style={{ margin: 0 }}>No limit: the assistant offers visits to any address. Set how far you travel so callers from outside your area are told at once.</p>
              )}
              {areaError ? <p role="alert" style={{ color: '#b91c1c', margin: 0 }}>{areaError}</p> : null}
              <div>
                <label className="label">Address the distance is measured from</label>
                <input type="text" value={areaAddress} onChange={(e) => setAreaAddress(e.target.value)} style={inputStyle} maxLength={255} placeholder="1 Main St, Columbia, SC 29201" />
              </div>
              <div>
                <label className="label">Distance (miles)</label>
                <input type="number" min={1} max={300} value={areaMiles} onChange={(e) => setAreaMiles(e.target.value)} style={inputStyle} />
              </div>
              <div className="row wrap" style={{ gap: 8 }}>
                <button type="button" className="settings-btn" style={saveBtn} disabled={areaSaving} onClick={saveArea}>{areaSaving ? 'Saving…' : 'Save'}</button>
                <button type="button" className="settings-btn" disabled={areaSaving || !areaData.set} onClick={removeArea}>Remove limit</button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="settings-card">
        <CardHead title="Calls, consent, and records" sub="Who a live call rings, the wording your lead forms show, how long data is kept, and the weekly summary." />

        <div className="settings-row" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
          <h3 className="settings-row-title">Transfer to a person</h3>
          <LoadState load={transfer} onRetry={loadTransfer} />
          {transfer.status === 'ready' ? (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {transferData.text ? <p className="settings-row-sub" style={{ margin: 0 }}>{transferData.text}</p> : null}
              {transferData.hours ? (
                <p className="muted small" style={{ margin: 0 }}>
                  Hours: {(transferData.hours.days || []).join(', ') || '—'} · {transferData.hours.open}–{transferData.hours.close}
                  {transferData.hours.timezone ? ` · ${transferData.hours.timezone}` : ''}
                  {transferData.ring_seconds != null ? ` · rings for ${transferData.ring_seconds} seconds` : ''}
                </p>
              ) : null}
              {transferData.editable ? (
                <>
                  {transferNumbers.length ? transferNumbers.map((n) => (
                    <div key={n} style={{ ...boxStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>{n}</span>
                      <button type="button" className="settings-btn" onClick={() => setTransferNumbers((prev) => prev.filter((x) => x !== n))}>Remove</button>
                    </div>
                  )) : <p className="muted small" style={{ margin: 0 }}>No transfer numbers yet.</p>}
                  <div className="row" style={{ gap: 8 }}>
                    <input type="tel" placeholder="+1 803 555 0142" value={newTransfer} onChange={(e) => setNewTransfer(e.target.value)} style={inputStyle} />
                    <button type="button" className="settings-btn" onClick={addTransferNumber}>Add</button>
                  </div>
                  <div>
                    <button type="button" className="settings-btn" style={saveBtn} disabled={transferSaving} onClick={saveTransfer}>{transferSaving ? 'Saving…' : 'Save numbers'}</button>
                  </div>
                </>
              ) : (
                transferNumbers.length ? <p style={{ margin: 0 }}>{transferNumbers.join(' · ')}</p> : null
              )}
            </div>
          ) : null}
        </div>

        <div className="settings-row" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
          <h3 className="settings-row-title">Lead consent wording</h3>
          <LoadState load={consent} onRetry={loadConsent} />
          {consent.status === 'ready' ? (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p className="settings-row-sub" style={{ margin: 0 }}>
                Wording in use comes from <strong>{consentData.source || 'none'}</strong>
                {consentData.in_use && consentData.source !== 'company' ? `: ${consentData.in_use}` : ''}.
              </p>
              {consentData.note ? <p className="muted small" style={{ margin: 0 }}>{consentData.note}</p> : null}
              <label className="label">Wording your lead forms show beside the phone box</label>
              <textarea className="input" rows={4} value={consentText} onChange={(e) => setConsentText(e.target.value)} style={inputStyle} maxLength={consentData.max_chars || 1000} />
              <p className="muted small" style={{ margin: 0 }}>
                {consentText.trim().length} / {consentData.max_chars || 1000} characters
                {consentData.min_chars ? ` · at least ${consentData.min_chars} to save` : ''}
                . Leave empty to clear.
              </p>
              <div>
                <button type="button" className="settings-btn" style={saveBtn} disabled={consentSaving} onClick={saveConsent}>{consentSaving ? 'Saving…' : 'Save wording'}</button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="settings-row" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
          <h3 className="settings-row-title">Data retention</h3>
          <LoadState load={retention} onRetry={loadRetention} />
          {retention.status === 'ready' ? (
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p className="settings-row-sub" style={{ margin: 0 }}>
                {retentionData.enabled ? 'Daily clean-up is on.' : 'Daily clean-up is off. These counts are a dry run and change nothing.'}
              </p>
              {retentionData.keep_days ? (
                <p style={{ margin: 0 }}>
                  Keep requests {retentionData.keep_days.requests} days, leads {retentionData.keep_days.leads} days, logs {retentionData.keep_days.logs} days, money records {retentionData.keep_days.money} days.
                  {retentionData.batch != null ? ` At most ${retentionData.batch} of each kind per run.` : ''}
                </p>
              ) : null}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {dueRows.map(([label, n]) => (
                  <div key={label} style={{ ...boxStyle, display: 'flex', justifyContent: 'space-between' }}>
                    <span>{label} due now</span>
                    <strong>{n ?? 0}</strong>
                  </div>
                ))}
                {Object.entries(logDue).map(([table, n]) => (
                  <div key={table} style={{ ...boxStyle, display: 'flex', justifyContent: 'space-between' }}>
                    <span>{table.replace(/_/g, ' ')} due now</span>
                    <strong>{n ?? 0}</strong>
                  </div>
                ))}
              </div>
              {Array.isArray(retentionData.never_deleted) && retentionData.never_deleted.length ? (
                <p className="muted small" style={{ margin: 0 }}>Never deleted: {retentionData.never_deleted.join('; ')}.</p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="settings-row" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
          <h3 className="settings-row-title">Weekly report</h3>
          <p className="settings-row-sub" style={{ margin: 0 }}>Send last week’s summary to this company’s admins now. It still goes at most once per week.</p>
          {weeklyResult ? (
            <p role="status" style={{ margin: 0, color: weeklyResult.tone === 'ok' ? '#16a34a' : '#b45309' }}>{weeklyResult.text}</p>
          ) : null}
          <button type="button" className="settings-btn" style={saveBtn} disabled={weeklyBusy} onClick={sendWeekly}>
            {weeklyBusy ? 'Sending…' : 'Send last week’s summary now'}
          </button>
        </div>
      </div>
    </>
  );
}
