// Registered callers: the numbers the phone agent answers when the server is in registered mode.
// Show this page only when GET /v1/callers returns phone_callers_mode === "registered".
// Open mode, a missing field, or a 404 hides the page and does not show an error.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { can } from '../lib/session.js';
import { navigate } from '../app/router.js';
import {
  ActionButton, Badge, Button, Dialog, Empty, ErrorBox, Field, PageHeader, Panel, PanelHead, Row, Spinner, toast, useRun,
} from '../components/index.js';

const STAFF = ['admin', 'dispatcher', 'approver'];

function isRegisteredMode(data) {
  return data?.phone_callers_mode === 'registered';
}

function hideWithoutError(error) {
  return error?.status === 404;
}

function ConfirmRemove({ caller, onClose, onRemoved }) {
  return (
    <Dialog title="Remove this caller" onClose={onClose}>
      <div className="stack">
        <p>{`${caller.name ? `${caller.name} · ` : ''}${caller.phone_number} will no longer be answered by the phone agent.`}</p>
        <div className="dialog-actions">
          <ActionButton
            className="btn btn--danger action"
            action={async () => {
              await api(`/v1/callers/${encodeURIComponent(caller.phone_number)}`, { method: 'DELETE' });
              toast('Caller removed.');
              onRemoved();
              onClose();
            }}
          >
            Remove
          </ActionButton>
          <Button className="btn agent-btn" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Dialog>
  );
}

export default function Callers() {
  const allowed = can(...STAFF);
  const writer = can('admin', 'dispatcher');
  const [state, setState] = useState({ status: 'loading' });
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState(null);
  const [busy, run] = useRun();
  const seq = useRef(0);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const data = await api('/v1/callers');
      if (n !== seq.current) return;
      if (!isRegisteredMode(data)) {
        setState({ status: 'hidden' });
        navigate('/calls', { replace: true });
        return;
      }
      setState({ status: 'ready', callers: data.callers || [] });
    } catch (error) {
      if (n !== seq.current) return;
      if (hideWithoutError(error) || error.status === 403) {
        setState({ status: 'hidden' });
        navigate('/calls', { replace: true });
        return;
      }
      setState({ status: 'error', error });
    }
  }, []);

  useEffect(() => {
    if (!allowed) return undefined;
    load();
    return () => { seq.current += 1; };
  }, [allowed, load]);

  const add = (event) => {
    event.preventDefault();
    if (!phone.trim()) { toast('Enter a phone number.', 'bad'); return; }
    run(async () => {
      await api('/v1/callers', {
        method: 'POST',
        body: { phone_number: phone.trim(), name: name.trim() || null, enabled: true },
      });
      toast('Caller saved.');
      setPhone('');
      setName('');
      await load();
    });
  };

  if (!allowed) {
    return (
      <div className="calls-page">
        <PageHeader eyebrow="Call setup" title="Registered callers" subtitle="Numbers the phone agent answers in registered mode." />
        <div className="calls-body">
          <Panel><p className="muted">Ask an administrator if you need this section.</p></Panel>
        </div>
      </div>
    );
  }

  if (state.status === 'hidden') return null;
  if (state.status === 'loading') {
    return (
      <div className="calls-page">
        <PageHeader eyebrow="Call setup" title="Registered callers" subtitle="Numbers the phone agent answers in registered mode." />
        <div className="calls-body"><Spinner text="Loading registered callers…" /></div>
      </div>
    );
  }

  const callers = state.callers || [];

  return (
    <div className="calls-page">
      <PageHeader
        eyebrow="Call setup"
        title="Registered callers"
        subtitle="In registered mode the phone agent answers only these numbers."
      />
      <div className="calls-body">
        {state.status === 'error' ? (
          <>
            <ErrorBox error={state.error} />
            <div><Button className="btn btn--outline" onClick={load}>Retry</Button></div>
          </>
        ) : null}

        {state.status === 'ready' && writer ? (
          <Panel>
            <PanelHead title="Add a caller" subtitle="Use international format with the country code. Saving the same number updates the name." />
            <form className="stack" noValidate onSubmit={add} style={{ marginTop: 12 }}>
              <Field label="Phone number" hint="e.g. +919876543210">
                <input type="tel" autoComplete="tel" maxLength={32} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
              </Field>
              <Field label="Name (optional)">
                <input type="text" maxLength={255} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <div>
                <button type="submit" className="btn btn--primary" disabled={busy}>Add caller</button>
              </div>
            </form>
          </Panel>
        ) : state.status === 'ready' ? (
          <p className="muted">Your role can view this list. Adding or removing a caller needs a dispatcher or admin.</p>
        ) : null}

        {state.status === 'ready' ? (
          <Panel>
            <PanelHead title="Registered numbers" subtitle={callers.length ? `${callers.length} number${callers.length === 1 ? '' : 's'}` : null} />
            {!callers.length ? (
              <Empty text="No registered callers yet. Add a number so the phone agent will answer it." />
            ) : null}
            {callers.map((caller) => (
              <Row
                key={caller.phone_number}
                leading="☎"
                title={caller.name || caller.phone_number}
                subtitle={caller.name ? caller.phone_number : null}
                trailing={(
                  <>
                    <Badge text={caller.enabled === false ? 'Off' : 'On'} tone={caller.enabled === false ? 'neutral' : 'good'} />
                    {writer ? (
                      <Button className="btn agent-btn" onClick={() => setRemoving(caller)}>Remove</Button>
                    ) : null}
                  </>
                )}
              />
            ))}
          </Panel>
        ) : null}
      </div>
      {removing && writer ? (
        <ConfirmRemove caller={removing} onClose={() => setRemoving(null)} onRemoved={load} />
      ) : null}
    </div>
  );
}
