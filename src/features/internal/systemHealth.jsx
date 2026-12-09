// Super-admin (Internal Control) System health - wired to the real /internal/v1/health API.
// GET /health returns one snapshot object: {checked_at, overall, services, providers, exceptions}.
import { useEffect, useState } from 'react';
import { Dialog, Button } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

const OVERALL_LABEL = { healthy: 'Healthy', needs_review: 'Needs review', down: 'Down' };
const PROVIDER_LABEL = {
  language_model: 'Language model',
  speech_to_text: 'Speech to text',
  text_to_speech: 'Text to speech',
  murf_voice: 'Murf voice',
  phone: 'Phone',
  text_messages: 'Text messages',
  email: 'Email',
  payments: 'Payments',
};

function overallBadgeClass(overall) {
  if (overall === 'healthy') return 'admin-badge--booked';
  if (overall === 'needs_review') return 'admin-badge--review';
  if (overall === 'down') return 'admin-badge--failed';
  return '';
}

function ExceptionDetail({ id, onClose }) {
  const [state, setState] = useState({ status: 'loading' });

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/health/exceptions/${id}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id]);

  const d = state.status === 'ready' ? state.data : null;

  return (
    <Dialog title={d ? `Investigate exception · ${d.title || ''}` : 'Investigate exception'} onClose={onClose}>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {d ? (
        <div style={{ padding: '4px 0' }}>
          <div style={{ marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Exception</span>
            <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>{d.title}</div>
            {d.company_id ? (
              <div style={{ fontSize: '0.8rem', color: '#0284c7', marginTop: 4 }}>Company: {d.company_id}</div>
            ) : null}
          </div>
          {d.explanation ? (
            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Explanation</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{d.explanation}</p>
            </div>
          ) : null}
          {Array.isArray(d.steps) && d.steps.length ? (
            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Steps</span>
              <ol style={{ margin: '6px 0 0 0', paddingLeft: 20, fontSize: '0.85rem', color: '#334155', lineHeight: 1.6 }}>
                {d.steps.map((step, i) => <li key={i}>{step}</li>)}
              </ol>
            </div>
          ) : null}
          {d.facts && typeof d.facts === 'object' && !Array.isArray(d.facts) && Object.keys(d.facts).length ? (
            <div style={{ padding: '12px 14px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', marginBottom: 16 }}>
              <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>Facts</strong>
              <div style={{ marginTop: 6 }}>
                {Object.entries(d.facts).map(([key, value]) => (
                  <div key={key} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.82rem', color: '#334155', padding: '2px 0' }}>
                    <span style={{ color: '#64748b', flexShrink: 0 }}>{key}</span>
                    {value !== null && typeof value === 'object' ? (
                      <pre style={{ margin: 0, fontSize: '0.78rem', textAlign: 'left', whiteSpace: 'pre-wrap' }}>{JSON.stringify(value, null, 2)}</pre>
                    ) : (
                      <span>{String(value)}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {Array.isArray(d.facts) && d.facts.length ? (
            <ul style={{ margin: '0 0 16px 0', paddingLeft: 20, fontSize: '0.85rem', color: '#334155', lineHeight: 1.6 }}>
              {d.facts.map((fact, i) => <li key={i}>{String(fact)}</li>)}
            </ul>
          ) : null}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
            <Button className="btn btn--outline btn--small" onClick={onClose}>Dismiss</Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

export default function InternalSystemHealth() {
  const canRead = canInternal('health.read');
  const [health, setHealth] = useState({ status: 'loading' });
  const [investigatingId, setInvestigatingId] = useState(null);

  const loadHealth = () => {
    setHealth((s) => ({ ...s, status: 'loading' }));
    internalApi('/health').then((data) => setHealth({ status: 'ready', data })).catch((error) => setHealth({ status: 'error', error }));
  };

  useEffect(() => { if (canRead) loadHealth(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead]);

  if (!canRead) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="System health" />
        <p className="muted" style={{ padding: '24px 0' }}>Your role cannot see this.</p>
      </div>
    );
  }

  const data = health.status === 'ready' ? health.data : null;
  const serviceList = data?.services || [];
  const providers = data?.providers || null;
  const exceptionList = data?.exceptions || [];

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="System health" />

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">System health</h1>
          {data ? <span className={`admin-badge ${overallBadgeClass(data.overall)}`}>{OVERALL_LABEL[data.overall] || data.overall}</span> : null}
        </div>
        <p className="admin-subtitle">Triage platform exceptions and provider dependencies.</p>
      </div>

      {health.status === 'loading' ? <p className="muted" style={{ padding: '24px 0' }}>Loading…</p> : null}
      {health.status === 'error' ? (
        <div className="stack" style={{ padding: '24px 0' }}>
          <p className="note-line" role="alert">{health.error.message}</p>
          <div><Button className="btn btn--outline btn--small" onClick={loadHealth}>Retry</Button></div>
        </div>
      ) : null}

      {data ? (
        <>
          <div className="admin-mid-grid">
            <div className="admin-card">
              <div className="admin-card-head" style={{ marginBottom: 14 }}><h2 className="admin-card-title">Service status</h2></div>
              {serviceList.length === 0 ? (
                <p className="muted" style={{ margin: '14px 0' }}>No services reported.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th className="admin-th" style={{ width: 200 }}>SERVICE</th>
                        <th className="admin-th" style={{ width: 140 }}>STATE</th>
                        <th className="admin-th">OBSERVATION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {serviceList.map((s) => (
                        <tr key={s.name}>
                          <td className="admin-td" style={{ color: '#334155' }}>{s.name}</td>
                          <td className="admin-td">{s.state ? <span className={`admin-badge ${overallBadgeClass(s.state)}`}>{s.state}</span> : null}</td>
                          <td className="admin-td" style={{ color: '#334155' }}>{s.observation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="admin-card">
              <div className="admin-card-head" style={{ marginBottom: 14 }}><h2 className="admin-card-title">Providers</h2></div>
              {providers ? (
                <div>
                  {Object.entries(providers).map(([key, set]) => (
                    <div key={key} className="admin-dist-row">
                      <span className="admin-dist-label">{PROVIDER_LABEL[key] || key}</span>
                      <span className={`admin-badge ${set ? 'admin-badge--booked' : 'admin-badge--failed'}`}>{set ? 'Set' : 'Not set'}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="muted" style={{ margin: '14px 0' }}>No provider data.</p>}
            </div>
          </div>

          <div className="admin-card">
            <div className="admin-card-head" style={{ marginBottom: 16 }}><h2 className="admin-card-title">Exceptions</h2></div>
            {exceptionList.length === 0 ? (
              <p style={{ margin: '14px 0', fontSize: '0.85rem', color: '#64748b' }}>No open exceptions.</p>
            ) : (
              exceptionList.map((item) => (
                <div key={item.id} className="admin-attention-item">
                  <div>
                    <div className="admin-attention-title">{item.title}</div>
                    <div className="admin-attention-sub">{item.detail}</div>
                  </div>
                  <button type="button" className="admin-action-btn" onClick={() => setInvestigatingId(item.id)}>Investigate</button>
                </div>
              ))
            )}
          </div>
        </>
      ) : null}

      {investigatingId ? <ExceptionDetail id={investigatingId} onClose={() => setInvestigatingId(null)} /> : null}
    </div>
  );
}
