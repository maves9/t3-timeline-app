"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/trpc/react";

export default function CreateEventForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const { data: timelines } = api.timeline.listTimelines.useQuery();
  const utils = api.useUtils();

  const [timelineId, setTimelineId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [date, setDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [color, setColor] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [tags, setTags] = useState("");

  const createEvent = api.timeline.createEvent.useMutation({
    onSuccess: async () => {
      await utils.timeline.getHighlights.invalidate();
      router.push("/");
    },
  });

  useEffect(() => {
    const q = searchParams?.get("timelineId");
    if (q && Number.isFinite(Number(q))) {
      setTimelineId(Number(q));
    } else if ((timelines?.length ?? 0) > 0) {
      setTimelineId(timelines![0]!.id);
    }
  }, [searchParams, timelines?.length]);

  const canSubmit = useMemo(() => {
    if (!timelineId) return false;
    if (!title.trim()) return false;
    if (!date) return false;
    return true;
  }, [timelineId, title, date]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !timelineId) return;

    const when = new Date(date);
    const end = endDate ? new Date(endDate) : undefined;
    const tagList = tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    createEvent.mutate({
      timelineId,
      title: title.trim(),
      summary: summary.trim() || undefined,
      date: when,
      endDate: end,
      color: color.trim() || undefined,
      sourceUrl: sourceUrl.trim() || undefined,
      tags: tagList,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-3xl space-y-4 rounded bg-white/5 p-4"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="mb-1 block text-sm opacity-90">Timeline</label>
          <select
            className="w-full rounded bg-white/10 p-2"
            value={timelineId ?? ""}
            onChange={(e) => setTimelineId(Number(e.target.value) || null)}
          >
            {(timelines ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="mb-1 block text-sm opacity-90">Title</label>
          <input
            className="w-full rounded bg-white/10 p-2"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Event title"
            required
          />
        </div>

        <div className="md:col-span-2">
          <label className="mb-1 block text-sm opacity-90">Summary</label>
          <textarea
            className="h-28 w-full rounded bg-white/10 p-2"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Short description"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm opacity-90">Date</label>
          <input
            type="datetime-local"
            className="w-full rounded bg-white/10 p-2"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-sm opacity-90">End date</label>
          <input
            type="datetime-local"
            className="w-full rounded bg-white/10 p-2"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>

        <div>
          <label className="mb-1 block text-sm opacity-90">Color</label>
          <input
            className="w-full rounded bg-white/10 p-2"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            placeholder="#RRGGBB or name"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm opacity-90">Source URL</label>
          <input
            className="w-full rounded bg-white/10 p-2"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://example.com"
          />
        </div>

        <div className="md:col-span-2">
          <label className="mb-1 block text-sm opacity-90">
            Tags (comma-separated)
          </label>
          <input
            className="w-full rounded bg-white/10 p-2"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="e.g. history, launch, v1"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 pt-2">
        <button
          type="submit"
          disabled={!canSubmit || createEvent.isPending}
          className="rounded bg-white/10 px-4 py-2 hover:bg-white/20 disabled:opacity-50"
        >
          {createEvent.isPending ? "Creating..." : "Create event"}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="rounded bg-white/10 px-4 py-2 hover:bg-white/20"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
