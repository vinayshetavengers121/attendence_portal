'use client';

import { ArrowUpRight, Check, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, LEAVE_TONE, Modal, PageTitle, Spinner, cn, inputCls } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { fmtRange, leaveLabel } from '@/lib/format';
import type { TeamLeaveDto } from '@/lib/types';

type Tab = 'mine' | 'team';

export default function TeamLeavesPage() {
  const [tab, setTab] = useState<Tab>('mine');
  const [rows, setRows] = useState<TeamLeaveDto[] | null>(null);
  const [mineCount, setMineCount] = useState<number | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{ leave: TeamLeaveDto; status: 'approved' | 'rejected' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [passing, setPassing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [shown, mine] = await Promise.all([
        api<{ requests: TeamLeaveDto[] }>(`/team/leaves?scope=${tab}`),
        tab === 'mine' ? Promise.resolve(null) : api<{ requests: TeamLeaveDto[] }>('/team/leaves?scope=mine'),
      ]);
      setRows(shown.requests);
      setMineCount(tab === 'mine' ? shown.requests.length : (mine?.requests.length ?? 0));
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [tab]);

  useEffect(() => {
    setRows(null);
    void load();
  }, [load]);

  useEffect(() => {
    api<{ types: { code: string; name: string }[] }>('/leaves/types')
      .then((r) => setNames(Object.fromEntries(r.types.map((t) => [t.code, t.name]))))
      .catch(() => undefined);
  }, []);

  async function decide() {
    if (!deciding) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/team/leaves/${deciding.leave.id}`, { method: 'PATCH', body: { status: deciding.status, note } });
      setDeciding(null);
      setNote('');
    } catch (e) {
      setError(errMsg(e));
      setDeciding(null);
    } finally {
      setBusy(false);
      await load();
    }
  }

  async function passOn(r: TeamLeaveDto) {
    if (!window.confirm(`Pass ${r.employee.name}'s request to the next boss up?`)) return;
    setPassing(r.id);
    setError(null);
    try {
      await api(`/team/leaves/${r.id}/escalate`, { method: 'POST' });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setPassing(null);
      await load();
    }
  }

  return (
    <>
      <PageTitle title="Team Leaves" subtitle="Leave requests from your team. Requests go to the direct boss first, and can be passed up the chain." />
      <Card>
        <CardHeader
          title={tab === 'mine' ? 'Waiting for me' : 'Everyone I can see'}
          action={
            <div className="inline-flex overflow-hidden rounded-lg border border-slate-200" role="tablist">
              {(['mine', 'team'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('px-3 py-1.5 text-xs font-medium', tab === t ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50')}>
                  {t === 'mine' ? `Waiting for me${mineCount !== null ? ` (${mineCount})` : ''}` : 'Team leaves'}
                </button>
              ))}
            </div>
          }
        />
        <div className="p-4">
          <ErrorNote message={error} />
        </div>
        {!rows ? (
          !error && <Spinner />
        ) : rows.length === 0 ? (
          <Empty>{tab === 'mine' ? 'Nothing is waiting for you. 🎉' : 'No leave requests from your team yet.'}</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{r.employee.name}</p>
                    {r.employee.designation && <span className="text-xs text-slate-500">{r.employee.designation}</span>}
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
                  {r.status === 'pending' && (
                    <p className="mt-1 text-xs text-slate-400">{r.approverName ? `Waiting for ${r.approverName}` : 'No boss to ask: an executive, the CEO or the admin can decide'}</p>
                  )}
                  {r.decisionNote && <p className="mt-1 text-xs text-slate-500">Note: {r.decisionNote}</p>}
                </div>
                {r.status === 'pending' && (r.canReview || r.canEscalate) && (
                  <div className="flex flex-wrap gap-2">
                    {r.canReview && (
                      <>
                        <Button variant="emerald" size="sm" onClick={() => setDeciding({ leave: r, status: 'approved' })}>
                          <Check className="h-4 w-4" /> Approve
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setDeciding({ leave: r, status: 'rejected' })}>
                          <X className="h-4 w-4" /> Reject
                        </Button>
                      </>
                    )}
                    {r.canEscalate && (
                      <Button variant="ghost" size="sm" loading={passing === r.id} onClick={() => passOn(r)}>
                        <ArrowUpRight className="h-4 w-4" /> Pass to my boss
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        open={deciding !== null}
        onClose={() => {
          setDeciding(null);
          setNote('');
        }}
        title={deciding ? `${deciding.status === 'approved' ? 'Approve' : 'Reject'} ${deciding.leave.employee.name}'s leave` : ''}
      >
        <div className="space-y-4">
          <Field label="Note for the employee (optional)">
            <textarea maxLength={500} className={`${inputCls} min-h-20`} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDeciding(null);
                setNote('');
              }}
            >
              Cancel
            </Button>
            <Button type="button" variant={deciding?.status === 'approved' ? 'emerald' : 'primary'} loading={busy} onClick={decide}>
              {deciding?.status === 'approved' ? 'Approve' : 'Reject'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}