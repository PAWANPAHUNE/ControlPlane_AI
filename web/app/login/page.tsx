import { redirect } from "next/navigation";
import { auth } from "@/auth";
import LoginPanel from "@/components/LoginPanel";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await auth();
  if (session?.user?.id) redirect("/");
  return (
    <LoginPanel
      googleEnabled={Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET)}
      emailEnabled={Boolean(process.env.BACKEND_URL)}
    />
  );
}
