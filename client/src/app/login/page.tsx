'use client';

import { Clock, Eye, EyeOff, ShieldCheck, Sparkles, User as UserIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { Button, ErrorNote, Field, inputCls } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { errMsg } from '@/lib/api';

const DEMO = {
  employee: { email: 'sara@company.com', password: 'User@123' },
  admin: { email: 'admin@company.com', password: 'Admin@123' },
};

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'form' | 'employee' | 'admin' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) router.replace(user.role === 'admin' ? '/admin' : '/dashboard');
  }, [user, loading, router]);

  async function submit(e: string, p: string, who: 'form' | 'employee' | 'admin') {
    setBusy(who);
    setError(null);
    try {
      const u = await login(e, p);
      router.replace(u.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      setError(errMsg(err));
      setBusy(null);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(email, password, 'form');
  };

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-slate-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-2 text-lg font-semibold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500">
            <Clock className="h-5 w-5" />
          </span>
          Workforce Portal
        </div>
        <div>
          <h1 className="max-w-md text-4xl font-semibold leading-tight tracking-tight">Know who&apos;s working, what they shipped, and what&apos;s blocking them.</h1>
          <p className="mt-4 max-w-md text-slate-400">One-click check-in on a server-verified clock, a daily task log that writes its own stand-up, and a team digest for managers.</p>
        </div>
        <p className="flex items-center gap-2 text-sm text-slate-400">
          <Sparkles className="h-4 w-4 text-blue-400" /> AI summaries with an offline fallback
        </p>
      </section>

      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use your company email to continue.</p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <Field label="Email">
              <input className={inputCls} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
            </Field>
            <Field label="Password">
              <div className="relative">
                <input
                  className={`${inputCls} pr-11`}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>
            <ErrorNote message={error} />
            <Button type="submit" className="w-full" loading={busy === 'form'} disabled={busy !== null}>
              Sign in
            </Button>
          </form>

          <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
            <span className="h-px flex-1 bg-slate-200" /> Demo access <span className="h-px flex-1 bg-slate-200" />
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" onClick={() => submit(DEMO.employee.email, DEMO.employee.password, 'employee')} loading={busy === 'employee'} disabled={busy !== null}>
              <UserIcon className="h-4 w-4" /> Demo Employee
            </Button>
            <Button variant="outline" onClick={() => submit(DEMO.admin.email, DEMO.admin.password, 'admin')} loading={busy === 'admin'} disabled={busy !== null}>
              <ShieldCheck className="h-4 w-4" /> Demo Admin
            </Button>
          </div>
          <p className="mt-3 text-center text-xs text-slate-400">Requires the database to be seeded (npm run seed).</p>
        </div>
      </section>
    </main>
  );
}