import { isResponse, json, ownerKey, requireViewer } from "@/lib/auth";
import { createCategory, listCategories } from "@/lib/store";
import { CATEGORY_COLORS } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const categories = await listCategories(ownerKey(viewer));
  return json({ categories });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const color = typeof body?.color === "string" ? body.color.trim() : CATEGORY_COLORS[0];
  if (!name) return json({ error: "Name is required" }, 400);
  if (name.length > 40) return json({ error: "Name is too long" }, 400);
  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return json({ error: "Colour must be a hex value" }, 400);
  try {
    const category = await createCategory(ownerKey(viewer), name, color);
    return json({ category }, 201);
  } catch {
    return json({ error: "A category with that name already exists" }, 409);
  }
}
