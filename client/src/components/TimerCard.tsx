'use client';

import { Coffee, LogIn, LogOut, PlaneTakeoff } from 'lucide-react';
import { useLiveElapsed } from '@/hooks/useLiveTimer';
import { fmtClock, fmtHM, fmtTime } from '@/lib/format';
import type { TodayResponse } from '@/lib/types';
import { Badge, Button, Card, StatusBadge, cn } from './ui';

interface Props {
  today: TodayResponse;
  busy: boolean;
  onCheckIn: () => void;
  onCheckOut: () => void;
}

export default function TimerCard({ today, busy, onCheckIn, onCheckOut }: Props) {
  const { attendance, schedule, targetMinutes, status } = today;
  const running = status === 'checked_in';
  const finished = status === 'present' || status === 'short_hours';

  const live = useLiveElapsed(attendance?.checkInTime, today.serverTime, running);
  const seconds = finished ? (attendance?.totalMinutes ?? 0) * 60 : running ? live : 0;
  const targetSeconds = targetMinutes * 60;
  const pct = Math.min(100, (seconds / targetSeconds) * 100);
  const reached = seconds >= targetSeconds;

  const scheduleBadge =
    schedule.dayCategory === 'working_saturday' ? (
      <Badge tone="amber">Working Saturday{schedule.label ? ` · ${schedule.label}` : ''}</Badge>
    ) : schedule.isWorkingDay ? (
      <Badge tone="slate">Mon–Fri Regular</Badge>
    ) : (
      <Badge tone="slate">{schedule.dayCategory === 'holiday' ? `Holiday${schedule.label ? ` · ${schedule.label}` : ''}` : 'Weekend Off'}</Badge>
    );

  const barColor = reached ? 'bg-emerald-500' : running ? 'bg-emerald-400' : finished ? 'bg-amber-400' : 'bg-slate-300';

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {scheduleBadge}
          <StatusBadge status={status} />
        </div>
        <p className="text-xs text-slate-500">Target {fmtHM(targetMinutes)}</p>
      </div>

      <div className="px-5 py-8 text-center">
        <div
          className={cn(
            'tabular font-mono text-6xl font-semibold tracking-tight sm:text-7xl',
            running ? 'text-emerald-600' : finished ? 'text-slate-900' : 'text-slate-300',
          )}
          aria-live="off"
          aria-label={`Time worked ${fmtClock(seconds)}`}
        >
          {fmtClock(seconds)}
        </div>
        <p className="mt-2 text-sm text-slate-500">
          {running && attendance?.checkInTime && `Checked in at ${fmtTime(attendance.checkInTime)}`}
          {finished && attendance && `${fmtTime(attendance.checkInTime)} → ${fmtTime(attendance.checkOutTime)} · ${fmtHM(attendance.totalMinutes)} worked`}
          {!running && !finished && schedule.isWorkingDay && !today.leave && 'Not checked in yet'}
        </p>

        <div className="mx-auto mt-6 max-w-lg">
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <div className={cn('h-full rounded-full transition-[width] duration-1000', barColor)} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-xs text-slate-500 tabular">
            <span>{Math.round(pct)}% of daily target</span>
            <span>{fmtClock(targetSeconds)}</span>
          </div>
        </div>

        <div className="mt-7 flex justify-center">
          {status === 'not_checked_in' || status === 'absent' ? (
            <Button variant="emerald" size="lg" onClick={onCheckIn} loading={busy}>
              <LogIn className="h-5 w-5" /> Check In
            </Button>
          ) : running ? (
            <Button variant="rose" size="lg" onClick={onCheckOut} loading={busy}>
              <LogOut className="h-5 w-5" /> Check Out
            </Button>
          ) : finished ? (
            <p className="text-sm font-medium text-slate-600">You&apos;re done for today. See you tomorrow!</p>
          ) : status === 'on_leave' ? (
            <p className="flex items-center gap-2 text-sm font-medium text-blue-700">
              <PlaneTakeoff className="h-4 w-4" /> You&apos;re on approved leave today
            </p>
          ) : (
            <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <Coffee className="h-4 w-4" /> No check-in needed today
            </p>
          )}
        </div>
        {today.leave?.leaveType === 'half_day' && <p className="mt-3 text-xs text-blue-700">Half-day leave: today&apos;s target is reduced to {fmtHM(targetMinutes)}.</p>}
      </div>
    </Card>
  );
}
