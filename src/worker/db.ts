import type { FreebuffUser } from '@freebuff/auth'
import type { Member } from '../shared/types'
import { seedIfNeeded } from './seed'

const schema = [
  `CREATE TABLE IF NOT EXISTS members (
    user_id TEXT PRIMARY KEY,
    handle TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'member',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY,
    category_id TEXT NOT NULL REFERENCES categories(id),
    author_id TEXT NOT NULL REFERENCES members(user_id),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_activity_at INTEGER NOT NULL,
    reply_count INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    locked INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL REFERENCES threads(id),
    author_id TEXT NOT NULL REFERENCES members(user_id),
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    edited_at INTEGER,
    deleted_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    post_id TEXT,
    uploader_id TEXT NOT NULL,
    r2_key TEXT NOT NULL UNIQUE,
    mime TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    alt TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS post_thanks (
    post_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (post_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS threads_category_activity ON threads(category_id, last_activity_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS threads_author ON threads(author_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS posts_thread_created ON posts(thread_id, created_at, id)`,
  `CREATE INDEX IF NOT EXISTS posts_author ON posts(author_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS attachments_post ON attachments(post_id)`,
  `CREATE INDEX IF NOT EXISTS attachments_pending ON attachments(uploader_id, post_id, created_at)`,
]

const ready = new WeakMap<D1Database, Promise<void>>()

export function ensureSchema(db: D1Database): Promise<void> {
  let pending = ready.get(db)
  if (!pending) {
    pending = db
      .batch(schema.map((sql) => db.prepare(sql)))
      .then(() => seedIfNeeded(db))
      .catch((error) => {
        ready.delete(db)
        throw error
      })
    ready.set(db, pending)
  }
  return pending
}

export type MemberRow = {
  user_id: string
  handle: string
  display_name: string
  bio: string
  region: string
  role: string
  created_at: number
}

export const mapMember = (row: MemberRow): Member => ({
  handle: row.handle,
  displayName: row.display_name,
  bio: row.bio,
  region: row.region,
  role: row.role === 'moderator' ? 'moderator' : 'member',
  joinedAt: row.created_at,
})

function handleBase(user: FreebuffUser): string {
  const raw =
    user.name || user.email?.split('@')[0] || `member-${user.sub.slice(0, 6)}`
  const slug = raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20)
  if (slug.length >= 3) return slug
  const fallback = user.sub.replace(/[^a-z0-9]/gi, '').slice(0, 6).toLowerCase()
  return `member-${fallback || 'new'}`
}

/**
 * Every signed-in account gets one public member row, created on first use.
 * The handle is derived from the account name and made unique without ever
 * trusting a client-supplied identity.
 */
export async function ensureMember(
  db: D1Database,
  user: FreebuffUser,
): Promise<MemberRow> {
  const existing = await db
    .prepare('SELECT * FROM members WHERE user_id = ?')
    .bind(user.sub)
    .first<MemberRow>()
  if (existing) return existing

  const base = handleBase(user)
  const displayName = (user.name?.trim() || base).slice(0, 40)
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const handle =
      attempt === 0
        ? base
        : `${base.slice(0, 18)}-${attempt.toString(36)}`
    await db
      .prepare(
        'INSERT OR IGNORE INTO members (user_id, handle, display_name, bio, region, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(user.sub, handle, displayName, '', '', 'member', Date.now())
      .run()
    const row = await db
      .prepare('SELECT * FROM members WHERE user_id = ?')
      .bind(user.sub)
      .first<MemberRow>()
    if (row) return row
  }
  throw new Error('Could not create a member profile.')
}
