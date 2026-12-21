'use client';

import { Check, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, LEAVE_TONE, PageTitle, Spinner, cn } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { fmtRange, leaveLabel } from '@/lib/format';
import type { AdminLeaveDto } from '@/lib/types';

export default function AdminLeavesPage() {
  const [all, setAll] = useState<AdminLeaveDto[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'pending' | 'all'>('pending');
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ requests: AdminLeaveDto[] }>('/admin/leaves');
      const rank = { pending: 0, approved: 1, rejected: 2 } as const;
      setAll([...r.requests].sort((a, b) => rank[a.status] - rank[b.status] || b.startDate.localeCompare(a.startDate)));
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    void load();
    api<{ leaveTypes: { code: string; name: string }[] }>('/admin/leave-types')
      .then((r) => setNames(Object.fromEntries(r.leaveTypes.map((t) => [t.code, t.name]))))
      .catch(() => undefined);
  }, [load]);

  async function review(id: string, status: 'approved' | 'rejected') {
    setActing(id);
    setError(null);
    try {
      await api(`/admin/leaves/${id}`, { method: 'PATCH', body: { status } });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setActing(null);
      await load();
    }
  }

  const pendingCount = all?.filter((r) => r.status === 'pending').length ?? 0;
  const shown = all?.filter((r) => tab === 'all' || r.status === 'pending') ?? [];

  return (
    <>
      <PageTitle title="Leave Approvals" subtitle="Approving marks those days as On Leave. Paid leave counts against the person's yearly quota." />
      <Card>
        <CardHeader
          title="Requests"
          action={
            <div className="inline-flex overflow-hidden rounded-lg border border-slate-200" role="tablist">
              {(['pending', 'all'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('px-3 py-1.5 text-xs font-medium', tab === t ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50')}>
                  {t === 'pending' ? `Pending (${pendingCount})` : 'All'}
                </button>
              ))}
            </div>
          }
        />
        <div className="p-4">
          <ErrorNote message={error} />
        </div>
        {!all ? (
          !error && <Spinner />
        ) : shown.length === 0 ? (
          <Empty>{tab === 'pending' ? 'Nothing waiting for approval. 🎉' : 'No leave requests yet.'}</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{r.employee?.name ?? 'Deleted user'}</p>
                    <Badge tone="blue">{leaveLabel(r.leaveType, names)}</Badge>
                    {r.isHalfDay && <Badge tone="slate">Half day</Badge>}
                    {r.needsMedicalNote && <Badge tone="amber">Medical note needed</Badge>}
                    <Badge tone={LEAVE_TONE[r.status]} dot>
                      {r.status[0].toUpperCase() + r.status.slice(1)}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {fmtRange(r.startDate, r.endDate)} · {r.totalDays} day{r.totalDays === 1 ? '' : 's'}
                    {r.status === 'pending' && r.leaveLeft !== null && <span className="text-slate-400"> · {r.leaveLeft} left after this request</span>}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">&ldquo;{r.reason}&rdquo;</p>
                </div>
                {r.status === 'pending' && (
                  <div className="flex gap-2">
                    <Button variant="emerald" size="sm" loading={acting === r.id} disabled={acting !== null} onClick={() => review(r.id, 'approved')}>
                      <Check className="h-4 w-4" /> Approve
                    </Button>
                    <Button variant="outline" size="sm" disabled={acting !== null} onClick={() => review(r.id, 'rejected')}>
                      <X className="h-4 w-4" /> Reject
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}