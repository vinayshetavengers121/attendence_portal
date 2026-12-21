'use client';

import { Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, LEAVE_TONE, Modal, PageTitle, Spinner, inputCls } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { companyToday, fmtRange, leaveLabel } from '@/lib/format';
import type { LeaveRequestDto, LeaveTypeBalance, LeaveTypeOption } from '@/lib/types';

const BARS = ['bg-blue-500', 'bg-rose-500', 'bg-emerald-500', 'bg-violet-500', 'bg-amber-500'];

export default function LeavesPage() {
  const [requests, setRequests] = useState<LeaveRequestDto[] | null>(null);
  const [balances, setBalances] = useState<LeaveTypeBalance[] | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ year: number; requests: LeaveRequestDto[]; balances: LeaveTypeBalance[] }>('/leaves/my');
      setRequests(r.requests);
      setBalances(r.balances);
      setYear(r.year);
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const names = Object.fromEntries((balances ?? []).map((b) => [b.code, b.name]));

  return (
    <>
      <PageTitle
        title="Leaves"
        subtitle={`Your balance${year ? ` for ${year}` : ''} and requests. Approved leave shows as “On Leave” in attendance.`}
        action={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Apply for leave
          </Button>
        }
      />
      <div className="space-y-6">
        <ErrorNote message={error} />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {!balances
            ? !error && <Spinner />
            : balances.map((b, i) => (
                <Card key={b.code} className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-slate-500">{b.name}</p>
                    {!b.isPaid && <Badge tone="slate">Unpaid</Badge>}
                  </div>
                  {b.isPaid && b.total > 0 ? (
                    <>
                      <p className="mt-1 text-3xl font-semibold tabular">
                        {b.remaining}
                        <span className="text-base font-normal text-slate-400"> / {b.total} days</span>
                      </p>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${BARS[i % BARS.length]}`} style={{ width: `${Math.max(0, Math.min(100, (b.remaining / b.total) * 100))}%` }} />
                      </div>
                      {b.pending > 0 && <p className="mt-2 text-xs text-amber-700">{b.pending} day(s) waiting for approval</p>}
                    </>
                  ) : (
                    <>
                      <p className="mt-1 text-3xl font-semibold tabular">
                        {b.used}
                        <span className="text-base font-normal text-slate-400"> days taken</span>
                      </p>
                      <p className="mt-3 text-xs text-slate-500">{b.isPaid ? 'No yearly quota' : 'No limit'}</p>
                    </>
                  )}
                </Card>
              ))}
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
                      <td className="px-5 py-3 font-medium">
                        {leaveLabel(r.leaveType, names)}
                        {r.isHalfDay && <span className="ml-2 text-xs font-normal text-blue-700">Half day</span>}
                        {r.needsMedicalNote && <span className="ml-2 text-xs font-normal text-amber-700">Medical note needed</span>}
                      </td>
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
  const [types, setTypes] = useState<LeaveTypeOption[]>([]);
  const [leaveType, setLeaveType] = useState('');
  const [isHalfDay, setHalf] = useState(false);
  const [startDate, setStart] = useState(companyToday());
  const [endDate, setEnd] = useState(companyToday());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    api<{ types: LeaveTypeOption[] }>('/leaves/types')
      .then((r) => {
        setTypes(r.types);
        setLeaveType((cur) => (r.types.some((t) => t.code === cur) ? cur : (r.types[0]?.code ?? '')));
      })
      .catch((e) => setError(errMsg(e)));
  }, [open]);

  const chosen = types.find((t) => t.code === leaveType);
  const half = isHalfDay && !!chosen?.allowHalfDay;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/leaves', { method: 'POST', body: { leaveType, isHalfDay: half, startDate, endDate: half ? startDate : endDate, reason } });
      setReason('');
      setHalf(false);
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
          <select className={inputCls} value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
            {types.map((t) => (
              <option key={t.code} value={t.code}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        {chosen?.allowHalfDay && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={isHalfDay} onChange={(e) => setHalf(e.target.checked)} />
            Half day only
          </label>
        )}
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
        {chosen?.medicalNoteAfterDays != null && <p className="text-xs text-amber-700">A medical note is needed when this leave is longer than {chosen.medicalNoteAfterDays} day(s).</p>}
        <Field label="Reason" hint="Weekends and holidays inside the range aren't counted.">
          <textarea required minLength={3} maxLength={500} className={`${inputCls} min-h-20`} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!leaveType}>
            Submit request
          </Button>
        </div>
      </form>
    </Modal>
  );
}