import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import type { Role } from '../auth/auth-context';
import { Button } from './Button';
import { Logo } from './Logo';

// Colegii (sau tu) adaugă aici câte un rând pentru fiecare pagină nouă
const NAV: { to: string; label: string; roles?: Role[] }[] = [
  { to: '/', label: 'Home' },
  { to: '/subscription', label: 'Subscription', roles: ['MEMBER'] },
  { to: '/payments', label: 'Payments', roles: ['MEMBER'] },
  { to: '/checkin', label: 'Check-in', roles: ['MEMBER'] },
  { to: '/lockers', label: 'Lockers', roles: ['MEMBER', 'HELPDESK', 'MANAGER', 'ADMIN'] },
  { to: '/classes', label: 'Classes', roles: ['MEMBER', 'INSTRUCTOR', 'MANAGER', 'ADMIN'] },
  { to: '/bookings', label: 'My bookings', roles: ['MEMBER'] },
  { to: '/classes/manage', label: 'Manage classes', roles: ['INSTRUCTOR', 'MANAGER', 'ADMIN'] },
  { to: '/helpdesk', label: 'Help desk', roles: ['ADMIN'] },
  { to: '/terminal', label: 'Terminal', roles: ['HELPDESK', 'ADMIN'] },
  { to: '/manager', label: 'Manager', roles: ['ADMIN'] },
  { to: '/admin', label: 'Admin', roles: ['ADMIN'] },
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
  if (!user) return null;

  const links = NAV.filter((i) => !i.roles || i.roles.includes(user.role)).map((i) => (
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
  ));

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-line bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-2 font-bold text-brand">
            <Logo className="h-7 w-7" />
            <span className="text-ink">IronGate</span>
          </div>
          <nav className="hidden gap-1 sm:flex">{links}</nav>
          <div className="flex items-center gap-2">
            <span className="hidden rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-dark sm:inline">
              {ROLE_LABEL[user.role]}
            </span>
            <Button variant="ghost" onClick={logout}>
              Log out
            </Button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-2 sm:hidden">{links}</nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}