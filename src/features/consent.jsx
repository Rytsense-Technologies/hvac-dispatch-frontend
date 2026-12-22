// Consent records: look up a phone number, see what that person has agreed to, dry-run a contact,
// and (for dispatcher, approver, admin) record or withdraw consent. This page never calls
// POST /v1/policy/gate — that records a real contact. The dry-run is POST /v1/policy/check.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { can } from '../lib/session.js';
import {
  Badge, Card, DataTable, Empty, ErrorBox, Field, Note, PageHeader, Select, Spinner, toast, useRun,
} from '../components/index.js';

const CHANNELS = [
  ['voice', 'Voice'],
  ['sms', 'SMS'],
  ['email', 'Email'],
];
const PURPOSES = [
  ['transactional', 'Transactional'],
  ['service', 'Service'],
  ['marketing', 'Marketing'],
  ['collections', 'Collections'],
];
const BASES = [
  ['implied_inquiry', 'Implied (inquiry)'],
  ['implied_transaction', 'Implied (job)'],
  ['express', 'Express'],
  ['express_written', 'Express written'],
];
const REVOKE_CHANNELS = [['all', 'Every channel'], ...CHANNELS];
const REVOKE_PURPOSES = [['all', 'Every purpose'], ...PURPOSES];
const EXPRESS = new Set(['express', 'express_written']);

const labelOf = (list, value) => (list.find(([id]) => id === value) || [value, value || '-'])[1];

const encoded = (phone) => encodeURIComponent(phone);

function standingTone(row) {
  if (!row) return 'neutral';
  if (row.revoked) return 'bad';
  if (row.expired) return 'warn';
  if (row.level && row.level !== 'none') return 'good';
  return 'neutral';
}

function standingText(row) {
  if (!row) return '-';
  const bits = [row.level || 'none'];
  if (row.required) bits.push(`needs ${row.required}`);
  if (row.revoked) bits.push('withdrawn');
  if (row.expired) bits.push('expired');
  return bits.join(' · ');
}

function EngineNote({ engineOn }) {
  if (engineOn === true) {
    return <Note tone="info" text="The consent engine is on. Live outbound calls are gated by these records." />;
  }
  if (engineOn === false) {
    return (
      <Note
        tone="warn"
        text="The consent engine is off. Live calls are not gated. This page still reads and writes the consent ledger."
      />
    );
  }
  return (
    <Note
      tone="warn"
      text="Live calls are not gated until the consent engine is on. This page still reads and writes the consent ledger."
    />
  );
}

export default function ConsentPage() {
  const canEdit = can('dispatcher', 'approver', 'admin');
  const [phone, setPhone] = useState('');
  const [engineOn, setEngineOn] = useState(null);
  const [disclosure, setDisclosure] = useState(null);
  const [disclosureError, setDisclosureError] = useState(null);
  const [lookup, setLookup] = useState(null);
  const [lookupError, setLookupError] = useState(null);
  const [looking, look] = useRun();
  const [check, setCheck] = useState({ channel: 'voice', purpose: 'service' });
  const [checkResult, setCheckResult] = useState(null);
  const [checking, runCheck] = useRun();
  const [grant, setGrant] = useState({ channel: 'voice', purpose: 'service', basis: 'express', note: '', expires_at: '' });
  const [revoke, setRevoke] = useState({ channel: 'all', purpose: 'all', note: '' });
  const [saving, runSave] = useRun();

  useEffect(() => {
    let live = true;
    api('/v1/policy/disclosure')
      .then((data) => { if (live) { setDisclosure(data); setDisclosureError(null); } })
      .catch((error) => { if (live) setDisclosureError(error); });
    // GET /v1/leads/status is the staff flag for POLICY_ENABLED. Viewers cannot read Leads; a 403 here
    // must not hide Consent. If we cannot read the flag, keep the page and say live calls are not gated.
    if (can('dispatcher', 'approver', 'admin')) {
      api('/v1/leads/status')
        .then((data) => { if (live) setEngineOn(!!data.consent_engine_on); })
        .catch(() => { if (live) setEngineOn(null); });
    }
    return () => { live = false; };
  }, []);

  const loadNumber = useCallback(async (raw) => {
    const number = raw.trim();
    if (!number) {
      setLookupError(new Error('Enter a phone number.'));
      return;
    }
    setLookupError(null);
    setCheckResult(null);
    try {
      const [consent, decisions] = await Promise.all([
        api(`/v1/policy/consent/${encoded(number)}`),
        api(`/v1/policy/decisions/${encoded(number)}`),
      ]);
      setLookup({ phone: number, consent, decisions: decisions.decisions || [] });
    } catch (error) {
      setLookup(null);
      if (error.status === 404) {
        setLookupError(new Error(error.message && error.message !== 'Not found.' ? error.message : `No consent record for ${number}.`));
      } else {
        setLookupError(error);
      }
    }
  }, []);

  const search = (event) => {
    event.preventDefault();
    look(() => loadNumber(phone), (error) => setLookupError(error));
  };

  const dryRun = (event) => {
    event.preventDefault();
    const number = (lookup?.phone || phone).trim();
    if (!number) {
      toast('Search a phone number first.', 'bad');
      return;
    }
    runCheck(async () => {
      const result = await api('/v1/policy/check', {
        method: 'POST',
        body: { phone: number, channel: check.channel, purpose: check.purpose },
      });
      setCheckResult(result);
    });
  };

  const recordConsent = (event) => {
    event.preventDefault();
    const number = (lookup?.phone || phone).trim();
    if (!number) {
      toast('Search a phone number first.', 'bad');
      return;
    }
    if (EXPRESS.has(grant.basis) && (grant.channel === 'all' || grant.purpose === 'all')) {
      toast('Express consent must name one channel and one purpose.', 'bad');
      return;
    }
    runSave(async () => {
      const body = {
        phone: number,
        channel: grant.channel,
        purpose: grant.purpose,
        basis: grant.basis,
        source: 'staff',
        note: grant.note.trim() || null,
      };
      if (grant.expires_at) body.expires_at = new Date(grant.expires_at).toISOString();
      await api('/v1/policy/consent', { method: 'POST', body });
      toast('Consent recorded.');
      setGrant((current) => ({ ...current, note: '', expires_at: '' }));
      await loadNumber(number);
    });
  };

  const withdrawConsent = (event) => {
    event.preventDefault();
    const number = (lookup?.phone || phone).trim();
    if (!number) {
      toast('Search a phone number first.', 'bad');
      return;
    }
    if (!window.confirm(`Withdraw consent for ${number}?`)) return;
    runSave(async () => {
      await api('/v1/policy/revoke', {
        method: 'POST',
        body: {
          phone: number,
          channel: revoke.channel,
          purpose: revoke.purpose,
          source: 'staff',
          note: revoke.note.trim() || null,
        },
      });
      toast('Consent withdrawn.');
      setRevoke((current) => ({ ...current, note: '' }));
      await loadNumber(number);
    });
  };

  const standing = lookup?.consent?.standing || {};
  const ledger = lookup?.consent?.ledger || [];
  const decisions = lookup?.decisions || [];

  return (
    <div className="stack">
      <PageHeader
        eyebrow="COMPLIANCE"
        title="Consent"
        subtitle="Look up a phone number to see whether this company may call, text, or email that person, and why."
      />
      <EngineNote engineOn={engineOn} />

      <Card as="section" aria-label="Search">
        <Card.Title>Search by phone</Card.Title>
        <form className="row wrap" onSubmit={search} style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <Field label="Phone number" hint="Include the country code when you have it.">
            <input
              type="tel"
              autoComplete="tel"
              maxLength={32}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+15551234567"
            />
          </Field>
          <button type="submit" className="btn btn--primary" disabled={looking}>{looking ? 'Searching…' : 'Search'}</button>
        </form>
        {lookupError ? <div style={{ marginTop: 12 }}><ErrorBox error={lookupError} /></div> : null}
      </Card>

      {looking && !lookup ? <Spinner text="Looking up that number…" /> : null}

      {lookup ? (
        <>
          <Card as="section" aria-label="Standing">
            <Card.Title>Standing for {lookup.phone}</Card.Title>
            <p className="muted" style={{ margin: '4px 0 12px' }}>
              Region {lookup.consent.region || '-'} · rules {lookup.consent.rule_version || '-'}
            </p>
            <DataTable
              label="Consent standing"
              head={['Purpose', ...CHANNELS.map(([, name]) => name)]}
              rows={PURPOSES.map(([purpose, purposeName]) => [
                purposeName,
                ...CHANNELS.map(([channel]) => {
                  const row = standing[purpose]?.[channel];
                  return <Badge key={`${purpose}-${channel}`} text={standingText(row)} tone={standingTone(row)} />;
                }),
              ])}
            />
          </Card>

          <Card as="section" aria-label="Would this contact be allowed">
            <Card.Title>Would this call be allowed?</Card.Title>
            <p className="muted" style={{ margin: '4px 0 12px' }}>
              A dry run. It asks the rules what they would say right now and does not record a contact.
            </p>
            <form className="row wrap" onSubmit={dryRun} style={{ alignItems: 'flex-end' }}>
              <Field label="Channel">
                <Select options={CHANNELS} value={check.channel} onChange={(e) => setCheck({ ...check, channel: e.target.value })} />
              </Field>
              <Field label="Purpose">
                <Select options={PURPOSES} value={check.purpose} onChange={(e) => setCheck({ ...check, purpose: e.target.value })} />
              </Field>
              <button type="submit" className="btn btn--primary" disabled={checking}>{checking ? 'Checking…' : 'Would this call be allowed?'}</button>
            </form>
            {checkResult ? (
              <div style={{ marginTop: 12 }}>
                <Badge text={checkResult.allowed ? 'Allowed' : 'Blocked'} tone={checkResult.allowed ? 'good' : 'bad'} />
                <p style={{ margin: '8px 0 0' }}>{checkResult.reason || checkResult.code || '-'}</p>
                <p className="muted small" style={{ margin: '4px 0 0' }}>
                  {[checkResult.code, checkResult.region, checkResult.rule_version, checkResult.retry_at ? `retry ${formatDateTime(checkResult.retry_at)}` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            ) : null}
          </Card>

          {canEdit ? (
            <>
              <Card as="section" aria-label="Record consent">
                <Card.Title>Record consent</Card.Title>
                <p className="muted" style={{ margin: '4px 0 12px' }}>
                  Express consent must name one channel and one purpose.
                </p>
                <form className="stack" onSubmit={recordConsent}>
                  <div className="row wrap" style={{ alignItems: 'flex-end' }}>
                    <Field label="Channel">
                      <Select options={CHANNELS} value={grant.channel} onChange={(e) => setGrant({ ...grant, channel: e.target.value })} />
                    </Field>
                    <Field label="Purpose">
                      <Select options={PURPOSES} value={grant.purpose} onChange={(e) => setGrant({ ...grant, purpose: e.target.value })} />
                    </Field>
                    <Field label="Basis">
                      <Select options={BASES} value={grant.basis} onChange={(e) => setGrant({ ...grant, basis: e.target.value })} />
                    </Field>
                    <Field label="Expires (optional)">
                      <input type="datetime-local" value={grant.expires_at} onChange={(e) => setGrant({ ...grant, expires_at: e.target.value })} />
                    </Field>
                  </div>
                  <Field label="Note (optional)">
                    <input type="text" maxLength={1000} value={grant.note} onChange={(e) => setGrant({ ...grant, note: e.target.value })} />
                  </Field>
                  <div>
                    <button type="submit" className="btn btn--primary" disabled={saving}>Record consent</button>
                  </div>
                </form>
              </Card>

              <Card as="section" aria-label="Withdraw consent">
                <Card.Title>Withdraw consent</Card.Title>
                <form className="stack" onSubmit={withdrawConsent} style={{ marginTop: 12 }}>
                  <div className="row wrap" style={{ alignItems: 'flex-end' }}>
                    <Field label="Channel">
                      <Select options={REVOKE_CHANNELS} value={revoke.channel} onChange={(e) => setRevoke({ ...revoke, channel: e.target.value })} />
                    </Field>
                    <Field label="Purpose">
                      <Select options={REVOKE_PURPOSES} value={revoke.purpose} onChange={(e) => setRevoke({ ...revoke, purpose: e.target.value })} />
                    </Field>
                  </div>
                  <Field label="Note (optional)">
                    <input type="text" maxLength={1000} value={revoke.note} onChange={(e) => setRevoke({ ...revoke, note: e.target.value })} />
                  </Field>
                  <div>
                    <button type="submit" className="btn btn--danger" disabled={saving}>Withdraw consent</button>
                  </div>
                </form>
              </Card>
            </>
          ) : (
            <Note text="Your role can look up consent and run a dry check. Recording or withdrawing consent needs a dispatcher, approver, or admin." />
          )}

          <Card as="section" aria-label="Ledger">
            <Card.Title>Ledger</Card.Title>
            {ledger.length ? (
              <DataTable
                label="Consent ledger"
                head={['When', 'Event', 'Channel', 'Purpose', 'Basis', 'Source', 'Actor', 'Note']}
                rows={ledger.map((row) => [
                  formatDateTime(row.created_at),
                  <Badge key={row.id} text={row.event || '-'} tone={row.event === 'revoke' ? 'bad' : 'good'} />,
                  labelOf(REVOKE_CHANNELS, row.channel),
                  labelOf(REVOKE_PURPOSES, row.purpose),
                  row.basis ? labelOf(BASES, row.basis) : '-',
                  row.source || '-',
                  row.actor || '-',
                  row.note || (row.expires_at ? `Expires ${formatDateTime(row.expires_at)}` : '-'),
                ])}
              />
            ) : (
              <Empty text="No consent lines for this number." />
            )}
          </Card>

          <Card as="section" aria-label="Recent decisions">
            <Card.Title>Recent decisions</Card.Title>
            {decisions.length ? (
              <DataTable
                label="Policy decisions"
                head={['When', 'Action', 'Channel', 'Purpose', 'Result', 'Reason']}
                rows={decisions.map((row) => [
                  formatDateTime(row.created_at),
                  row.action || '-',
                  row.channel || '-',
                  row.purpose || '-',
                  <Badge key={row.id} text={row.allowed ? 'Allowed' : 'Blocked'} tone={row.allowed ? 'good' : 'bad'} />,
                  row.reason || row.code || '-',
                ])}
              />
            ) : (
              <Empty text="No decisions recorded for this number." />
            )}
          </Card>
        </>
      ) : null}

      <Card as="section" aria-label="Disclosure">
        <Card.Title>Disclosure script</Card.Title>
        {disclosureError ? <ErrorBox error={disclosureError} /> : null}
        {!disclosure && !disclosureError ? <Spinner text="Loading the disclosure…" /> : null}
        {disclosure ? (
          <>
            <p className="muted" style={{ margin: '4px 0 8px' }}>Version {disclosure.version || '-'}</p>
            <p style={{ margin: 0 }}>{disclosure.text || '-'}</p>
          </>
        ) : null}
      </Card>
    </div>
  );
}
