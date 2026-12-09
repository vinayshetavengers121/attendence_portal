'use client';

import { Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, LEAVE_TONE, Modal, PageTitle, Spinner, inputCls } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { LEAVE_LABEL, companyToday, fmtRange } from '@/lib/format';
import type { LeaveBalance, LeaveRequestDto, LeaveType } from '@/lib/types';

const TOTALS: LeaveBalance = { casual: 10, sick: 8, earned: 12 };
const BALANCE_CARDS: { key: keyof LeaveBalance; label: string; bar: string }[] = [
  { key: 'casual', label: 'Casual Leave', bar: 'bg-blue-500' },
  { key: 'sick', label: 'Sick Leave', bar: 'bg-rose-500' },
  { key: 'earned', label: 'Earned Leave', bar: 'bg-emerald-500' },
];

export default function LeavesPage() {
  const [requests, setRequests] = useState<LeaveRequestDto[] | null>(null);
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ requests: LeaveRequestDto[]; balance: LeaveBalance }>('/leaves/my');
      setRequests(r.requests);
      setBalance(r.balance);
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <PageTitle
        title="Leaves"
        subtitle="Your balance and requests. Approved leave shows as “On Leave” in attendance."
        action={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Apply for leave
          </Button>
        }
      />
      <div className="space-y-6">
        <ErrorNote message={error} />

        <div className="grid gap-4 sm:grid-cols-3">
          {BALANCE_CARDS.map(({ key, label, bar }) => {
            const left = balance?.[key];
            return (
              <Card key={key} className="p-5">
                <p className="text-sm text-slate-500">{label}</p>
                <p className="mt-1 text-3xl font-semibold tabular">
                  {left ?? '–'}
                  <span className="text-base font-normal text-slate-400"> / {TOTALS[key]} days</span>
                </p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${bar}`} style={{ width: `${left === undefined ? 0 : Math.max(0, Math.min(100, (left / TOTALS[key]) * 100))}%` }} />
                </div>
              </Card>
            );
          })}
        </div>

        <Card>
          <CardHeader title="Leave history" />
          {!requests ? (
            !error && <Spinner />
          ) : requests.length === 0 ? (
            <Empty>No leave requests yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Type</th>
                    <th className="px-5 py-3 font-medium">Dates</th>
                    <th className="px-5 py-3 font-medium">Days</th>
                    <th className="px-5 py-3 font-medium">Reason</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-3 font-medium">{LEAVE_LABEL[r.leaveType]}</td>
                      <td className="px-5 py-3 whitespace-nowrap">{fmtRange(r.startDate, r.endDate)}</td>
                      <td className="px-5 py-3 tabular">{r.totalDays}</td>
                      <td className="max-w-xs truncate px-5 py-3 text-slate-600" title={r.reason}>
                        {r.reason}
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={LEAVE_TONE[r.status]} dot>
                          {r.status[0].toUpperCase() + r.status.slice(1)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <ApplyModal
        open={open}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false);
          void load();
        }}
      />
    </>
  );
}

function ApplyModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [leaveType, setLeaveType] = useState<LeaveType>('casual');
  const [startDate, setStart] = useState(companyToday());
  const [endDate, setEnd] = useState(companyToday());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const half = leaveType === 'half_day';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/leaves', { method: 'POST', body: { leaveType, startDate, endDate: half ? startDate : endDate, reason } });
      setReason('');
      onDone();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Apply for leave">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Leave type">
          <select className={inputCls} value={leaveType} onChange={(e) => setLeaveType(e.target.value as LeaveType)}>
            {Object.entries(LEAVE_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={half ? 'Date' : 'From'}>
            <input
              type="date"
              required
              className={inputCls}
              value={startDate}
              onChange={(e) => {
                setStart(e.target.value);
                if (e.target.value > endDate) setEnd(e.target.value);
              }}
            />
          </Field>
          {!half && (
            <Field label="To">
              <input type="date" required min={startDate} className={inputCls} value={endDate} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          )}
        </div>
        <Field label="Reason" hint="Weekends and holidays inside the range aren't counted.">
          <textarea required minLength={3} maxLength={500} className={`${inputCls} min-h-20`} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Submit request
          </Button>
        </div>
      </form>
    </Modal>
  );
}
