'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardHeader, ErrorNote, Field, Modal, PageTitle, Spinner, cn, inputCls } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { addMonths, companyToday, fmtDateLong, fmtMonth, monthOf } from '@/lib/format';
import type { CalendarDay } from '@/lib/types';

const HEAD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// Sunday (0) sorts last in a Monday-first grid
const colOf = (dow: number) => (dow + 6) % 7;

export default function CalendarPage() {
  const [month, setMonth] = useState(monthOf(companyToday()));
  const [days, setDays] = useState<CalendarDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CalendarDay | null>(null);
  const today = companyToday();

  const load = useCallback(async () => {
    try {
      setDays((await api<{ days: CalendarDay[] }>(`/admin/calendar?month=${month}`)).days);
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [month]);

  useEffect(() => {
    setDays(null);
    void load();
  }, [load]);

  const lead = days?.length ? colOf(days[0].dow) : 0;

  return (
    <>
      <PageTitle title="Working Calendar" subtitle="Click a Saturday to make it a Special Working Saturday, or a weekday to mark a holiday." />
      <Card>
        <CardHeader
          title={fmtMonth(month)}
          action={
            <div className="flex gap-1">
              <Button variant="outline" size="sm" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => setMonth(monthOf(today))}>
                Today
              </Button>
              <Button variant="outline" size="sm" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          }
        />
        <div className="p-4">
          <ErrorNote message={error} />
          {!days ? (
            !error && <Spinner />
          ) : (
            <>
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {HEAD.map((h) => (
                  <div key={h} className="pb-1 text-center text-xs font-medium uppercase tracking-wide text-slate-500">
                    {h}
                  </div>
                ))}
                {Array.from({ length: lead }).map((_, i) => (
                  <div key={`b${i}`} />
                ))}
                {days.map((d) => {
                  const clickable = d.dow !== 0;
                  const workSat = d.dayCategory === 'working_saturday';
                  const holiday = d.dayCategory === 'holiday';
                  return (
                    <button
                      key={d.date}
                      disabled={!clickable}
                      onClick={() => setSelected(d)}
                      className={cn(
                        'flex min-h-16 flex-col items-start rounded-lg border p-1.5 text-left transition-colors sm:min-h-24 sm:p-2',
                        workSat && 'border-amber-300 bg-amber-50 hover:bg-amber-100',
                        holiday && 'border-rose-200 bg-rose-50 hover:bg-rose-100',
                        !workSat && !holiday && d.isWorkingDay && 'border-slate-200 bg-white hover:bg-slate-50',
                        !workSat && !holiday && !d.isWorkingDay && 'border-slate-200 bg-slate-100 text-slate-500',
                        d.dow === 6 && !workSat && 'cursor-pointer hover:bg-slate-200',
                        !clickable && 'cursor-default',
                        d.date === today && 'ring-2 ring-slate-900',
                      )}
                    >
                      <span className="text-sm font-semibold tabular">{Number(d.date.slice(8))}</span>
                      {workSat && <span className="mt-auto hidden w-full truncate text-[11px] font-medium text-amber-800 sm:block">Working Sat{d.label ? ` · ${d.label}` : ''}</span>}
                      {holiday && <span className="mt-auto hidden w-full truncate text-[11px] font-medium text-rose-700 sm:block">{d.label || 'Holiday'}</span>}
                      {(workSat || holiday) && <span className={cn('mt-auto h-1.5 w-1.5 rounded-full sm:hidden', workSat ? 'bg-amber-500' : 'bg-rose-500')} />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <Badge tone="slate">Weekend off</Badge>
                <Badge tone="amber">Working Saturday</Badge>
                <Badge tone="rose">Holiday</Badge>
              </div>
            </>
          )}
        </div>
      </Card>

      {selected && (
        <DayModal
          day={selected}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null);
            void load();
          }}
        />
      )}
    </>
  );
}

function DayModal({ day, onClose, onSaved }: { day: CalendarDay; onClose: () => void; onSaved: () => void }) {
  const isSat = day.dow === 6;
  const initiallyOn = isSat ? day.dayCategory === 'working_saturday' : day.dayCategory === 'holiday';
  const [on, setOn] = useState(initiallyOn);
  const [label, setLabel] = useState(day.label);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(isSat ? '/admin/calendar/saturday' : '/admin/calendar/holiday', {
        method: 'PATCH',
        body: isSat ? { date: day.date, isWorkingDay: on, label } : { date: day.date, isHoliday: on, label },
      });
      onSaved();
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  }

  const toggleLabel = isSat ? 'Special Working Saturday' : 'Company holiday';

  return (
    <Modal open onClose={onClose} title={fmtDateLong(day.date)}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
          <div>
            <p className="text-sm font-medium">{toggleLabel}</p>
            <p className="text-xs text-slate-500">{isSat ? (on ? 'Everyone is expected to check in and log tasks.' : 'Weekend off (default).') : on ? 'No check-in expected.' : 'Regular working day.'}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            onClick={() => setOn(!on)}
            className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', on ? (isSat ? 'bg-amber-500' : 'bg-rose-500') : 'bg-slate-300')}
          >
            <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'left-[22px]' : 'left-0.5')} />
            <span className="sr-only">{toggleLabel}</span>
          </button>
        </div>
        {on && (
          <Field label="Reason / label (optional)">
            <input className={inputCls} value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} placeholder={isSat ? 'e.g. Sprint Release, Month-End Closing' : 'e.g. Diwali'} />
          </Field>
        )}
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
