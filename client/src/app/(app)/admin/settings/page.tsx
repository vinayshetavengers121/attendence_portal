'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Modal, PageTitle, Spinner, inputCls } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import { companyToday, fmtRange } from '@/lib/format';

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

interface HolidayRow {
  id: string;
  date: string;
  name: string;
  type: string;
  companyId: string | null;
  isActive: boolean;
}

interface CompanyRow {
  id: string;
  name: string;
  isActive: boolean;
}

const HOLIDAY_KINDS = [
  { value: 'festival', label: 'Festival' },
  { value: 'government', label: 'Government' },
  { value: 'company', label: 'Company' },
  { value: 'other', label: 'Other' },
];
const kindLabel = (v: string) => HOLIDAY_KINDS.find((k) => k.value === v)?.label ?? v;

/** A small tick box that shows or hides the switched-off rows. */
function ShowOffToggle({ checked, onChange, count }: { checked: boolean; onChange: (v: boolean) => void; count: number }) {
  if (count === 0 && !checked) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-slate-600">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      Show switched off ({count})
    </label>
  );
}

export default function SettingsPage() {
  const [types, setTypes] = useState<LeaveTypeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LeaveTypeRow | null>(null);
  const [showOff, setShowOff] = useState(false);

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

  const offCount = (types ?? []).filter((t) => !t.isActive).length;
  const shown = (types ?? []).filter((t) => showOff || t.isActive);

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
          <CardHeader title="Leave types and carry-forward" action={<ShowOffToggle checked={showOff} onChange={setShowOff} count={offCount} />} />
          {!types ? (
            !error && <Spinner />
          ) : shown.length === 0 ? (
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
                  {shown.map((t) => (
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

        <HolidaysCard />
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

/* ------------------------------- Holidays ------------------------------- */

function HolidaysCard() {
  const thisYear = Number(companyToday().slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [holidays, setHolidays] = useState<HolidayRow[] | null>(null);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<HolidayRow | null>(null);
  const [showOff, setShowOff] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ holidays: HolidayRow[] }>(`/admin/holidays?year=${year}`);
      setHolidays(r.holidays);
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [year]);

  useEffect(() => {
    setHolidays(null);
    void load();
  }, [load]);

  useEffect(() => {
    api<{ companies: CompanyRow[] }>('/admin/org')
      .then((r) => setCompanies(r.companies))
      .catch((e) => setError(errMsg(e)));
  }, []);

  const companyName = (id: string | null) => (id ? (companies.find((c) => c.id === id)?.name ?? 'Unknown company') : 'All companies');
  const years = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];

  const offCount = (holidays ?? []).filter((h) => !h.isActive).length;
  const shown = (holidays ?? []).filter((h) => showOff || h.isActive);

  async function remove(h: HolidayRow) {
    const ok = window.confirm(`Delete "${h.name}" on ${fmtRange(h.date, h.date)}?\n\nThis removes it completely. To keep a record instead, use Edit and switch it off.`);
    if (!ok) return;
    try {
      await api(`/admin/holidays/${h.id}`, { method: 'DELETE' });
      await load();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  return (
    <>
      <Card>
        <CardHeader
          title="Holiday calendar"
          action={
            <div className="flex items-center gap-3">
              <ShowOffToggle checked={showOff} onChange={setShowOff} count={offCount} />
              <select className={`${inputCls} w-auto`} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <Button
                onClick={() => {
                  setEditing(null);
                  setOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Add holiday
              </Button>
            </div>
          }
        />
        <div className="px-5 pb-2 text-sm text-slate-500">Festival, government and company holidays. A holiday for one company overrides a holiday for all companies on the same date.</div>
        <div className="px-5">
          <ErrorNote message={error} />
        </div>
        {!holidays ? (
          !error && <Spinner />
        ) : shown.length === 0 ? (
          <Empty>No holidays added for {year} yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Holiday</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Applies to</th>
                  <th className="px-5 py-3 font-medium"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((h) => (
                  <tr key={h.id} className={h.isActive ? '' : 'opacity-60'}>
                    <td className="px-5 py-3 whitespace-nowrap">{fmtRange(h.date, h.date)}</td>
                    <td className="px-5 py-3 font-medium">
                      {h.name}
                      {!h.isActive && (
                        <span className="ml-2">
                          <Badge tone="slate">Switched off</Badge>
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3">{kindLabel(h.type)}</td>
                    <td className="px-5 py-3">{companyName(h.companyId)}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="outline"
                          onClick={() => {
                            setEditing(h);
                            setOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" /> Edit
                        </Button>
                        <Button variant="outline" onClick={() => void remove(h)}>
                          <Trash2 className="h-4 w-4" /> Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <HolidayModal
        open={open}
        editing={editing}
        companies={companies}
        defaultYear={year}
        companyName={companyName}
        onClose={() => setOpen(false)}
        onDone={(savedYear) => {
          setOpen(false);
          if (savedYear !== year) setYear(savedYear);
          else void load();
        }}
      />
    </>
  );
}

function HolidayModal({
  open,
  editing,
  companies,
  defaultYear,
  companyName,
  onClose,
  onDone,
}: {
  open: boolean;
  editing: HolidayRow | null;
  companies: CompanyRow[];
  defaultYear: number;
  companyName: (id: string | null) => string;
  onClose: () => void;
  onDone: (year: number) => void;
}) {
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('festival');
  const [companyId, setCompanyId] = useState('');
  const [isActive, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDate(editing?.date ?? `${defaultYear}-01-01`);
    setName(editing?.name ?? '');
    setType(editing?.type ?? 'festival');
    setCompanyId(editing?.companyId ?? '');
    setActive(editing?.isActive ?? true);
  }, [open, editing, defaultYear]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await api(`/admin/holidays/${editing.id}`, { method: 'PATCH', body: { name, type, isActive } });
        onDone(Number(editing.date.slice(0, 4)));
      } else {
        await api('/admin/holidays', { method: 'POST', body: { date, name, type, companyId: companyId || null } });
        onDone(Number(date.slice(0, 4)));
      }
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? `Edit ${editing.name}` : 'Add holiday'}>
      <form onSubmit={submit} className="space-y-4">
        {editing ? (
          <p className="text-sm text-slate-600">
            {fmtRange(editing.date, editing.date)} · {companyName(editing.companyId)}
            <span className="block text-xs text-slate-400">To move a holiday to another date or company, delete this one and add a new one.</span>
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <input type="date" required className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Applies to">
              <select className={inputCls} value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                <option value="">All companies</option>
                {companies
                  .filter((c) => c.isActive)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        )}
        <Field label="Holiday name">
          <input className={inputCls} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Example: Republic Day" />
        </Field>
        <Field label="Type">
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
            {HOLIDAY_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
        {editing && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={isActive} onChange={(e) => setActive(e.target.checked)} />
            Active (untick to switch this holiday off)
          </label>
        )}
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" loading={busy}>
            {editing ? 'Save changes' : 'Add holiday'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ----------------------------- Leave types ----------------------------- */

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