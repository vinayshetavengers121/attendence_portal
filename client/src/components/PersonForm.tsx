'use client';

import { useEffect, useState } from 'react';
import { Button, ErrorNote, Field, Modal, inputCls } from '@/components/ui';
import { api, errMsg } from '@/lib/api';
import type { AccessLevel, AdminUser, OrgResponse } from '@/lib/types';

export const ACCESS_LEVELS: AccessLevel[] = ['employee', 'team_lead', 'manager', 'executive', 'group_head', 'hr'];

export const ACCESS_LABEL: Record<AccessLevel, string> = {
  employee: 'Employee',
  team_lead: 'Team Leader',
  manager: 'Manager',
  executive: 'Executive (CFO / CMO)',
  group_head: 'Group Head (CEO)',
  hr: 'HR',
};

/** Leaders who sit above both companies, so anyone in the group may report to them. */
const GROUP_LEVELS: AccessLevel[] = ['group_head', 'executive'];

function canBeBossFor(boss: AdminUser, companyId: string) {
  return !companyId || boss.companyId === companyId || GROUP_LEVELS.includes(boss.accessLevel);
}

interface Props {
  open: boolean;
  /** null = add a new person, otherwise edit this person. */
  person: AdminUser | null;
  org: OrgResponse;
  users: AdminUser[];
  onClose: () => void;
  onSaved: () => void;
}

export default function PersonForm({ open, person, org, users, onClose, onSaved }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [jobTitleId, setJobTitleId] = useState('');
  const [reportsTo, setReportsTo] = useState('');
  const [accessLevel, setAccessLevel] = useState<AccessLevel>('employee');
  const [hours, setHours] = useState('8');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Start fresh (or filled in with the person's details) every time the form opens.
  useEffect(() => {
    if (!open) return;
    setName(person?.name ?? '');
    setEmail(person?.email ?? '');
    setPassword('');
    setCompanyId(person?.companyId ?? '');
    setDepartmentId(person?.departmentId ?? '');
    setJobTitleId(person?.jobTitleId ?? '');
    setReportsTo(person?.reportsTo ?? '');
    setAccessLevel(person?.accessLevel ?? 'employee');
    setHours(String((person?.dailyTargetMinutes ?? 480) / 60));
    setError(null);
  }, [open, person]);

  // Each list only shows what belongs to the choice above it (keeping the current value even if it was deactivated).
  const companies = org.companies.filter((c) => c.isActive || c.id === companyId);
  const departments = org.departments.filter((d) => d.companyId === companyId && (d.isActive || d.id === departmentId));
  const jobTitles = org.jobTitles.filter((t) => t.departmentId === departmentId && (t.isActive || t.id === jobTitleId));
  // Bosses come from the same company, plus group-level leaders. The current boss stays visible so a wrong one can be spotted and changed.
  const bosses = users.filter((u) => u.id !== person?.id && ((u.isActive && canBeBossFor(u, companyId)) || u.id === reportsTo));
  const currentBoss = users.find((u) => u.id === reportsTo);
  const bossIsInvalid = !!currentBoss && (!currentBoss.isActive || !canBeBossFor(currentBoss, companyId));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const h = Number(hours);
    if (!name.trim()) return setError('Please enter a name.');
    if (!person && !email.trim()) return setError('Please enter an email address.');
    if (!person && password.length < 8) return setError('The password must be at least 8 characters, with a letter and a number.');
    if (!Number.isFinite(h) || h < 1 || h > 16) return setError('Daily target must be between 1 and 16 hours.');

    const fields = {
      name: name.trim(),
      companyId: companyId || null,
      departmentId: departmentId || null,
      jobTitleId: jobTitleId || null,
      reportsTo: reportsTo || null,
      accessLevel,
      dailyTargetMinutes: Math.round(h * 60),
    };

    setSaving(true);
    try {
      if (person) await api(`/admin/users/${person.id}`, { method: 'PATCH', body: fields });
      else await api('/admin/users', { method: 'POST', body: { ...fields, email: email.trim(), password } });
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={person ? `Edit ${person.name}` : 'Add person'}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya Sharma" />
        </Field>

        {person ? (
          <Field label="Email" hint="The email cannot be changed after the account is created.">
            <input className={inputCls} value={email} disabled />
          </Field>
        ) : (
          <>
            <Field label="Email">
              <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
            </Field>
            <Field label="Temporary password" hint="At least 8 characters, with a letter and a number. Share it with the person privately.">
              <input className={inputCls} type="text" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
            </Field>
          </>
        )}

        <Field label="Company">
          <select
            className={inputCls}
            value={companyId}
            onChange={(e) => {
              const next = e.target.value;
              setCompanyId(next);
              setDepartmentId('');
              setJobTitleId('');
              if (currentBoss && !canBeBossFor(currentBoss, next)) setReportsTo('');
            }}
          >
            <option value="">No company</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Department">
          <select
            className={inputCls}
            value={departmentId}
            disabled={!companyId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setJobTitleId('');
            }}
          >
            <option value="">{companyId ? 'No department' : 'Choose a company first'}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Job title">
          <select className={inputCls} value={jobTitleId} disabled={!departmentId} onChange={(e) => setJobTitleId(e.target.value)}>
            <option value="">{departmentId ? 'No job title' : 'Choose a department first'}</option>
            {jobTitles.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Reports to"
          hint={
            companyId
              ? 'Shows people in the same company, plus the CEO and executives. Leave requests go to this person first.'
              : 'Leave requests go to this person first. Choose a company to narrow this list.'
          }
        >
          <select className={inputCls} value={reportsTo} onChange={(e) => setReportsTo(e.target.value)}>
            <option value="">Nobody</option>
            {bosses.map((u) => {
              const wrong = u.id === reportsTo && bossIsInvalid;
              const group = GROUP_LEVELS.includes(u.accessLevel) && u.companyId !== companyId;
              return (
                <option key={u.id} value={u.id}>
                  {`${u.name} — ${u.designation || ACCESS_LABEL[u.accessLevel]}${group ? ' (group leader)' : ''}${wrong ? ' (not allowed, please change)' : ''}`}
                </option>
              );
            })}
          </select>
        </Field>
        {bossIsInvalid && (
          <p className="-mt-2 text-xs text-amber-700">
            {currentBoss?.isActive
              ? `${currentBoss.name} works in a different company. Choose someone from the same company, or Nobody.`
              : `${currentBoss?.name} is deactivated. Choose a new boss, or Nobody.`}
          </p>
        )}

        <Field label="Access level" hint="What this person can see and approve.">
          <select className={inputCls} value={accessLevel} onChange={(e) => setAccessLevel(e.target.value as AccessLevel)}>
            {ACCESS_LEVELS.map((a) => (
              <option key={a} value={a}>
                {ACCESS_LABEL[a]}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Daily target (hours)">
          <input className={inputCls} type="number" min={1} max={16} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>

        <ErrorNote message={error} />

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {person ? 'Save changes' : 'Add person'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
