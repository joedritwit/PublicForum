import { afterAll, beforeAll, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import { currentUser, type Env } from '../src/worker/auth'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'test-db',
        compatibilityDate: '2026-11-11',
        manifest: {
          mainModule: 'index.js',
          modules: {
            'index.js': {
              type: 'esm',
              contents:
                'export default { fetch() { return new Response("test") } }',
            },
          },
        },
        env: { DB: { type: 'd1', name: 'forum-test' } },
      },
    },
  ],
  port: 0,
})
/** A minimal in-memory R2 surface; wrangler dev exercises the real binding. */
class MemoryBucket {
  private store = new Map<string, Uint8Array>()
  async put(key: string, value: Uint8Array): Promise<void> {
    this.store.set(key, value)
  }
  async get(key: string) {
    const bytes = this.store.get(key)
    if (!bytes) return null
    return { body: new Blob([bytes as unknown as ArrayBuffer]).stream() }
  }
  async delete(key: string): Promise<void> {
    this.store.delete(key)
  }
}

let env: Env
beforeAll(async () => {
  const db = await runtime.getD1Database('DB')
  env = {
    DB: db as unknown as D1Database,
    FILES: new MemoryBucket() as unknown as R2Bucket,
    APP_ORIGIN: 'https://app.example.test',
    ASSETS: {
      fetch: async () => new Response('public page'),
    } as unknown as Fetcher,
  }
}, 20_000)
afterAll(() => runtime.dispose())

// This identity seam exists only in the app factory. The Worker entrypoint
// never reads these test headers and always calls the real auth SDK.
const app = createApp(async (request) => {
  const sub = request.headers.get('test-user')
  return sub ? { sub, name: sub } : null
})

const call = (
  path: string,
  user?: string,
  method = 'GET',
  body?: unknown,
  origin = env.APP_ORIGIN!,
) =>
  app.request(
    `https://app.example.test${path}`,
    {
      method,
      headers: {
        ...(user ? { 'test-user': user } : {}),
        Origin: origin,
        'Content-Type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    env,
  )

const upload = (
  user: string,
  bytes: Uint8Array,
  type = 'image/png',
  name = 'photo.png',
  origin = env.APP_ORIGIN!,
) => {
  const form = new FormData()
  form.append('file', new File([bytes as unknown as ArrayBuffer], name, { type }))
  form.append('alt', 'A test photo')
  form.append('width', '1')
  form.append('height', '1')
  return app.request(
    'https://app.example.test/api/uploads',
    {
      method: 'POST',
      headers: { 'test-user': user, Origin: origin },
      body: form,
    },
    env,
  )
}

const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
)
const JPEG_WITH_EXIF = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
  0x47, 0x50, 0x53, 0x00, 0xff, 0xd9,
])

async function createThread(user: string, title: string) {
  const response = await call('/api/threads', user, 'POST', {
    categorySlug: 'field-reports',
    title,
    body: 'A report body long enough to be real.',
  })
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}

test('public reads work, signed-out writes are refused and seeds are present', async () => {
  const categories = await call('/api/categories')
  expect(categories.status).toBe(200)
  const { categories: list } = (await categories.json()) as {
    categories: { slug: string; threadCount: number }[]
  }
  expect(list).toHaveLength(6)
  expect(list.reduce((sum, item) => sum + item.threadCount, 0)).toBeGreaterThan(
    3,
  )

  const threads = await call('/api/threads')
  expect(threads.status).toBe(200)
  expect(
    ((await threads.json()) as { threads: unknown[] }).threads.length,
  ).toBeGreaterThan(3)

  for (const [path, method] of [
    ['/api/threads', 'POST'],
    ['/api/uploads', 'POST'],
    ['/api/me', 'PATCH'],
  ]) {
    const response = await call(path!, undefined, method, {})
    expect(response.status).toBe(401)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
  }
  expect(await (await call('/')).text()).toBe('public page')
  expect((await call('/api/health')).status).toBe(200)
})

test('threads are created by the session owner and cannot be edited by others', async () => {
  const id = await createThread('alice', 'Courthouse sidewalk, no incident')

  const detail = await call(`/api/threads/${id}`)
  expect(detail.status).toBe(200)
  const payload = (await detail.json()) as {
    thread: { title: string }
    posts: { id: string; body: string; isOpening: boolean }[]
  }
  expect(payload.thread.title).toBe('Courthouse sidewalk, no incident')
  expect(payload.posts).toHaveLength(1)
  expect(payload.posts[0]!.isOpening).toBe(true)
  expect(payload.posts[0]!.id).toBe(id)

  const reply = await call(`/api/threads/${id}/posts`, 'bob', 'POST', {
    body: 'Useful report.',
  })
  expect(reply.status).toBe(201)
  const afterReply = (await (
    await call(`/api/threads/${id}`)
  ).json()) as { thread: { replyCount: number }; posts: unknown[] }
  expect(afterReply.thread.replyCount).toBe(1)
  expect(afterReply.posts).toHaveLength(2)

  const foreignEdit = await call(`/api/posts/${id}`, 'bob', 'PATCH', {
    body: 'Hijacked',
  })
  expect(foreignEdit.status).toBe(403)
  const foreignDelete = await call(`/api/posts/${id}`, 'bob', 'DELETE')
  expect(foreignDelete.status).toBe(403)

  const edit = await call(`/api/posts/${id}`, 'alice', 'PATCH', {
    body: 'Revised report.',
  })
  expect(edit.status).toBe(200)
  const edited = (await (
    await call(`/api/threads/${id}`)
  ).json()) as { threads?: unknown; thread: { body: string }; posts: { body: string }[] }
  expect(edited.thread.body).toBe('Revised report.')
  expect(edited.posts[0]!.body).toBe('Revised report.')
})

test('validation, origin checks and throttles hold', async () => {
  expect(
    (
      await call(
        '/api/threads',
        'alice',
        'POST',
        { categorySlug: 'field-reports', title: 'Ok', body: 'x' },
        'https://foreign.example',
      )
    ).status,
  ).toBe(403)
  expect(
    (
      await app.request(
        'https://app.example.test/api/threads',
        {
          method: 'POST',
          headers: {
            'test-user': 'alice',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            categorySlug: 'field-reports',
            title: 'No origin header',
            body: 'body',
          }),
        },
        env,
      )
    ).status,
  ).toBe(403)

  for (const body of [
    { categorySlug: 'field-reports', title: 'Ok', body: 'fine' },
    { categorySlug: 'nope', title: 'A valid title', body: 'fine' },
    { categorySlug: 'field-reports', title: 'A valid title' },
    [],
  ]) {
    expect((await call('/api/threads', 'alice', 'POST', body)).status).toBe(
      400,
    )
  }

  expect(
    (
      await call('/api/threads', 'alice', 'POST', {
        categorySlug: 'field-reports',
        title: 'A valid title',
        body: 'x'.repeat(200_000),
      })
    ).status,
  ).toBe(413)
})

test('image uploads validate bytes, attach to the owner only, and serve back', async () => {
  const accepted = await upload('alice', PNG)
  expect(accepted.status).toBe(201)
  const { attachment } = (await accepted.json()) as {
    attachment: { id: string; url: string }
  }
  expect(attachment.url).toStartWith('/files/')

  const text = new TextEncoder().encode('not an image')
  expect((await upload('alice', text, 'image/png')).status).toBe(400)
  expect((await upload('alice', JPEG_WITH_EXIF, 'image/jpeg')).status).toBe(
    400,
  )

  const id = await createThread('alice', 'Entry with a photo attached')
  const reply = await call(`/api/threads/${id}/posts`, 'bob', 'POST', {
    body: 'Trying to steal the photo.',
    attachments: [{ id: attachment.id, alt: 'stolen' }],
  })
  expect(reply.status).toBe(400)

  const used = await call(`/api/threads/${id}/posts`, 'alice', 'POST', {
    body: '',
    attachments: [{ id: attachment.id, alt: 'Courthouse door' }],
  })
  expect(used.status).toBe(201)

  const detail = (await (
    await call(`/api/threads/${id}`)
  ).json()) as {
    posts: { attachments: { url: string; alt: string }[] }[]
  }
  const posted = detail.posts.find((post) => post.attachments.length)
  expect(posted?.attachments[0]?.alt).toBe('Courthouse door')

  const file = await call(attachment.url)
  expect(file.status).toBe(200)
  expect(file.headers.get('Content-Type')).toBe('image/png')
  expect(file.headers.get('Cache-Control')).toContain('immutable')

  expect((await call('/files/missing-key.png')).status).toBe(404)
})

test('thanks are per person, self-thanks are refused, and moderators can lock', async () => {
  const id = await createThread('alice', 'Thanks and moderation check')

  expect(
    (await call(`/api/posts/${id}/thanks`, 'alice', 'POST')).status,
  ).toBe(400)
  const thanked = await call(`/api/posts/${id}/thanks`, 'bob', 'POST')
  expect(thanked.status).toBe(200)
  expect(await thanked.json()).toMatchObject({ thanked: true, count: 1 })
  const undone = await call(`/api/posts/${id}/thanks`, 'bob', 'POST')
  expect(await undone.json()).toMatchObject({ thanked: false, count: 0 })

  expect(
    (await call(`/api/threads/${id}/lock`, 'alice', 'POST', { locked: true }))
      .status,
  ).toBe(403)
  await env
    .DB!.prepare("UPDATE members SET role = 'moderator' WHERE user_id = 'alice'")
    .run()
  expect(
    (await call(`/api/threads/${id}/lock`, 'alice', 'POST', { locked: true }))
      .status,
  ).toBe(200)
  expect(
    (await call(`/api/threads/${id}/posts`, 'bob', 'POST', { body: 'nope' }))
      .status,
  ).toBe(403)

  const lockedDetail = (await (
    await call(`/api/threads/${id}`)
  ).json()) as { thread: { locked: boolean } }
  expect(lockedDetail.thread.locked).toBe(true)

  const bobThread = await createThread('bob', 'Another member report')
  expect((await call(`/api/threads/${bobThread}`, 'bob', 'DELETE')).status).toBe(
    403,
  )
  expect(
    (await call(`/api/threads/${bobThread}`, 'alice', 'DELETE')).status,
  ).toBe(200)
  expect((await call(`/api/threads/${bobThread}`)).status).toBe(404)
})

test('profiles can be edited by the owner only and handles stay unique', async () => {
  const updated = await call('/api/me', 'carol', 'PATCH', {
    displayName: 'Carol Auditor',
    handle: 'carol-audits',
    region: 'Ohio',
    bio: 'Records public meetings.',
  })
  expect(updated.status).toBe(200)
  expect(await updated.json()).toMatchObject({
    member: { handle: 'carol-audits', region: 'Ohio' },
  })

  const taken = await call('/api/me', 'dave', 'PATCH', {
    handle: 'carol-audits',
  })
  expect(taken.status).toBe(409)

  const profile = await call('/api/u/carol-audits')
  expect(profile.status).toBe(200)
  expect(await profile.json()).toMatchObject({
    member: { displayName: 'Carol Auditor' },
  })
  expect((await call('/api/u/nobody-here')).status).toBe(404)

  expect(
    await currentUser(new Request('https://app.example.test/'), {} as Env),
  ).toBeNull()
  expect(
    await currentUser(new Request('http://localhost:5000/'), {} as Env),
  ).toMatchObject({ sub: 'local-preview' })
})
