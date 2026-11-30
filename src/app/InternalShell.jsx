// Super-admin ("Internal") shell: a dark sidebar for Rytsense staff only, separate from the company
// workspace shell (see Shell in App.jsx). Nav items are shown only when the signed-in staff member
// has the matching capability (see routes.js's INTERNAL_NAV_ITEMS) - never by role name.
import { Suspense } from 'react';
import { INTERNAL_NAV_ITEMS } from './routes.js';
import { internalSession, canInternal } from './internalSession.js';
import { internalApi } from '../lib/internalApi.js';

function navIsActive(item, sectionId) {
  return item.id === sectionId;
}

export default function InternalShell({ section, SectionBoundary, path, onSignedOut }) {
  const View = section.view;
  const staff = internalSession.staff;
  const visibleNav = INTERNAL_NAV_ITEMS.filter((item) => !item.cap || canInternal(item.cap));

  const signOut = async () => {
    try { await internalApi('/auth/logout', { method: 'POST' }); } catch { /* signing out locally is enough */ }
    onSignedOut?.();
  };

  return (
    <div className="internal-shell">
      <aside className="internal-sidebar">
        <a href="/super-admin" className="internal-brand" style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="internal-brand-name">rytsense</div>
          <div className="internal-brand-eyebrow">INTERNAL</div>
        </a>
        <nav className="internal-nav" aria-label="Internal sections">
          <div className="internal-nav-label">WORKSPACE</div>
          {visibleNav.map((item) => {
            const on = navIsActive(item, section.id);
            return (
              <a
                key={item.id}
                href={item.href}
                className={`internal-nav-item ${on ? 'internal-nav-item--on' : ''}`}
                aria-current={on ? 'page' : undefined}
              >
                {item.label}
              </a>
            );
          })}
        </nav>
        <div className="internal-sidebar-foot">
          <div>
            <div className="internal-sidebar-foot-title">{staff?.name || 'Signed in'}</div>
            <div className="internal-sidebar-foot-sub">{staff?.role_label || ''}</div>
          </div>
          <button type="button" onClick={signOut} className="internal-signout-btn">Sign out</button>
        </div>
      </aside>
      <main id="page" className="internal-page-area" tabIndex={-1}>
        <SectionBoundary key={`${section.id}${path}`} label={section.label}>
          <Suspense fallback={null}><View /></Suspense>
        </SectionBoundary>
      </main>
    </div>
  );
}
