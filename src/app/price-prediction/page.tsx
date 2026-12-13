"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function PricePredictionPage() {
  const [metrics, setMetrics] = useState<any>(null);
  const [forecast, setForecast] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [days, setDays] = useState(30);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [m, f, h] = await Promise.all([
        fetch("/api/prediction/model-status").then(r => r.json()),
        fetch(`/api/prediction/forecast?days=${days}`).then(r => r.json()),
        fetch("/api/prediction/history").then(r => r.json()),
      ]);
      setMetrics(m?.data || null);
      setForecast(f?.data?.forecast || []);
      setHistory(h?.data || []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [days]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleTrain = async () => {
    setTraining(true);
    try { await fetch("/api/prediction/train", { method: "POST" }); }
    finally { setTraining(false); setTimeout(fetchData, 3000); }
  };

  const maxPrice = Math.max(...forecast.map(f => f.predicted_price), 1);
  const histPrices = history.map(h => h.price);
  const histMax = Math.max(...histPrices, 1);

  return (
    <main className="min-h-screen bg-zinc-950 p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-zinc-100">AI Price Prediction Dashboard</h1>
          <Button onClick={handleTrain} disabled={training}>
            {training ? "Training..." : "Retrain Model"}
          </Button>
        </div>

        {metrics && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <Card className="bg-zinc-900 border-zinc-800">
              <CardHeader><CardTitle className="text-sm text-zinc-400">Model Status</CardTitle></CardHeader>
              <CardContent><p className="text-2xl font-bold text-emerald-400">{metrics.trained ? "Active" : "Not Trained"}</p></CardContent>
            </Card>
            <Card className="bg-zinc-900 border-zinc-800">
              <CardHeader><CardTitle className="text-sm text-zinc-400">RMSE</CardTitle></CardHeader>
              <CardContent><p className="text-2xl font-bold text-zinc-100">{metrics.rmse ?? "—"}</p></CardContent>
            </Card>
            <Card className="bg-zinc-900 border-zinc-800">
              <CardHeader><CardTitle className="text-sm text-zinc-400">MAE</CardTitle></CardHeader>
              <CardContent><p className="text-2xl font-bold text-zinc-100">{metrics.mae ?? "—"}</p></CardContent>
            </Card>
            <Card className="bg-zinc-900 border-zinc-800">
              <CardHeader><CardTitle className="text-sm text-zinc-400">Directional Accuracy</CardTitle></CardHeader>
              <CardContent><p className="text-2xl font-bold text-zinc-100">{((metrics.directional_acc ?? 0) * 100).toFixed(1)}%</p></CardContent>
            </Card>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-zinc-900 border-zinc-800">
            <CardHeader>
              <div className="flex justify-between items-center">
                <CardTitle className="text-zinc-100">30-Day Forecast</CardTitle>
                <select value={days} onChange={e => setDays(Number(e.target.value))}
                  className="bg-zinc-800 text-zinc-100 border border-zinc-700 rounded px-2 py-1 text-sm">
                  <option value={7}>7 days</option><option value={30}>30 days</option><option value={60}>60 days</option>
                </select>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? <p className="text-zinc-500">Loading...</p> : (
                <div className="space-y-1">
                  {forecast.slice(0, 10).map((f, i) => (
                    <div key={i} className="flex justify-between items-center py-1">
                      <span className="text-zinc-400 text-sm">{f.date}</span>
                      <span className="text-emerald-400 font-mono">${f.predicted_price}</span>
                    </div>
                  ))}
                  {forecast.length > 10 && <p className="text-zinc-500 text-sm mt-2">+ {forecast.length - 10} more days</p>}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-zinc-900 border-zinc-800">
            <CardHeader><CardTitle className="text-zinc-100">Historical Prices</CardTitle></CardHeader>
            <CardContent>
              {loading ? <p className="text-zinc-500">Loading...</p> : (
                <div className="space-y-1 max-h-80 overflow-y-auto">
                  {history.slice(-10).reverse().map((h, i) => (
                    <div key={i} className="flex justify-between items-center py-1">
                      <span className="text-zinc-400 text-sm">{h.date}</span>
                      <span className="text-zinc-200 font-mono">${h.price}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {metrics?.data_source && (
          <p className="text-zinc-500 text-xs mt-4">Data source: {metrics.data_source} | Version: {metrics.version}</p>
        )}
      </div>
    </main>
  );
}
