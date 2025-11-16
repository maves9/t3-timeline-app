/* eslint-disable @typescript-eslint/prefer-optional-chain */
import { z } from "zod";
import { eq, inArray } from "drizzle-orm";
import { createTRPCRouter, publicProcedure } from "@/server/api/trpc";
import {
  timelines,
  events,
  tags,
  eventTags,
  eventConnections,
} from "@/server/db/schema";

export const timelineRouter = createTRPCRouter({
  listTimelines: publicProcedure.query(async ({ ctx }) => {
    // Return only JSON-serializable fields to avoid any transformer mismatch
    const rows = await ctx.db
      .select({
        id: timelines.id,
        title: timelines.title,
        description: timelines.description,
      })
      .from(timelines);
    return rows;
  }),

  // Return lightweight event objects for the timeline view
  getHighlights: publicProcedure
    .input(z.object({ timelineId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      // Choose a timeline: specified or first available; if none, return sample placeholders
      const allTimelines = await ctx.db.select().from(timelines);
      const timelineId = input?.timelineId ?? allTimelines[0]?.id;

      if (!timelineId) {
        // return placeholder items when DB is empty
        const now = Date.now();
        return [
          {
            id: "past",
            date: new Date(now - 1000 * 60 * 60 * 24 * 365).toISOString(),
            title: "Past",
            summary: "A sample past event.",
            tags: ["archive", "history"],
          },
          {
            id: "present",
            date: new Date().toISOString(),
            title: "Present",
            summary: "Right now.",
            tags: ["now", "live"],
          },
          {
            id: "future",
            date: new Date(now + 1000 * 60 * 60 * 24 * 365).toISOString(),
            title: "Future",
            summary: "Some time ahead.",
            tags: ["planning", "vision"],
          },
        ];
      }

      // Load events for the chosen timeline
      const evs = await ctx.db
        .select()
        .from(events)
        .where(eq(events.timelineId, timelineId));

      if (evs.length === 0)
        return [] as Array<{
          id: string;
          date: string;
          title: string;
          summary?: string | null;
          tags: string[];
        }>;

      // Load tags for these events
      const evIds = evs.map((e) => e.id);
      const etRows = await ctx.db
        .select()
        .from(eventTags)
        .where(inArray(eventTags.eventId, evIds));
      const tagIds = [...new Set(etRows.map((r) => r.tagId))];
      const tagRows = tagIds.length
        ? await ctx.db.select().from(tags).where(inArray(tags.id, tagIds))
        : [];

      const tagsById = new Map(tagRows.map((t) => [t.id, t] as const));
      const tagsByEvent = new Map<number, string[]>();
      for (const row of etRows) {
        const list = tagsByEvent.get(row.eventId) ?? [];
        const t = tagsById.get(row.tagId);
        if (t) list.push(t.name ?? "");
        tagsByEvent.set(row.eventId, list);
      }

      return evs.map((e) => ({
        id: String(e.id),
        date: new Date(e.date).toISOString(),
        title: e.title,
        summary: e.summary,
        tags: tagsByEvent.get(e.id) ?? [],
      }));
    }),

  createTimeline: publicProcedure
    .input(
      z.object({
        title: z.string().min(1),
        description: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [res] = await ctx.db
        .insert(timelines)
        .values({ title: input.title, description: input.description })
        .returning({ id: timelines.id });
      return res!;
    }),

  createEvent: publicProcedure
    .input(
      z.object({
        timelineId: z.number(),
        title: z.string().min(1),
        summary: z.string().optional(),
        date: z.date(),
        endDate: z.date().optional(),
        color: z.string().optional(),
        sourceUrl: z.string().url().optional(),
        tags: z.array(z.string()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [ev] = await ctx.db
        .insert(events)
        .values({
          timelineId: input.timelineId,
          title: input.title,
          summary: input.summary,
          date: input.date,
          endDate: input.endDate,
          color: input.color,
          sourceUrl: input.sourceUrl,
        })
        .returning({ id: events.id });
      if (!ev) throw new Error("Failed to insert event");

      if (input.tags && input.tags.length) {
        // Upsert tags by name, then link
        const existingTags = await ctx.db
          .select()
          .from(tags)
          .where(inArray(tags.name, input.tags));
        const existingByName = new Map(
          existingTags.map((t) => [t.name ?? "", t.id] as const),
        );
        const newNames = input.tags.filter((n) => !existingByName.has(n));
        if (newNames.length) {
          const insertedArrays = await Promise.all(
            newNames.map((name) =>
              ctx.db
                .insert(tags)
                .values({ name })
                .returning({ id: tags.id, name: tags.name }),
            ),
          );
          insertedArrays.forEach((arr) => {
            const t = arr[0];
            if (t) existingByName.set(t.name ?? "", t.id);
          });
        }
        const pairs = input.tags.map((n) => ({
          eventId: ev.id,
          tagId: existingByName.get(n)!,
        }));
        if (pairs.length) await ctx.db.insert(eventTags).values(pairs);
      }

      return ev;
    }),

  connectEvents: publicProcedure
    .input(
      z.object({
        fromEventId: z.number(),
        toEventId: z.number(),
        type: z.enum(["causes", "relates", "contradicts"]).default("relates"),
        note: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [res] = await ctx.db
        .insert(eventConnections)
        .values({
          fromEventId: input.fromEventId,
          toEventId: input.toEventId,
          type: input.type,
          note: input.note,
        })
        .returning({ id: eventConnections.id });
      return res!;
    }),

  // Seed a humorous Skyrim release timeline and return its id
  seedSkyrim: publicProcedure.mutation(async ({ ctx }) => {
    const title = "Skyrim: The Many, Many Releases";
    const description =
      "A scholarly study in the ancient art of porting one game to absolutely everything, including your toaster.";

    // Find or create the timeline
    const existing = await ctx.db
      .select()
      .from(timelines)
      .where(eq(timelines.title, title));
    const timelineId =
      existing[0]?.id ??
      (
        await ctx.db
          .insert(timelines)
          .values({ title, description })
          .returning({ id: timelines.id })
      )[0]!.id;

    // Canon-ish release moments with a light comedic twist
    const items: Array<{
      when: Date;
      title: string;
      summary: string;
      tags: string[];
    }> = [
      {
        when: new Date("2011-11-11T00:00:00Z"),
        title: "Original Release (PC/PS3/360)",
        summary:
          "You wake up in a cart. Todd Howard whispers: 'See that mountain? You can climb it.'",
        tags: ["skyrim"],
      },
      {
        when: new Date("2013-06-04T00:00:00Z"),
        title: "Legendary Edition",
        summary: "All DLC bundled. Because you were going to buy them anyway.",
        tags: ["skyrim"],
      },
      {
        when: new Date("2016-10-28T00:00:00Z"),
        title: "Special Edition (PC/PS4/Xbox One)",
        summary:
          "Remastered. Now with 37% more God Rays and 200% more 'it just works'.",
        tags: ["skyrim"],
      },
      {
        when: new Date("2017-11-17T00:00:00Z"),
        title: "Switch Port",
        summary: "Skyrim on the go. Fus Ro Dah on the bus.",
        tags: ["skyrim"],
      },
      {
        when: new Date("2017-11-17T00:00:00Z"),
        title: "Skyrim VR (PSVR)",
        summary:
          "You can literally look a dragon in the eye. It still shouts you off a cliff.",
        tags: ["skyrim"],
      },
      {
        when: new Date("2018-04-03T00:00:00Z"),
        title: "Skyrim VR (PC VR)",
        summary: "Now your GPU hears the dragon too.",
        tags: ["skyrim"],
      },
      {
        when: new Date("2018-06-10T00:00:00Z"),
        title: "Very Special Edition (Alexa)",
        summary:
          "Yes, this actually exists. 'Alexa, eat all the cheese wheels.'",
        tags: ["skyrim"],
      },
      {
        when: new Date("2021-11-11T00:00:00Z"),
        title: "Anniversary Edition",
        summary: "Ten years later. We celebrate by re-buying Skyrim. Again.",
        tags: ["skyrim"],
      },
    ];

    // Existing events for idempotency
    const existingEvents = await ctx.db
      .select()
      .from(events)
      .where(eq(events.timelineId, timelineId));
    const have = new Set(
      existingEvents.map(
        (e) => `${e.title}|${new Date(e.date).toISOString().slice(0, 10)}`,
      ),
    );

    // Prepare tags
    const uniqueTags = Array.from(new Set(items.flatMap((i) => i.tags)));
    const existingTags = await ctx.db
      .select()
      .from(tags)
      .where(inArray(tags.name, uniqueTags));
    const byName = new Map(
      existingTags.map((t) => [t.name ?? "", t.id] as const),
    );
    const missing = uniqueTags.filter((t) => !byName.has(t));
    if (missing.length) {
      const inserted = await Promise.all(
        missing.map((name) =>
          ctx.db
            .insert(tags)
            .values({ name })
            .returning({ id: tags.id, name: tags.name }),
        ),
      );
      inserted.forEach((arr) => {
        const t = arr[0];
        if (t) byName.set(t.name ?? "", t.id);
      });
    }

    // Insert events and link tags
    for (const it of items) {
      const key = `${it.title}|${it.when.toISOString().slice(0, 10)}`;
      if (have.has(key)) continue;
      const [ev] = await ctx.db
        .insert(events)
        .values({
          timelineId,
          title: it.title,
          summary: it.summary,
          date: it.when,
        })
        .returning({ id: events.id });
      if (!ev) continue;
      const linkRows = it.tags.map((nm) => ({
        eventId: ev.id,
        tagId: byName.get(nm)!,
      }));
      if (linkRows.length) await ctx.db.insert(eventTags).values(linkRows);
    }

    return { id: timelineId };
  }),

  // --- Admin helpers ---
  listEventsForTimeline: publicProcedure
    .input(z.object({ timelineId: z.number() }))
    .query(async ({ ctx, input }) => {
      type AdminEvent = {
        id: number;
        title: string;
        summary: string | null;
        date: Date;
        endDate: Date | null;
        color: string | null;
        sourceUrl: string | null;
        tags: string[];
      };
      const evs = await ctx.db
        .select()
        .from(events)
        .where(eq(events.timelineId, input.timelineId));

      if (evs.length === 0) return [] as AdminEvent[];

      const evIds = evs.map((e) => e.id);
      const et = await ctx.db
        .select()
        .from(eventTags)
        .where(inArray(eventTags.eventId, evIds));
      const tagIds = [...new Set(et.map((r) => r.tagId))];
      const tagRows = tagIds.length
        ? await ctx.db.select().from(tags).where(inArray(tags.id, tagIds))
        : [];
      const tagsById = new Map(tagRows.map((t) => [t.id, t.name ?? ""]));
      const tagsByEvent = new Map<number, string[]>();
      for (const row of et) {
        const list = tagsByEvent.get(row.eventId) ?? [];
        const t = tagsById.get(row.tagId);
        if (t) list.push(t);
        tagsByEvent.set(row.eventId, list);
      }

      return evs.map((e) => ({
        id: e.id,
        title: e.title,
        summary: e.summary,
        date: e.date,
        endDate: e.endDate,
        color: e.color,
        sourceUrl: e.sourceUrl,
        tags: tagsByEvent.get(e.id) ?? [],
      })) as AdminEvent[];
    }),

  updateTimeline: publicProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1),
        description: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(timelines)
        .set({ title: input.title, description: input.description })
        .where(eq(timelines.id, input.id));
      return { ok: true } as const;
    }),

  deleteTimeline: publicProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      // delete timeline (events cascade by FK)
      await ctx.db.delete(timelines).where(eq(timelines.id, input.id));
      return { ok: true } as const;
    }),

  updateEvent: publicProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1),
        summary: z.string().optional(),
        date: z.date(),
        endDate: z.date().optional(),
        color: z.string().optional(),
        sourceUrl: z.string().url().optional(),
        tags: z.array(z.string()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(events)
        .set({
          title: input.title,
          summary: input.summary,
          date: input.date,
          endDate: input.endDate,
          color: input.color,
          sourceUrl: input.sourceUrl,
        })
        .where(eq(events.id, input.id));

      if (input.tags) {
        // upsert tags by name
        const existing = await ctx.db
          .select()
          .from(tags)
          .where(inArray(tags.name, input.tags));
        const byName = new Map(
          existing.map((t) => [t.name ?? "", t.id] as const),
        );
        const missing = input.tags.filter((nm) => !byName.has(nm));
        if (missing.length) {
          const inserted = await Promise.all(
            missing.map((name) =>
              ctx.db
                .insert(tags)
                .values({ name })
                .returning({ id: tags.id, name: tags.name }),
            ),
          );
          inserted.forEach((arr) => {
            const t = arr[0];
            if (t) byName.set(t.name ?? "", t.id);
          });
        }
        // reset link table
        await ctx.db.delete(eventTags).where(eq(eventTags.eventId, input.id));
        const pairs = input.tags.map((nm) => ({
          eventId: input.id,
          tagId: byName.get(nm)!,
        }));
        if (pairs.length) await ctx.db.insert(eventTags).values(pairs);
      }

      return { ok: true } as const;
    }),

  deleteEvent: publicProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(eventTags).where(eq(eventTags.eventId, input.id));
      await ctx.db.delete(events).where(eq(events.id, input.id));
      return { ok: true } as const;
    }),
});
