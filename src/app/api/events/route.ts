import { expandEvents } from "@/lib/recurrence";
import { isResponse, json, ownerKey, requireViewer } from "@/lib/auth";
import {
  createEvent,
  deleteEvent,
  getEvent,
  isUuid,
  listCategories,
  listEventMasters,
  parseEventInput,
  updateEvent,
} from "@/lib/store";

export const dynamic = "force-dynamic";

function parseRange(url: URL): { from: Date; to: Date } | { error: string } {
  const fromRaw = url.searchParams.get("from");
  const toRaw = url.searchParams.get("to");
  const now = new Date();
  const from = fromRaw ? new Date(fromRaw) : new Date(now.getTime() - 1000 * 60 * 60 * 24 * 45);
  const to = toRaw ? new Date(toRaw) : new Date(now.getTime() + 1000 * 60 * 60 * 24 * 90);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return { error: "Invalid date range" };
  if (to <= from) return { error: "Invalid date range" };
  if (to.getTime() - from.getTime() > 1000 * 60 * 60 * 24 * 400) return { error: "Date range is too large" };
  return { from, to };
}

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const owner = ownerKey(viewer);
  const url = new URL(request.url);
  const range = parseRange(url);
  if ("error" in range) return json({ error: range.error }, 400);

  const query = url.searchParams.get("q")?.trim().slice(0, 120) || undefined;
  const categoryId = url.searchParams.get("categoryId");
  if (categoryId && !isUuid(categoryId)) return json({ error: "Invalid category" }, 400);

  await listCategories(owner);
  const masters = await listEventMasters(owner, { query, categoryId });
  const expand = url.searchParams.get("expand") !== "false";
  const events = expand ? expandEvents(masters, range.from, range.to) : masters;
  return json({ events, masters: expand ? masters : undefined });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const owner = ownerKey(viewer);
  const body = await request.json().catch(() => null);
  const input = parseEventInput(body);
  if ("error" in input) return json({ error: input.error }, 400);

  if (input.categoryId) {
    const categories = await listCategories(owner);
    if (!categories.some((category) => category.id === input.categoryId)) {
      return json({ error: "Unknown category" }, 400);
    }
  } else {
    await listCategories(owner);
  }

  const event = await createEvent(owner, input);
  return json({ event }, 201);
}

export async function PUT(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const owner = ownerKey(viewer);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!isUuid(id)) return json({ error: "Event id is required" }, 400);
  const input = parseEventInput(body);
  if ("error" in input) return json({ error: input.error }, 400);
  if (input.categoryId) {
    const categories = await listCategories(owner);
    if (!categories.some((category) => category.id === input.categoryId)) {
      return json({ error: "Unknown category" }, 400);
    }
  }
  const event = await updateEvent(owner, id, input);
  if (!event) return json({ error: "Event not found" }, 404);
  return json({ event });
}

export async function DELETE(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const owner = ownerKey(viewer);
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  if (!isUuid(id)) return json({ error: "Event id is required" }, 400);
  const existing = await getEvent(owner, id);
  if (!existing) return json({ error: "Event not found" }, 404);
  await deleteEvent(owner, id);
  return json({ ok: true });
}
