export type Recurrence = "none" | "daily" | "weekly" | "monthly";

export type Category = {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  visible: boolean;
  isDefault: boolean;
};

export type EventRecord = {
  id: string;
  title: string;
  categoryId: string | null;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  location: string;
  notes: string;
  recurrence: Recurrence;
  timezone: string;
  uid: string | null;
};

export type EventOccurrence = EventRecord & {
  occurrenceId: string;
  seriesStartsAt: string;
  seriesEndsAt: string;
};

export type EventInput = {
  title: string;
  categoryId: string | null;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  location: string;
  notes: string;
  recurrence: Recurrence;
};

export const RECURRENCES: Recurrence[] = ["none", "daily", "weekly", "monthly"];

export const DEFAULT_CATEGORIES = [
  { name: "Personal", color: "#C45C26" },
  { name: "Work", color: "#2F5D9F" },
  { name: "Fitness", color: "#1F7A4D" },
] as const;

export const CATEGORY_COLORS = [
  "#C45C26",
  "#2F5D9F",
  "#1F7A4D",
  "#8B3A62",
  "#B45309",
  "#0F766E",
  "#4338CA",
  "#BE123C",
];
