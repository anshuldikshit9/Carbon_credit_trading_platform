import { LockKeyhole, LogIn, RefreshCw, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { staff } from "@/lib/staff";

type Props = {
  page: "/audit" | "/risk-gate";
  access?: number;
  error: string;
  loading: boolean;
  refresh: () => void;
};

export default function ReviewerPanel({ page, access, error, loading, refresh }: Props) {
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  async function logout() {
    setPending(true);
    try {
      await staff("logout", {});
      window.location.replace("/login?next=" + page);
    } catch {
      setFailure("Sign out failed. Please retry.");
      setPending(false);
    }
  }
  if (loading) return <p className="cx-review" role="status">Checking reviewer access…</p>;
  const guest = access === 401;
  const Icon = guest ? LockKeyhole : ShieldAlert;
  return (
    <section className="cx-review" aria-label="Reviewer access">
      {access ? <>
        <span className="cx-emblem"><Icon size={26} aria-hidden /></span>
        <div>
          <h2>{guest ? "Reviewer sign-in" : "Reviewer access required"}</h2>
          <p>{guest ? (page === "/audit" ? "Sign in as an auditor or admin to view the event log and review history." : "Sign in as an auditor or admin to review held transactions.") : error}</p>
        </div>
      </> : error ? <p role="alert">{error}</p> : <strong>Reviewer tools</strong>}
      <div className="cx-controls">
        {guest ? <a className="cx-action" href={"/login?next=" + page}><LogIn size={17} aria-hidden />Sign in</a> : <>
          {!access && <button className="cx-outline" onClick={refresh}><RefreshCw size={15} aria-hidden />Refresh</button>}
          {(access === 403 || !error) && <button disabled={pending} className="cx-outline" onClick={logout}>{pending ? "Signing out…" : "Sign out"}</button>}
        </>}
      </div>
      {failure && <p role="alert">{failure}</p>}
    </section>
  );
}
