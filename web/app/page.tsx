import { redirect } from "next/navigation";
import { auth } from "@/auth";
import Workspace from "@/components/Workspace";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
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
