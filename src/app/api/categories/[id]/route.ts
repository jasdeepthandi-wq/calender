import { isResponse, json, ownerKey, requireViewer } from "@/lib/auth";
import { deleteCategory, isUuid, updateCategory } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const { id } = await ctx.params;
  if (!isUuid(id)) return json({ error: "Invalid category id" }, 400);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const patch: { name?: string; color?: string; visible?: boolean } = {};
  if (typeof body?.name === "string") {
    const name = body.name.trim();
    if (!name) return json({ error: "Name is required" }, 400);
    if (name.length > 40) return json({ error: "Name is too long" }, 400);
    patch.name = name;
  }
  if (typeof body?.color === "string") {
    if (!/^#[0-9A-Fa-f]{6}$/.test(body.color)) return json({ error: "Colour must be a hex value" }, 400);
    patch.color = body.color;
  }
  if (typeof body?.visible === "boolean") patch.visible = body.visible;
  try {
    const category = await updateCategory(ownerKey(viewer), id, patch);
    if (!category) return json({ error: "Category not found" }, 404);
    return json({ category });
  } catch {
    return json({ error: "A category with that name already exists" }, 409);
  }
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const { id } = await ctx.params;
  if (!isUuid(id)) return json({ error: "Invalid category id" }, 400);
  const deleted = await deleteCategory(ownerKey(viewer), id);
  if (!deleted) return json({ error: "Default categories cannot be deleted" }, 400);
  return json({ ok: true });
}
