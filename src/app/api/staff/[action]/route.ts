import { NextRequest, NextResponse } from "next/server";

const routes = new Map([
  ["GET wallet", "/api/wallet"],
  ["POST wallet", "/api/wallet"],
  ["POST login", "/api/auth/login"],
  ["GET history", "/api/audit/history?limit=100"],
  ["GET stats", "/api/audit/stats"],
  ["GET held", "/api/risk/held"],
  ["POST decision", "/api/risk/decision"],
]);

async function handle(request: NextRequest, { params }: { params: { action: string } }) {
  const { action } = params;
  const post = request.method === "POST";
  const error = (status: number) => NextResponse.json({ success: false }, { status });
  if (post && request.headers.get("content-type")?.split(";")[0] !== "application/json") return error(415);
  if (action === "logout" && post) {
    const response = NextResponse.json({ success: true });
    response.cookies.delete("carbonx_session");
    return response;
  }
  const path = routes.get(request.method + " " + action);
  if (!path) return error(404);
  const token = request.cookies.get("carbonx_session")?.value;
  if (!token && action !== "login") return error(401);
  const headers = new Headers({ "Content-Type": "application/json" });
  if (token && action !== "login") headers.set("Authorization", "Bearer " + token);
  try {
    const base = process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:8000";
    const upstream = await fetch(base.replace(/\/$/, "") + path, {
      method: request.method, headers, cache: "no-store", redirect: "error",
      body: post ? await request.text() : undefined, signal: AbortSignal.timeout(action === "wallet" ? 40000 : action === "login" ? 30000 : 12000),
    });
    if (!upstream.ok) return error(upstream.status);
    const data = await upstream.json();
    if (!data.success) return error(503);
    const response = NextResponse.json(action === "login" ? { success: true } : data,
      { headers: { "Cache-Control": "private, no-store" } });
    if (action === "login") {
      if (!data.access_token) return error(502);
      response.cookies.set("carbonx_session", data.access_token, {
        httpOnly: true, sameSite: "strict", path: "/", secure: process.env.NODE_ENV === "production",
        maxAge: data.expires_in,
      });
    }
    return response;
  } catch {
    return error(503);
  }
}

export { handle as GET, handle as POST };
