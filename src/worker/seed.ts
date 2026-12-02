const HOUR = 3_600_000

const categories = [
  {
    id: 'cat-fr',
    slug: 'field-reports',
    name: 'Field Reports',
    code: 'FR',
    description:
      'Firsthand accounts: where you went, what you recorded, what the public officials did.',
    order: 1,
  },
  {
    id: 'cat-kyr',
    slug: 'know-your-rights',
    name: 'Know Your Rights',
    code: 'KYR',
    description:
      'Statutes, case law and practical questions about recording in public. Discussion, not legal advice.',
    order: 2,
  },
  {
    id: 'cat-gs',
    slug: 'gear-and-setup',
    name: 'Gear & Setup',
    code: 'GS',
    description:
      'Cameras, audio, mounts, batteries and workflows that hold up on a long walk.',
    order: 3,
  },
  {
    id: 'cat-aw',
    slug: 'agency-watch',
    name: 'Agency Watch',
    code: 'AW',
    description:
      'Which departments publish media policy, which ones obstruct, and what changed after a complaint.',
    order: 4,
  },
  {
    id: 'cat-int',
    slug: 'introductions',
    name: 'Introductions',
    code: 'INT',
    description: 'New here? Say where you audit and what you are working on.',
    order: 5,
  },
  {
    id: 'cat-fb',
    slug: 'site-feedback',
    name: 'Site Feedback',
    code: 'FB',
    description: 'How this forum works, what is missing, and what should change.',
    order: 6,
  },
]

const SAMPLE_NOTE =
  'Sample entry kept here so the forum is not empty on day one. Replace it or delete it once real reports arrive.'

type SeedThread = {
  id: string
  category: string
  author: string
  title: string
  body: string
  ago: number
  pinned?: boolean
  locked?: boolean
  replies: { id: string; author: string; body: string; ago: number }[]
}

const threads: SeedThread[] = [
  {
    id: 'seed-thread-read-first-fr',
    category: 'cat-fr',
    author: 'seed:archive',
    title: 'Read this first: how to post a field report',
    ago: 240,
    pinned: true,
    body: `A field report is most useful when someone else could repeat your audit from it.

Use this shape:

WHAT AND WHERE — the public building or sidewalk, the agency, the date and time.
WHAT YOU DID — where you stood, what you recorded, whether you announced yourself.
WHAT HAPPENED — what the official said or did, in order, with direct quotes where you have them.
OUTCOME — citation, detention, release, complaint filed, nothing.
WHAT YOU WOULD CHANGE — the part that actually helps the next person.

Keep names of private individuals out of it. Public officials acting in their public role can be named. Do not post plates, addresses or anything that identifies a bystander.

${SAMPLE_NOTE}`,
    replies: [],
  },
  {
    id: 'seed-thread-read-first-kyr',
    category: 'cat-kyr',
    author: 'seed:archive',
    title: 'Read this first: questions here, not legal advice',
    ago: 238,
    pinned: true,
    body: `This board is a place to compare notes on the law. It is not a law firm and nothing posted here is legal advice.

What works well:

- Name the jurisdiction. Recording law differs by state, and a citation without a state is a guess.
- Quote the statute or case if you have it, and link the source.
- Separate what you know from what you heard.
- If a situation is live, say so. People will tell you to stop recording and call a lawyer, and that is usually right.

What gets removed: instructions for evading police, encouragement to provoke a physical confrontation, and claims about a specific person's criminal record.`,
    replies: [],
  },
  {
    id: 'seed-thread-courthouse',
    category: 'cat-fr',
    author: 'seed:fieldnotes',
    title: 'Sample entry — courthouse sidewalk, no incident',
    ago: 96,
    body: `WHAT AND WHERE — County courthouse, main public sidewalk, weekday morning.

WHAT YOU DID — Stood on the sidewalk with the camera at chest height, recorded the entrance for about twelve minutes, did not block the doors.

WHAT HAPPENED — Two deputies came out. The first asked what I was filming. I said I was recording in a public place and was not blocking anyone. He asked for ID. I said I did not have to provide it and did not. He went back inside. The second deputy stayed by the door and said nothing for the rest of the time.

OUTCOME — No citation, no detention. I left when the recording was done.

WHAT YOU WOULD CHANGE — I should have framed wider at the start to make it obvious I was on the sidewalk and not on the steps.

${SAMPLE_NOTE}`,
    replies: [
      {
        id: 'seed-post-courthouse-1',
        author: 'seed:archive',
        body: 'The wide opening frame matters more than people think. It answers the "you were on private property" claim before anyone makes it.',
        ago: 92,
      },
      {
        id: 'seed-post-courthouse-2',
        author: 'seed:fieldnotes',
        body: 'Agreed. Next time I will hold the wide for a full minute before moving closer.',
        ago: 80,
      },
    ],
  },
  {
    id: 'seed-thread-agency-policy',
    category: 'cat-aw',
    author: 'seed:archive',
    title: 'Sample entry — does your local agency publish a media policy?',
    ago: 70,
    body: `Starting a running list of agencies that publish a written media or recording policy, and the ones that do not.

WHAT AND WHERE — City police department, records request for any general order covering recording of officers by the public.

WHAT HAPPENED — The request came back with a one-page order that restates the state recording statute and a training bulletin that says members of the public may record in public spaces.

OUTCOME — Policy exists and is short enough to carry a printed copy.

WHAT YOU WOULD CHANGE — Ask for the training bulletin by name next time. It was not in the original request and only turned up after a follow-up.

${SAMPLE_NOTE}`,
    replies: [
      {
        id: 'seed-post-agency-1',
        author: 'seed:fieldnotes',
        body: 'Worth adding the request number to the entry so other people can ask for the same document.',
        ago: 60,
      },
    ],
  },
  {
    id: 'seed-thread-gear',
    category: 'cat-gs',
    author: 'seed:fieldnotes',
    title: 'Sample entry — phone mount and audio that lasted a 40-minute walk',
    ago: 40,
    body: `WHAT AND WHERE — Four blocks of a downtown commercial district, mid-afternoon.

WHAT YOU DID — Phone in a chest harness, small lavalier clipped to the collar, second phone in a pocket recording audio only as a backup.

WHAT HAPPENED — Wind was the problem, not the mount. The harness stayed put for the whole walk and the backup track saved two sentences the main mic lost.

OUTCOME — Usable audio, stable framing, no hands needed.

WHAT YOU WOULD CHANGE — A foam windscreen is not optional. Also, start the backup recorder before the main one so the tracks are easy to line up.

${SAMPLE_NOTE}`,
    replies: [],
  },
  {
    id: 'seed-thread-intro',
    category: 'cat-int',
    author: 'seed:archive',
    title: 'Sample entry — introductions',
    ago: 20,
    body: `Tell us where you audit, how long you have been doing it, and one thing you are trying to get better at.

Keep it short. If you have a report to post, the Field Reports board is the better place for it.

${SAMPLE_NOTE}`,
    replies: [],
  },
]

/**
 * One demo photo for the sample courthouse entry, so a fresh forum also shows
 * how attachments render. The bytes are copied from the public asset into R2
 * once; the forum continues to serve every image from object storage.
 */
export async function seedDemoPhoto(
  db: D1Database,
  assets: Fetcher,
  files: R2Bucket | undefined,
  baseUrl: string,
): Promise<void> {
  if (!files) return
  const marker = await db
    .prepare("SELECT value FROM meta WHERE key = 'seed-photo'")
    .first<{ value: string }>()
  if (marker) return
  const response = await assets
    .fetch(new Request(new URL('/seed/courthouse.jpg', baseUrl)))
    .catch(() => null)
  if (!response?.ok) return
  const bytes = await response.arrayBuffer()
  if (!bytes.byteLength) return
  await files.put('seed/courthouse.jpg', bytes, {
    httpMetadata: {
      contentType: 'image/jpeg',
      cacheControl: 'public, max-age=31536000, immutable',
    },
  })
  const now = Date.now()
  await db.batch([
    db
      .prepare(
        'INSERT OR IGNORE INTO attachments (id, post_id, uploader_id, r2_key, mime, bytes, width, height, alt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        'seed-attachment-courthouse',
        'seed-thread-courthouse',
        'seed:fieldnotes',
        'seed/courthouse.jpg',
        'image/jpeg',
        bytes.byteLength,
        1248,
        832,
        'Courthouse entrance seen from the public sidewalk',
        now - 96 * HOUR,
      ),
    db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('seed-photo', '1')"),
  ])
}

export async function seedIfNeeded(db: D1Database): Promise<void> {
  const marker = await db
    .prepare("SELECT value FROM meta WHERE key = 'seeded'")
    .first<{ value: string }>()
  if (marker) return

  const now = Date.now()
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        'INSERT OR IGNORE INTO members (user_id, handle, display_name, bio, region, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        'seed:archive',
        'archive',
        'Sample Archive',
        'Seeded example entries. Delete once real reports arrive.',
        '',
        'member',
        now - 30 * 24 * HOUR,
      ),
    db
      .prepare(
        'INSERT OR IGNORE INTO members (user_id, handle, display_name, bio, region, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        'seed:fieldnotes',
        'fieldnotes',
        'Sample Contributor',
        'Seeded example entries. Delete once real reports arrive.',
        '',
        'member',
        now - 21 * 24 * HOUR,
      ),
  ]

  for (const category of categories) {
    statements.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO categories (id, slug, name, description, code, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .bind(
          category.id,
          category.slug,
          category.name,
          category.description,
          category.code,
          category.order,
        ),
    )
  }

  for (const thread of threads) {
    const created = now - thread.ago * HOUR
    const replyTimes = thread.replies.map((reply) => now - reply.ago * HOUR)
    const lastActivity = Math.max(created, ...replyTimes)
    statements.push(
      db
        .prepare(
          'INSERT OR IGNORE INTO threads (id, category_id, author_id, title, body, created_at, last_activity_at, reply_count, pinned, locked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
          thread.id,
          thread.category,
          thread.author,
          thread.title,
          thread.body,
          created,
          lastActivity,
          thread.replies.length,
          thread.pinned ? 1 : 0,
          thread.locked ? 1 : 0,
        ),
      db
        .prepare(
          'INSERT OR IGNORE INTO posts (id, thread_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .bind(
          thread.id,
          thread.id,
          thread.author,
          thread.body,
          created,
        ),
    )
    for (const reply of thread.replies) {
      statements.push(
        db
          .prepare(
            'INSERT OR IGNORE INTO posts (id, thread_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
          )
          .bind(
            reply.id,
            thread.id,
            reply.author,
            reply.body,
            now - reply.ago * HOUR,
          ),
      )
    }
  }

  statements.push(
    db
      .prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('seeded', '1')"),
  )

  await db.batch(statements)
}
