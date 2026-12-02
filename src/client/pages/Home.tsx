import { useEffect, useState } from 'react'
import type { Category, ThreadListResponse } from '../../shared/types'
import { api, timeAgo, timeAgoShort } from '../api'
import {
  Empty,
  Link,
  Loading,
  Notice,
  SectionHead,
  ThreadRow,
} from '../ui'

export function HomePage() {
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [threads, setThreads] = useState<ThreadListResponse['threads']>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const [categoryResult, threadResult] = await Promise.all([
          api<{ categories: Category[] }>('/api/categories'),
          api<ThreadListResponse>('/api/threads?limit=12'),
        ])
        if (!live) return
        setCategories(categoryResult.categories)
        setThreads(threadResult.threads)
      } catch (cause) {
        if (live)
          setError(
            cause instanceof Error
              ? cause.message
              : 'Could not open the forum.',
          )
      }
    })()
    return () => {
      live = false
    }
  }, [])

  const totalEntries =
    categories?.reduce((sum, category) => sum + category.threadCount, 0) ?? 0
  const mostRecentAt = categories?.reduce<number | null>(
    (latest, category) =>
      category.lastActivityAt &&
      (latest === null || category.lastActivityAt > latest)
        ? category.lastActivityAt
        : latest,
    null,
  )

  return (
    <>
      <section className="hero">
        <div className="hero-top">
          <p className="kicker">Vol. 01 · Public record · Est. 2026</p>
          <p className="mono hero-status">
            <span className="status-dot" aria-hidden="true" />
            Reading open · Posting by account
          </p>
        </div>
        <h1>
          The Public
          <br />
          Forum
        </h1>
        <div className="hero-grid">
          <p className="hero-lede">
            A field log for the First Amendment auditing community. Post what
            happened, what the official said, and what you would do differently.
            Compare notes with people who have stood on the same sidewalk.
          </p>
          <dl className="hero-stats">
            <div>
              <dt className="kicker">Entries</dt>
              <dd className="mono">{totalEntries}</dd>
            </div>
            <div>
              <dt className="kicker">Boards</dt>
              <dd className="mono">{categories?.length ?? 0}</dd>
            </div>
            <div>
              <dt className="kicker">Last activity</dt>
              <dd className="mono">
                {mostRecentAt ? timeAgoShort(mostRecentAt) : '—'}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {error && <Notice tone="error">{error}</Notice>}

      <SectionHead
        code="BRD"
        title="Boards"
        aside={
          <span className="mono section-aside">
            {categories?.length ?? 0} open
          </span>
        }
      />

      {!categories ? (
        <Loading label="Opening the boards…" />
      ) : (
        <div className="category-grid">
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/c/${category.slug}`}
              className="category-card"
            >
              <div className="category-top">
                <span className="category-code mono">{category.code}</span>
                <span className="mono category-count">
                  {category.threadCount}{' '}
                  {category.threadCount === 1 ? 'entry' : 'entries'}
                </span>
              </div>
              <h3>{category.name}</h3>
              <p>{category.description}</p>
              <div className="category-foot mono">
                {category.lastActivityAt
                  ? `Active ${timeAgo(category.lastActivityAt)}`
                  : 'No entries yet'}
              </div>
            </Link>
          ))}
        </div>
      )}

      <SectionHead
        code="LOG"
        title="Latest activity"
        aside={
          <Link href="/new" className="text-link mono">
            Start an entry →
          </Link>
        }
      />

      {threads.length ? (
        <div className="panel log">
          {threads.map((thread, index) => (
            <ThreadRow key={thread.id} thread={thread} index={index} />
          ))}
        </div>
      ) : (
        <Empty
          title="The log is empty."
          body="Open a board and start the first entry. A short field report is enough."
          action={
            <Link href="/new" className="btn btn-primary">
              Start an entry
            </Link>
          }
        />
      )}

      <div className="panel guidelines-strip">
        <div>
          <p className="kicker">Before you post</p>
          <h3>Field notes, not a fight.</h3>
          <p>
            Leave out plates, addresses and bystanders. Name public officials
            acting in their public role. Nothing here is legal advice, and a
            locked thread is not a verdict.
          </p>
        </div>
        <Link href="/guidelines" className="btn btn-ghost">
          Read the guidelines
        </Link>
      </div>
    </>
  )
}
