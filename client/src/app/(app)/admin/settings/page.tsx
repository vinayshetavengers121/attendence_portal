'use client';

import { Pencil, Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Modal, PageTitle, Spinner, inputCls } from '@/components/ui';
import { api, errMsg } from '@/lib/api';

interface LeaveTypeRow {
  id: string;
  code: string;
  name: string;
  yearlyQuota: number;
  isPaid: boolean;
  allowHalfDay: boolean;
  carryForward: boolean;
  carryForwardCap: number | null;
  medicalNoteAfterDays: number | null;
  isActive: boolean;
}

export default function SettingsPage() {
  const [types, setTypes] = useState<LeaveTypeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LeaveTypeRow | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ leaveTypes: LeaveTypeRow[] }>('/admin/leave-types');
      setTypes(r.leaveTypes);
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
        title="Settings"
        subtitle="The rules of your organisation. Change them here and every screen follows."
        action={
          <Button
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add leave type
          </Button>
        }
      />
      <div className="space-y-6">
        <ErrorNote message={error} />

        <Card>
          <CardHeader title="Leave types and carry-forward" />
          {!types ? (
            !error && <Spinner />
          ) : types.length === 0 ? (
            <Empty>No leave types yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Leave type</th>
                    <th className="px-5 py-3 font-medium">Days per year</th>
                    <th className="px-5 py-3 font-medium">Paid</th>
                    <th className="px-5 py-3 font-medium">Half day</th>
                    <th className="px-5 py-3 font-medium">Carry forward</th>
                    <th className="px-5 py-3 font-medium">Medical note after</th>
                    <th className="px-5 py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {types.map((t) => (
                    <tr key={t.id} className={t.isActive ? '' : 'opacity-60'}>
                      <td className="px-5 py-3 font-medium">
                        {t.name} <span className="ml-1 text-xs font-normal text-slate-400">{t.code}</span>
                        {!t.isActive && (
                          <span className="ml-2">
                            <Badge tone="slate">Switched off</Badge>
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 tabular">{t.isPaid ? t.yearlyQuota : 'No limit'}</td>
                      <td className="px-5 py-3">{t.isPaid ? 'Paid' : 'Unpaid'}</td>
                      <td className="px-5 py-3">{t.allowHalfDay ? 'Yes' : 'No'}</td>
                      <td className="px-5 py-3">{!t.carryForward ? 'No' : t.carryForwardCap == null ? 'All unused days' : `Up to ${t.carryForwardCap} days`}</td>
                      <td className="px-5 py-3">{t.medicalNoteAfterDays == null ? 'Never' : `${t.medicalNoteAfterDays} day(s)`}</td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          variant="outline"
                          onClick={() => {
                            setEditing(t);
                            setOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" /> Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <p className="text-sm font-medium">Holiday calendar</p>
          <p className="mt-1 text-sm text-slate-500">Festival, government and company holidays for each company will be managed here in the next part.</p>
        </Card>
      </div>

      <LeaveTypeModal
        open={open}
        editing={editing}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false);
          void load();
        }}
      />
    </>
  );
}

function LeaveTypeModal({ open, editing, onClose, onDone }: { open: boolean; editing: LeaveTypeRow | null; onClose: () => void; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [quota, setQuota] = useState('0');
  const [isPaid, setPaid] = useState(true);
  const [allowHalfDay, setHalf] = useState(true);
  const [carryForward, setCarry] = useState(false);
  const [cap, setCap] = useState('');
  const [medical, setMedical] = useState('');
  const [isActive, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Each time the box opens: fill it from the leave type being edited, or start empty.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setCode(editing?.code ?? '');
    setName(editing?.name ?? '');
    setQuota(String(editing?.yearlyQuota ?? 0));
    setPaid(editing?.isPaid ?? true);
    setHalf(editing?.allowHalfDay ?? true);
    setCarry(editing?.carryForward ?? false);
    setCap(editing?.carryForwardCap == null ? '' : String(editing.carryForwardCap));
    setMedical(editing?.medicalNoteAfterDays == null ? '' : String(editing.medicalNoteAfterDays));
    setActive(editing?.isActive ?? true);
  }, [open, editing]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = {
        name,
        yearlyQuota: Number(quota),
        isPaid,
        allowHalfDay,
        carryForward,
        carryForwardCap: carryForward && cap.trim() !== '' ? Number(cap) : null,
        medicalNoteAfterDays: medical.trim() !== '' ? Number(medical) : null,
      };
      if (editing) await api(`/admin/leave-types/${editing.id}`, { method: 'PATCH', body: { ...body, isActive } });
      else await api('/admin/leave-types', { method: 'POST', body: { ...body, code } });
      onDone();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? `Edit ${editing.name}` : 'Add leave type'}>
      <form onSubmit={submit} className="space-y-4">
        {!editing && (
          <Field label="Code" hint="Short key, lowercase letters, numbers and underscores. It cannot be changed later. Example: maternity">
            <input className={inputCls} required minLength={2} maxLength={30} value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
        )}
        <Field label="Name">
          <input className={inputCls} required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Days per year" hint="Steps of half a day, for example 7.5. Ignored for unpaid leave.">
          <input className={inputCls} type="number" min={0} max={366} step={0.5} required value={quota} onChange={(e) => setQuota(e.target.value)} />
        </Field>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={isPaid} onChange={(e) => setPaid(e.target.checked)} />
            Paid leave (limited by the yearly days). Untick for unpaid leave with no limit.
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={allowHalfDay} onChange={(e) => setHalf(e.target.checked)} />
            Allow half day
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={carryForward} onChange={(e) => setCarry(e.target.checked)} />
            Carry unused days into next year
          </label>
        </div>
        {carryForward && (
          <Field label="Most days that can be carried forward" hint="Leave empty to carry all unused days.">
            <input className={inputCls} type="number" min={0} max={366} step={0.5} value={cap} onChange={(e) => setCap(e.target.value)} placeholder="All unused days" />
          </Field>
        )}
        <Field label="Ask for a medical note when longer than (days)" hint="Leave empty to never ask.">
          <input className={inputCls} type="number" min={1} max={366} step={1} value={medical} onChange={(e) => setMedical(e.target.value)} placeholder="Never" />
        </Field>
        {editing && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={isActive} onChange={(e) => setActive(e.target.checked)} />
            Available to employees (untick to switch this leave type off)
          </label>
        )}
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" loading={busy}>
            {editing ? 'Save changes' : 'Add leave type'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}