import { looksLikeIcs, parseIcs } from "@/lib/ics";
import { isResponse, json, ownerKey, requireViewer } from "@/lib/auth";
import { createEvent, findEventByUid, listCategories } from "@/lib/store";

export const dynamic = "force-dynamic";

const MAX_BYTES = 1_000_000;
const MAX_EVENTS = 500;

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const owner = ownerKey(viewer);

  const contentType = request.headers.get("content-type") ?? "";
  let text = "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Choose an .ics file to import" }, 400);
    if (file.size > MAX_BYTES) return json({ error: "That calendar file is too large" }, 400);
    text = await file.text();
  } else {
    text = await request.text();
    if (text.length > MAX_BYTES) return json({ error: "That calendar file is too large" }, 400);
  }

  if (!looksLikeIcs(text)) return json({ error: "That file does not look like a calendar" }, 400);
  const imported = parseIcs(text).slice(0, MAX_EVENTS);
  if (imported.length === 0) return json({ error: "No events were found in that file" }, 400);

  const categories = await listCategories(owner);
  const fallback = categories.find((category) => category.name === "Personal") ?? categories[0] ?? null;

  let created = 0;
  let skipped = 0;
  for (const item of imported) {
    if (item.uid) {
      const existing = await findEventByUid(owner, item.uid);
      if (existing) {
        skipped += 1;
        continue;
      }
    }
    await createEvent(
      owner,
      {
        title: item.title,
        categoryId: fallback?.id ?? null,
        startsAt: item.startsAt.toISOString(),
        endsAt: item.endsAt.toISOString(),
        allDay: item.allDay,
        location: item.location,
        notes: item.notes,
        recurrence: item.recurrence,
      },
      item.uid,
    );
    created += 1;
  }

  return json({ created, skipped, total: imported.length });
}
