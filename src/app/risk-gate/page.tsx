"use client";
import ReviewerPanel from "@/components/ReviewerPanel";
import { staff, AccessError } from "@/lib/staff";

import { useReducer, useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function RiskGatePage() {
  const [metricsVersion, refreshMetrics] = useReducer((v: number) => v + 1, 0);
  const [assessmentError, setAssessmentError] = useState("");
  const [held, setHeld] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [assessing, setAssessing] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [txForm, setTxForm] = useState({ user_id: "demo_user", tx_amount_usd: 1000, credit_quantity: 10, wallet_age_days: 30, tx_freq_24h: 1, m1_integrity_score: 80, m2_volatility_score: 30, m4_sustainability_risk: 20, m5_portfolio_risk: 25 });

  const [access, setAccess] = useState<number>();
  const [error, setError] = useState("");
  const fetchData = useCallback(async () => {
    setHeld([]);
    setLoading(true);
    setError("");
    setAccess(undefined);
    refreshMetrics();
    try {
      const h = await staff("held");
      setHeld(h?.transactions || []);
    } catch (e) { setAccess(e instanceof AccessError ? e.status : undefined); setError(e instanceof Error ? e.message : "Request failed"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleAssess = async () => {
    setAssessing(true);
    setAssessmentError("");
    setResult(null);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000"}/api/risk/assess`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(txForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error("Assessment failed. Check your inputs and retry.");
      setResult(data);
      fetchData();
    } catch (e) { setAssessmentError(e instanceof Error ? e.message : "Request failed"); }
    finally { setAssessing(false); }
  };

  const handleDecision = async (txId: string, decision: string) => {
    setLoading(true);
    try {
      await staff("decision", { transaction_id: txId, decision });
      await fetchData();
    } catch (e) {
      if (e instanceof AccessError) { setAccess(e.status); setHeld([]); }
      setError(e instanceof Error ? e.message : "Decision failed");
      setLoading(false);
    }
  };

  const riskColor = (level: string) => level === "high" ? "text-red-400" : level === "medium" ? "text-amber-400" : "text-emerald-400";

  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-10 sm:px-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold text-zinc-100 mb-8">Integration Risk Gate</h1>
        <ReviewerPanel page="/risk-gate" access={access} error={error} loading={loading} refresh={fetchData} />

        <RiskMetrics version={metricsVersion} />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-zinc-900 border-zinc-800">
            <CardHeader><CardTitle className="text-zinc-100">Assess Transaction</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div><Label className="text-zinc-400">TX Amount (USD)</Label><Input type="number" value={txForm.tx_amount_usd} onChange={e => setTxForm({...txForm, tx_amount_usd: +e.target.value})} className="bg-zinc-800 border-zinc-700" /></div>
              <div><Label className="text-zinc-400">Credit Quantity</Label><Input type="number" value={txForm.credit_quantity} onChange={e => setTxForm({...txForm, credit_quantity: +e.target.value})} className="bg-zinc-800 border-zinc-700" /></div>
              <div><Label className="text-zinc-400">M1 Integrity (0-100, higher=better)</Label><Input type="number" value={txForm.m1_integrity_score} onChange={e => setTxForm({...txForm, m1_integrity_score: +e.target.value})} className="bg-zinc-800 border-zinc-700" /></div>
              <div><Label className="text-zinc-400">M2 Volatility Risk (0-100)</Label><Input type="number" value={txForm.m2_volatility_score} onChange={e => setTxForm({...txForm, m2_volatility_score: +e.target.value})} className="bg-zinc-800 border-zinc-700" /></div>
              <Button onClick={handleAssess} disabled={assessing} className="w-full">{assessing ? "Assessing..." : "Assess Risk"}</Button>
              {assessmentError && <p role="alert" className="text-amber-300">{assessmentError}</p>}
              {result && (
                <div className="p-4 bg-zinc-800 rounded-lg">
                  <p className="text-zinc-400 text-sm">Status: <span className={`font-bold ${riskColor(result.breakdown?.risk_level || "")}`}>{result.status?.toUpperCase()}</span></p>
                  <p className="text-zinc-400 text-sm">Risk Score: <span className="text-zinc-100 font-bold">{result.risk_score}/100</span></p>
                  <p className="text-zinc-500 text-xs mt-1">{result.action}</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-zinc-900 border-zinc-800">
            <CardHeader><CardTitle className="text-zinc-100">Held Transactions (Auditor)</CardTitle></CardHeader>
            <CardContent>
              {loading ? <p className="text-zinc-500">Loading...</p> : error ? null : held.length === 0 ? <p className="text-zinc-500">No held transactions</p> : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {held.map((t, i) => (
                    <div key={i} className="p-3 bg-zinc-800 rounded-lg">
                      <div className="flex justify-between"><span className="text-zinc-300 text-sm">${t.tx_amount_usd?.toFixed(2)}</span><span className={`text-xs font-bold ${riskColor(t.risk_level)}`}>{t.risk_score}/100 {t.risk_level?.toUpperCase()}</span></div>
                      <div className="flex gap-2 mt-2">
                        <Button size="sm" onClick={() => handleDecision(t.transaction_id, "approved")} className="bg-emerald-600 hover:bg-emerald-700">Approve</Button>
                        <Button size="sm" variant="destructive" onClick={() => handleDecision(t.transaction_id, "rejected")}>Reject</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}

const fields = ["total", "approved", "held", "rejected", "high_risk"] as const;
type Counts = Record<typeof fields[number], number>;

function RiskMetrics({ version }: { version: number }) {
  const [metrics, setMetrics] = useState<Counts | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useReducer((v: number) => v + 1, 0);

  useEffect(() => {
    if (!version) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 15000);
    setFailed(false);
    setMetrics(null);
    async function load() {
      try {
        const response = await fetch("/api/backend/api/risk/metrics", {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error("Metrics unavailable");
        const { success, data } = await response.json();
        if (!success || !fields.every(key => Number.isSafeInteger(data?.[key]) && data[key] >= 0)) {
          throw new Error("Invalid risk metrics");
        }
        if (active) setMetrics(data);
      } catch {
        if (active) setFailed(true);
      } finally {
        clearTimeout(timer);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [version, attempt]);

  if (failed) return (
    <div className="flex items-center flex-wrap gap-4 mb-8">
      <p role="status" className="text-amber-300">Risk metrics are temporarily unavailable.</p>
      <button className="cx-outline" onClick={retry}>Retry metrics</button>
    </div>
  );
  if (!metrics) return <p role="status" className="mb-8">Loading risk metrics…</p>;
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
      <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Total</p><p className="text-2xl font-bold text-zinc-100">{metrics.total}</p></CardContent></Card>
      <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Approved</p><p className="text-2xl font-bold text-emerald-400">{metrics.approved}</p></CardContent></Card>
      <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Held</p><p className="text-2xl font-bold text-amber-400">{metrics.held}</p></CardContent></Card>
      <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">Rejected</p><p className="text-2xl font-bold text-red-400">{metrics.rejected}</p></CardContent></Card>
      <Card className="bg-zinc-900 border-zinc-800"><CardContent><p className="text-zinc-400 text-xs mt-4">High Risk</p><p className="text-2xl font-bold text-red-400">{metrics.high_risk}</p></CardContent></Card>
    </div>
  );
}
