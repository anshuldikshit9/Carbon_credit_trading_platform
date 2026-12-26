import InfoPage from "@/components/InfoPage";

export const metadata = { title: "Demo terms | VerdiLedger" };

export default function Page() {
  return <InfoPage title="Demo terms" intro="VerdiLedger is an educational simulation. No real funds or carbon credits are exchanged." sections={[
  [
    "Virtual balances",
    "CXC has no cash value. Prices are simulated and fees are deducted only from virtual balances. A retirement certificate records a demo action and carries no environmental claim."
  ],
  [
    "Contract runs",
    "Hardhat uses temporary test accounts. Each run starts fresh. Saved receipts describe that run only and cannot establish ownership on a public network."
  ],
  [
    "AI and availability",
    "Models can make mistakes. Predictions use synthetic training data. Do not rely on these outputs for trading decisions. Demo data and service availability may change."
  ]
]} />;
}
