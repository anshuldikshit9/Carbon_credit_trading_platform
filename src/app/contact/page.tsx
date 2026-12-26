import InfoPage from "@/components/InfoPage";

export const metadata = { title: "Contact | VerdiLedger" };

export default function Page() {
  return <InfoPage title="Contact" intro="Report a bug, suggest a feature or share feedback with the VerdiLedger maintainer." sections={[
  [
    "Reproduce the problem",
    "Include the page path, your browser, the steps you tried and the result you expected. Mention whether you used a guest or signed-in wallet."
  ],
  [
    "Keep reports safe",
    "GitHub issues are public. Remove personal information from screenshots. Never include passwords, API keys, session cookies or wallet secrets. For sensitive matters, request a private channel without posting details."
  ]
]} contact />;
}
