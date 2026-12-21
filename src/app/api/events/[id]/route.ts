import { isResponse, json, ownerKey, requireViewer } from "@/lib/auth";
import { deleteEvent, getEvent, isUuid, listCategories, parseEventInput, updateEvent } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const { id } = await ctx.params;
  if (!isUuid(id)) return json({ error: "Invalid event id" }, 400);
  const event = await getEvent(ownerKey(viewer), id);
  if (!event) return json({ error: "Event not found" }, 404);
  return json({ event });
}

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const owner = ownerKey(viewer);
  const { id } = await ctx.params;
  if (!isUuid(id)) return json({ error: "Invalid event id" }, 400);
  const body = await request.json().catch(() => null);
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

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const { id } = await ctx.params;
  if (!isUuid(id)) return json({ error: "Invalid event id" }, 400);
  const deleted = await deleteEvent(ownerKey(viewer), id);
  if (!deleted) return json({ error: "Event not found" }, 404);
  return json({ ok: true });
}
