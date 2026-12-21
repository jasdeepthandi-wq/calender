import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { DEFAULT_CATEGORIES, RECURRENCES, type Category, type EventInput, type EventRecord, type Recurrence } from "./types";

type CategoryRow = {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  visible: boolean;
  is_default: boolean;
};

type EventRow = {
  id: string;
  title: string;
  category_id: string | null;
  starts_at: Date | string;
  ends_at: Date | string;
  all_day: boolean;
  location: string;
  notes: string;
  recurrence: Recurrence;
  timezone: string;
  uid: string | null;
};

function asIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sort_order,
    visible: row.visible,
    isDefault: row.is_default,
  };
}

function mapEvent(row: EventRow): EventRecord {
  return {
    id: row.id,
    title: row.title,
    categoryId: row.category_id,
    startsAt: asIso(row.starts_at),
    endsAt: asIso(row.ends_at),
    allDay: row.all_day,
    location: row.location,
    notes: row.notes,
    recurrence: row.recurrence,
    timezone: row.timezone,
    uid: row.uid,
  };
}

export async function ensureDefaultCategories(owner: string): Promise<void> {
  const existing = await sql<{ count: string }>(
    "select count(*)::text as count from categories where owner = $1",
    [owner],
  );
  if (Number(existing[0]?.count ?? 0) > 0) return;
  for (const [index, category] of DEFAULT_CATEGORIES.entries()) {
    await sql(
      `insert into categories (id, owner, name, color, sort_order, visible, is_default)
       values ($1, $2, $3, $4, $5, true, true)
       on conflict (owner, name) do nothing`,
      [randomUUID(), owner, category.name, category.color, index],
    );
  }
}

export async function listCategories(owner: string): Promise<Category[]> {
  await ensureDefaultCategories(owner);
  const rows = await sql<CategoryRow>(
    `select id, name, color, sort_order, visible, is_default
     from categories where owner = $1
     order by sort_order asc, name asc`,
    [owner],
  );
  return rows.map(mapCategory);
}

export async function createCategory(
  owner: string,
  name: string,
  color: string,
): Promise<Category> {
  await ensureDefaultCategories(owner);
  const max = await sql<{ max: number | null }>(
    "select max(sort_order) as max from categories where owner = $1",
    [owner],
  );
  const id = randomUUID();
  const rows = await sql<CategoryRow>(
    `insert into categories (id, owner, name, color, sort_order, visible, is_default)
     values ($1, $2, $3, $4, $5, true, false)
     returning id, name, color, sort_order, visible, is_default`,
    [id, owner, name, color, (max[0]?.max ?? 0) + 1],
  );
  return mapCategory(rows[0]);
}

export async function updateCategory(
  owner: string,
  id: string,
  patch: { name?: string; color?: string; visible?: boolean },
): Promise<Category | null> {
  const current = await sql<CategoryRow>(
    `select id, name, color, sort_order, visible, is_default from categories where owner = $1 and id = $2`,
    [owner, id],
  );
  if (!current[0]) return null;
  const next = {
    name: patch.name ?? current[0].name,
    color: patch.color ?? current[0].color,
    visible: patch.visible ?? current[0].visible,
  };
  const rows = await sql<CategoryRow>(
    `update categories set name = $3, color = $4, visible = $5
     where owner = $1 and id = $2
     returning id, name, color, sort_order, visible, is_default`,
    [owner, id, next.name, next.color, next.visible],
  );
  return rows[0] ? mapCategory(rows[0]) : null;
}

export async function deleteCategory(owner: string, id: string): Promise<boolean> {
  const current = await sql<{ is_default: boolean }>(
    "select is_default from categories where owner = $1 and id = $2",
    [owner, id],
  );
  if (!current[0] || current[0].is_default) return false;
  await sql("update events set category_id = null where owner = $1 and category_id = $2", [owner, id]);
  const deleted = await sql<{ id: string }>(
    "delete from categories where owner = $1 and id = $2 returning id",
    [owner, id],
  );
  return deleted.length > 0;
}

export async function listEventMasters(
  owner: string,
  options: { query?: string; categoryId?: string | null } = {},
): Promise<EventRecord[]> {
  const params: unknown[] = [owner];
  const where = ["owner = $1"];
  if (options.categoryId) {
    params.push(options.categoryId);
    where.push(`category_id = $${params.length}`);
  }
  if (options.query) {
    params.push(`%${options.query}%`);
    where.push(
      `(title ilike $${params.length} or location ilike $${params.length} or notes ilike $${params.length})`,
    );
  }
  const rows = await sql<EventRow>(
    `select id, title, category_id, starts_at, ends_at, all_day, location, notes, recurrence, timezone, uid
     from events where ${where.join(" and ")}
     order by starts_at asc
     limit 1000`,
    params,
  );
  return rows.map(mapEvent);
}

export async function getEvent(owner: string, id: string): Promise<EventRecord | null> {
  const rows = await sql<EventRow>(
    `select id, title, category_id, starts_at, ends_at, all_day, location, notes, recurrence, timezone, uid
     from events where owner = $1 and id = $2`,
    [owner, id],
  );
  return rows[0] ? mapEvent(rows[0]) : null;
}

export async function findEventByUid(owner: string, uid: string): Promise<EventRecord | null> {
  const rows = await sql<EventRow>(
    `select id, title, category_id, starts_at, ends_at, all_day, location, notes, recurrence, timezone, uid
     from events where owner = $1 and uid = $2`,
    [owner, uid],
  );
  return rows[0] ? mapEvent(rows[0]) : null;
}

export async function createEvent(owner: string, input: EventInput, uid?: string | null): Promise<EventRecord> {
  const id = randomUUID();
  const rows = await sql<EventRow>(
    `insert into events (
       id, owner, title, category_id, starts_at, ends_at, all_day, location, notes, recurrence, timezone, uid
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Europe/London',$11)
     returning id, title, category_id, starts_at, ends_at, all_day, location, notes, recurrence, timezone, uid`,
    [
      id,
      owner,
      input.title,
      input.categoryId,
      input.startsAt,
      input.endsAt,
      input.allDay,
      input.location,
      input.notes,
      input.recurrence,
      uid ?? `${id}@meridian.calendar`,
    ],
  );
  return mapEvent(rows[0]);
}

export async function updateEvent(owner: string, id: string, input: EventInput): Promise<EventRecord | null> {
  const rows = await sql<EventRow>(
    `update events set
       title = $3,
       category_id = $4,
       starts_at = $5,
       ends_at = $6,
       all_day = $7,
       location = $8,
       notes = $9,
       recurrence = $10,
       timezone = 'Europe/London',
       updated_at = now()
     where owner = $1 and id = $2
     returning id, title, category_id, starts_at, ends_at, all_day, location, notes, recurrence, timezone, uid`,
    [
      owner,
      id,
      input.title,
      input.categoryId,
      input.startsAt,
      input.endsAt,
      input.allDay,
      input.location,
      input.notes,
      input.recurrence,
    ],
  );
  return rows[0] ? mapEvent(rows[0]) : null;
}

export async function deleteEvent(owner: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from events where owner = $1 and id = $2 returning id",
    [owner, id],
  );
  return rows.length > 0;
}

export function parseEventInput(body: unknown): EventInput | { error: string } {
  if (!body || typeof body !== "object") return { error: "Invalid event payload" };
  const data = body as Record<string, unknown>;
  const title = typeof data.title === "string" ? data.title.trim() : "";
  if (!title) return { error: "Title is required" };
  if (title.length > 200) return { error: "Title is too long" };

  const startsAt = typeof data.startsAt === "string" ? new Date(data.startsAt) : null;
  const endsAt = typeof data.endsAt === "string" ? new Date(data.endsAt) : null;
  if (!startsAt || Number.isNaN(startsAt.getTime())) return { error: "Start time is invalid" };
  if (!endsAt || Number.isNaN(endsAt.getTime())) return { error: "End time is invalid" };
  if (endsAt <= startsAt) return { error: "End time must be after the start" };

  const recurrence = typeof data.recurrence === "string" ? data.recurrence : "none";
  if (!RECURRENCES.includes(recurrence as Recurrence)) return { error: "Recurrence is invalid" };

  const location = typeof data.location === "string" ? data.location.trim().slice(0, 300) : "";
  const notes = typeof data.notes === "string" ? data.notes.trim().slice(0, 5000) : "";
  const categoryId =
    data.categoryId === null || data.categoryId === ""
      ? null
      : typeof data.categoryId === "string"
        ? data.categoryId
        : null;

  return {
    title,
    categoryId,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    allDay: Boolean(data.allDay),
    location,
    notes,
    recurrence: recurrence as Recurrence,
  };
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
