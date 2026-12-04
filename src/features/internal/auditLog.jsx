// Super-admin (Internal Control) Audit log - wired to the real /internal/v1/audit API.
// Cursor-paged (before_id), not offset/limit - each "Load older" fetches the page before the
// oldest row currently shown.
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi, internalDownload } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

const PAGE_SIZE = 50;

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function InternalAuditLog() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | ready | error | loading-more
  const [error, setError] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [selectedLog, setSelectedLog] = useState(null);

  const [nextBeforeId, setNextBeforeId] = useState(null);

  const loadFirst = () => {
    setStatus('loading');
    internalApi('/audit', { params: { limit: PAGE_SIZE } })
      .then((data) => {
        setRows(data.events || []);
        setNextBeforeId(data.next_before_id ?? null);
        setHasMore(data.next_before_id != null);
        setStatus('ready');
      })
      .catch((err) => { setError(err); setStatus('error'); });
  };

  useEffect(() => { loadFirst(); }, []);

  const loadMore = () => {
    if (nextBeforeId == null) return;
    setStatus('loading-more');
    internalApi('/audit', { params: { limit: PAGE_SIZE, before_id: nextBeforeId } })
      .then((data) => {
        setRows((r) => [...r, ...(data.events || [])]);
        setNextBeforeId(data.next_before_id ?? null);
        setHasMore(data.next_before_id != null);
        setStatus('ready');
      })
      .catch((err) => { setError(err); setStatus('error'); });
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await internalDownload('/audit/export');
      downloadBlob(blob, 'audit-log.csv');
    } catch (err) {
      toast(err.message);
    } finally { setExporting(false); }
  };

  if (!canInternal('audit.read')) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="Audit log" />
        <p className="note-line" role="alert" style={{ marginTop: 24 }}>Your role cannot see this.</p>
      </div>
    );
  }

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Audit log" />

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">Audit log</h1>
          <button type="button" className="admin-reset-btn" onClick={exportCsv} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
        <p className="admin-subtitle">Every internal action, with who did it and why.</p>
      </div>

      <div className="admin-card">
        {status === 'loading' ? <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p> : null}
        {status === 'error' ? (
          <div className="stack" style={{ padding: '24px 14px' }}>
            <p className="note-line" role="alert">{error?.message}</p>
            <Button className="btn btn--outline btn--small" onClick={loadFirst}>Retry</Button>
          </div>
        ) : null}

        {status !== 'loading' && status !== 'error' ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-th" style={{ width: 180 }}>TIME</th>
                  <th className="admin-th" style={{ width: 200 }}>ACTOR</th>
                  <th className="admin-th" style={{ width: 240 }}>ACTION</th>
                  <th className="admin-th" style={{ width: 220 }}>COMPANY</th>
                  <th className="admin-th">REASON</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No audit records yet.</td></tr>
                ) : (
                  rows.map((item) => (
                    <tr key={item.id}>
                      <td className="admin-td" style={{ color: '#334155' }}>{item.at ? new Date(item.at).toLocaleString() : ''}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>{item.actor || ''}</td>
                      <td className="admin-td">
                        <a href="#inspect" style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); setSelectedLog(item); }}>
                          {item.action || '—'}
                        </a>
                      </td>
                      <td className="admin-td" style={{ color: '#334155' }}>{item.company || ''}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>{item.reason || ''}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : null}

        {status !== 'loading' && status !== 'error' && rows.length > 0 && hasMore ? (
          <div className="right" style={{ marginTop: 12 }}>
            <Button className="btn btn--outline btn--small" onClick={loadMore} disabled={status === 'loading-more'}>
              {status === 'loading-more' ? 'Loading…' : 'Load older'}
            </Button>
          </div>
        ) : null}
      </div>

      {selectedLog ? (
        <Dialog title={`Audit record · ${selectedLog.action || ''}`} onClose={() => setSelectedLog(null)}>
          <div className="stack">
            {selectedLog.at ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Timestamp</span><div style={{ fontWeight: 600, color: '#0f172a' }}>{new Date(selectedLog.at).toLocaleString()}</div></div> : null}
            {selectedLog.actor ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Actor</span><div>{selectedLog.actor}{selectedLog.role ? ` · ${selectedLog.role}` : ''}</div></div> : null}
            {selectedLog.company ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Company</span><div style={{ color: '#0284c7', fontWeight: 600 }}>{selectedLog.company}</div></div> : null}
            {selectedLog.target ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target</span><div>{selectedLog.target}</div></div> : null}
            {selectedLog.reason ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Reason</span><div>{selectedLog.reason}</div></div> : null}
            {selectedLog.ip ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>IP address</span><div>{selectedLog.ip}</div></div> : null}
            {selectedLog.detail ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Detail</span><p style={{ margin: '4px 0 0 0' }}>{typeof selectedLog.detail === 'string' ? selectedLog.detail : JSON.stringify(selectedLog.detail)}</p></div> : null}
            <div className="right"><Button className="btn btn--primary btn--small" onClick={() => setSelectedLog(null)}>Close</Button></div>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
