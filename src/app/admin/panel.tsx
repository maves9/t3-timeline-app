/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, react-hooks/exhaustive-deps */
"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/trpc/react";

export default function AdminPanel() {
  const [selectedTimelineId, setSelectedTimelineId] = useState<number | null>(
    null,
  );
  const [newTimelineTitle, setNewTimelineTitle] = useState("");
  const [editTimelineTitle, setEditTimelineTitle] = useState("");

  const timelinesQuery = api.timeline.listTimelines.useQuery();
  const utils = api.useUtils();

  const createTimeline = api.timeline.createTimeline.useMutation({
    onSuccess: async (res) => {
      setSelectedTimelineId(res.id);
      setNewTimelineTitle("");
      await utils.timeline.listTimelines.invalidate();
    },
  });
  const updateTimeline = api.timeline.updateTimeline.useMutation({
    onSuccess: async () => {
      await utils.timeline.listTimelines.invalidate();
    },
  });
  const deleteTimeline = api.timeline.deleteTimeline.useMutation({
    onSuccess: async () => {
      setSelectedTimelineId(null);
      await utils.timeline.listTimelines.invalidate();
    },
  });

  // events are loaded in EventsEditor below with proper enabled flag

  const createEvent = api.timeline.createEvent.useMutation({
    onSuccess: async () => {
      await utils.timeline.getHighlights.invalidate();
      if (selectedTimelineId)
        await utils.timeline.listEventsForTimeline.invalidate({
          timelineId: selectedTimelineId,
        });
    },
  });
  const updateEvent = api.timeline.updateEvent.useMutation({
    onSuccess: async () => {
      if (selectedTimelineId)
        await utils.timeline.listEventsForTimeline.invalidate({
          timelineId: selectedTimelineId,
        });
    },
  });
  const deleteEvent = api.timeline.deleteEvent.useMutation({
    onSuccess: async () => {
      if (selectedTimelineId)
        await utils.timeline.listEventsForTimeline.invalidate({
          timelineId: selectedTimelineId,
        });
    },
  });

  const timelines = timelinesQuery.data ?? [];
  useEffect(() => {
    if (!timelines?.length) return;
    if (selectedTimelineId == null) {
      setSelectedTimelineId(timelines[0]!.id);
      setEditTimelineTitle(timelines[0]!.title ?? "");
    }
  }, [timelines?.length]);

  const selectedTimeline = useMemo(
    () => timelines.find((t) => t.id === selectedTimelineId),
    [timelines, selectedTimelineId],
  );

  return (
    <div className="grid w-full max-w-5xl grid-cols-1 gap-6 md:grid-cols-3">
      <section className="rounded bg-white/5 p-4 md:col-span-1">
        <h2 className="mb-2 font-semibold">Timelines</h2>
        <div className="space-y-2">
          <select
            className="w-full rounded bg-white/10 p-2"
            value={selectedTimelineId ?? ""}
            onChange={(e) => {
              const id = Number(e.target.value);
              setSelectedTimelineId(Number.isFinite(id) ? id : null);
              const t = timelines.find((x) => x.id === id);
              setEditTimelineTitle(t?.title ?? "");
            }}
          >
            {timelines.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <input
              value={editTimelineTitle}
              onChange={(e) => setEditTimelineTitle(e.target.value)}
              className="flex-1 rounded bg-white/10 p-2"
              placeholder="Rename timeline"
            />
            <button
              className="rounded bg-white/10 px-3 py-2"
              onClick={() => {
                if (!selectedTimelineId || !editTimelineTitle.trim()) return;
                updateTimeline.mutate({
                  id: selectedTimelineId,
                  title: editTimelineTitle,
                });
              }}
            >
              Save
            </button>
            <button
              className="rounded bg-red-500/70 px-3 py-2"
              onClick={() => {
                if (!selectedTimelineId) return;
                // simple confirm
                if (confirm("Delete timeline and all its events?")) {
                  deleteTimeline.mutate({ id: selectedTimelineId });
                }
              }}
            >
              Delete
            </button>
          </div>

          <div className="flex gap-2 pt-2">
            <input
              value={newTimelineTitle}
              onChange={(e) => setNewTimelineTitle(e.target.value)}
              className="flex-1 rounded bg-white/10 p-2"
              placeholder="New timeline title"
            />
            <button
              className="rounded bg-white/10 px-3 py-2"
              onClick={() => {
                if (!newTimelineTitle.trim()) return;
                createTimeline.mutate({ title: newTimelineTitle });
              }}
            >
              Create
            </button>
          </div>
        </div>
      </section>

      <section className="rounded bg-white/5 p-4 md:col-span-2">
        <h2 className="mb-3 font-semibold">
          Events {selectedTimeline ? `– ${selectedTimeline.title}` : ""}
        </h2>
        {selectedTimelineId ? (
          <EventsEditor
            timelineId={selectedTimelineId}
            createEvent={createEvent}
            updateEvent={updateEvent}
            deleteEvent={deleteEvent}
          />
        ) : (
          <p className="opacity-80">
            Select or create a timeline to manage events.
          </p>
        )}
      </section>
    </div>
  );
}

function EventsEditor({
  timelineId,
  createEvent,
  updateEvent,
  deleteEvent,
}: {
  timelineId: number;
  createEvent: ReturnType<typeof api.timeline.createEvent.useMutation>;
  updateEvent: ReturnType<typeof api.timeline.updateEvent.useMutation>;
  deleteEvent: ReturnType<typeof api.timeline.deleteEvent.useMutation>;
}) {
  const { data: events } = api.timeline.listEventsForTimeline.useQuery({
    timelineId,
  });

  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [tags, setTags] = useState("");

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label className="text-sm opacity-80">Title</label>
          <input
            className="w-full rounded bg-white/10 p-2"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div>
          <label className="text-sm opacity-80">Date</label>
          <input
            type="datetime-local"
            className="rounded bg-white/10 p-2"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="flex-1">
          <label className="text-sm opacity-80">Tags (comma-separated)</label>
          <input
            className="w-full rounded bg-white/10 p-2"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </div>
        <button
          className="rounded bg-white/10 px-3 py-2"
          onClick={() => {
            if (!title.trim() || !date) return;
            const when = new Date(date);
            const tagList = tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
            createEvent.mutate({
              timelineId,
              title,
              date: when,
              tags: tagList,
            });
            setTitle("");
            setDate("");
            setTags("");
          }}
        >
          Add Event
        </button>
      </div>

      <div className="divide-y divide-white/10">
        {(events ?? []).map((ev) => (
          <div key={ev.id} className="flex items-center gap-3 py-3">
            <div className="flex-1">
              <div className="font-medium">{ev.title}</div>
              <div className="text-xs opacity-80">
                {new Date(String(ev.date)).toLocaleString()}
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {(ev.tags ?? []).map((t: string) => (
                  <span
                    key={t}
                    className="rounded border border-white/20 bg-white/10 px-2 py-0.5 text-[10px]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <button
              className="rounded bg-white/10 px-3 py-2"
              onClick={() => {
                const newTitle = prompt("New title", ev.title ?? "");
                if (!newTitle) return;
                const tagCsv =
                  prompt("Tags (comma)", (ev.tags ?? []).join(", ")) ?? "";
                const tagList = tagCsv
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean);
                updateEvent.mutate({
                  id: Number(ev.id),
                  title: newTitle,
                  date: new Date(String(ev.date)),
                  tags: tagList,
                });
              }}
            >
              Edit
            </button>
            <button
              className="rounded bg-red-500/70 px-3 py-2"
              onClick={() => deleteEvent.mutate({ id: Number(ev.id) })}
            >
              Delete
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
