import { sqliteTable, integer, text, index, primaryKey, foreignKey, blob } from "drizzle-orm/sqlite-core";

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

// Album activity has its own lifetime and never changes a booking revision.
export const photos = sqliteTable('album_photos', {
  wedding: text('wedding').notNull().references(() => weddings.id, {onDelete: 'cascade'}),
  id: text('id').notNull(),
  owner: text('owner').notNull(),
  event: text('event').notNull(),
  caption: text('caption').notNull(),
  bride: integer('bride').notNull(),
  groom: integer('groom').notNull(),
  created: integer('created').notNull(),
  status: text('status').notNull(),
  storage: text('storage').notNull(),
  instant: integer('instant').notNull().default(0),
  cover: integer('cover').notNull().default(0),
}, t => [primaryKey({columns: [t.wedding,t.id]})])

export const photoMarks = sqliteTable('album_marks', {
  wedding: text('wedding').notNull(),
  photo: text('photo').notNull(),
  actor: text('actor').notNull(),
  liked: integer('liked').notNull().default(0),
  tag: text('tag'),
}, t => [primaryKey({columns:[t.wedding,t.photo,t.actor]}),
  foreignKey({columns:[t.wedding,t.photo],foreignColumns:[photos.wedding,photos.id]}).onDelete('cascade')])

export const photoBytes = sqliteTable('album_images', {
  wedding: text('wedding').notNull(),
  photo: text('photo').notNull(),
  variant: text('variant').notNull(),
  data: blob('data').notNull(),
}, t => [primaryKey({columns:[t.wedding,t.photo,t.variant]}),
  foreignKey({columns:[t.wedding,t.photo],foreignColumns:[photos.wedding,photos.id]}).onDelete('cascade')])

export const albumCouple = sqliteTable('album_couple', {
  wedding: text('wedding').primaryKey().references(() => weddings.id, {onDelete: 'cascade'}),
  bride: text('bride').notNull(),
  groom: text('groom').notNull(),
})

export const albumSharing = sqliteTable('album_sharing', {
  wedding: text('wedding').primaryKey().references(() => weddings.id, {onDelete: 'cascade'}),
  instant: integer('instant').notNull().default(0),
})

// Only the digest of a temporary demo cookie is stored. No signed-in account owns these records.
export const demoPasses = sqliteTable('demo_passes', {
  owner: text('owner').primaryKey(),
  expires: integer('expires').notNull(),
}, t => [index('demo_expiry').on(t.expires)])
