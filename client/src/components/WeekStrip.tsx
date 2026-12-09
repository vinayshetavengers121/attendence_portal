'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, errMsg } from '@/lib/api';
import { addDays, fmtDate, fmtHM, fmtRange, fmtTime, weekStartOf } from '@/lib/format';
import type { WeekResponse } from '@/lib/types';
import { Badge, Button, Card, CardHeader, ErrorNote, Spinner, cn } from './ui';

export default function WeekStrip({ refreshKey }: { refreshKey: number }) {
  const [start, setStart] = useState<string | null>(null);
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<WeekResponse>(`/attendance/my-week${start ? `?startDate=${start}` : ''}`)
      .then((w) => !cancelled && (setWeek(w), setError(null)))
      .catch((e) => !cancelled && setError(errMsg(e)));
    return () => {
      cancelled = true;
    };
  }, [start, refreshKey]);

  const current = week?.weekStart;
  const thisWeek = week ? weekStartOf(week.today) : null;
  const go = (n: number) => current && setStart(addDays(current, n * 7));

  return (
    <Card>
      <CardHeader
        title="This Week"
        subtitle={week ? fmtRange(week.weekStart, week.weekEnd) : undefined}
        action={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" onClick={() => go(-1)} aria-label="Previous week" disabled={!week}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => setStart(null)} disabled={!week || current === thisWeek}>
              Today
            </Button>
            <Button variant="outline" size="sm" onClick={() => go(1)} aria-label="Next week" disabled={!week}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        }
      />
      <div className="p-4">
        <ErrorNote message={error} />
        {!week ? (
          !error && <Spinner />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {week.days.map((d) => {
              const off = !d.isWorkingDay && d.status !== 'present' && d.status !== 'short_hours';
              return (
                <li
                  key={d.date}
                  className={cn(
                    'rounded-lg border p-3',
                    d.isToday ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200',
                    off ? 'bg-slate-50' : 'bg-white',
                  )}
                >
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold">{fmtDate(d.date, { weekday: 'short' })}</span>
                    <span className="text-xs text-slate-500">{fmtDate(d.date, { day: 'numeric', month: 'short' })}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <Badge tone={d.status === 'checked_in' || d.status === 'present' ? 'emerald' : d.status === 'short_hours' || d.status === 'missed_checkout' ? 'amber' : d.status === 'absent' ? 'rose' : d.status === 'on_leave' ? 'blue' : 'slate'}>
                      {labelFor(d.status)}
                    </Badge>
                    {d.dayCategory === 'working_saturday' && <Badge tone="amber">Working Sat</Badge>}
                  </div>
                  <dl className="tabular mt-3 space-y-0.5 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <dt>In</dt>
                      <dd>{fmtTime(d.checkInTime)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Out</dt>
                      <dd>{fmtTime(d.checkOutTime)}</dd>
                    </div>
                    <div className="flex justify-between font-medium text-slate-900">
                      <dt>Total</dt>
                      <dd>{d.checkOutTime ? fmtHM(d.totalMinutes) : '–'}</dd>
                    </div>
                  </dl>
                  {d.label && d.dayCategory !== 'weekday' && <p className="mt-2 truncate text-xs text-slate-500">{d.label}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

const LABELS: Record<string, string> = {
  checked_in: 'Checked In',
  present: 'Present',
  short_hours: 'Short Hours',
  on_leave: 'On Leave',
  absent: 'Absent',
  not_checked_in: 'Pending',
  weekend_off: 'Weekend Off',
  holiday: 'Holiday',
  upcoming: 'Upcoming',
  missed_checkout: 'No Check-out',
};
const labelFor = (s: string) => LABELS[s] ?? s;
