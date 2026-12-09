// Super-admin (Internal Control) Users & access - wired to the real /internal/v1/users API.
// Read-only: people are changed from the company's own People tab (see companies.jsx).
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

const PAGE_SIZE = 20;

export default function UsersAccess() {
  const [companyScope, setCompanyScope] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [companies, setCompanies] = useState([]);
  const [list, setList] = useState({ status: 'loading' });
  const [inspectUser, setInspectUser] = useState(null);

  const canRead = canInternal('users.read');

  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 200 } })
      .then((data) => setCompanies(data.items || []))
      .catch(() => {});
  }, [canRead]);

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/users', { params: { company: companyScope || undefined, role: role || undefined, status: status || undefined, q: q || undefined, limit: PAGE_SIZE, offset } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => {
    if (!canRead) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRead, companyScope, role, status, q, offset]);

  const resetFilters = () => {
    setCompanyScope(''); setRole(''); setStatus(''); setQ(''); setOffset(0);
    toast('Filters reset.');
  };

  if (!canRead) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="Users & access" />
        <p className="note-line" role="alert" style={{ marginTop: 24 }}>Your role cannot see this.</p>
      </div>
    );
  }

  const items = list.status === 'ready' ? (list.data.items || []) : [];
  const total = list.status === 'ready' ? (list.data.total ?? items.length) : 0;
  const scopeLabel = companyScope ? (companies.find((c) => c.id === companyScope)?.name || companyScope) : 'All companies';

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Users & access" />

      <div className="admin-filters-bar">
        <div className="admin-filter-group">
          <label className="admin-filter-label">Company scope</label>
          <select className="admin-select" value={companyScope} onChange={(e) => { setOffset(0); setCompanyScope(e.target.value); }}>
            <option value="">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div className="admin-filter-group">
          <label className="admin-filter-label">Role</label>
          <select className="admin-select" value={role} onChange={(e) => { setOffset(0); setRole(e.target.value); }}>
            <option value="">All roles</option>
            <option value="admin">Admin</option>
            <option value="technician">Technician</option>
          </select>
        </div>

        <div className="admin-filter-group">
          <label className="admin-filter-label">Status</label>
          <select className="admin-select" value={status} onChange={(e) => { setOffset(0); setStatus(e.target.value); }}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="invited">Waiting for password</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>

        <button type="button" className="admin-reset-btn" onClick={resetFilters}>
          Reset filters
        </button>
      </div>

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">Users & access</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Understand company membership and role boundaries.
        </p>
      </div>

      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Users</h2>
          <div className="admin-search-wrap">
            <span className="admin-search-label">Search</span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Name or email"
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
                  <th className="admin-th" style={{ width: 240 }}>USER</th>
                  <th className="admin-th" style={{ width: 280 }}>COMPANY</th>
                  <th className="admin-th" style={{ width: 180 }}>ROLE</th>
                  <th className="admin-th" style={{ width: 120 }}>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr><td colSpan={4} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No users match your filters.</td></tr>
                ) : (
                  items.map((u) => (
                    <tr key={u.id}>
                      <td className="admin-td">
                        {u.error ? (
                          <span style={{ color: '#b91c1c' }}>{u.name} · {u.error}</span>
                        ) : (
                          <a href="#inspect" style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); setInspectUser(u); }}>{u.name}</a>
                        )}
                      </td>
                      <td className="admin-td" style={{ color: '#334155' }}>{u.company_name}</td>
                      <td className="admin-td" style={{ color: '#334155', textTransform: 'capitalize' }}>{u.role}</td>
                      <td className="admin-td">
                        {u.status === 'active' ? <span className="admin-badge admin-badge--active">Active</span> : null}
                        {u.status === 'invited' ? <span className="admin-badge admin-badge--trial">Waiting for password</span> : null}
                        {u.status === 'disabled' ? <span className="admin-badge" style={{ background: '#f1f5f9', color: '#64748b' }}>Disabled</span> : null}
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

        <p style={{ margin: '18px 0 4px 0', fontSize: '0.78rem', color: '#64748b' }}>
          Internal staff permissions are managed separately under Internal access.
        </p>
      </div>

      {inspectUser && (
        <Dialog title={`User Access Profile · ${inspectUser.name}`} onClose={() => setInspectUser(null)}>
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Full Name</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>{inspectUser.name}</div>
              </div>
              {inspectUser.status ? (
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Account Status</span>
                  <div>
                    {inspectUser.status === 'active' ? <span className="admin-badge admin-badge--active" style={{ marginTop: 2 }}>Active</span> : null}
                    {inspectUser.status === 'invited' ? <span className="admin-badge admin-badge--trial" style={{ marginTop: 2 }}>Waiting for password</span> : null}
                    {inspectUser.status === 'disabled' ? <span className="admin-badge" style={{ background: '#f1f5f9', color: '#64748b', marginTop: 2 }}>Disabled</span> : null}
                  </div>
                </div>
              ) : null}
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Company Workspace</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>{inspectUser.company_name}</div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              {inspectUser.role ? (
                <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Assigned Role</span>
                  <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2, textTransform: 'capitalize' }}>{inspectUser.role}</div>
                </div>
              ) : null}
            </div>

            {(inspectUser.email || inspectUser.phone) ? (
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Contact</span>
                <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>{[inspectUser.email, inspectUser.phone].filter(Boolean).join(' · ')}</div>
              </div>
            ) : null}

            {inspectUser.last_login_at ? (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Last Activity</span>
                  <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>{new Date(inspectUser.last_login_at).toLocaleString()}</div>
                </div>
              </div>
            ) : null}

            <p className="muted small" style={{ margin: '0 0 12px 0' }}>
              To reset this person's password, open their company's page and use the People tab.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInspectUser(null)}>Dismiss</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
