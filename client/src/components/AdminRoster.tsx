'use client';

import { Check, Minus } from 'lucide-react';
import { useState } from 'react';
import { useLiveElapsed } from '@/hooks/useLiveTimer';
import { fmtClock, fmtHM, fmtTime } from '@/lib/format';
import type { RosterRow } from '@/lib/types';
import { Card, CardHeader, Empty, StatusBadge, cn } from './ui';

const FILTERS = [
  { id: 'all', label: 'All', match: () => true },
  { id: 'checked_in', label: 'Checked in', match: (r: RosterRow) => r.status === 'checked_in' },
  { id: 'completed', label: 'Completed', match: (r: RosterRow) => r.status === 'present' || r.status === 'short_hours' },
  { id: 'on_leave', label: 'On leave', match: (r: RosterRow) => r.status === 'on_leave' },
  { id: 'missing', label: 'Not checked in', match: (r: RosterRow) => ['not_checked_in', 'absent', 'missed_checkout'].includes(r.status) },
];

function Elapsed({ row, serverTime }: { row: RosterRow; serverTime: string }) {
  const running = row.status === 'checked_in';
  const secs = useLiveElapsed(row.checkInTime, serverTime, running);
  if (running) return <span className="tabular font-mono text-emerald-700">{fmtClock(secs)}</span>;
  if (row.checkOutTime) return <span className="tabular">{fmtHM(row.totalMinutes)}</span>;
  return <span className="text-slate-400">–</span>;
}

export default function AdminRoster({ rows, serverTime }: { rows: RosterRow[]; serverTime: string }) {
  const [filter, setFilter] = useState('all');
  const active = FILTERS.find((f) => f.id === filter) ?? FILTERS[0];
  const shown = rows.filter(active.match);

  return (
    <Card>
      <CardHeader
        title="Daily roster"
        action={
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter roster">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn('rounded-full px-3 py-1 text-xs font-medium transition-colors', filter === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
              >
                {f.label}
                <span className="ml-1 opacity-70">{rows.filter(f.match).length}</span>
              </button>
            ))}
          </div>
        }
      />
      {shown.length === 0 ? (
        <Empty>No one matches this filter.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Employee</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">In</th>
                <th className="px-5 py-3 font-medium">Out</th>
                <th className="px-5 py-3 font-medium">Elapsed / Total</th>
                <th className="px-5 py-3 font-medium">Task log</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((r) => (
                <tr key={r.userId}>
                  <td className="px-5 py-3">
                    <p className="font-medium">{r.name}</p>
                    <p className="text-xs text-slate-500">{r.designation || r.department}</p>
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="tabular px-5 py-3">{fmtTime(r.checkInTime)}</td>
                  <td className="tabular px-5 py-3">{fmtTime(r.checkOutTime)}</td>
                  <td className="px-5 py-3">
                    <Elapsed row={r} serverTime={serverTime} />
                  </td>
                  <td className="px-5 py-3">
                    {r.hasTaskLog ? <Check className="h-4 w-4 text-emerald-600" aria-label="Submitted" /> : <Minus className="h-4 w-4 text-slate-300" aria-label="Not submitted" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
