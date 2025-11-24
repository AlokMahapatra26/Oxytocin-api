import { pgTable, serial, text, jsonb, timestamp, varchar } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
    id: text('id').primaryKey(),
    email: text('email').notNull().unique(),
    displayName: text('display_name'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const collections = pgTable('collections', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const folders = pgTable('folders', {
    id: serial('id').primaryKey(),
    collectionId: serial('collection_id').notNull().references(() => collections.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const requests = pgTable('requests', {
    id: serial('id').primaryKey(),
    collectionId: serial('collection_id').references(() => collections.id, { onDelete: 'cascade' }),
    folderId: serial('folder_id').references(() => folders.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    method: varchar('method', { length: 10 }).notNull().default('GET'),
    url: text('url').notNull(),
    headers: jsonb('headers').notNull().default('[]'),
    queryParams: jsonb('query_params').notNull().default('[]'),
    body: text('body').default(''),
    bodyType: varchar('body_type', { length: 10 }).default('json'),
    auth: jsonb('auth').notNull().default('{"type":"none"}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
