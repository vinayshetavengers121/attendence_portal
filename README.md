# Workforce Portal: Attendance, Work Timer & Daily Task Log

A full-stack internal portal for attendance, live check-in/check-out timing, daily work logs with AI stand-up summaries, leave management, and an AI team digest for admins.

- **`/server`**: Node.js, Express, TypeScript, Mongoose (MongoDB), Zod, JWT (httpOnly cookie), bcrypt, `openai` SDK
- **`/client`**: Next.js (App Router, React 19, TypeScript), Tailwind CSS v4, lucide-react

## Prerequisites

- Node.js 20+
- MongoDB running locally (`mongodb://127.0.0.1:27017`) or a MongoDB Atlas URI

## Run locally

```bash
# 1. API
cd server
cp .env.example .env          # edit MONGODB_URI / JWT_SECRET / AI_* if needed
npm install
npm run seed                  # wipes and re-creates demo data
npm run dev                   # http://localhost:4000

# 2. Web app (second terminal)
cd client
cp .env.example .env.local
npm install
npm run dev                   # http://localhost:3000
```

Open http://localhost:3000 and use the **Demo Employee** / **Demo Admin** buttons, or sign in manually:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@company.com` | `Admin@123` |
| Employee | `alex@company.com`, `priya@company.com`, `rahul@company.com`, `sara@company.com` | `User@123` |

The demo employee is **Sara**, who has not checked in yet and has a pending leave request, so you can try check-in right away. Alex and Priya are already checked in, so the admin roster shows live timers. Rahul has an approved leave in the recent past.

> `npm run seed` **deletes all existing data** in the configured database. Re-run it whenever you want a fresh demo state.

## AI configuration

Set these in `server/.env`. Any OpenAI-compatible endpoint works.

```env
AI_API_KEY=sk-...
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
```

The server asks for strict JSON-schema output, falls back to plain JSON mode for providers without schema support, and validates every response with Zod. If `AI_API_KEY` is empty, or a call fails, it uses a built-in rule-based summariser. The UI notes when this happened, so everything works offline.

## How the main rules are implemented

- **Server-side time only.** `checkInTime` and `checkOutTime` are set with the server clock. The UI timer is `now − checkInTime`, corrected by the offset between server and browser clocks, so it survives refreshes and works across devices.
- **No duplicate check-ins.** A unique `{ userId, date }` index plus an explicit check. Check-in is refused on non-working days and on approved-leave days.
- **Day classification.** `present` if total minutes ≥ the daily target (480 by default; halved on an approved half-day), otherwise `short_hours`.
- **Working days.** Mon–Fri by default. Admins can mark any Saturday as a Working Saturday (with a label), and any weekday as a holiday. Overrides live in `WorkSchedule`; dates without an override use the defaults.
- **Leaves.** Applying checks the balance, overlaps and working-day count. Approving deducts the balance atomically and marks working days in the range as `on_leave`. A half day counts as 0.5 casual leave.
- **Company timezone.** "Today", weeks and lateness use `COMPANY_TIMEZONE` (default `Asia/Kolkata`) on the server. Set `NEXT_PUBLIC_COMPANY_TIMEZONE` to the same value in the client.
- **AI digest.** Attendance facts (late, short hours, absences, pending leaves) are computed deterministically on the server and handed to the model to phrase, so the numbers are never invented. "Late" means checking in after `LATE_CHECKIN_AFTER` (default `10:00`).

## API overview

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Attendance | `GET /api/attendance/today`, `POST /api/attendance/check-in`, `POST /api/attendance/check-out`, `GET /api/attendance/my-week?startDate=` |
| Tasks | `GET /api/tasks/today`, `POST /api/tasks/today`, `POST /api/tasks/ai-summarize` |
| Leaves | `GET /api/leaves/my`, `POST /api/leaves` |
| Admin | `GET /api/admin/attendance?date=`, `GET /api/admin/calendar?month=`, `PATCH /api/admin/calendar/saturday`, `PATCH /api/admin/calendar/holiday` (extra), `GET /api/admin/leaves`, `PATCH /api/admin/leaves/:id`, `POST /api/admin/ai-digest` |

## Production notes

- Set a strong `JWT_SECRET` and `NODE_ENV=production`. The auth cookie is then `Secure`.
- The cookie is `SameSite=Lax`, which suits a client and API on the same site (for example `app.example.com` and `api.example.com`). For fully cross-site hosting you would need `SameSite=None; Secure`, or a reverse proxy that serves both under one origin.
- Set `CLIENT_ORIGIN` on the server to the exact web origin (comma-separate several).
- Build with `npm run build && npm start` in each folder.

## Project layout

```
server/src
  config.ts  app.ts  index.ts  seed.ts
  models/        User, WorkSchedule, Attendance, DailyTaskLog, LeaveRequest
  middleware/    auth (JWT + RBAC), error
  routes/        auth, attendance, tasks, leaves, admin
  services/      ai (LLM + fallback), schedule, attendance (status rules), digest
  utils/         dates (timezone helpers), http
client/src
  app/           login, (app)/dashboard, (app)/leaves, (app)/admin, admin/calendar, admin/leaves
  components/    Shell, TimerCard, TaskLogCard, WeekStrip, AdminRoster, DigestPanel, ui
  hooks/         useLiveTimer
  context/       AuthContext
  lib/           api, types, format
```
