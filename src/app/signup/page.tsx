import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { one } from "@/lib/db";
import OnboardingWizard from "@/components/onboarding/wizard";

export const metadata = { title: "สมัครเปิดร้าน" };

export default async function SignupPage() {
  const user = await getUser();
  if (user && (await one("select 1 from store_members where user_id = $1 limit 1", [user.id]))) redirect("/pos");
  return (
    <main className="min-h-dvh bg-gradient-to-br from-brand-50 via-stone-50 to-stone-100 px-4 py-6 sm:py-12">
      <OnboardingWizard start="phone" resumeAtStore={!!user} />
    </main>
  );
}
