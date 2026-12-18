import { sqliteTable, integer, text, index } from "drizzle-orm/sqlite-core";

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
