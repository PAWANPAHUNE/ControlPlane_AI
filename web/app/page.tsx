import { redirect } from "next/navigation";
import { auth } from "@/auth";
import Workspace from "@/components/Workspace";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // Signed in with Google while the pipeline server was asleep: the account could
  // not be linked to a backend user. Send them back with an explanation; signing
  // in again retries the link.
  if (!session.user.id) redirect("/login?error=backend");
  return (
    <Workspace
      user={{
        id: session.user.id,
        email: session.user.email ?? "",
        name: session.user.name ?? "",
      }}
    />
  );
}
