'use client';

import { Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api, errMsg } from '@/lib/api';
import type { Task, TaskLog, TaskStatus } from '@/lib/types';
import { Button, Card, CardHeader, ErrorNote, Spinner, cn, inputCls } from './ui';

const STATUSES: { value: TaskStatus; label: string; active: string }[] = [
  { value: 'completed', label: 'Completed', active: 'bg-emerald-600 text-white' },
  { value: 'in_progress', label: 'In Progress', active: 'bg-amber-500 text-white' },
  { value: 'blocked', label: 'Blocked', active: 'bg-rose-600 text-white' },
];

const blank = (): Task => ({ project: '', description: '', status: 'in_progress' });

export interface TaskLogHandle {
  scrollIntoView: () => void;
}

interface Props {
  onSaved: (hasTasks: boolean) => void;
}

const TaskLogCard = forwardRef<TaskLogHandle, Props>(function TaskLogCard({ onSaved }, ref) {
  const root = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({ scrollIntoView: () => root.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }));

  const [tasks, setTasks] = useState<Task[]>([blank()]);
  const [notes, setNotes] = useState('');
  const [summary, setSummary] = useState('');
  const [blockers, setBlockers] = useState<string[]>([]);
  const [source, setSource] = useState<'ai' | 'fallback' | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'ai' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const apply = (log: TaskLog) => {
    setTasks(log.tasks.length ? log.tasks : [blank()]);
    setNotes(log.rawNotes);
    setSummary(log.aiSummary);
    setBlockers(log.extractedBlockers);
  };

  useEffect(() => {
    api<{ log: TaskLog }>('/tasks/today')
      .then((r) => apply(r.log))
      .catch((e) => setError(errMsg(e)))
      .finally(() => setLoading(false));
  }, []);

  const edit = <T,>(setter: (v: T) => void, v: T) => {
    setter(v);
    setDirty(true);
  };
  const update = (i: number, patch: Partial<Task>) => edit(setTasks, tasks.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));
  const clean = () => tasks.map((t) => ({ ...t, project: t.project.trim() || 'General', description: t.description.trim() })).filter((t) => t.description);

  async function run(kind: 'save' | 'ai') {
    const payload = { tasks: clean(), rawNotes: notes.trim() };
    if (kind === 'ai' && !payload.tasks.length && !payload.rawNotes) {
      setError('Add at least one task or a note first.');
      return;
    }
    setBusy(kind);
    setError(null);
    try {
      if (kind === 'save') {
        const r = await api<{ log: TaskLog }>('/tasks/today', { method: 'POST', body: payload });
        apply(r.log);
        onSaved(r.log.tasks.length > 0);
      } else {
        const r = await api<{ log: TaskLog; source: 'ai' | 'fallback' }>('/tasks/ai-summarize', { method: 'POST', body: payload });
        apply(r.log);
        setSource(r.source);
        onSaved(r.log.tasks.length > 0);
      }
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div ref={root}>
      <Card>
        <CardHeader title="Today's Work Log" subtitle="Log what you worked on. Your manager sees this in the daily digest." />
        {loading ? (
          <Spinner />
        ) : (
          <div className="space-y-4 p-5">
            <ul className="space-y-3">
              {tasks.map((t, i) => (
                <li key={i} className="rounded-lg border border-slate-200 p-3">
                  <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
                    <input className={inputCls} placeholder="Project / module" value={t.project} maxLength={100} onChange={(e) => update(i, { project: e.target.value })} aria-label="Project or module" />
                    <input className={inputCls} placeholder="What did you work on?" value={t.description} maxLength={1000} onChange={(e) => update(i, { description: e.target.value })} aria-label="Task description" />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="inline-flex overflow-hidden rounded-lg border border-slate-200" role="group" aria-label="Task status">
                      {STATUSES.map((s) => (
                        <button
                          key={s.value}
                          type="button"
                          onClick={() => update(i, { status: s.value })}
                          aria-pressed={t.status === s.value}
                          className={cn('px-3 py-1.5 text-xs font-medium transition-colors', t.status === s.value ? s.active : 'bg-white text-slate-600 hover:bg-slate-50')}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => edit(setTasks, tasks.length > 1 ? tasks.filter((_, idx) => idx !== i) : [blank()])}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Remove task"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <Button variant="outline" size="sm" onClick={() => edit(setTasks, [...tasks, blank()])} disabled={tasks.length >= 30}>
              <Plus className="h-4 w-4" /> Add task
            </Button>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Notes (optional)</span>
              <textarea className={cn(inputCls, 'min-h-24')} placeholder="Anything else: context, risks, things you're waiting on…" value={notes} maxLength={5000} onChange={(e) => edit(setNotes, e.target.value)} />
            </label>

            <ErrorNote message={error} />

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={() => run('save')} loading={busy === 'save'} disabled={busy !== null}>
                Save log
              </Button>
              <Button variant="blue" onClick={() => run('ai')} loading={busy === 'ai'} disabled={busy !== null}>
                <Sparkles className="h-4 w-4" /> AI Format &amp; Summarize
              </Button>
              <span className="ml-auto text-xs text-slate-500">
                {dirty ? 'Unsaved changes' : savedAt ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <Check className="h-3.5 w-3.5" /> Saved {savedAt}
                  </span>
                ) : null}
              </span>
            </div>

            {summary && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-blue-700">
                  <Sparkles className="h-3.5 w-3.5" /> Stand-up summary
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-800">{summary}</p>
                {blockers.length > 0 && (
                  <div className="mt-3 rounded-md border border-rose-200 bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Blockers</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
                      {blockers.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {source === 'fallback' && <p className="mt-3 text-xs text-blue-700/80">Generated locally because no AI key is configured on the server.</p>}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
});

export default TaskLogCard;
