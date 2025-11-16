import Timeline from "@/app/_components/timeline";
import { api, HydrateClient } from "@/trpc/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  void api.post.getLatest.prefetch();

  return (
    <HydrateClient>
      <main className="flex min-h-screen flex-col items-stretch justify-start bg-gradient-to-b from-[#2e026d] to-[#15162c] text-white">
        <div className="w-full flex flex-col items-center gap-12 px-4 py-8">
          <Timeline />
        </div>
      </main>
    </HydrateClient>
  );
}
