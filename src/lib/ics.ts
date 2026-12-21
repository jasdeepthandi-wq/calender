import type { EventRecord, Recurrence } from "./types";
import { TZ, londonParts, londonWallToUtc, parseYmd } from "./timezone";

const RECURRENCE_FROM_FREQ: Record<string, Recurrence> = {
  DAILY: "daily",
  WEEKLY: "weekly",
  MONTHLY: "monthly",
};

const FREQ_FROM_RECURRENCE: Record<Exclude<Recurrence, "none">, string> = {
  daily: "DAILY",
  weekly: "WEEKLY",
  monthly: "MONTHLY",
};

function unfold(ics: string): string[] {
  const raw = ics.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const lines: string[] = [];
  for (const line of raw) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines;
}

function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function fold(line: string): string {
  if (line.length <= 74) return line;
  const chunks = [line.slice(0, 74)];
  let rest = line.slice(74);
  while (rest.length > 0) {
    chunks.push(` ${rest.slice(0, 73)}`);
    rest = rest.slice(73);
  }
  return chunks.join("\r\n");
}

function parseParams(left: string): { name: string; params: Record<string, string> } {
  const [name, ...rest] = left.split(";");
  const params: Record<string, string> = {};
  for (const item of rest) {
    const eq = item.indexOf("=");
    if (eq === -1) continue;
    params[item.slice(0, eq).toUpperCase()] = item.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params };
}

function parseIcsDate(value: string, params: Record<string, string>): { date: Date; allDay: boolean } | null {
  const allDay = params.VALUE === "DATE" || /^\d{8}$/.test(value);
  if (allDay) {
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(4, 6));
    const day = Number(value.slice(6, 8));
    if (!year || !month || !day) return null;
    return { date: londonWallToUtc(year, month, day, 0, 0, 0), allDay: true };
  }
  const match = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss, z] = match;
  if (z === "Z") {
    return {
      date: new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss))),
      allDay: false,
    };
  }
  return {
    date: londonWallToUtc(Number(y), Number(m), Number(d), Number(hh), Number(mm), Number(ss)),
    allDay: false,
  };
}

function parseDuration(value: string): number | null {
  const match = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!match) return null;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  return (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
}

function parseRrule(value: string): Recurrence {
  const freq = value
    .split(";")
    .map((part) => part.split("="))
    .find(([key]) => key.toUpperCase() === "FREQ")?.[1]
    ?.toUpperCase();
  return (freq && RECURRENCE_FROM_FREQ[freq]) || "none";
}

export type ImportedEvent = {
  title: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  location: string;
  notes: string;
  recurrence: Recurrence;
  uid: string | null;
};

export function parseIcs(ics: string): ImportedEvent[] {
  const lines = unfold(ics);
  const events: ImportedEvent[] = [];
  let current: Record<string, { value: string; params: Record<string, string> }> | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) {
        const parsed = eventFromProps(current);
        if (parsed) events.push(parsed);
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const split = line.indexOf(":");
    if (split === -1) continue;
    const { name, params } = parseParams(line.slice(0, split));
    current[name] = { value: line.slice(split + 1), params };
  }

  return events;
}

function eventFromProps(
  props: Record<string, { value: string; params: Record<string, string> }>,
): ImportedEvent | null {
  const startProp = props.DTSTART;
  if (!startProp) return null;
  const start = parseIcsDate(startProp.value, startProp.params);
  if (!start) return null;

  let endDate: Date;
  let allDay = start.allDay;
  if (props.DTEND) {
    const end = parseIcsDate(props.DTEND.value, props.DTEND.params);
    if (!end) return null;
    endDate = end.date;
    allDay = allDay || end.allDay;
  } else if (props.DURATION) {
    const duration = parseDuration(props.DURATION.value);
    endDate = new Date(start.date.getTime() + (duration ?? (allDay ? 86_400_000 : 3_600_000)));
  } else {
    endDate = new Date(start.date.getTime() + (allDay ? 86_400_000 : 3_600_000));
  }

  if (endDate <= start.date) {
    endDate = new Date(start.date.getTime() + (allDay ? 86_400_000 : 3_600_000));
  }

  const title = unescapeText(props.SUMMARY?.value ?? "").trim() || "Untitled event";
  return {
    title: title.slice(0, 200),
    startsAt: start.date,
    endsAt: endDate,
    allDay,
    location: unescapeText(props.LOCATION?.value ?? "").slice(0, 300),
    notes: unescapeText(props.DESCRIPTION?.value ?? "").slice(0, 5000),
    recurrence: props.RRULE ? parseRrule(props.RRULE.value) : "none",
    uid: props.UID?.value?.slice(0, 200) ?? null,
  };
}

function stamp(date: Date): string {
  const parts = londonParts(date);
  return `${parts.year}${String(parts.month).padStart(2, "0")}${String(parts.day).padStart(2, "0")}T${String(parts.hour).padStart(2, "0")}${String(parts.minute).padStart(2, "0")}${String(parts.second).padStart(2, "0")}`;
}

function dateStamp(date: Date): string {
  const parts = londonParts(date);
  return `${parts.year}${String(parts.month).padStart(2, "0")}${String(parts.day).padStart(2, "0")}`;
}

function utcStamp(date = new Date()): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function exportIcs(events: EventRecord[]): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Meridian Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-TIMEZONE:Europe/London",
  ];

  for (const event of events) {
    const start = new Date(event.startsAt);
    const end = new Date(event.endsAt);
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${event.uid || `${event.id}@meridian.calendar`}`);
    lines.push(`DTSTAMP:${utcStamp()}`);
    if (event.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${dateStamp(start)}`);
      lines.push(`DTEND;VALUE=DATE:${dateStamp(end)}`);
    } else {
      lines.push(`DTSTART;TZID=${TZ}:${stamp(start)}`);
      lines.push(`DTEND;TZID=${TZ}:${stamp(end)}`);
    }
    lines.push(`SUMMARY:${escapeText(event.title)}`);
    if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
    if (event.notes) lines.push(`DESCRIPTION:${escapeText(event.notes)}`);
    if (event.recurrence !== "none") {
      lines.push(`RRULE:FREQ=${FREQ_FROM_RECURRENCE[event.recurrence]}`);
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

export function looksLikeIcs(text: string): boolean {
  return /BEGIN:VCALENDAR/i.test(text) && /BEGIN:VEVENT/i.test(text);
}

export function parseYmdSafe(value: string) {
  return parseYmd(value);
}
