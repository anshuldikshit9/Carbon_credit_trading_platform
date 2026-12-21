export class AccessError extends Error {
  constructor(public status: 401 | 403, message: string) {
    super(message);
  }
}

export async function staff(action: string, body?: object) {
  const response = await fetch("/api/staff/" + action, {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) throw new AccessError(401, action === "login" ? "Check your email and password." : "Sign in to access reviewer records.");
  if (response.status === 403) throw new AccessError(403, "An auditor or admin account is required.");
  if ([400, 409].includes(response.status) && action === "decision") throw new Error("This transaction may already have been reviewed. Refresh the list.");
  if (!response.ok) throw new Error("Service unavailable. Please retry.");
  return response.json();
}
