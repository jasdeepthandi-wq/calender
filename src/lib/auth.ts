import { requireIdentity, type VerifiedIdentity } from "../../cursor/identity";

const PRIVATE_HEADERS = {
  "cache-control": "private, no-store",
};

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: PRIVATE_HEADERS });
}

export function ownerKey(identity: VerifiedIdentity): string {
  return identity.stage === "preview" ? `preview:${identity.sub}` : identity.sub;
}

export async function requireViewer(request: Request): Promise<VerifiedIdentity | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") {
      return json({ error: "forbidden" }, 403);
    }
  }
  return identity;
}

export function isResponse(value: VerifiedIdentity | Response): value is Response {
  return value instanceof Response;
}
