"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SustainabilityPage() {
  const [history, setHistory] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [userId, setUserId] = useState("");
  const [footprint, setFootprint] = useState({ carbon_kg: 500, plastic_kg: 4, water_liters: 3000, energy_kwh: 350, transport_km: 100, category: "monthly", period: "monthly" });

  const fetchData = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [h, a, r] = await Promise.all([
        fetch(`/api/sustainability/history?user_id=${userId}`).then(r => r.json()),
        fetch(`/api/sustainability/analytics?user_id=${userId}`).then(r => r.json()),
        fetch(`/api/sustainability/recommendations?user_id=${userId}`).then(r => r.json()),
      ]);
      setHistory(h?.history || []);
      setAnalytics(a?.data || null);
      setRecommendations(r?.recommendations || []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [userId]);

  useEffect(() => {
    const id = typeof window !== "undefined" ? localStorage.getItem("carbonx_user_id") || "demo_user" : "demo_user";
    setUserId(id);
  }, []);

  useEffect(() => { if (userId) fetchData(); }, [userId, fetchData]);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await fetch("/api/sustainability/footprint", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, ...footprint, source: "manual" }),
      });
      fetchData();
    } catch (e) { console.error(e); }
    finally { setSubmitting(false); }
  };

  return (
    <main className="min-h-screen bg-zinc-950 p-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold text-zinc-100 mb-8">Sustainability Intelligence</h1>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Total Carbon (kg)</p><p className="text-2xl font-bold text-zinc-100">{analytics?.summary?.total_carbon_kg ?? 0}</p></CardContent></Card>
          <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Avg Carbon/mo</p><p className="text-2xl font-bold text-zinc-100">{analytics?.summary?.avg_carbon_kg ?? 0}</p></CardContent></Card>
          <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Sustainability Score</p><p className="text-2xl font-bold text-emerald-400">{analytics?.summary?.latest_score ?? "—"}</p></CardContent></Card>
          <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Records</p><p className="text-2xl font-bold text-zinc-100">{analytics?.summary?.records_count ?? 0}</p></CardContent></Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-zinc-900 border-zinc-800">
            <CardHeader><CardTitle className="text-zinc-100">Record Footprint</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div><Label className="text-zinc-400">Carbon (kg CO2e)</Label><Input type="number" value={footprint.carbon_kg} onChange={e => setFootprint({...footprint, carbon_kg: +e.target.value})} className="bg-zinc-800 border-zinc-700" /></div>
              <div><Label className="text-zinc-400">Plastic (kg)</Label><Input type="number" value={footprint.plastic_kg} onChange={e => setFootprint({...footprint, plastic_kg: +e.target.value})} className="bg-zinc-800 border-zinc-700" /></div>
              <div><Label className="text-zinc-400">Water (liters)</Label><Input type="number" value={footprint.water_liters} onChange={e => setFootprint({...footprint, water_liters: +e.target.value})} className="bg-zinc-800 border-zinc-700" /></div>
              <div><Label className="text-zinc-400">Energy (kWh)</Label><Input type="number" value={footprint.energy_kwh} onChange={e => setFootprint({...footprint, energy_kwh: +e.target.value})} className="bg-zinc-800 border-zinc-700" /></div>
              <Button onClick={handleSubmit} disabled={submitting} className="w-full">{submitting ? "Saving..." : "Save Record"}</Button>
            </CardContent>
          </Card>

          <Card className="bg-zinc-900 border-zinc-800">
            <CardHeader><CardTitle className="text-zinc-100">Recommendations</CardTitle></CardHeader>
            <CardContent>
              {recommendations.map((r, i) => (
                <p key={i} className="text-zinc-300 text-sm mb-2">🌱 {r}</p>
              ))}
            </CardContent>
          </Card>
        </div>

        {history.length > 0 && (
          <Card className="bg-zinc-900 border-zinc-800 mt-6">
            <CardHeader><CardTitle className="text-zinc-100">History</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-1 max-h-60 overflow-y-auto">
                {history.map((h, i) => (
                  <div key={i} className="flex justify-between py-1 text-sm">
                    <span className="text-zinc-400">{h.created_at?.slice(0,10)}</span>
                    <span className="text-zinc-300">Carbon: {h.carbon_kg}kg | Score: {h.sustainability_score}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
