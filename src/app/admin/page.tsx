import { HydrateClient } from "@/trpc/server";
import AdminPanel from "./panel";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  return (
    <HydrateClient>
      <main className="flex min-h-screen flex-col items-center gap-6 bg-gradient-to-b from-[#2e026d] to-[#15162c] p-6 text-white">
        <h1 className="text-2xl font-bold">Admin</h1>
        <AdminPanel />
      </main>
    </HydrateClient>
  );
}
