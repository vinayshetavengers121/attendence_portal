'use client';

import { useState } from 'react';
import { api, errMsg } from '@/lib/api';

export default function AnnouncementsPage() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  async function send() {
    setSending(true);
    setMessage('');
    try {
      const res = await api<{ sent: number }>('/announcements', { method: 'POST', body: { title, body } });
      setMessage(`Sent to ${res.sent} people.`);
      setTitle('');
      setBody('');
    } catch (e) {
      setMessage(errMsg(e));
    } finally {
      setSending(false);
    }
  }

  const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Announcements</h1>
      <p className="text-slate-500">Send a message to every active employee&apos;s notification bell.</p>
      <input className={field} placeholder="Title" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className={field} placeholder="Message (optional)" rows={4} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} />
      <button
        className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
        disabled={sending || title.trim().length < 3}
        onClick={send}
      >
        {sending ? 'Sending...' : 'Send announcement'}
      </button>
      {message && <p>{message}</p>}
    </div>
  );
}