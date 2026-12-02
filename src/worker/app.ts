import { isSameOriginRequest } from '@freebuff/auth'
import type { FreebuffUser } from '@freebuff/auth'
import { Hono, type Context, type Handler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import type {
  Attachment,
  Category,
  Member,
  Post,
  SearchResult,
  ThreadResponse,
  ThreadSummary,
} from '../shared/types'
import { appOrigin, currentUser, isLocalPreview, type Env } from './auth'
import { ensureMember, ensureSchema, mapMember, type MemberRow } from './db'
import { seedDemoPhoto } from './seed'
import {
  MAX_ATTACHMENTS,
  MAX_IMAGE_BYTES,
  imageKind,
  jpegHasCameraMetadata,
  pngHasCameraMetadata,
  sweepPendingUploads,
  uploadKey,
} from './uploads'

const MAX_TITLE = 200
const MAX_BODY = 20_000
const MAX_ALT = 200
const HOUR = 3_600_000

type AppContext = {
  Bindings: Env
  Variables: { user: FreebuffUser; member: MemberRow; db: D1Database }
}
type Authenticate = (request: Request, env: Env) => Promise<FreebuffUser | null>

type ThreadRow = {
  id: string
  title: string
  body: string
  created_at: number
  last_activity_at: number
  reply_count: number
  pinned: number
  locked: number
  category_slug: string
  category_code: string
  category_name: string
  author_handle: string
  author_name: string
  last_poster: string | null
}

type PostRow = {
  id: string
  thread_id: string
  body: string
  created_at: number
  edited_at: number | null
  user_id: string
  handle: string
  display_name: string
  bio: string
  region: string
  role: string
  joined_at: number
}

const THREAD_SELECT = `
  SELECT t.id, t.title, t.body, t.created_at, t.last_activity_at, t.reply_count,
         t.pinned, t.locked,
         c.slug AS category_slug, c.code AS category_code, c.name AS category_name,
         m.handle AS author_handle, m.display_name AS author_name,
         (SELECT m2.handle
            FROM posts p2 JOIN members m2 ON m2.user_id = p2.author_id
           WHERE p2.thread_id = t.id AND p2.deleted_at IS NULL
           ORDER BY p2.created_at DESC, p2.id DESC LIMIT 1) AS last_poster
    FROM threads t
    JOIN categories c ON c.id = t.category_id
    JOIN members m ON m.user_id = t.author_id`

const mapThread = (row: ThreadRow): ThreadSummary => ({
  id: row.id,
  title: row.title,
  categorySlug: row.category_slug,
  categoryCode: row.category_code,
  categoryName: row.category_name,
  author: { handle: row.author_handle, displayName: row.author_name },
  createdAt: row.created_at,
  lastActivityAt: row.last_activity_at,
  replyCount: row.reply_count,
  pinned: Boolean(row.pinned),
  locked: Boolean(row.locked),
  lastPoster: row.last_poster,
})

const mapPostAuthor = (row: PostRow): Member =>
  mapMember({
    user_id: row.user_id,
    handle: row.handle,
    display_name: row.display_name,
    bio: row.bio,
    region: row.region,
    role: row.role,
    created_at: row.joined_at,
  })

function readJson(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new HTTPException(400, { message: 'Send a JSON object.' })
  return value as Record<string, unknown>
}

async function jsonBody(request: {
  json: () => Promise<unknown>
}): Promise<Record<string, unknown>> {
  const value = await request.json().catch(() => null)
  return readJson(value)
}

function text(
  value: unknown,
  label: string,
  min: number,
  max: number,
): string {
  if (typeof value !== 'string')
    throw new HTTPException(400, { message: `${label} is required.` })
  const trimmed = value.trim()
  if (trimmed.length < min)
    throw new HTTPException(400, {
      message:
        min <= 1
          ? `${label} cannot be empty.`
          : `${label} needs at least ${min} characters.`,
    })
  if (trimmed.length > max)
    throw new HTTPException(400, {
      message: `${label} is limited to ${max.toLocaleString('en-US')} characters.`,
    })
  return trimmed
}

function optionalText(
  value: unknown,
  label: string,
  max: number,
): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string')
    throw new HTTPException(400, { message: `${label} must be text.` })
  const trimmed = value.trim()
  if (trimmed.length > max)
    throw new HTTPException(400, {
      message: `${label} is limited to ${max} characters.`,
    })
  return trimmed
}

type AttachmentInput = { id: string; alt: string }

function attachmentInput(value: unknown): AttachmentInput[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value))
    throw new HTTPException(400, { message: 'Photos must be a list.' })
  if (value.length > MAX_ATTACHMENTS)
    throw new HTTPException(400, {
      message: `Attach up to ${MAX_ATTACHMENTS} photos per entry.`,
    })
  const seen = new Set<string>()
  return value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw new HTTPException(400, { message: 'Photo reference is invalid.' })
    const record = item as Record<string, unknown>
    if (typeof record.id !== 'string' || !record.id)
      throw new HTTPException(400, { message: 'Photo reference is invalid.' })
    if (seen.has(record.id))
      throw new HTTPException(400, { message: 'That photo is attached twice.' })
    seen.add(record.id)
    return {
      id: record.id,
      alt: optionalText(record.alt, 'Photo description', MAX_ALT),
    }
  })
}

async function pendingAttachments(
  db: D1Database,
  uploaderId: string,
  items: AttachmentInput[],
): Promise<AttachmentInput[]> {
  if (!items.length) return []
  const placeholders = items.map(() => '?').join(',')
  const rows = await db
    .prepare(
      `SELECT id, alt FROM attachments
        WHERE id IN (${placeholders}) AND uploader_id = ? AND post_id IS NULL`,
    )
    .bind(...items.map((item) => item.id), uploaderId)
    .all<{ id: string; alt: string }>()
  const byId = new Map(rows.results.map((row) => [row.id, row]))
  return items.map((item) => {
    const row = byId.get(item.id)
    if (!row)
      throw new HTTPException(400, {
        message:
          'One of those photos is no longer available. Please attach it again.',
      })
    return { id: row.id, alt: item.alt || row.alt }
  })
}

function attachStatements(
  db: D1Database,
  postId: string,
  items: AttachmentInput[],
): D1PreparedStatement[] {
  return items.map((item) =>
    db
      .prepare('UPDATE attachments SET post_id = ?, alt = ? WHERE id = ?')
      .bind(postId, item.alt, item.id),
  )
}

async function loadPosts(
  db: D1Database,
  threadId: string,
  viewerId: string | null,
): Promise<Post[]> {
  const posts = await db
    .prepare(
      `SELECT p.id, p.thread_id, p.body, p.created_at, p.edited_at,
              m.user_id, m.handle, m.display_name, m.bio, m.region, m.role,
              m.created_at AS joined_at
         FROM posts p
         JOIN members m ON m.user_id = p.author_id
        WHERE p.thread_id = ? AND p.deleted_at IS NULL
        ORDER BY p.created_at ASC, p.id ASC`,
    )
    .bind(threadId)
    .all<PostRow>()
  if (!posts.results.length) return []

  const ids = posts.results.map((row) => row.id)
  const placeholders = ids.map(() => '?').join(',')
  const attachments = await db
    .prepare(
      `SELECT id, post_id, r2_key, alt, width, height
         FROM attachments WHERE post_id IN (${placeholders})`,
    )
    .bind(...ids)
    .all<{
      id: string
      post_id: string
      r2_key: string
      alt: string
      width: number | null
      height: number | null
    }>()
  const thanks = await db
    .prepare(
      `SELECT post_id, COUNT(*) AS total FROM post_thanks
        WHERE post_id IN (${placeholders}) GROUP BY post_id`,
    )
    .bind(...ids)
    .all<{ post_id: string; total: number }>()
  const viewerThanks = viewerId
    ? await db
        .prepare(
          `SELECT post_id FROM post_thanks
            WHERE user_id = ? AND post_id IN (${placeholders})`,
        )
        .bind(viewerId, ...ids)
        .all<{ post_id: string }>()
    : { results: [] as { post_id: string }[] }

  const attachmentMap = new Map<string, Attachment[]>()
  for (const row of attachments.results) {
    const list = attachmentMap.get(row.post_id) ?? []
    list.push({
      id: row.id,
      url: `/files/${row.r2_key}`,
      alt: row.alt,
      width: row.width,
      height: row.height,
    })
    attachmentMap.set(row.post_id, list)
  }
  const thanksMap = new Map(thanks.results.map((row) => [row.post_id, row.total]))
  const viewerSet = new Set(viewerThanks.results.map((row) => row.post_id))

  return posts.results.map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    isOpening: row.id === row.thread_id,
    canEdit: viewerId === row.user_id,
    canDelete: viewerId === row.user_id,
    thanks: thanksMap.get(row.id) ?? 0,
    viewerThanked: viewerSet.has(row.id),
    attachments: attachmentMap.get(row.id) ?? [],
    author: mapPostAuthor(row),
  }))
}

async function deleteObjects(env: Env, keys: string[]): Promise<void> {
  if (!env.FILES) return
  for (const key of keys) {
    try {
      await env.FILES.delete(key)
    } catch {
      // Removing the row still hides the image.
    }
  }
}

async function removeThread(
  db: D1Database,
  env: Env,
  threadId: string,
): Promise<void> {
  const keys = await db
    .prepare(
      'SELECT a.r2_key FROM attachments a JOIN posts p ON p.id = a.post_id WHERE p.thread_id = ?',
    )
    .bind(threadId)
    .all<{ r2_key: string }>()
  await deleteObjects(env, keys.results.map((row) => row.r2_key))
  const now = Date.now()
  await db.batch([
    db
      .prepare(
        'DELETE FROM attachments WHERE post_id IN (SELECT id FROM posts WHERE thread_id = ?)',
      )
      .bind(threadId),
    db
      .prepare('UPDATE threads SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL')
      .bind(now, threadId),
    db
      .prepare('UPDATE posts SET deleted_at = ? WHERE thread_id = ? AND deleted_at IS NULL')
      .bind(now, threadId),
  ])
}

type Cursor = { pinned: number; activity: number; id: string }

function parseCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null
  const [pinned, activity, id] = raw.split('.')
  if (pinned === undefined || activity === undefined || !id) return null
  const pinnedValue = Number(pinned)
  const activityValue = Number(activity)
  if (!Number.isFinite(pinnedValue) || !Number.isFinite(activityValue))
    return null
  return { pinned: pinnedValue, activity: activityValue, id }
}

/** Tests inject identities; production always uses the Freebuff SDK. */
export function createApp(authenticate: Authenticate = currentUser) {
  const app = new Hono<AppContext>()

  app.use('*', async (c, next) => {
    await next()
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
  })
  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    await next()
  })

  const limitJson = bodyLimit({
    maxSize: 128 * 1024,
    onError: (c) => c.json({ error: 'Request is too large.' }, 413),
  })
  app.use('/api/*', async (c, next) => {
    if (c.req.path === '/api/uploads') return next()
    return limitJson(c, next)
  })

  const demoPhotos = new WeakMap<D1Database, Promise<void>>()
  async function ensureDemoPhoto(env: Env, db: D1Database, url: string) {
    let pending = demoPhotos.get(db)
    if (!pending) {
      pending = seedDemoPhoto(db, env.ASSETS, env.FILES, url).catch(
        (error) => {
          demoPhotos.delete(db)
          throw error
        },
      )
      demoPhotos.set(db, pending)
    }
    return pending
  }

  const withDb: Handler<AppContext> = async (c, next) => {
    if (!c.env.DB)
      throw new HTTPException(503, {
        message: 'This forum is still being set up. Please try again later.',
      })
    await ensureSchema(c.env.DB)
    await ensureDemoPhoto(c.env, c.env.DB, c.req.url)
    c.set('db', c.env.DB)
    await next()
  }

  const authed: Handler<AppContext> = async (c, next) => {
    const user = await authenticate(c.req.raw, c.env)
    if (!user)
      throw new HTTPException(401, { message: 'Sign in required.' })
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      const origin = appOrigin(c.req.raw, c.env)
      if (!origin || !isSameOriginRequest(c.req.raw, origin))
        throw new HTTPException(403, {
          message: 'Cross-origin request refused.',
        })
    }
    if (!c.env.DB)
      throw new HTTPException(503, {
        message: 'This forum is still being set up. Please try again later.',
      })
    await ensureSchema(c.env.DB)
    await ensureDemoPhoto(c.env, c.env.DB, c.req.url)
    const member = await ensureMember(c.env.DB, user)
    c.set('user', user)
    c.set('member', member)
    c.set('db', c.env.DB)
    await next()
  }

  const requireModerator = (c: Context<AppContext>) => {
    if (c.get('member').role !== 'moderator')
      throw new HTTPException(403, { message: 'Moderator access required.' })
  }

  async function optionalMember(
    c: Context<AppContext>,
  ): Promise<{ user: FreebuffUser | null; member: MemberRow | null }> {
    const user = await authenticate(c.req.raw, c.env)
    if (!user) return { user: null, member: null }
    return { user, member: await ensureMember(c.get('db'), user) }
  }

  app.get('/api/health', (c) => c.json({ ok: true }))

  app.get('/api/session', async (c) => {
    const user = await authenticate(c.req.raw, c.env)
    let member = null
    if (user && c.env.DB) {
      await ensureSchema(c.env.DB)
      await ensureDemoPhoto(c.env, c.env.DB, c.req.url)
      member = mapMember(await ensureMember(c.env.DB, user))
    }
    return c.json({
      user,
      member,
      mode: isLocalPreview(c.req.raw, c.env)
        ? 'local'
        : c.env.FREEBUFF_CLIENT_ID && c.env.APP_ORIGIN
          ? 'freebuff'
          : 'setup',
      database: Boolean(c.env.DB),
      storage: Boolean(c.env.FILES),
    })
  })

  app.get('/api/categories', withDb, async (c) => {
    const rows = await c
      .get('db')
      .prepare(
        `SELECT c.id, c.slug, c.name, c.description, c.code,
                (SELECT COUNT(*) FROM threads t
                  WHERE t.category_id = c.id AND t.deleted_at IS NULL) AS thread_count,
                (SELECT MAX(t.last_activity_at) FROM threads t
                  WHERE t.category_id = c.id AND t.deleted_at IS NULL) AS last_activity
           FROM categories c
          ORDER BY c.sort_order ASC, c.name ASC`,
      )
      .all<{
        id: string
        slug: string
        name: string
        description: string
        code: string
        thread_count: number
        last_activity: number | null
      }>()
    const categories: Category[] = rows.results.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      code: row.code,
      threadCount: row.thread_count,
      lastActivityAt: row.last_activity,
    }))
    return c.json({ categories })
  })

  app.get('/api/threads', withDb, async (c) => {
    const db = c.get('db')
    const category = c.req.query('category')
    const limit = Math.min(
      Math.max(Number(c.req.query('limit') ?? 20) || 20, 1),
      50,
    )
    const cursor = parseCursor(c.req.query('cursor'))
    const conditions = ['t.deleted_at IS NULL']
    const params: (string | number)[] = []
    if (category) {
      conditions.push('c.slug = ?')
      params.push(category)
    }
    if (cursor) {
      conditions.push(
        '(t.pinned < ? OR (t.pinned = ? AND (t.last_activity_at < ? OR (t.last_activity_at = ? AND t.id < ?))))',
      )
      params.push(cursor.pinned, cursor.pinned, cursor.activity, cursor.activity, cursor.id)
    }
    const sql = `${THREAD_SELECT} WHERE ${conditions.join(' AND ')}
      ORDER BY t.pinned DESC, t.last_activity_at DESC, t.id DESC
      LIMIT ?`
    params.push(limit + 1)
    const rows = await db
      .prepare(sql)
      .bind(...params)
      .all<ThreadRow>()
    const page = rows.results.slice(0, limit)
    const extra = rows.results[limit]
    const last = page[page.length - 1]
    return c.json({
      threads: page.map(mapThread),
      nextCursor: extra && last
        ? `${last.pinned}.${last.last_activity_at}.${last.id}`
        : null,
    })
  })

  app.get('/api/threads/:id', withDb, async (c) => {
    const db = c.get('db')
    const { user, member } = await optionalMember(c)
    const row = await db
      .prepare(`${THREAD_SELECT} WHERE t.id = ? AND t.deleted_at IS NULL`)
      .bind(c.req.param('id'))
      .first<ThreadRow>()
    if (!row) throw new HTTPException(404, { message: 'Entry not found.' })
    const posts = await loadPosts(db, row.id, user?.sub ?? null)
    const response: ThreadResponse = {
      thread: { ...mapThread(row), body: row.body },
      posts,
      viewer: {
        signedIn: Boolean(user),
        canModerate: member?.role === 'moderator',
        userId: user?.sub ?? null,
      },
    }
    return c.json(response)
  })

  app.get('/api/u/:handle', withDb, async (c) => {
    const db = c.get('db')
    const handle = (c.req.param('handle') ?? '').toLowerCase()
    const member = await db
      .prepare('SELECT * FROM members WHERE handle = ?')
      .bind(handle)
      .first<MemberRow>()
    if (!member)
      throw new HTTPException(404, { message: 'Member not found.' })
    const counts = await db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM threads WHERE author_id = ? AND deleted_at IS NULL) AS thread_count,
           (SELECT COUNT(*) FROM posts WHERE author_id = ? AND deleted_at IS NULL) AS post_count`,
      )
      .bind(member.user_id, member.user_id)
      .first<{ thread_count: number; post_count: number }>()
    const threadRows = await db
      .prepare(
        `${THREAD_SELECT} WHERE t.deleted_at IS NULL AND t.author_id = ?
          ORDER BY t.last_activity_at DESC LIMIT 10`,
      )
      .bind(member.user_id)
      .all<ThreadRow>()
    const replies = await db
      .prepare(
        `SELECT p.id, p.thread_id, p.body, p.created_at, t.title
           FROM posts p JOIN threads t ON t.id = p.thread_id
          WHERE p.author_id = ? AND p.deleted_at IS NULL AND t.deleted_at IS NULL
            AND p.id <> p.thread_id
          ORDER BY p.created_at DESC LIMIT 10`,
      )
      .bind(member.user_id)
      .all<{
        id: string
        thread_id: string
        body: string
        created_at: number
        title: string
      }>()
    return c.json({
      member: mapMember(member),
      threadCount: counts?.thread_count ?? 0,
      postCount: counts?.post_count ?? 0,
      threads: threadRows.results.map(mapThread),
      replies: replies.results.map((row) => ({
        id: row.id,
        threadId: row.thread_id,
        title: row.title,
        body: row.body,
        createdAt: row.created_at,
      })),
    })
  })

  app.get('/api/search', withDb, async (c) => {
    const query = (c.req.query('q') ?? '').trim()
    if (query.length < 2)
      return c.json({ results: [] as SearchResult[] })
    if (query.length > 80)
      throw new HTTPException(400, {
        message: 'Search is limited to 80 characters.',
      })
    const like = `%${query.replace(/[\\%_]/g, (match) => `\\${match}`)}%`
    const rows = await c
      .get('db')
      .prepare(
        `SELECT t.id, t.title, t.body, t.created_at, t.last_activity_at,
                t.reply_count, t.pinned, t.locked,
                c.slug AS category_slug, c.code AS category_code,
                c.name AS category_name,
                m.handle AS author_handle, m.display_name AS author_name,
                NULL AS last_poster,
                (SELECT p.body FROM posts p
                  WHERE p.thread_id = t.id AND p.deleted_at IS NULL
                    AND p.body LIKE ? ESCAPE '\\'
                  ORDER BY p.created_at ASC LIMIT 1) AS post_match
           FROM threads t
           JOIN categories c ON c.id = t.category_id
           JOIN members m ON m.user_id = t.author_id
          WHERE t.deleted_at IS NULL
            AND (t.title LIKE ? ESCAPE '\\' OR t.body LIKE ? ESCAPE '\\'
                 OR EXISTS (SELECT 1 FROM posts p
                             WHERE p.thread_id = t.id AND p.deleted_at IS NULL
                               AND p.body LIKE ? ESCAPE '\\'))
          ORDER BY (CASE WHEN t.title LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END),
                   t.last_activity_at DESC
          LIMIT 30`,
      )
      .bind(like, like, like, like, like)
      .all<ThreadRow & { post_match: string | null }>()
    const results: SearchResult[] = rows.results.map((row) => {
      const source = row.post_match || row.body
      const index = source.toLowerCase().indexOf(query.toLowerCase())
      const start = Math.max(0, index - 60)
      const excerpt = source
        .slice(start, start + 220)
        .replace(/\s+/g, ' ')
        .trim()
      return {
        id: row.id,
        title: row.title,
        categorySlug: row.category_slug,
        categoryCode: row.category_code,
        excerpt,
        lastActivityAt: row.last_activity_at,
        replyCount: row.reply_count,
      }
    })
    return c.json({ results })
  })

  app.post('/api/threads', authed, async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const body = await jsonBody(c.req)
    const title = text(body.title, 'Title', 5, MAX_TITLE)
    const entry = text(body.body, 'Entry', 1, MAX_BODY)
    const categorySlug = text(body.categorySlug, 'Category', 1, 64)
    const photos = await pendingAttachments(
      db,
      user.sub,
      attachmentInput(body.attachments),
    )
    const category = await db
      .prepare('SELECT id FROM categories WHERE slug = ?')
      .bind(categorySlug)
      .first<{ id: string }>()
    if (!category)
      throw new HTTPException(400, { message: 'Choose a category.' })

    const recent = await db
      .prepare(
        'SELECT COUNT(*) AS total FROM threads WHERE author_id = ? AND created_at > ?',
      )
      .bind(user.sub, Date.now() - 24 * HOUR)
      .first<{ total: number }>()
    if ((recent?.total ?? 0) >= 5)
      throw new HTTPException(429, {
        message:
          'You have started five threads today. Please add to an existing discussion or try again tomorrow.',
      })

    const id = crypto.randomUUID()
    const now = Date.now()
    await db.batch([
      db
        .prepare(
          'INSERT INTO threads (id, category_id, author_id, title, body, created_at, last_activity_at, reply_count, pinned, locked) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0)',
        )
        .bind(id, category.id, user.sub, title, entry, now, now),
      db
        .prepare(
          'INSERT INTO posts (id, thread_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .bind(id, id, user.sub, entry, now),
      ...attachStatements(db, id, photos),
    ])
    return c.json({ id }, 201)
  })

  app.post('/api/threads/:id/posts', authed, async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const threadId = c.req.param('id')
    const body = await jsonBody(c.req)
    const rawBody = typeof body.body === 'string' ? body.body.trim() : ''
    const photoInput = attachmentInput(body.attachments)
    if (!rawBody && !photoInput.length)
      throw new HTTPException(400, {
        message: 'Write a reply or attach a photo.',
      })
    const reply = text(rawBody, 'Reply', 0, MAX_BODY)
    const photos = await pendingAttachments(db, user.sub, photoInput)
    const thread = await db
      .prepare(
        'SELECT id, locked, deleted_at FROM threads WHERE id = ? AND deleted_at IS NULL',
      )
      .bind(threadId)
      .first<{ id: string; locked: number }>()
    if (!thread) throw new HTTPException(404, { message: 'Entry not found.' })
    if (thread.locked)
      throw new HTTPException(403, {
        message: 'This entry is locked. You cannot add replies.',
      })
    const recent = await db
      .prepare(
        'SELECT COUNT(*) AS total FROM posts WHERE author_id = ? AND created_at > ?',
      )
      .bind(user.sub, Date.now() - HOUR)
      .first<{ total: number }>()
    if ((recent?.total ?? 0) >= 10)
      throw new HTTPException(429, {
        message:
          'You are posting quickly. Wait a little before adding another reply.',
      })

    const id = crypto.randomUUID()
    const now = Date.now()
    await db.batch([
      db
        .prepare(
          'INSERT INTO posts (id, thread_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .bind(id, threadId, user.sub, reply, now),
      db
        .prepare(
          'UPDATE threads SET last_activity_at = ?, reply_count = reply_count + 1 WHERE id = ?',
        )
        .bind(now, threadId),
      ...attachStatements(db, id, photos),
    ])
    return c.json({ postId: id }, 201)
  })

  app.patch('/api/posts/:id', authed, async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const postId = c.req.param('id')
    const body = await jsonBody(c.req)
    const updatedBody = text(body.body, 'Entry', 1, MAX_BODY)
    const post = await db
      .prepare(
        `SELECT p.id, p.thread_id, p.author_id FROM posts p
           JOIN threads t ON t.id = p.thread_id
          WHERE p.id = ? AND p.deleted_at IS NULL AND t.deleted_at IS NULL`,
      )
      .bind(postId)
      .first<{ id: string; thread_id: string; author_id: string }>()
    if (!post) throw new HTTPException(404, { message: 'Entry not found.' })
    if (post.author_id !== user.sub)
      throw new HTTPException(403, {
        message: 'You can only edit your own entries.',
      })
    const now = Date.now()
    const statements = [
      db
        .prepare('UPDATE posts SET body = ?, edited_at = ? WHERE id = ?')
        .bind(updatedBody, now, postId),
    ]
    if (post.id === post.thread_id) {
      statements.push(
        db.prepare('UPDATE threads SET body = ? WHERE id = ?').bind(updatedBody, post.thread_id),
      )
    }
    await db.batch(statements)
    return c.json({ ok: true, editedAt: now })
  })

  app.delete('/api/posts/:id', authed, async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const post = await db
      .prepare(
        `SELECT p.id, p.thread_id, p.author_id FROM posts p
           JOIN threads t ON t.id = p.thread_id
          WHERE p.id = ? AND p.deleted_at IS NULL AND t.deleted_at IS NULL`,
      )
      .bind(c.req.param('id'))
      .first<{ id: string; thread_id: string; author_id: string }>()
    if (!post) throw new HTTPException(404, { message: 'Entry not found.' })
    if (post.author_id !== user.sub)
      throw new HTTPException(403, {
        message: 'You can only delete your own entries.',
      })
    if (post.id === post.thread_id) {
      await removeThread(db, c.env, post.thread_id)
    } else {
      const keys = await db
        .prepare('SELECT r2_key FROM attachments WHERE post_id = ?')
        .bind(post.id)
        .all<{ r2_key: string }>()
      await deleteObjects(c.env, keys.results.map((row) => row.r2_key))
      await db.batch([
        db.prepare('DELETE FROM attachments WHERE post_id = ?').bind(post.id),
        db
          .prepare('UPDATE posts SET deleted_at = ? WHERE id = ?')
          .bind(Date.now(), post.id),
        db
          .prepare(
            'UPDATE threads SET reply_count = MAX(reply_count - 1, 0) WHERE id = ?',
          )
          .bind(post.thread_id),
      ])
    }
    return c.json({ ok: true })
  })

  app.post('/api/posts/:id/thanks', authed, async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const postId = c.req.param('id')
    const post = await db
      .prepare(
        `SELECT p.id, p.author_id FROM posts p
           JOIN threads t ON t.id = p.thread_id
          WHERE p.id = ? AND p.deleted_at IS NULL AND t.deleted_at IS NULL`,
      )
      .bind(postId)
      .first<{ id: string; author_id: string }>()
    if (!post) throw new HTTPException(404, { message: 'Entry not found.' })
    if (post.author_id === user.sub)
      throw new HTTPException(400, {
        message: 'You cannot thank your own entry.',
      })
    const existing = await db
      .prepare('SELECT 1 AS found FROM post_thanks WHERE post_id = ? AND user_id = ?')
      .bind(postId, user.sub)
      .first()
    if (existing) {
      await db
        .prepare('DELETE FROM post_thanks WHERE post_id = ? AND user_id = ?')
        .bind(postId, user.sub)
        .run()
    } else {
      await db
        .prepare(
          'INSERT OR IGNORE INTO post_thanks (post_id, user_id, created_at) VALUES (?, ?, ?)',
        )
        .bind(postId, user.sub, Date.now())
        .run()
    }
    const count = await db
      .prepare('SELECT COUNT(*) AS total FROM post_thanks WHERE post_id = ?')
      .bind(postId)
      .first<{ total: number }>()
    return c.json({ thanked: !existing, count: count?.total ?? 0 })
  })

  app.delete('/api/threads/:id', authed, async (c) => {
    requireModerator(c)
    const db = c.get('db')
    const thread = await db
      .prepare('SELECT id FROM threads WHERE id = ? AND deleted_at IS NULL')
      .bind(c.req.param('id'))
      .first<{ id: string }>()
    if (!thread) throw new HTTPException(404, { message: 'Entry not found.' })
    await removeThread(db, c.env, thread.id)
    return c.json({ ok: true })
  })

  app.post('/api/threads/:id/lock', authed, async (c) => {
    requireModerator(c)
    const db = c.get('db')
    const body = await jsonBody(c.req)
    const thread = await db
      .prepare('SELECT locked FROM threads WHERE id = ? AND deleted_at IS NULL')
      .bind(c.req.param('id'))
      .first<{ locked: number }>()
    if (!thread) throw new HTTPException(404, { message: 'Entry not found.' })
    const locked =
      typeof body.locked === 'boolean' ? body.locked : !thread.locked
    await db
      .prepare('UPDATE threads SET locked = ? WHERE id = ?')
      .bind(locked ? 1 : 0, c.req.param('id'))
      .run()
    return c.json({ locked })
  })

  app.post('/api/threads/:id/pin', authed, async (c) => {
    requireModerator(c)
    const db = c.get('db')
    const body = await jsonBody(c.req)
    const thread = await db
      .prepare('SELECT pinned FROM threads WHERE id = ? AND deleted_at IS NULL')
      .bind(c.req.param('id'))
      .first<{ pinned: number }>()
    if (!thread) throw new HTTPException(404, { message: 'Entry not found.' })
    const pinned =
      typeof body.pinned === 'boolean' ? body.pinned : !thread.pinned
    await db
      .prepare('UPDATE threads SET pinned = ? WHERE id = ?')
      .bind(pinned ? 1 : 0, c.req.param('id'))
      .run()
    return c.json({ pinned })
  })

  app.patch('/api/me', authed, async (c) => {
    const db = c.get('db')
    const current = c.get('member')
    const body = await jsonBody(c.req)
    const patch = {
      handle: current.handle,
      display_name: current.display_name,
      bio: current.bio,
      region: current.region,
    }
    if ('displayName' in body)
      patch.display_name = text(body.displayName, 'Display name', 2, 40)
    if ('bio' in body) patch.bio = optionalText(body.bio, 'Bio', 400)
    if ('region' in body) patch.region = optionalText(body.region, 'Region', 60)
    if ('handle' in body) {
      const handle = text(body.handle, 'Handle', 3, 24).toLowerCase()
      if (!/^[a-z0-9][a-z0-9_-]{2,23}$/.test(handle))
        throw new HTTPException(400, {
          message:
            'Handles use 3–24 lowercase letters, numbers, hyphens or underscores.',
        })
      const taken = await db
        .prepare('SELECT user_id FROM members WHERE handle = ? AND user_id <> ?')
        .bind(handle, current.user_id)
        .first()
      if (taken)
        throw new HTTPException(409, { message: 'That handle is taken.' })
      patch.handle = handle
    }
    const row = await db
      .prepare(
        'UPDATE members SET handle = ?, display_name = ?, bio = ?, region = ? WHERE user_id = ? RETURNING *',
      )
      .bind(
        patch.handle,
        patch.display_name,
        patch.bio,
        patch.region,
        current.user_id,
      )
      .first<MemberRow>()
    if (!row) throw new HTTPException(404, { message: 'Member not found.' })
    return c.json({ member: mapMember(row) })
  })

  const uploadLimit = bodyLimit({
    maxSize: MAX_IMAGE_BYTES + 512 * 1024,
    onError: (ctx) => ctx.json({ error: 'That image is too large.' }, 413),
  })

  app.post('/api/uploads', authed, uploadLimit, async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const bucket = c.env.FILES
    if (!bucket)
      throw new HTTPException(503, {
        message: 'Image uploads are still being set up.',
      })
    const form = await c.req.formData().catch(() => null)
    if (!form)
      throw new HTTPException(400, {
        message: 'Upload the photo as a form file.',
      })
    const file = form.get('file')
    if (!file || typeof file === 'string')
      throw new HTTPException(400, { message: 'Choose a photo to upload.' })
    const alt = optionalText(form.get('alt'), 'Photo description', MAX_ALT)
    const width = Number(form.get('width'))
    const height = Number(form.get('height'))
    if (file.size === 0)
      throw new HTTPException(400, { message: 'That file is empty.' })
    if (file.size > MAX_IMAGE_BYTES)
      throw new HTTPException(413, {
        message: 'Photos are limited to 5 MB.',
      })
    const bytes = new Uint8Array(await file.arrayBuffer())
    const kind = imageKind(bytes)
    if (!kind)
      throw new HTTPException(400, {
        message: 'Only JPEG, PNG and WebP photos are accepted.',
      })
    if (
      (kind.mime === 'image/jpeg' && jpegHasCameraMetadata(bytes)) ||
      (kind.mime === 'image/png' && pngHasCameraMetadata(bytes))
    )
      throw new HTTPException(400, {
        message:
          'This photo still contains camera or location metadata. Re-save it and try again.',
      })

    await sweepPendingUploads(db, bucket, user.sub)
    const usage = await db
      .prepare(
        'SELECT COUNT(*) AS total, COALESCE(SUM(bytes), 0) AS size FROM attachments WHERE uploader_id = ? AND created_at > ?',
      )
      .bind(user.sub, Date.now() - 24 * HOUR)
      .first<{ total: number; size: number }>()
    if ((usage?.total ?? 0) >= 20 || (usage?.size ?? 0) + file.size > 20 * 1024 * 1024)
      throw new HTTPException(429, {
        message:
          'You have reached the daily photo limit. Try again tomorrow.',
      })

    const key = uploadKey(user.sub, kind.ext)
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: kind.mime,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    })
    const id = crypto.randomUUID()
    const now = Date.now()
    await db
      .prepare(
        'INSERT INTO attachments (id, post_id, uploader_id, r2_key, mime, bytes, width, height, alt, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        id,
        user.sub,
        key,
        kind.mime,
        file.size,
        Number.isFinite(width) && width > 0 && width <= 20000
          ? Math.round(width)
          : null,
        Number.isFinite(height) && height > 0 && height <= 20000
          ? Math.round(height)
          : null,
        alt,
        now,
      )
      .run()
    return c.json(
      {
        attachment: {
          id,
          url: `/files/${key}`,
          alt,
          width: Number.isFinite(width) ? Math.round(width) : null,
          height: Number.isFinite(height) ? Math.round(height) : null,
        } satisfies Attachment,
      },
      201,
    )
  })

  app.get('/files/*', withDb, async (c) => {
    if (!c.env.FILES) return new Response('Not found', { status: 404 })
    const key = c.req.path.replace(/^\/files\//, '')
    if (!key) return new Response('Not found', { status: 404 })
    const row = await c
      .get('db')
      .prepare(
        `SELECT a.mime FROM attachments a
           JOIN posts p ON p.id = a.post_id AND p.deleted_at IS NULL
           JOIN threads t ON t.id = p.thread_id AND t.deleted_at IS NULL
          WHERE a.r2_key = ?`,
      )
      .bind(key)
      .first<{ mime: string }>()
    if (!row) return new Response('Not found', { status: 404 })
    const object = await c.env.FILES.get(key)
    if (!object) return new Response('Not found', { status: 404 })
    return new Response(object.body, {
      headers: {
        'Content-Type': row.mime,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  })

  app.notFound((c) =>
    c.req.path === '/api' || c.req.path.startsWith('/api/')
      ? c.json({ error: 'Endpoint not found.' }, 404)
      : c.env.ASSETS.fetch(c.req.raw),
  )
  app.onError((error, c) => {
    if (error instanceof HTTPException)
      return c.json({ error: error.message }, error.status)
    return c.json(
      { error: 'Something went wrong. Please try again.' },
      500,
    )
  })
  return app
}
