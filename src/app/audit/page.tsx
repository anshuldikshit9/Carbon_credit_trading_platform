"use client";
import ReviewerPanel from "@/components/ReviewerPanel";
import { staff, AccessError } from "@/lib/staff";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function AuditPage() {
  const [events, setEvents] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [access, setAccess] = useState<number>();
  const [error, setError] = useState("");
  const fetchData = useCallback(async () => {
    setEvents([]);
    setStats(null);
    setLoading(true);
    setError("");
    setAccess(undefined);
    try {
      const [h, s] = await Promise.all([staff("history"), staff("stats")]);
      setEvents(h?.events || []);
      setStats(s?.data || null);
    } catch (e) { setAccess(e instanceof AccessError ? e.status : undefined); setError(e instanceof Error ? e.message : "Request failed"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const eventColor = (type: string) => {
    if (type?.includes("approve")) return "text-emerald-400";
    if (type?.includes("reject")) return "text-red-400";
    if (type?.includes("hold")) return "text-amber-400";
    return "text-zinc-400";
  };

  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-10 sm:px-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold text-zinc-100 mb-8">Audit Trail</h1>
        <ReviewerPanel page="/audit" access={access} error={error} loading={loading} refresh={fetchData} />

        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Total Events</p><p className="text-2xl font-bold text-zinc-100">{stats.total_events ?? 0}</p></CardContent></Card>
            {Object.entries(stats.by_type || {}).slice(0, 3).map(([type, count]: [string, any]) => (
              <Card key={type} className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">{type}</p><p className="text-2xl font-bold text-zinc-100">{count}</p></CardContent></Card>
            ))}
          </div>
        )}

        {!loading && !error && <Card className="bg-zinc-900 border-zinc-800">
          <CardHeader><CardTitle className="text-zinc-100">Event Log</CardTitle></CardHeader>
          <CardContent>
            {loading ? <p className="text-zinc-500">Loading...</p> : events.length === 0 ? <p className="text-zinc-500">No audit events recorded yet</p> : (
              <div className="space-y-2 max-h-[600px] overflow-y-auto">
                {events.map((e, i) => (
                  <div key={i} className="p-3 bg-zinc-800 rounded-lg flex justify-between items-center">
                    <div>
                      <span className={`text-sm font-bold ${eventColor(e.event_type)}`}>{e.event_type}</span>
                      <span className="text-zinc-500 text-xs ml-2">{e.module}</span>
                      {e.transaction_id && <span className="text-zinc-500 text-xs ml-2">tx:{e.transaction_id.slice(0, 8)}...</span>}
                    </div>
                    <span className="text-zinc-500 text-xs">{e.timestamp?.slice(0, 19)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>}
      </div>
    </main>
  );
}
