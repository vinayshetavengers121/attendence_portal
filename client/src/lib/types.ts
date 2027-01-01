export type Role = 'employee' | 'admin';

/** What a person can see and approve. Separate from their job title. */
export type AccessLevel = 'employee' | 'team_lead' | 'manager' | 'executive' | 'group_head' | 'hr';

export interface LeaveBalance {
  casual: number;
  sick: number;
  earned: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  department: string;
  designation: string;
  companyId: string | null;
  departmentId: string | null;
  jobTitleId: string | null;
  reportsTo: string | null;
  accessLevel: AccessLevel;
  isActive: boolean;
  dailyTargetMinutes: number;
  leaveBalance: LeaveBalance;
}

export interface AdminUser extends User {
  createdAt: string | null;
}

export interface Company {
  id: string;
  name: string;
  code: string;
  parentId: string | null;
  isActive: boolean;
}

export interface Department {
  id: string;
  companyId: string;
  name: string;
  isActive: boolean;
}

export interface JobTitle {
  id: string;
  departmentId: string;
  name: string;
  isActive: boolean;
}

export interface OrgResponse {
  companies: Company[];
  departments: Department[];
  jobTitles: JobTitle[];
}

export type DayStatus =
  | 'checked_in'
  | 'present'
  | 'short_hours'
  | 'on_leave'
  | 'absent'
  | 'not_checked_in'
  | 'weekend_off'
  | 'holiday'
  | 'upcoming'
  | 'missed_checkout';

export type DayCategory = 'weekday' | 'working_saturday' | 'weekend_off' | 'holiday';

export interface DaySchedule {
  date: string;
  isWorkingDay: boolean;
  dayCategory: DayCategory;
  label: string;
  isOverride: boolean;
}

export interface AttendanceDto {
  date: string;
  status: DayStatus;
  checkInTime: string | null;
  checkOutTime: string | null;
  totalMinutes: number;
}

export type LeaveType = string;
export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface TodayResponse {
  date: string;
  serverTime: string;
  timezone: string;
  status: DayStatus;
  schedule: DaySchedule;
  attendance: AttendanceDto | null;
  leave: { leaveType: LeaveType; isHalfDay?: boolean; startDate: string; endDate: string } | null;
  targetMinutes: number;
  hasTaskLog: boolean;
}

export interface WeekDay extends AttendanceDto {
  dayCategory: DayCategory;
  isWorkingDay: boolean;
  label: string;
  isToday: boolean;
}

export interface WeekResponse {
  weekStart: string;
  weekEnd: string;
  today: string;
  days: WeekDay[];
}

export type TaskStatus = 'completed' | 'in_progress' | 'blocked';

export interface Task {
  project: string;
  description: string;
  status: TaskStatus;
}

export interface TaskLog {
  date: string;
  tasks: Task[];
  rawNotes: string;
  aiSummary: string;
  extractedBlockers: string[];
  submittedAt: string | null;
}

export interface LeaveRequestDto {
  id: string;
  leaveType: LeaveType;
  isHalfDay: boolean;
  needsMedicalNote: boolean;
  startDate: string;
  endDate: string;
  totalDays: number;
  reason: string;
  status: LeaveStatus;
  reviewedAt: string | null;
  createdAt: string | null;
}

export interface AdminLeaveDto extends LeaveRequestDto {
  leaveLeft: number | null;
  employee: { id: string; name: string; email: string; department: string; balance: LeaveBalance } | null;
}

export interface RosterRow extends AttendanceDto {
  userId: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  elapsedMinutes: number;
  targetMinutes: number;
  leaveType: LeaveType | null;
  hasTaskLog: boolean;
}

export interface AdminAttendanceResponse {
  date: string;
  serverTime: string;
  schedule: DaySchedule;
  kpis: { totalStaff: number; checkedInNow: number; completed: number; onLeave: number; notCheckedIn: number };
  rows: RosterRow[];
}

export interface CalendarDay extends DaySchedule {
  dow: number;
}

export interface DigestResponse {
  period: { startDate: string; endDate: string };
  source: 'ai' | 'fallback';
  digest: { headline: string; accomplishments: string[]; blockers: string[]; attendanceHighlights: string[] };
  stats: {
    headcount: number;
    workingDays: number;
    presentDays: number;
    lateCheckIns: number;
    shortHoursDays: number;
    absences: number;
    pendingLeaves: number;
  };
}

export type TeamAttendanceResponse = Omit<AdminAttendanceResponse, 'schedule'>;

export interface LeaveTypeBalance {
  code: string;
  name: string;
  isPaid: boolean;
  allowHalfDay: boolean;
  medicalNoteAfterDays: number | null;
  total: number;
  carriedIn?: number;
  used: number;
  pending: number;
  remaining: number;
}

export interface LeaveTypeOption {
  code: string;
  name: string;
  yearlyQuota: number;
  isPaid: boolean;
  allowHalfDay: boolean;
  medicalNoteAfterDays: number | null;
}

export interface TeamLeaveDto extends LeaveRequestDto {
  approverId: string | null;
  decisionNote: string;
  employee: { id: string; name: string; designation: string };
  approverName: string | null;
  canReview: boolean;
  canEscalate: boolean;
  leaveLeft: number | null;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: string | null;
}

export interface NotificationsResponse {
  unread: number;
  notifications: NotificationDto[];
}