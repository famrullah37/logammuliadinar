import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { revokeSession } from "@/lib/auth";
import { audit } from "@/lib/audit";

export async function POST(req: NextRequest) {
  await audit(req, "logout");
  const session = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) await revokeSession(session.sid).catch(() => undefined);
  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
