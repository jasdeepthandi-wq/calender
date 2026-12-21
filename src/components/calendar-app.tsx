"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Category, EventInput, EventOccurrence, EventRecord, Recurrence } from "@/lib/types";
import { CATEGORY_COLORS, RECURRENCES } from "@/lib/types";
import {
  addDaysYmd,
  addMonthsYmd,
  endOfDayUtc,
  formatDayHeading,
  formatMonthYear,
  formatShortDay,
  formatTime,
  formatTimeRange,
  formatWeekRange,
  fromDateAndTime,
  londonParts,
  minutesSinceMidnight,
  nextRoundedHour,
  parseYmd,
  startOfDayUtc,
  startOfMonthYmd,
  startOfWeekYmd,
  toDateInput,
  toTimeInput,
  todayYmd,
} from "@/lib/timezone";

type View = "day" | "week" | "month";
type ThemePref = "auto" | "light" | "dark";

type Draft = {
  id?: string;
  title: string;
  categoryId: string | null;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  allDay: boolean;
  location: string;
  notes: string;
  recurrence: Recurrence;
};

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function mapsUrl(location: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

function applyTheme(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.themePref = pref;
  localStorage.setItem("theme", pref);
  window.dispatchEvent(new Event("meridian-theme"));
}

function subscribeTheme(onStoreChange: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onStoreChange);
  window.addEventListener("meridian-theme", onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    media.removeEventListener("change", onStoreChange);
    window.removeEventListener("meridian-theme", onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getThemeSnapshot(): ThemePref {
  return (localStorage.getItem("theme") as ThemePref | null) ?? "auto";
}

function emptyDraft(date: string, categories: Category[]): Draft {
  const start = nextRoundedHour();
  const startDate = date === todayYmd() ? toDateInput(start) : date;
  const startTime = date === todayYmd() ? toTimeInput(start) : "09:00";
  const end = new Date(fromDateAndTime(startDate, startTime).getTime() + 60 * 60 * 1000);
  return {
    title: "",
    categoryId: categories.find((category) => category.visible)?.id ?? categories[0]?.id ?? null,
    startDate,
    startTime,
    endDate: toDateInput(end),
    endTime: toTimeInput(end),
    allDay: false,
    location: "",
    notes: "",
    recurrence: "none",
  };
}

function draftFromEvent(event: EventRecord | EventOccurrence): Draft {
  const start = new Date("seriesStartsAt" in event ? event.seriesStartsAt : event.startsAt);
  const end = new Date("seriesEndsAt" in event ? event.seriesEndsAt : event.endsAt);
  return {
    id: event.id,
    title: event.title,
    categoryId: event.categoryId,
    startDate: toDateInput(start),
    startTime: toTimeInput(start),
    endDate: toDateInput(end),
    endTime: toTimeInput(end),
    allDay: event.allDay,
    location: event.location,
    notes: event.notes,
    recurrence: event.recurrence,
  };
}

function draftToInput(draft: Draft): EventInput {
  if (draft.allDay) {
    const start = startOfDayUtc(draft.startDate);
    const endBase = draft.endDate < draft.startDate ? draft.startDate : draft.endDate;
    return {
      title: draft.title.trim(),
      categoryId: draft.categoryId,
      startsAt: start.toISOString(),
      endsAt: endOfDayUtc(endBase).toISOString(),
      allDay: true,
      location: draft.location.trim(),
      notes: draft.notes.trim(),
      recurrence: draft.recurrence,
    };
  }
  return {
    title: draft.title.trim(),
    categoryId: draft.categoryId,
    startsAt: fromDateAndTime(draft.startDate, draft.startTime).toISOString(),
    endsAt: fromDateAndTime(draft.endDate, draft.endTime).toISOString(),
    allDay: false,
    location: draft.location.trim(),
    notes: draft.notes.trim(),
    recurrence: draft.recurrence,
  };
}

function occursOnDay(event: EventOccurrence, day: string) {
  const start = startOfDayUtc(day).getTime();
  const end = endOfDayUtc(day).getTime();
  return new Date(event.startsAt).getTime() < end && new Date(event.endsAt).getTime() > start;
}

export function CalendarApp() {
  const [view, setView] = useState<View>("day");
  const [selected, setSelected] = useState(todayYmd());
  const [categories, setCategories] = useState<Category[]>([]);
  const [events, setEvents] = useState<EventOccurrence[]>([]);
  const [masters, setMasters] = useState<EventRecord[]>([]);
  const [filter, setFilter] = useState<string | "all">("all");
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => "auto" as ThemePref);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [detail, setDetail] = useState<EventOccurrence | null>(null);
  const [daySheetOpen, setDaySheetOpen] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [newCategory, setNewCategory] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const weekGridRef = useRef<HTMLDivElement>(null);

  const visibleCategories = categories.filter((category) => category.visible);
  const categoryMap = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);

  const range = useMemo(() => {
    if (view === "week") {
      const start = startOfWeekYmd(selected);
      return { from: startOfDayUtc(start), to: endOfDayUtc(addDaysYmd(start, 6)) };
    }
    if (view === "month") {
      const start = startOfWeekYmd(startOfMonthYmd(selected));
      return { from: startOfDayUtc(start), to: endOfDayUtc(addDaysYmd(start, 41)) };
    }
    const start = startOfWeekYmd(selected);
    return { from: startOfDayUtc(addDaysYmd(start, -7)), to: endOfDayUtc(addDaysYmd(selected, 21)) };
  }, [selected, view]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      from: range.from.toISOString(),
      to: range.to.toISOString(),
    });
    if (filter !== "all") params.set("categoryId", filter);
    const [categoryRes, eventRes] = await Promise.all([
      fetch("/api/categories"),
      fetch(`/api/events?${params.toString()}`),
    ]);
    if (!categoryRes.ok || !eventRes.ok) {
      throw new Error("Could not load your calendar.");
    }
    const categoryJson = (await categoryRes.json()) as { categories: Category[] };
    const eventJson = (await eventRes.json()) as { events: EventOccurrence[]; masters?: EventRecord[] };
    const hidden = new Set(categoryJson.categories.filter((category) => !category.visible).map((category) => category.id));
    return {
      categories: categoryJson.categories,
      events: eventJson.events.filter((event) => !event.categoryId || !hidden.has(event.categoryId)),
      masters: eventJson.masters ?? [],
    };
  }, [filter, range.from, range.to]);

  useEffect(() => {
    applyTheme(getThemeSnapshot());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (getThemeSnapshot() === "auto") applyTheme("auto");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => {
        if (cancelled) return;
        setError("");
        setCategories(data.categories);
        setEvents(data.events);
        setMasters(data.masters);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Could not load your calendar.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const weekHasToday = startOfWeekYmd(selected) === startOfWeekYmd(todayYmd());
      const minutes =
        (view === "day" && selected === todayYmd()) || (view === "week" && weekHasToday)
          ? minutesSinceMidnight(new Date())
          : 8 * 60;
      if (view === "day" && timelineRef.current) {
        timelineRef.current.scrollTop = Math.max(0, (minutes / 60) * 52 - 72);
      }
      if (view === "week" && weekGridRef.current) {
        weekGridRef.current.scrollTop = Math.max(0, (minutes / 60) * 44 - 48);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, selected, loading, events.length]);

  async function refresh() {
    const data = await load();
    setCategories(data.categories);
    setEvents(data.events);
    setMasters(data.masters);
  }

  const weekDays = useMemo(() => {
    const start = startOfWeekYmd(selected);
    return Array.from({ length: 7 }, (_, index) => addDaysYmd(start, index));
  }, [selected]);

  const dayEvents = events.filter((event) => occursOnDay(event, selected));
  const allDayEvents = dayEvents.filter((event) => event.allDay);
  const timedEvents = dayEvents.filter((event) => !event.allDay);
  const upcoming = events
    .filter((event) => new Date(event.endsAt) >= startOfDayUtc(selected) && !occursOnDay(event, selected))
    .slice(0, 8);

  const monthCells = useMemo(() => {
    const start = startOfWeekYmd(startOfMonthYmd(selected));
    return Array.from({ length: 42 }, (_, index) => addDaysYmd(start, index));
  }, [selected]);

  const headerTitle =
    view === "month" ? formatMonthYear(selected) : view === "week" ? formatWeekRange(selected) : formatMonthYear(selected);

  function shift(direction: number) {
    if (view === "month") setSelected(addMonthsYmd(selected, direction));
    else if (view === "week") setSelected(addDaysYmd(selected, direction * 7));
    else setSelected(addDaysYmd(selected, direction));
  }

  function cycleTheme() {
    const resolvedDark = document.documentElement.dataset.theme === "dark";
    applyTheme(resolvedDark ? "light" : "dark");
  }

  async function saveDraft() {
    if (!draft) return;
    const input = draftToInput(draft);
    if (!input.title) {
      setError("Give the event a title.");
      return;
    }
    if (new Date(input.endsAt) <= new Date(input.startsAt)) {
      setError("The end needs to be after the start.");
      return;
    }
    const response = await fetch(draft.id ? `/api/events/${draft.id}` : "/api/events", {
      method: draft.id ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not save that event.");
      return;
    }
    setDraft(null);
    setDetail(null);
    await refresh();
  }

  async function removeEvent(id: string) {
    const response = await fetch(`/api/events/${id}`, { method: "DELETE" });
    if (!response.ok) {
      setError("Could not delete that event.");
      return;
    }
    setDraft(null);
    setDetail(null);
    await refresh();
  }

  async function runSearch(value: string) {
    setQuery(value);
    if (!value.trim()) return;
    const params = new URLSearchParams({
      q: value.trim(),
      from: startOfDayUtc(addDaysYmd(todayYmd(), -180)).toISOString(),
      to: endOfDayUtc(addDaysYmd(todayYmd(), 180)).toISOString(),
    });
    const response = await fetch(`/api/events?${params.toString()}`);
    if (!response.ok) return;
    const body = (await response.json()) as { events: EventOccurrence[] };
    setEvents(body.events);
  }

  async function exportIcs() {
    const response = await fetch("/api/ics/export");
    if (!response.ok) {
      setError("Could not export the calendar.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "calendar.ics";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importIcs(file: File) {
    const form = new FormData();
    form.set("file", file);
    const response = await fetch("/api/ics/import", { method: "POST", body: form });
    const body = (await response.json().catch(() => null)) as { error?: string; created?: number } | null;
    if (!response.ok) {
      setError(body?.error ?? "Could not import that file.");
      return;
    }
    setSettingsOpen(false);
    await refresh();
  }

  async function addCategory() {
    const name = newCategory.trim();
    if (!name) return;
    const color = CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length];
    const response = await fetch("/api/categories", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, color }),
    });
    if (!response.ok) {
      setError("Could not add that category.");
      return;
    }
    setNewCategory("");
    await refresh();
  }

  async function toggleCategory(category: Category) {
    await fetch(`/api/categories/${category.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ visible: !category.visible }),
    });
    if (filter === category.id) setFilter("all");
    await refresh();
  }

  async function removeCategory(category: Category) {
    if (category.isDefault) return;
    await fetch(`/api/categories/${category.id}`, { method: "DELETE" });
    if (filter === category.id) setFilter("all");
    await refresh();
  }

  function colorFor(categoryId: string | null) {
    return (categoryId && categoryMap.get(categoryId)?.color) || "#6f6b63";
  }

  const hasAnyEvents = masters.length > 0 || events.length > 0;
  const showFirstRun = !loading && filter === "all" && !hasAnyEvents;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-row">
          <div>
            <p className="brand-kicker">Meridian · London</p>
            <h1 className="brand-title">{headerTitle}</h1>
          </div>
          <div className="icon-row">
            <button className="today-btn" onClick={() => setSelected(todayYmd())} type="button">
              Today
            </button>
            <button className="icon-btn" onClick={() => shift(-1)} type="button" aria-label="Previous">
              <svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" /></svg>
            </button>
            <button className="icon-btn" onClick={() => shift(1)} type="button" aria-label="Next">
              <svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg>
            </button>
            <button className="icon-btn" onClick={() => setSearchOpen(true)} type="button" aria-label="Search">
              <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6" /><path d="M20 20l-3.5-3.5" /></svg>
            </button>
            <button className="icon-btn" onClick={cycleTheme} type="button" aria-label="Theme">
              {theme === "dark" ? (
                <svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z" /></svg>
              ) : theme === "light" ? (
                <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" /></svg>
              ) : (
                <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" /></svg>
              )}
            </button>
            <button className="icon-btn" onClick={() => setSettingsOpen(true)} type="button" aria-label="Settings">
              <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 3v2M12 19v2M4.9 6.5l1.5 1.5M17.6 16l1.5 1.5M3 12h2M19 12h2M4.9 17.5l1.5-1.5M17.6 8l1.5-1.5" /></svg>
            </button>
          </div>
        </div>
        <div className="pills">
          <button className="pill" data-active={filter === "all"} onClick={() => setFilter("all")} type="button">
            All
          </button>
          {visibleCategories.map((category) => (
            <button
              key={category.id}
              className="pill"
              data-active={filter === category.id}
              onClick={() => setFilter(category.id)}
              type="button"
            >
              <span className="dot" style={{ background: category.color }} />
              {category.name}
            </button>
          ))}
        </div>
      </header>

      <main className="main view-enter" key={`${view}-${selected}-${filter}`}>
        {error ? <p className="error-banner">{error}</p> : null}
        {loading ? <p className="muted">Loading your calendar…</p> : null}

        {view !== "month" ? (
          <div className="week-strip">
            {weekDays.map((day) => {
              const dots = events.filter((event) => occursOnDay(event, day)).slice(0, 3);
              return (
                <button
                  key={day}
                  className="week-day"
                  data-selected={day === selected}
                  data-today={day === todayYmd()}
                  onClick={() => setSelected(day)}
                  type="button"
                >
                  <span>{formatShortDay(day)}</span>
                  <strong>{parseYmd(day).day}</strong>
                  <span className="week-dots">
                    {dots.map((event) => (
                      <span key={event.occurrenceId} className="dot" style={{ background: colorFor(event.categoryId) }} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {showFirstRun ? (
          <div className="empty-card">
            <h2>A quiet calendar</h2>
            <p className="muted">Nothing is scheduled yet. Add your first event and it will stay here across reloads.</p>
            <div className="sheet-actions">
              <button className="primary-btn" type="button" onClick={() => setDraft(emptyDraft(selected, categories))}>
                Add your first event
              </button>
            </div>
          </div>
        ) : null}

        {view === "day" && !showFirstRun ? (
          <>
            <h2 className="day-heading">{formatDayHeading(selected)}</h2>
            {filter !== "all" && dayEvents.length === 0 ? (
              <p className="muted">No events in this calendar for this day.</p>
            ) : null}
            {allDayEvents.length > 0 ? (
              <>
                <p className="section-label">All day</p>
                {allDayEvents.map((event) => (
                  <EventCard key={event.occurrenceId} event={event} color={colorFor(event.categoryId)} onOpen={() => setDetail(event)} />
                ))}
              </>
            ) : null}
            <div className="timeline">
              <div className="timeline-scroll" ref={timelineRef}>
                <div style={{ position: "relative" }}>
                  {selected === todayYmd() ? (
                    <div className="now-line" style={{ top: (minutesSinceMidnight(now) / 60) * 52 }} />
                  ) : null}
                  {HOURS.map((hour) => (
                    <div className="hour-row" key={hour}>
                      <div className="hour-label">{String(hour).padStart(2, "0")}:00</div>
                      <div className="hour-slot">
                        {timedEvents
                          .filter((event) => londonParts(new Date(event.startsAt)).hour === hour)
                          .map((event) => {
                            const startMin = minutesSinceMidnight(new Date(event.startsAt));
                            const endMin = Math.max(startMin + 30, minutesSinceMidnight(new Date(event.endsAt)));
                            const top = ((startMin - hour * 60) / 60) * 52;
                            const height = Math.max(28, ((endMin - startMin) / 60) * 52 - 4);
                            return (
                              <button
                                key={event.occurrenceId}
                                className="timed-event"
                                style={{ top, height, background: colorFor(event.categoryId) }}
                                onClick={() => setDetail(event)}
                                type="button"
                              >
                                <strong>{event.title}</strong>
                                <span>{formatTimeRange(new Date(event.startsAt), new Date(event.endsAt), false)}</span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {upcoming.length > 0 ? (
              <>
                <p className="section-label">Coming up</p>
                {upcoming.map((event) => (
                  <EventCard
                    key={event.occurrenceId}
                    event={event}
                    color={colorFor(event.categoryId)}
                    onOpen={() => {
                      setSelected(toDateInput(new Date(event.startsAt)));
                      setDetail(event);
                    }}
                  />
                ))}
              </>
            ) : null}
          </>
        ) : null}

        {view === "week" ? (
          <>
          <div className="all-day-row">
            <span className="muted" style={{ fontSize: 10, paddingTop: 6 }}>All day</span>
            {weekDays.map((day) => (
              <div key={day}>
                {events
                  .filter((event) => event.allDay && occursOnDay(event, day))
                  .map((event) => (
                    <button
                      key={event.occurrenceId}
                      className="all-day-chip"
                      style={{ background: colorFor(event.categoryId), width: "100%", marginBottom: 2 }}
                      onClick={() => setDetail(event)}
                      type="button"
                    >
                      {event.title}
                    </button>
                  ))}
              </div>
            ))}
          </div>
          <div className="week-grid" ref={weekGridRef}>
            <div className="week-grid-head" />
            {weekDays.map((day) => (
              <button
                key={day}
                className="week-grid-head"
                onClick={() => {
                  setSelected(day);
                  setView("day");
                }}
                type="button"
              >
                {formatShortDay(day)} {parseYmd(day).day}
              </button>
            ))}
            <div>
              {HOURS.map((hour) => (
                <div className="week-hour" key={hour}>
                  {String(hour).padStart(2, "0")}
                </div>
              ))}
            </div>
            {weekDays.map((day) => (
              <div className="week-col" key={day}>
                {HOURS.map((hour) => (
                  <div className="week-hour" key={hour} />
                ))}
                {events
                  .filter((event) => occursOnDay(event, day) && !event.allDay)
                  .map((event) => {
                    const startMin = Math.max(0, minutesSinceMidnight(new Date(event.startsAt)));
                    const endMin = Math.min(24 * 60, Math.max(startMin + 30, minutesSinceMidnight(new Date(event.endsAt))));
                    return (
                      <button
                        key={event.occurrenceId}
                        className="week-block"
                        style={{
                          top: (startMin / 60) * 44,
                          height: Math.max(18, ((endMin - startMin) / 60) * 44 - 2),
                          background: colorFor(event.categoryId),
                        }}
                        onClick={() => setDetail(event)}
                        type="button"
                      >
                        {event.title}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
          </>
        ) : null}

        {view === "month" ? (
          <>
            <div className="month-grid">
              {DOW.map((label) => (
                <div className="month-dow" key={label}>
                  {label}
                </div>
              ))}
              {monthCells.map((day) => {
                const inMonth = day.slice(0, 7) === selected.slice(0, 7);
                const dots = [...new Set(events.filter((event) => occursOnDay(event, day)).map((event) => event.categoryId))];
                return (
                  <button
                    key={day}
                    className="month-cell"
                    data-muted={!inMonth}
                    data-selected={day === selected}
                    data-today={day === todayYmd()}
                    onClick={() => {
                      setSelected(day);
                      setDaySheetOpen(true);
                    }}
                    type="button"
                  >
                    <strong>{parseYmd(day).day}</strong>
                    <span className="week-dots">
                      {dots.slice(0, 3).map((categoryId) => (
                        <span key={categoryId ?? "none"} className="dot" style={{ background: colorFor(categoryId) }} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="muted" style={{ textAlign: "center", marginTop: 12 }}>
              Tap a day to inspect its events.
            </p>
          </>
        ) : null}
      </main>

      <nav className="bottom-nav" aria-label="Calendar views">
        {(["day", "week", "month"] as View[]).map((item) => (
          <button key={item} className="nav-btn" data-active={view === item} onClick={() => setView(item)} type="button">
            {item[0].toUpperCase() + item.slice(1)}
          </button>
        ))}
      </nav>

      <button className="fab" type="button" aria-label="Add event" onClick={() => setDraft(emptyDraft(selected, categories))}>
        +
      </button>

      {daySheetOpen ? (
        <div className="overlay" onClick={() => setDaySheetOpen(false)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-handle" />
            <h2>{formatDayHeading(selected)}</h2>
            {dayEvents.length === 0 ? (
              <p className="muted">
                {filter === "all" ? "No events on this day." : "No events in this calendar for this day."}
              </p>
            ) : null}
            {dayEvents.map((event) => (
              <EventCard
                key={event.occurrenceId}
                event={event}
                color={colorFor(event.categoryId)}
                onOpen={() => {
                  setDaySheetOpen(false);
                  setDetail(event);
                }}
              />
            ))}
            <div className="sheet-actions">
              <button className="ghost-btn" type="button" onClick={() => setDaySheetOpen(false)}>
                Close
              </button>
              <button
                className="primary-btn"
                type="button"
                onClick={() => {
                  setDaySheetOpen(false);
                  setDraft(emptyDraft(selected, categories));
                }}
              >
                Add event
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {detail ? (
        <div className="overlay" onClick={() => setDetail(null)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-handle" />
            <h2>{detail.title}</h2>
            <p className="muted">
              {formatDayHeading(toDateInput(new Date(detail.startsAt)))} ·{" "}
              {formatTimeRange(new Date(detail.startsAt), new Date(detail.endsAt), detail.allDay)}
            </p>
            {detail.categoryId ? (
              <p className="muted">{categoryMap.get(detail.categoryId)?.name}</p>
            ) : null}
            {detail.location ? (
              <p>
                <a className="maps-link" href={mapsUrl(detail.location)} target="_blank" rel="noopener noreferrer">
                  {detail.location}
                </a>
              </p>
            ) : null}
            {detail.notes ? <p>{detail.notes}</p> : null}
            {detail.recurrence !== "none" ? <p className="muted">Repeats {detail.recurrence}</p> : null}
            <div className="sheet-actions">
              <button className="ghost-btn" type="button" onClick={() => setDetail(null)}>
                Close
              </button>
              <button
                className="primary-btn"
                type="button"
                onClick={() => {
                  setDraft(draftFromEvent(detail));
                  setDetail(null);
                }}
              >
                Edit
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {draft ? (
        <div className="overlay" onClick={() => setDraft(null)}>
          <form
            className="sheet"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              void saveDraft();
            }}
          >
            <div className="sheet-handle" />
            <h2>{draft.id ? "Edit event" : "New event"}</h2>
            <label className="field">
              <span>Title</span>
              <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} autoFocus />
            </label>
            <label className="field">
              <span>Category</span>
              <select
                value={draft.categoryId ?? ""}
                onChange={(event) => setDraft({ ...draft, categoryId: event.target.value || null })}
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="check-row">
              <span>All day</span>
              <button
                className="switch"
                data-on={draft.allDay}
                type="button"
                onClick={() => setDraft({ ...draft, allDay: !draft.allDay })}
                aria-pressed={draft.allDay}
              >
                <i />
              </button>
            </div>
            <div className="row-2">
              <label className="field">
                <span>Starts</span>
                <input
                  type="date"
                  value={draft.startDate}
                  onChange={(event) => setDraft({ ...draft, startDate: event.target.value })}
                />
              </label>
              {!draft.allDay ? (
                <label className="field">
                  <span>Time</span>
                  <input
                    type="time"
                    value={draft.startTime}
                    onChange={(event) => setDraft({ ...draft, startTime: event.target.value })}
                  />
                </label>
              ) : (
                <label className="field">
                  <span>Ends</span>
                  <input
                    type="date"
                    value={draft.endDate}
                    onChange={(event) => setDraft({ ...draft, endDate: event.target.value })}
                  />
                </label>
              )}
            </div>
            {!draft.allDay ? (
              <div className="row-2">
                <label className="field">
                  <span>Ends</span>
                  <input
                    type="date"
                    value={draft.endDate}
                    onChange={(event) => setDraft({ ...draft, endDate: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Time</span>
                  <input
                    type="time"
                    value={draft.endTime}
                    onChange={(event) => setDraft({ ...draft, endTime: event.target.value })}
                  />
                </label>
              </div>
            ) : null}
            <label className="field">
              <span>Location</span>
              <input value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value })} />
            </label>
            <label className="field">
              <span>Notes</span>
              <textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
            </label>
            <label className="field">
              <span>Repeat</span>
              <select
                value={draft.recurrence}
                onChange={(event) => setDraft({ ...draft, recurrence: event.target.value as Recurrence })}
              >
                {RECURRENCES.map((item) => (
                  <option key={item} value={item}>
                    {item === "none" ? "Does not repeat" : item[0].toUpperCase() + item.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <div className="sheet-actions">
              {draft.id ? (
                <button className="danger-btn" type="button" onClick={() => void removeEvent(draft.id!)}>
                  Delete
                </button>
              ) : (
                <button className="ghost-btn" type="button" onClick={() => setDraft(null)}>
                  Cancel
                </button>
              )}
              <button className="primary-btn" type="submit">
                Save
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {searchOpen ? (
        <div className="overlay" onClick={() => { setSearchOpen(false); setQuery(""); void refresh(); }}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-handle" />
            <h2>Search</h2>
            <input
              className="search-input"
              placeholder="Titles, places, notes"
              value={query}
              onChange={(event) => void runSearch(event.target.value)}
              autoFocus
            />
            <div style={{ height: 12 }} />
            {query.trim()
              ? events.map((event) => (
                  <button
                    key={event.occurrenceId}
                    className="search-hit"
                    type="button"
                    onClick={() => {
                      setSelected(toDateInput(new Date(event.startsAt)));
                      setSearchOpen(false);
                      setQuery("");
                      setDetail(event);
                      void refresh();
                    }}
                  >
                    <h3>{event.title}</h3>
                    <p>
                      {formatDayHeading(toDateInput(new Date(event.startsAt)))} ·{" "}
                      {formatTimeRange(new Date(event.startsAt), new Date(event.endsAt), event.allDay)}
                    </p>
                  </button>
                ))
              : <p className="muted">Search across titles, locations, and notes.</p>}
          </div>
        </div>
      ) : null}

      {settingsOpen ? (
        <div className="overlay" onClick={() => setSettingsOpen(false)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-handle" />
            <h2>Settings</h2>
            <p className="section-label">Appearance</p>
            <div className="theme-row">
              {(["auto", "light", "dark"] as ThemePref[]).map((item) => (
                <button
                  key={item}
                  className="pill"
                  data-active={theme === item}
                  type="button"
                  onClick={() => {
                    applyTheme(item);
                  }}
                >
                  {item[0].toUpperCase() + item.slice(1)}
                </button>
              ))}
            </div>
            <p className="section-label">Calendars</p>
            {categories.map((category) => (
              <div className="cat-row" key={category.id}>
                <span className="dot" style={{ background: category.color }} />
                <strong style={{ flex: 1 }}>{category.name}</strong>
                <button className="pill" type="button" onClick={() => void toggleCategory(category)}>
                  {category.visible ? "Shown" : "Hidden"}
                </button>
                {!category.isDefault ? (
                  <button className="ghost-btn" type="button" onClick={() => void removeCategory(category)} style={{ flex: "0 0 auto", height: 32, padding: "0 10px" }}>
                    Remove
                  </button>
                ) : null}
              </div>
            ))}
            <div className="row-2" style={{ marginTop: 12 }}>
              <input
                className="search-input"
                placeholder="New category"
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
              />
              <button className="primary-btn" type="button" onClick={() => void addCategory()}>
                Add
              </button>
            </div>
            <p className="section-label">Import & export</p>
            <div className="sheet-actions">
              <button className="ghost-btn" type="button" onClick={() => fileRef.current?.click()}>
                Import .ics
              </button>
              <button className="primary-btn" type="button" onClick={() => void exportIcs()}>
                Export .ics
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".ics,text/calendar"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importIcs(file);
                event.target.value = "";
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function EventCard({
  event,
  color,
  onOpen,
}: {
  event: EventOccurrence;
  color: string;
  onOpen: () => void;
}) {
  return (
    <button className="event-card" onClick={onOpen} type="button">
      <span className="event-rail" style={{ background: color }} />
      <span>
        <h3>{event.title}</h3>
        <p>
          {formatTimeRange(new Date(event.startsAt), new Date(event.endsAt), event.allDay)}
          {event.location ? ` · ${event.location}` : ""}
        </p>
      </span>
      <span className="muted">{event.allDay ? "" : formatTime(new Date(event.startsAt))}</span>
    </button>
  );
}
