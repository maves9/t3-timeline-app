import { HydrateClient } from "@/trpc/server";
import CreateEventForm from "./ui";

export const dynamic = "force-dynamic";

export default function NewEventPage() {
  return (
    <HydrateClient>
      <main className="flex min-h-screen flex-col items-center gap-6 bg-gradient-to-b from-[#2e026d] to-[#15162c] p-6 text-white">
        <h1 className="text-2xl font-bold">Create Event</h1>
        <CreateEventForm />
      </main>
    </HydrateClient>
  );
}
