"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const API = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

function RiskBadge({ level }: { level: string }) {
  const styles: Record<string, string> = {
    high:   "bg-red-500/20 text-red-400 border border-red-500/40",
    medium: "bg-amber-500/20 text-amber-400 border border-amber-500/40",
    low:    "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40",
  };
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${styles[level] || styles.low}`}>
      {level}
    </span>
  );
}

function ScoreBar({ score }: { score: number }) {
  const color = score >= 70 ? "bg-red-500" : score >= 40 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-2 bg-zinc-700 rounded-full overflow-hidden">
        <div className={`h-full ${color} transition-all`} style={{ width: `${score}%` }} />
      </div>
      <span className="text-zinc-300 text-sm font-mono w-8">{score}</span>
    </div>
  );
}

export default function FraudDetectionPage() {
  const [metrics, setMetrics]         = useState<any>(null);
  const [flaggedUsers, setFlaggedUsers] = useState<any[]>([]);
  const [alerts, setAlerts]           = useState<any[]>([]);
  const [modelStatus, setModelStatus] = useState<any>(null);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [loading, setLoading]         = useState(true);
  const [scanning, setScanning]       = useState(false);
  const [training, setTraining]       = useState(false);
  const [activeTab, setActiveTab]     = useState<"users" | "alerts" | "model">("users");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [m, u, a, ms] = await Promise.all([
        fetch(`${API}/api/fraud/metrics`).then(r => r.json()),
        fetch(`${API}/api/fraud/users?limit=50`).then(r => r.json()),
        fetch(`${API}/api/fraud/alerts?limit=30`).then(r => r.json()),
        fetch(`${API}/api/fraud/model-status`).then(r => r.json()),
      ]);
      setMetrics(m?.data || null);
      setFlaggedUsers(u?.flagged_users || []);
      setAlerts(a?.alerts || []);
      setModelStatus(ms?.data || null);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const loadUserProfile = async (userId: string) => {
    setSelectedUser(userId);
    setUserProfile(null);
    try {
      const res = await fetch(`${API}/api/fraud/user/${encodeURIComponent(userId)}`);
      const data = await res.json();
      setUserProfile(data);
    } catch (e) { console.error(e); }
  };

  const handleScanAll = async () => {
    setScanning(true);
    try {
      await fetch(`${API}/api/fraud/scan-all`, { method: "POST" });
      setTimeout(() => { fetchData(); setScanning(false); }, 5000);
    } catch { setScanning(false); }
  };

  const handleTrain = async () => {
    setTraining(true);
    try {
      await fetch(`${API}/api/fraud/train`, { method: "POST" });
      setTimeout(() => { fetchData(); setTraining(false); }, 5000);
    } catch { setTraining(false); }
  };

  const handleAuditorDecision = async (txId: string, decision: string) => {
    await fetch(`${API}/api/fraud/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transaction_id: txId, decision, reviewer_id: "auditor" }),
    });
    fetchData();
  };

  return (
    <main className="min-h-screen bg-zinc-950 p-6">
      <div className="max-w-7xl mx-auto">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-zinc-100">Fraud Detection</h1>
            <p className="text-zinc-500 text-sm mt-1">
              Isolation Forest — automatically analyzes every trade from real user behavior
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleTrain} disabled={training} variant="outline"
              className="border-zinc-700 text-zinc-300 hover:bg-zinc-800">
              {training ? "Training..." : "🔁 Retrain Model"}
            </Button>
            <Button onClick={handleScanAll} disabled={scanning}
              className="bg-indigo-600 hover:bg-indigo-700">
              {scanning ? "Scanning..." : "🔍 Scan All Users"}
            </Button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
          {[
            { label: "Total Analyzed",  val: metrics?.total_analyzed ?? 0,  color: "text-zinc-100" },
            { label: "Low Risk",        val: metrics?.low_risk ?? 0,         color: "text-emerald-400" },
            { label: "Medium Risk",     val: metrics?.medium_risk ?? 0,      color: "text-amber-400" },
            { label: "High Risk",       val: metrics?.high_risk ?? 0,        color: "text-red-400" },
            { label: "Model F1",        val: modelStatus?.trained ? `${((modelStatus.f1_score||0)*100).toFixed(1)}%` : "—", color: "text-indigo-400" },
          ].map(({ label, val, color }) => (
            <Card key={label} className="bg-zinc-900 border-zinc-800">
              <CardContent className="pt-4">
                <p className="text-zinc-500 text-xs">{label}</p>
                <p className={`text-2xl font-bold mt-1 ${color}`}>{val}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-zinc-900 p-1 rounded-lg w-fit border border-zinc-800">
          {(["users","alerts","model"] as const).map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-all
                ${activeTab === tab ? "bg-zinc-700 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}>
              {tab === "users" ? "🚨 Flagged Users" : tab === "alerts" ? "📋 Alert Feed" : "🤖 Model Info"}
            </button>
          ))}
        </div>

        {/* USERS TAB */}
        {activeTab === "users" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="bg-zinc-900 border-zinc-800">
              <CardHeader>
                <CardTitle className="text-zinc-100 text-sm">
                  Flagged Users ({flaggedUsers.length})
                  <span className="text-zinc-500 font-normal ml-2 text-xs">
                    — auto-detected from real trade behavior
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? <p className="text-zinc-500 text-sm">Loading...</p>
                  : flaggedUsers.length === 0 ? (
                    <div className="text-center py-8">
                      <p className="text-zinc-500">No flagged users yet.</p>
                      <p className="text-zinc-600 text-xs mt-1">Click "Scan All Users" to analyze existing trades.</p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                      {flaggedUsers.map((u, i) => (
                        <button key={i} onClick={() => loadUserProfile(u.user_id)}
                          className={`w-full text-left p-3 rounded-lg border transition-all
                            ${selectedUser === u.user_id
                              ? "bg-zinc-700 border-indigo-500"
                              : "bg-zinc-800 border-zinc-700 hover:border-zinc-600"}`}>
                          <div className="flex justify-between items-start mb-1">
                            <span className="text-zinc-300 text-xs font-mono truncate max-w-[180px]">
                              {u.user_id}
                            </span>
                            <RiskBadge level={u.risk_level} />
                          </div>
                          <ScoreBar score={Math.round(u.max_risk_score)} />
                          <div className="flex gap-3 mt-2 text-zinc-500 text-xs">
                            <span>Trades: {u.total_tx_analyzed}</span>
                            <span>High: {u.high_risk_tx}</span>
                            <span>Med: {u.medium_risk_tx}</span>
                          </div>
                          {u.reasons?.length > 0 && (
                            <div className="mt-1">
                              {u.reasons.slice(0, 2).map((r: string, j: number) => (
                                <p key={j} className="text-zinc-500 text-xs">• {r}</p>
                              ))}
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
              </CardContent>
            </Card>

            {/* User Profile */}
            <Card className="bg-zinc-900 border-zinc-800">
              <CardHeader>
                <CardTitle className="text-zinc-100 text-sm">
                  {selectedUser ? `Profile: ${selectedUser.slice(0, 16)}...` : "Select a user"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!selectedUser && (
                  <p className="text-zinc-500 text-sm">Click a user on the left to see their behavioral profile.</p>
                )}
                {selectedUser && !userProfile && (
                  <p className="text-zinc-500 text-sm">Loading profile...</p>
                )}
                {userProfile && (
                  <div className="space-y-4">
                    {/* Overall risk */}
                    <div className="flex justify-between items-center p-3 bg-zinc-800 rounded-lg">
                      <span className="text-zinc-400 text-sm">Overall Risk</span>
                      <div className="flex items-center gap-2">
                        <ScoreBar score={Math.round(userProfile.overall_risk)} />
                        <RiskBadge level={userProfile.risk_level} />
                      </div>
                    </div>

                    {/* Behavioral features */}
                    <div>
                      <p className="text-zinc-500 text-xs font-medium mb-2">BEHAVIORAL FEATURES (from real trades)</p>
                      <div className="grid grid-cols-2 gap-2">
                        {userProfile.behavior?.features && Object.entries(userProfile.behavior.features).map(([k, v]: [string, any]) => (
                          <div key={k} className="bg-zinc-800 p-2 rounded text-xs">
                            <p className="text-zinc-500">{k.replace(/_/g, " ")}</p>
                            <p className="text-zinc-200 font-mono">{typeof v === "number" ? v.toFixed(2) : String(v)}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Trade stats */}
                    <div className="flex gap-4 text-sm">
                      <div className="bg-zinc-800 p-2 rounded flex-1 text-center">
                        <p className="text-zinc-500 text-xs">Total Trades</p>
                        <p className="text-zinc-100 font-bold">{userProfile.behavior?.total_trades}</p>
                      </div>
                      <div className="bg-zinc-800 p-2 rounded flex-1 text-center">
                        <p className="text-zinc-500 text-xs">Buy Vol</p>
                        <p className="text-zinc-100 font-bold">{userProfile.behavior?.buy_volume}</p>
                      </div>
                      <div className="bg-zinc-800 p-2 rounded flex-1 text-center">
                        <p className="text-zinc-500 text-xs">Sell Vol</p>
                        <p className="text-zinc-100 font-bold">{userProfile.behavior?.sell_volume}</p>
                      </div>
                    </div>

                    {/* Risk history */}
                    <div>
                      <p className="text-zinc-500 text-xs font-medium mb-2">RISK HISTORY</p>
                      <div className="space-y-1 max-h-40 overflow-y-auto">
                        {userProfile.risk_history?.slice(0, 10).map((r: any, i: number) => (
                          <div key={i} className="flex justify-between items-center text-xs bg-zinc-800 px-2 py-1 rounded">
                            <span className="text-zinc-500 font-mono">{r.analyzed_at?.slice(0, 16)}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-zinc-400">{r.risk_score}/100</span>
                              <RiskBadge level={r.risk_level} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* ALERTS TAB */}
        {activeTab === "alerts" && (
          <Card className="bg-zinc-900 border-zinc-800">
            <CardHeader>
              <CardTitle className="text-zinc-100 text-sm">
                Alert Feed — medium + high risk transactions from real trades
              </CardTitle>
            </CardHeader>
            <CardContent>
              {alerts.length === 0 ? (
                <p className="text-zinc-500 text-sm py-8 text-center">No alerts yet. Buy/sell some credits to generate real data.</p>
              ) : (
                <div className="space-y-2 max-h-[600px] overflow-y-auto">
                  {alerts.map((a, i) => (
                    <div key={i} className="p-3 bg-zinc-800 rounded-lg">
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <span className="text-zinc-400 text-xs font-mono">{a.user_id?.slice(0, 20)}...</span>
                          <span className="text-zinc-600 text-xs ml-2">{a.created_at?.slice(0, 16)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-300 text-sm font-mono">${a.tx_amount_usd?.toFixed(2)}</span>
                          <RiskBadge level={a.risk_level} />
                        </div>
                      </div>
                      <ScoreBar score={a.risk_score} />
                      {a.reasons?.length > 0 && (
                        <div className="mt-2 space-y-0.5">
                          {a.reasons.map((r: string, j: number) => (
                            <p key={j} className="text-zinc-500 text-xs">⚠ {r}</p>
                          ))}
                        </div>
                      )}
                      {!a.auditor_review && (
                        <div className="flex gap-2 mt-2">
                          <button onClick={() => handleAuditorDecision(a.transaction_id, "approved")}
                            className="px-2 py-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded">
                            ✓ Approve
                          </button>
                          <button onClick={() => handleAuditorDecision(a.transaction_id, "rejected")}
                            className="px-2 py-1 text-xs bg-red-600 hover:bg-red-700 text-white rounded">
                            ✗ Reject
                          </button>
                          <button onClick={() => handleAuditorDecision(a.transaction_id, "investigating")}
                            className="px-2 py-1 text-xs bg-amber-600 hover:bg-amber-700 text-white rounded">
                            🔍 Investigate
                          </button>
                        </div>
                      )}
                      {a.auditor_review && (
                        <p className="text-zinc-500 text-xs mt-1">
                          Reviewed: <span className="font-bold">{a.auditor_review.decision}</span> by {a.auditor_review.reviewer_id}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* MODEL TAB */}
        {activeTab === "model" && modelStatus && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="bg-zinc-900 border-zinc-800">
              <CardHeader><CardTitle className="text-zinc-100 text-sm">Model Performance</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {[
                  { label: "Trained",         val: modelStatus.trained ? "✅ Yes" : "❌ No" },
                  { label: "Version",          val: modelStatus.version || "—" },
                  { label: "Trained At",       val: modelStatus.trained_at?.slice(0, 19) || "—" },
                  { label: "F1 Score",         val: modelStatus.trained ? `${((modelStatus.f1_score||0)*100).toFixed(1)}%` : "—" },
                  { label: "Precision",        val: modelStatus.trained ? `${((modelStatus.precision||0)*100).toFixed(1)}%` : "—" },
                  { label: "Recall",           val: modelStatus.trained ? `${((modelStatus.recall||0)*100).toFixed(1)}%` : "—" },
                  { label: "False Positive Rate", val: modelStatus.trained ? `${((modelStatus.false_positive_rate||0)*100).toFixed(1)}%` : "—" },
                  { label: "Training Records", val: modelStatus.n_total || "—" },
                  { label: "Normal Samples",   val: modelStatus.n_normal || "—" },
                  { label: "Anomaly Samples",  val: modelStatus.n_anomaly || "—" },
                  { label: "Data Source",      val: modelStatus.data_source || "—" },
                ].map(({ label, val }) => (
                  <div key={label} className="flex justify-between py-1 border-b border-zinc-800">
                    <span className="text-zinc-500 text-sm">{label}</span>
                    <span className="text-zinc-200 text-sm font-mono">{val}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card className="bg-zinc-900 border-zinc-800">
              <CardHeader><CardTitle className="text-zinc-100 text-sm">How It Works</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm text-zinc-400">
                <p>1. Every time a user buys or sells credits, their <span className="text-zinc-200">full trade history</span> is pulled from MongoDB.</p>
                <p>2. 12 behavioral features are computed: TX frequency, wallet age, price deviation, repeated patterns, volume, etc.</p>
                <p>3. The <span className="text-zinc-200">Isolation Forest</span> model was trained on 15,000 synthetic transactions covering normal and anomalous behavior patterns.</p>
                <p>4. Each user receives a <span className="text-zinc-200">risk score 0-100</span>. High scores indicate statistically unusual behavior.</p>
                <p>5. Flagged transactions appear in the alert feed for auditor review.</p>
                <p className="text-zinc-500 text-xs border-t border-zinc-800 pt-2 mt-2">
                  Note: Isolation Forest detects statistical anomalies, not confirmed fraud. Human auditor review is required before any action.
                </p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </main>
  );
}
