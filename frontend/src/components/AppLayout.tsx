import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import type { Role } from '../auth/auth-context';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Logo } from './Logo';

const NAV: { to: string; label: string; roles?: Role[] }[] = [
  { to: '/', label: 'Home' },
  { to: '/subscription', label: 'Subscription', roles: ['MEMBER'] },
  { to: '/payments', label: 'Payments', roles: ['MEMBER'] },
  { to: '/checkin', label: 'Check-in', roles: ['MEMBER'] },
  { to: '/lockers', label: 'Lockers', roles: ['MEMBER', 'HELPDESK', 'MANAGER', 'ADMIN'] },
  { to: '/classes', label: 'Classes', roles: ['MEMBER', 'INSTRUCTOR', 'MANAGER', 'ADMIN'] },
  { to: '/bookings', label: 'My bookings', roles: ['MEMBER'] },
  { to: '/classes/manage', label: 'Manage classes', roles: ['INSTRUCTOR', 'MANAGER', 'ADMIN'] },
  { to: '/terminal', label: 'Terminal', roles: ['HELPDESK'] },
  { to: '/admin/plans', label: 'Plans', roles: ['ADMIN'] },
];

const ROLE_LABEL: Record<Role, string> = {
  MEMBER: 'Member',
  INSTRUCTOR: 'Instructor',
  HELPDESK: 'Help desk',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
};

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  // Close mobile menu when route changes
  const [prevPath, setPrevPath] = useState(location.pathname);
  if (prevPath !== location.pathname) {
    setPrevPath(location.pathname);
    if (menuOpen) setMenuOpen(false);
  }

  if (!user) return null;

  const allowedNav = NAV.filter((i) => !i.roles || i.roles.includes(user.role));

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-2 font-bold text-brand">
            <Logo className="h-7 w-7" />
            <span className="text-ink">IronGate</span>
          </div>

          {/* Desktop navigation */}
          <nav className="hidden gap-1 sm:flex" aria-label="Primary">
            {allowedNav.map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                    isActive ? 'bg-brand-soft text-brand-dark' : 'text-muted hover:text-ink'
                  }`
                }
              >
                {i.label}
              </NavLink>
            ))}
          </nav>

          {/* Desktop user controls */}
          <div className="hidden items-center gap-2 sm:flex">
            <NavLink
              to="/profile"
              title="Open profile"
              className={({ isActive }) =>
                `inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-brand text-white'
                    : 'bg-brand-soft text-brand-dark hover:brightness-95'
                }`
              }
            >
              <Avatar name={user.fullName || user.email} avatarUrl={user.avatarUrl} size="xs" />
              <span>{ROLE_LABEL[user.role]}</span>
            </NavLink>
            <Button variant="ghost" onClick={logout}>
              Log out
            </Button>
          </div>

          {/* Mobile hamburger button */}
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-ink transition-colors hover:bg-mist sm:hidden"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? (
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>

        {/* Mobile dropdown menu */}
        {menuOpen && (
          <div
            id="mobile-nav-menu"
            className="border-t border-line bg-white px-4 py-3 shadow-md sm:hidden"
          >
            <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
              {allowedNav.map((i) => (
                <NavLink
                  key={i.to}
                  to={i.to}
                  end
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-brand-soft text-brand-dark'
                        : 'text-muted hover:bg-mist hover:text-ink'
                    }`
                  }
                >
                  {i.label}
                </NavLink>
              ))}
            </nav>

            <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
              <NavLink
                to="/profile"
                onClick={() => setMenuOpen(false)}
                className="flex min-w-0 items-center gap-3 rounded-xl p-1 transition-colors hover:bg-mist"
              >
                <Avatar name={user.fullName || user.email} avatarUrl={user.avatarUrl} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold text-ink">
                      {user.fullName || 'Profile'}
                    </p>
                    <span className="inline-block shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">
                      {ROLE_LABEL[user.role]}
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted">{user.email}</p>
                </div>
              </NavLink>
              <Button
                variant="ghost"
                onClick={() => {
                  setMenuOpen(false);
                  logout();
                }}
              >
                Log out
              </Button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
