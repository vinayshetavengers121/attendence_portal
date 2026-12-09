'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ATTENDANCE_CHANGED } from '@/components/Shell';
import TaskLogCard, { TaskLogHandle } from '@/components/TaskLogCard';
import TimerCard from '@/components/TimerCard';
import { Button, ErrorNote, Modal, PageTitle, Spinner } from '@/components/ui';
import WeekStrip from '@/components/WeekStrip';
import { useAuth } from '@/context/AuthContext';
import { api, errMsg } from '@/lib/api';
import type { TodayResponse } from '@/lib/types';

export default function DashboardPage() {
  const { user } = useAuth();
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [remind, setRemind] = useState(false);
  const [weekKey, setWeekKey] = useState(0);
  const logRef = useRef<TaskLogHandle>(null);

  const load = useCallback(async () => {
    try {
      setToday(await api<TodayResponse>('/attendance/today'));
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const changed = useCallback(async () => {
    await load();
    setWeekKey((k) => k + 1);
    window.dispatchEvent(new Event(ATTENDANCE_CHANGED));
  }, [load]);

  async function checkIn() {
    setBusy(true);
    setError(null);
    try {
      await api('/attendance/check-in', { method: 'POST' });
      await changed();
    } catch (e) {
      setError(errMsg(e));
      await load(); // e.g. "already checked in" from another device: resync
    } finally {
      setBusy(false);
    }
  }

  async function checkOut() {
    setRemind(false);
    setBusy(true);
    setError(null);
    try {
      await api('/attendance/check-out', { method: 'POST' });
      await changed();
    } catch (e) {
      setError(errMsg(e));
      await load();
    } finally {
      setBusy(false);
    }
  }

  /** Check-out nudges the employee to log tasks first if nothing has been submitted. */
  const requestCheckOut = () => (today && !today.hasTaskLog ? setRemind(true) : void checkOut());

  const firstName = user?.name.split(' ')[0] ?? '';

  return (
    <>
      <PageTitle title={`Hello, ${firstName}`} subtitle="Track your day, log your work, and keep an eye on your week." />
      <div className="space-y-6">
        <ErrorNote message={error} />
        {!today ? (
          !error && <Spinner />
        ) : (
          <TimerCard today={today} busy={busy} onCheckIn={checkIn} onCheckOut={requestCheckOut} />
        )}

        {today?.status === 'checked_in' && !today.hasTaskLog && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">Don&apos;t forget to log today&apos;s tasks before you check out.</p>
        )}
        {(today?.status === 'present' || today?.status === 'short_hours') && !today.hasTaskLog && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">You checked out without a task log. You can still add it below.</p>
        )}

        <TaskLogCard
          ref={logRef}
          onSaved={(has) => setToday((t) => (t ? { ...t, hasTaskLog: has } : t))}
        />
        <WeekStrip refreshKey={weekKey} />
      </div>

      <Modal open={remind} onClose={() => setRemind(false)} title="Log today's work first?">
        <p className="text-sm text-slate-600">You haven&apos;t submitted any tasks for today. It only takes a minute and keeps your manager&apos;s digest accurate.</p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => void checkOut()}>
            Check out anyway
          </Button>
          <Button
            onClick={() => {
              setRemind(false);
              logRef.current?.scrollIntoView();
            }}
          >
            Add tasks now
          </Button>
        </div>
      </Modal>
    </>
  );
}
