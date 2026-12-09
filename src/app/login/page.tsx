import { Suspense } from "react";
import LoginForm from "./login-form";
import { isLocalDb, LOCAL_DEMO } from "@/lib/db";

export const metadata = { title: "เข้าสู่ระบบ" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-brand-50 to-stone-100 p-4">
      <Suspense>
        <LoginForm demo={isLocalDb() ? LOCAL_DEMO : null} />
      </Suspense>
    </main>
  );
}
