import { exportIcs } from "@/lib/ics";
import { isResponse, ownerKey, requireViewer } from "@/lib/auth";
import { listEventMasters } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  const events = await listEventMasters(ownerKey(viewer));
  const body = exportIcs(events);
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'attachment; filename="calendar.ics"',
      "cache-control": "private, no-store",
    },
  });
}
