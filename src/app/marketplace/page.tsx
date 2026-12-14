import { redirect } from "next/navigation";
import ModernMarketplace from '@/components/ModernMarketplace';

export default function MarketplacePage() {
  if (!process.env.NEXT_PUBLIC_CONTRACT_ADDRESS) redirect("/wallet");
  return <ModernMarketplace />;
}
