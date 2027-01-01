'use client';

import { CalendarCheck, CalendarDays, ClipboardCheck, LayoutDashboard, LogOut, Megaphone, Menu, Settings, ShieldCheck, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { companyToday, fmtDateLong } from '@/lib/format';
import type { TodayResponse } from '@/lib/types';
import NotificationBell from './NotificationBell';
import { Badge, Spinner, StatusBadge, cn } from './ui';

export const ATTENDANCE_CHANGED = 'attendance:changed';

const EMPLOYEE_NAV = [
  { href: '/dashboard', label: 'My Workspace', icon: LayoutDashboard },
  { href: '/leaves', label: 'Leaves', icon: CalendarCheck },
];
// Shown only to people whose access level is above "employee" (team leader, manager, executive, CEO, HR).
const TEAM_NAV = [
  { href: '/team', label: 'My Team', icon: Users },
  { href: '/team/leaves', label: 'Team Leaves', icon: ClipboardCheck },
];
const ADMIN_NAV = [
  { href: '/admin', label: 'Command Center', icon: ShieldCheck },
  { href: '/admin/people', label: 'People', icon: Users },
  { href: '/admin/calendar', label: 'Working Calendar', icon: CalendarDays },
  { href: '/admin/leaves', label: 'Leave Approvals', icon: ClipboardCheck },
  { href: '/admin/announcements', label: 'Announcements', icon: Megaphone },
  { href: '/admin/settings', label: 'Settings', icon: Settings },
];

function StatusPill() {
  const [today, setToday] = useState<TodayResponse | null>(null);
  const load = useCallback(() => {
    api<TodayResponse>('/attendance/today').then(setToday).catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    window.addEventListener(ATTENDANCE_CHANGED, load);
    return () => {
      clearInterval(id);
      window.removeEventListener(ATTENDANCE_CHANGED, load);
    };
  }, [load]);

  return today ? <StatusBadge status={today.status} /> : null;
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const isAdminArea = pathname.startsWith('/admin');
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/login');
    else if (user.role === 'admin' && !isAdminArea) router.replace('/admin');
    else if (user.role === 'employee' && isAdminArea) router.replace('/dashboard');
  }, [user, loading, isAdminArea, router]);

  const allowed = user && (user.role === 'admin') === isAdminArea;
  if (loading || !user || !allowed) return <Spinner />;

  const hasTeamView = user.accessLevel !== 'employee';
  const nav = user.role === 'admin' ? ADMIN_NAV : hasTeamView ? [...EMPLOYEE_NAV, ...TEAM_NAV] : EMPLOYEE_NAV;

  const sidebar = (
    <nav className="flex h-full flex-col bg-white">
      <div className="flex h-16 items-center gap-2 border-b border-slate-200 px-5 text-base font-semibold">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-slate-900 text-white">
          <ClipboardCheck className="h-4 w-4" />
        </span>
        Workforce
      </div>
      <ul className="flex-1 space-y-1 p-3">
        {nav.map(({ href, label, icon: Icon }) => {
          const active = href === '/admin' || href === '/team' ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                <Icon className="h-4 w-4" /> {label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-slate-200 p-3">
        <div className="mb-2 px-3">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-slate-500">{user.designation || user.email}</p>
        </div>
        <button onClick={() => logout().then(() => router.replace('/login'))} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 shadow-xl">{sidebar}</aside>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
        <div className="flex items-center gap-3">
          <button className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Toggle navigation">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <p className="hidden text-sm font-medium text-slate-700 sm:block">{fmtDateLong(companyToday())}</p>
        </div>
        <div className="flex items-center gap-2">
          {user.role === 'employee' && <StatusPill />}
          <NotificationBell />
          <Badge tone={user.role === 'admin' ? 'blue' : 'slate'}>{user.role === 'admin' ? 'Admin' : 'Employee'}</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}