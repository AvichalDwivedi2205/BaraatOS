import { sqliteTable, integer, text, index, primaryKey } from "drizzle-orm/sqlite-core";

// The entire versioned plan is one atomic D1 row, including reservations and receipts.
export const weddings = sqliteTable('weddings', {
  id:text('id').primaryKey(), owner:text('owner').notNull(), label:text('label').notNull(),
  version:integer('version').notNull(), data:text('data').notNull(),
  updated:integer('updated').notNull(),
},t=>[index('weddings_by_owner').on(t.owner,t.updated)])
export const invitations = sqliteTable('invitations', {
  id:text('id').primaryKey(), wedding:text('wedding').notNull(), guest:text('guest').notNull(),
  expires:integer('expires').notNull(), revoked:integer('revoked').notNull().default(0)
},t=>[index('invite_by_guest').on(t.wedding,t.guest)])
export const sessions = sqliteTable('guest_sessions', {
  id:text('id').primaryKey(), invitation:text('invitation').notNull(), expires:integer('expires').notNull()
})

export const weddingMembers = sqliteTable('wedding_members', {
  wedding:text('wedding').notNull().references(()=>weddings.id, {onDelete:'cascade'}),
  userId:text('user_id').notNull(),
},t=>[primaryKey({columns:[t.wedding,t.userId]}),index('assigned_weddings').on(t.userId,t.wedding)])

// Private to each organizer. Draft writes do not invalidate booking approvals.
export const studioThreads = sqliteTable('studio_threads', {
  userId:text('user_id').notNull(), scope:text('scope').notNull(),
  topic:text('topic').notNull(), data:text('data').notNull(),
},t=>[primaryKey({columns:[t.userId,t.scope,t.topic]})])
