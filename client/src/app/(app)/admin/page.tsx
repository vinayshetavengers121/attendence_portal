'use client';

import { CheckCircle2, LogIn, PlaneTakeoff, UserX, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import AdminRoster from '@/components/AdminRoster';
import DigestPanel from '@/components/DigestPanel';
import { Badge, Card, ErrorNote, PageTitle, Spinner, cn, inputCls } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { companyToday, fmtDateLong } from '@/lib/format';
import type { AdminAttendanceResponse } from '@/lib/types';

const KPIS = [
  { key: 'totalStaff', label: 'Total Staff', icon: Users, tone: 'text-slate-700 bg-slate-100' },
  { key: 'checkedInNow', label: 'Checked In Now', icon: LogIn, tone: 'text-emerald-700 bg-emerald-50' },
  { key: 'completed', label: 'Completed', icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50' },
  { key: 'onLeave', label: 'On Leave', icon: PlaneTakeoff, tone: 'text-blue-700 bg-blue-50' },
  { key: 'notCheckedIn', label: 'Not Checked In', icon: UserX, tone: 'text-amber-700 bg-amber-50' },
] as const;

export default function AdminPage() {
  const [date, setDate] = useState(companyToday());
  const [data, setData] = useState<AdminAttendanceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<AdminAttendanceResponse>(`/admin/attendance?date=${date}`));
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [date]);

  useEffect(() => {
    setData(null);
    void load();
    if (date !== companyToday()) return;
    const id = setInterval(load, 30_000); // keep today's roster live
    return () => clearInterval(id);
  }, [load, date]);

  const s = data?.schedule;

  return (
    <>
      <PageTitle
        title="Command Center"
        subtitle={fmtDateLong(date)}
        action={
          <div className="flex items-center gap-2">
            {s && (s.dayCategory === 'working_saturday' ? <Badge tone="amber">Working Saturday{s.label ? ` · ${s.label}` : ''}</Badge> : !s.isWorkingDay && <Badge tone="slate">{s.dayCategory === 'holiday' ? `Holiday${s.label ? ` · ${s.label}` : ''}` : 'Weekend Off'}</Badge>)}
            <input type="date" className={cn(inputCls, 'w-auto')} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Select date" />
          </div>
        }
      />

      <div className="space-y-6">
        <ErrorNote message={error} />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {KPIS.map(({ key, label, icon: Icon, tone }) => (
            <Card key={key} className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">{label}</p>
                <span className={cn('grid h-7 w-7 place-items-center rounded-md', tone)}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-3xl font-semibold tabular">{data ? data.kpis[key] : '–'}</p>
            </Card>
          ))}
        </div>

        {data ? <AdminRoster rows={data.rows} serverTime={data.serverTime} /> : !error && <Spinner />}

        <DigestPanel date={date} />
      </div>
    </>
  );
}
