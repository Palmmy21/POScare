import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import OnboardingWizard from "@/components/onboarding/wizard";

export const metadata = { title: "เปิดร้านใหม่" };

export default async function OnboardingPage() {
  if (!(await getUser())) redirect("/login?next=/onboarding");
  return (
    <main className="min-h-dvh bg-gradient-to-br from-brand-50 via-stone-50 to-stone-100 px-4 py-6 sm:py-12">
      <OnboardingWizard start="store" />
    </main>
  );
}
