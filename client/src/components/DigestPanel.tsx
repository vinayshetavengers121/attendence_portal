'use client';

import { AlertTriangle, CalendarClock, CheckCircle2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api, errMsg } from '@/lib/api';
import { addDays, fmtRange, weekStartOf } from '@/lib/format';
import type { DigestResponse } from '@/lib/types';
import { Badge, Button, Card, CardHeader, ErrorNote, cn } from './ui';

function Section({ title, icon, tone, items, empty }: { title: string; icon: React.ReactNode; tone: string; items: string[]; empty: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <h3 className={cn('flex items-center gap-2 text-sm font-semibold', tone)}>
        {icon} {title}
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          {items.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function DigestPanel({ date }: { date: string }) {
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DigestResponse | null>(null);

  // A "week" is Mon–Sat, matching the company's possible working days.
  const range = mode === 'day' ? { startDate: date, endDate: date } : { startDate: weekStartOf(date), endDate: addDays(weekStartOf(date), 5) };

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      setResult(await api<DigestResponse>('/admin/ai-digest', { method: 'POST', body: range }));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="AI Team Digest"
        subtitle={`Based on task logs and attendance for ${fmtRange(range.startDate, range.endDate)}`}
        action={
          <div className="flex items-center gap-2">
            <div className="inline-flex overflow-hidden rounded-lg border border-slate-200" role="group" aria-label="Digest period">
              {(['day', 'week'] as const).map((m) => (
                <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={cn('px-3 py-1.5 text-xs font-medium', mode === m ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50')}>
                  {m === 'day' ? 'Day' : 'Week (Mon–Sat)'}
                </button>
              ))}
            </div>
            <Button variant="blue" size="sm" onClick={generate} loading={busy}>
              <Sparkles className="h-4 w-4" /> Generate AI Team Digest
            </Button>
          </div>
        }
      />
      <div className="space-y-4 p-5">
        <ErrorNote message={error} />
        {!result && !busy && !error && <p className="text-sm text-slate-500">Pick a date above, choose Day or Week, then generate a summary of accomplishments, blockers and attendance highlights.</p>}
        {result && (
          <>
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">{fmtRange(result.period.startDate, result.period.endDate)}</p>
              <p className="mt-1 text-base font-medium text-slate-900">{result.digest.headline}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone="emerald">{result.stats.presentDays} present days</Badge>
                <Badge tone="amber">{result.stats.lateCheckIns} late check-ins</Badge>
                <Badge tone="amber">{result.stats.shortHoursDays} short-hours days</Badge>
                <Badge tone="rose">{result.stats.absences} absences</Badge>
                <Badge tone="blue">{result.stats.pendingLeaves} pending leaves</Badge>
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <Section title="Key Accomplishments" tone="text-emerald-700" icon={<CheckCircle2 className="h-4 w-4" />} items={result.digest.accomplishments} empty="No completed work logged in this period." />
              <Section title="Blockers & Risks" tone="text-rose-700" icon={<AlertTriangle className="h-4 w-4" />} items={result.digest.blockers} empty="No active blockers reported." />
              <Section title="Attendance Highlights" tone="text-amber-700" icon={<CalendarClock className="h-4 w-4" />} items={result.digest.attendanceHighlights} empty="No attendance anomalies." />
            </div>
            {result.source === 'fallback' && <p className="text-xs text-slate-500">Generated without an AI model (no AI_API_KEY configured), so this is a plain rule-based summary.</p>}
          </>
        )}
      </div>
    </Card>
  );
}
