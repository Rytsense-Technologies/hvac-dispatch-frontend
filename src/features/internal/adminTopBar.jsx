import { useState, useRef, useEffect } from 'react';
import { internalSession } from '../../app/internalSession.js';
import { internalApi } from '../../lib/internalApi.js';
import { Icon, Badge } from '../../components/index.js';

function getInitials(name) {
  if (!name) return 'RK';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export default function AdminTopBar({ crumb }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [menuOpen]);

  const staff = internalSession.staff;
  const displayName = staff?.name || 'Signed in';
  const initials = getInitials(displayName);
  const userEmail = staff?.email || '';
  const roleLabel = staff?.role_label || '';

  const handleSignOut = async () => {
    try {
      await internalApi('/auth/logout', { method: 'POST' });
    } catch {
      // Local reset is sufficient
    }
    internalSession.staff = null;
    window.location.href = '/internal/login';
  };

  return (
    <div className="admin-overview-topbar">
      <div className="admin-overview-crumb">{crumb}</div>
      <div className="admin-overview-user-wrap">
        <div className="identity-wrap" ref={menuRef}>
          <button
            type="button"
            className={`identity ${menuOpen ? 'identity--open' : ''}`}
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-haspopup="true"
            aria-label="Super admin user menu"
            data-testid="admin-identity"
          >
            <span className="admin-avatar" aria-hidden="true">
              {initials}
            </span>
            <span className="identity__name">
              {displayName}
              <svg
                className="identity__chevron"
                width="10"
                height="10"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2.5 4.5l3.5 3.5 3.5-3.5" />
              </svg>
            </span>
          </button>

          {menuOpen && (
            <div className="identity__menu" role="menu" style={{ minWidth: 220 }}>
              <div className="identity__menu-header">
                <strong>{displayName}</strong>
                {roleLabel ? <Badge text={roleLabel} tone="info" /> : null}
                <small className="block muted" style={{ display: 'block', marginTop: 4 }}>
                  {userEmail}
                </small>
              </div>
              <a
                href="/internal/account"
                className="identity__menu-item"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
              >
                <Icon name="overview" />
                <span>My account</span>
              </a>
              <button
                type="button"
                className="identity__menu-item identity__menu-item--danger"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  handleSignOut();
                }}
              >
                <Icon name="signOut" />
                <span>Log out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

