export const TZ = "Europe/London";

export type LondonParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
};

const partsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  weekday: "short",
});

export function londonParts(date: Date): LondonParts {
  const parts = partsFormatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "0";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    second: Number(get("second")),
    weekday: get("weekday"),
  };
}

export function londonWallToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): Date {
  let utc = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let i = 0; i < 4; i += 1) {
    const parts = londonParts(new Date(utc));
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const wanted = Date.UTC(year, month - 1, day, hour, minute, second);
    const delta = wanted - asUtc;
    if (delta === 0) break;
    utc += delta;
  }
  return new Date(utc);
}

export function ymd(parts: Pick<LondonParts, "year" | "month" | "day">): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function parseYmd(value: string): { year: number; month: number; day: number } {
  const [year, month, day] = value.split("-").map(Number);
  return { year, month, day };
}

export function todayYmd(now = new Date()): string {
  return ymd(londonParts(now));
}

export function addDaysYmd(value: string, days: number): string {
  const { year, month, day } = parseYmd(value);
  const utc = londonWallToUtc(year, month, day, 12, 0, 0);
  utc.setUTCDate(utc.getUTCDate() + days);
  return ymd(londonParts(utc));
}

export function startOfDayUtc(value: string): Date {
  const { year, month, day } = parseYmd(value);
  return londonWallToUtc(year, month, day, 0, 0, 0);
}

export function endOfDayUtc(value: string): Date {
  return startOfDayUtc(addDaysYmd(value, 1));
}

export function weekdayIndexMonday(value: string): number {
  const { year, month, day } = parseYmd(value);
  const noon = londonWallToUtc(year, month, day, 12, 0, 0);
  const weekday = londonParts(noon).weekday;
  const map: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  return map[weekday] ?? 0;
}

export function startOfWeekYmd(value: string): string {
  return addDaysYmd(value, -weekdayIndexMonday(value));
}

export function startOfMonthYmd(value: string): string {
  const { year, month } = parseYmd(value);
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export function addMonthsYmd(value: string, months: number): string {
  const { year, month, day } = parseYmd(value);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  const nextYear = date.getUTCFullYear();
  const nextMonth = date.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const clamped = Math.min(day, lastDay);
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

export function daysInMonth(value: string): number {
  const { year, month } = parseYmd(value);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatMonthYear(value: string): string {
  const { year, month, day } = parseYmd(value);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    month: "long",
    year: "numeric",
  }).format(londonWallToUtc(year, month, day, 12));
}

export function formatWeekRange(value: string): string {
  const start = startOfWeekYmd(value);
  const end = addDaysYmd(start, 6);
  const startParts = parseYmd(start);
  const endParts = parseYmd(end);
  const startLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    day: "numeric",
    month: startParts.month === endParts.month ? undefined : "short",
  }).format(londonWallToUtc(startParts.year, startParts.month, startParts.day, 12));
  const endLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    year: startParts.year === endParts.year ? undefined : "numeric",
  }).format(londonWallToUtc(endParts.year, endParts.month, endParts.day, 12));
  return `${startLabel} – ${endLabel}`;
}

export function formatDayHeading(value: string): string {
  const { year, month, day } = parseYmd(value);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(londonWallToUtc(year, month, day, 12));
}

export function formatShortDay(value: string): string {
  const { year, month, day } = parseYmd(value);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    weekday: "short",
  }).format(londonWallToUtc(year, month, day, 12));
}

export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function formatTimeRange(start: Date, end: Date, allDay: boolean): string {
  if (allDay) return "All day";
  return `${formatTime(start)} – ${formatTime(end)}`;
}

export function minutesSinceMidnight(date: Date): number {
  const parts = londonParts(date);
  return parts.hour * 60 + parts.minute;
}

export function toDateInput(date: Date): string {
  return ymd(londonParts(date));
}

export function toTimeInput(date: Date): string {
  const parts = londonParts(date);
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

export function fromDateAndTime(dateValue: string, timeValue: string): Date {
  const { year, month, day } = parseYmd(dateValue);
  const [hour, minute] = timeValue.split(":").map(Number);
  return londonWallToUtc(year, month, day, hour || 0, minute || 0, 0);
}

export function nextRoundedHour(now = new Date()): Date {
  const parts = londonParts(now);
  let hour = parts.hour;
  let date = ymd(parts);
  if (parts.minute > 0 || parts.second > 0) hour += 1;
  if (hour >= 24) {
    date = addDaysYmd(date, 1);
    hour = 0;
  }
  return fromDateAndTime(date, `${String(hour).padStart(2, "0")}:00`);
}

export function iso(date: Date): string {
  return date.toISOString();
}
