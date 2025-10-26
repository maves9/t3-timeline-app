// Example model schema from the Drizzle docs
// https://orm.drizzle.team/docs/sql-schema-declaration

import { sql } from "drizzle-orm";
import {
  integer,
  text,
  index,
  sqliteTableCreator,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * This is an example of how to use the multi-project schema feature of Drizzle ORM. Use the same
 * database instance for multiple projects.
 *
 * @see https://orm.drizzle.team/docs/goodies#multi-project-schema
 */
export const createTable = sqliteTableCreator(
  (name) => `t3-timeline-app_${name}`,
);

// Example table left from template (kept for reference/use in demo)
export const posts = createTable(
  "post",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name", { length: 256 }),
    // Keep legacy column names to match existing DB and avoid migration headaches
    createdAt: integer("createdAt", { mode: "timestamp" })
      .default(sql`(unixepoch())`)
      .notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp" }).$onUpdate(
      () => new Date(),
    ),
  },
  (t) => [index("name_idx").on(t.name)],
);

// --- Core Timeline MVP schema ---

export const timelines = createTable(
  "timeline",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title", { length: 256 }).notNull(),
    description: text("description"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(unixepoch())`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).$onUpdate(
      () => new Date(),
    ),
  },
  (t) => [index("timeline_title_idx").on(t.title)],
);

export const events = createTable(
  "event",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    timelineId: integer("timeline_id")
      .notNull()
      .references(() => timelines.id, { onDelete: "cascade" }),
    title: text("title", { length: 256 }).notNull(),
    summary: text("summary"),
    // Primary date of the event (start)
    date: integer("date", { mode: "timestamp" }).notNull(),
    // Optional end date for ranges
    endDate: integer("end_date", { mode: "timestamp" }),
    color: text("color", { length: 16 }),
    sourceUrl: text("source_url"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(unixepoch())`)
      .notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).$onUpdate(
      () => new Date(),
    ),
  },
  (t) => [index("event_timeline_idx").on(t.timelineId)],
);

export const tags = createTable(
  "tag",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name", { length: 128 }).notNull(),
    color: text("color", { length: 16 }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(unixepoch())`)
      .notNull(),
  },
  (t) => [uniqueIndex("tag_name_unique").on(t.name)],
);

export const eventTags = createTable(
  "event_tag",
  {
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("event_tag_unique").on(t.eventId, t.tagId)],
);

export const eventConnections = createTable(
  "event_connection",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    fromEventId: integer("from_event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    toEventId: integer("to_event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    // relationship type, e.g., 'causes', 'relates', 'contradicts'
    type: text("type", { length: 32 }).notNull(),
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .default(sql`(unixepoch())`)
      .notNull(),
  },
  (t) => [index("event_connection_from_idx").on(t.fromEventId)],
);
