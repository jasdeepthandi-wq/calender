import { isResponse, json, requireViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (isResponse(viewer)) return viewer;
  return json({
    name: viewer.kind === "person" ? viewer.name : "",
    simulated: viewer.simulated,
  });
}
