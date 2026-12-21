import type { EventOccurrence, EventRecord, Recurrence } from "./types";
import { addDaysYmd, addMonthsYmd, londonParts, londonWallToUtc, ymd } from "./timezone";

const MAX_OCCURRENCES = 400;

function addOccurrence(
  master: EventRecord,
  start: Date,
  durationMs: number,
): EventOccurrence {
  const end = new Date(start.getTime() + durationMs);
  return {
    ...master,
    occurrenceId: `${master.id}:${start.toISOString()}`,
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    seriesStartsAt: master.startsAt,
    seriesEndsAt: master.endsAt,
  };
}

function nextStart(current: Date, recurrence: Recurrence, originDay: number): Date {
  const parts = londonParts(current);
  if (recurrence === "daily") {
    const next = addDaysYmd(ymd(parts), 1);
    const [year, month, day] = next.split("-").map(Number);
    return londonWallToUtc(year, month, day, parts.hour, parts.minute, parts.second);
  }
  if (recurrence === "weekly") {
    const next = addDaysYmd(ymd(parts), 7);
    const [year, month, day] = next.split("-").map(Number);
    return londonWallToUtc(year, month, day, parts.hour, parts.minute, parts.second);
  }
  const nextMonth = addMonthsYmd(`${parts.year}-${String(parts.month).padStart(2, "0")}-01`, 1);
  const [year, month] = nextMonth.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(originDay, lastDay);
  return londonWallToUtc(year, month, day, parts.hour, parts.minute, parts.second);
}

export function expandEvent(master: EventRecord, rangeStart: Date, rangeEnd: Date): EventOccurrence[] {
  const seriesStart = new Date(master.startsAt);
  const seriesEnd = new Date(master.endsAt);
  const durationMs = Math.max(seriesEnd.getTime() - seriesStart.getTime(), 60_000);

  if (master.recurrence === "none") {
    if (seriesStart < rangeEnd && seriesEnd > rangeStart) {
      return [addOccurrence(master, seriesStart, durationMs)];
    }
    return [];
  }

  const originDay = londonParts(seriesStart).day;
  const occurrences: EventOccurrence[] = [];
  let cursor = seriesStart;
  let guard = 0;

  while (cursor < rangeEnd && guard < MAX_OCCURRENCES) {
    const occEnd = new Date(cursor.getTime() + durationMs);
    if (occEnd > rangeStart && cursor < rangeEnd) {
      occurrences.push(addOccurrence(master, cursor, durationMs));
    }
    const next = nextStart(cursor, master.recurrence, originDay);
    if (next.getTime() <= cursor.getTime()) break;
    cursor = next;
    guard += 1;
  }

  return occurrences;
}

export function expandEvents(masters: EventRecord[], rangeStart: Date, rangeEnd: Date): EventOccurrence[] {
  return masters
    .flatMap((master) => expandEvent(master, rangeStart, rangeEnd))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.title.localeCompare(b.title));
}
