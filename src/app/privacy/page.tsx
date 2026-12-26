import InfoPage from "@/components/InfoPage";

export const metadata = { title: "Privacy | VerdiLedger" };

export default function Page() {
  return <InfoPage title="Privacy" intro="Where your demo activity is saved and how to manage it." sections={[
  [
    "Guest activity",
    "This browser stores guest trades and recent Hardhat receipts locally. Clearing site data removes them. Private windows may discard them when the session ends."
  ],
  [
    "Signed-in accounts",
    "The backend stores your name, email, password hash and simulated ledger in MongoDB. An HTTP-only cookie maintains your session. Signing out clears that session cookie and leaves your saved history intact."
  ],
  [
    "External services",
    "Render hosts the application and may log requests. AI prompts may be sent to Groq for processing. Keep personal details, credentials and wallet secrets out of prompts."
  ],
  [
    "Questions",
    "Use the Contact page to ask how to reach the maintainer privately. Never publish account details in a public issue."
  ]
]} />;
}
