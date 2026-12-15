'use client';

import { Pencil, Plus, Search, UserCheck, UserX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import PersonForm, { ACCESS_LABEL } from '@/components/PersonForm';
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, PageTitle, Spinner, inputCls } from '@/components/ui';
import type { Tone } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { api, errMsg } from '@/lib/api';
import type { AccessLevel, AdminUser, OrgResponse } from '@/lib/types';

const ACCESS_TONE: Record<AccessLevel, Tone> = {
  employee: 'slate',
  team_lead: 'blue',
  manager: 'blue',
  executive: 'amber',
  group_head: 'emerald',
  hr: 'slate',
};

export default function PeoplePage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [org, setOrg] = useState<OrgResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [u, o] = await Promise.all([api<{ users: AdminUser[] }>('/admin/users'), api<OrgResponse>('/admin/org')]);
      setUsers(u.users);
      setOrg(o);
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const companyName = useMemo(() => new Map((org?.companies ?? []).map((c) => [c.id, c.name])), [org]);
  const personName = useMemo(() => new Map((users ?? []).map((u) => [u.id, u.name])), [users]);

  const rows = useMemo(() => {
    if (!users) return [];
    const q = search.trim().toLowerCase();
    return users.filter(
      (u) =>
        (showInactive || u.isActive) &&
        (!companyFilter || (companyFilter === 'none' ? !u.companyId : u.companyId === companyFilter)) &&
        (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)),
    );
  }, [users, search, companyFilter, showInactive]);

  function openAdd() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(u: AdminUser) {
    setEditing(u);
    setFormOpen(true);
  }

  async function setActive(u: AdminUser, isActive: boolean) {
    if (!isActive && !window.confirm(`Deactivate ${u.name}? They will no longer be able to sign in. Their history is kept.`)) return;
    setActingId(u.id);
    setError(null);
    try {
      await api(`/admin/users/${u.id}`, { method: 'PATCH', body: { isActive } });
      await load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setActingId(null);
    }
  }

  const activeCount = users?.filter((u) => u.isActive).length ?? 0;

  return (
    <>
      <PageTitle
        title="People"
        subtitle={users ? `${activeCount} active ${activeCount === 1 ? 'person' : 'people'}` : 'Everyone in your organisation'}
        action={
          <Button onClick={openAdd} disabled={!org}>
            <Plus className="h-4 w-4" /> Add person
          </Button>
        }
      />

      <Card>
        <CardHeader title="Team members" subtitle="Company, job title, who they report to and what they can see." />

        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className={`${inputCls} pl-9`} placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className={`${inputCls} w-auto`} value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)}>
            <option value="">All companies</option>
            {(org?.companies ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="none">No company yet</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Show deactivated
          </label>
        </div>

        <div className="p-4 pb-0">
          <ErrorNote message={error} />
        </div>

        {!users || !org ? (
          !error && <Spinner />
        ) : rows.length === 0 ? (
          <Empty>No one matches. Try clearing the search or filters.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Person</th>
                  <th className="px-3 py-3 font-medium">Company</th>
                  <th className="px-3 py-3 font-medium">Job title</th>
                  <th className="px-3 py-3 font-medium">Reports to</th>
                  <th className="px-3 py-3 font-medium">Access</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((u) => {
                  const isMe = u.id === me?.id;
                  return (
                    <tr key={u.id} className={u.isActive ? '' : 'bg-slate-50 text-slate-400'}>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">{u.name}</span>
                          {isMe && <span className="text-xs text-slate-400">(you)</span>}
                          {u.role === 'admin' && <Badge tone="blue">Admin</Badge>}
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="px-3 py-3">{u.companyId ? companyName.get(u.companyId) ?? '—' : '—'}</td>
                      <td className="px-3 py-3">
                        <div>{u.designation || '—'}</div>
                        {u.department && <div className="text-xs text-slate-500">{u.department}</div>}
                      </td>
                      <td className="px-3 py-3">{u.reportsTo ? personName.get(u.reportsTo) ?? '—' : '—'}</td>
                      <td className="px-3 py-3">
                        <Badge tone={ACCESS_TONE[u.accessLevel]}>{ACCESS_LABEL[u.accessLevel]}</Badge>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={u.isActive ? 'emerald' : 'slate'} dot>
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => openEdit(u)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          {u.isActive ? (
                            <Button size="sm" variant="ghost" disabled={isMe} loading={actingId === u.id} onClick={() => setActive(u, false)}>
                              <UserX className="h-3.5 w-3.5" /> Deactivate
                            </Button>
                          ) : (
                            <Button size="sm" variant="ghost" loading={actingId === u.id} onClick={() => setActive(u, true)}>
                              <UserCheck className="h-3.5 w-3.5" /> Reactivate
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {org && users && (
        <PersonForm
          open={formOpen}
          person={editing}
          org={org}
          users={users}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            void load();
          }}
        />
      )}
    </>
  );
}