import { useEffect, useState } from 'react'
import type { Category, ThreadListResponse } from '../../shared/types'
import { api } from '../api'
import {
  CategoryRail,
  Empty,
  Link,
  Loading,
  Notice,
  SectionHead,
  ThreadRow,
} from '../ui'

export function CategoryPage({ slug }: { slug: string }) {
  const [categories, setCategories] = useState<Category[]>([])
  const [threads, setThreads] = useState<ThreadListResponse['threads']>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api<{ categories: Category[] }>('/api/categories')
      .then((result) => {
        if (live) setCategories(result.categories)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    let live = true
    setLoading(true)
    setThreads([])
    setCursor(null)
    setError('')
    api<ThreadListResponse>(
      `/api/threads?limit=20&category=${encodeURIComponent(slug)}`,
    )
      .then((result) => {
        if (!live) return
        setThreads(result.threads)
        setCursor(result.nextCursor)
      })
      .catch((cause) => {
        if (live)
          setError(
            cause instanceof Error ? cause.message : 'Could not load the board.',
          )
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [slug])

  const category = categories.find((item) => item.slug === slug)

  async function loadMore() {
    if (!cursor || loadingMore) return
    setLoadingMore(true)
    try {
      const result = await api<ThreadListResponse>(
        `/api/threads?limit=20&category=${encodeURIComponent(slug)}&cursor=${encodeURIComponent(cursor)}`,
      )
      setThreads((current) => [...current, ...result.threads])
      setCursor(result.nextCursor)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not load more entries.',
      )
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="layout">
      <CategoryRail categories={categories} active={slug} />
      <div className="column">
        <nav className="breadcrumb mono" aria-label="Breadcrumb">
          <Link href="/">Index</Link>
          <span aria-hidden="true">/</span>
          <span>{category?.code ?? '—'}</span>
        </nav>
        <div className="board-head">
          <div>
            <p className="kicker">Board {category?.code ?? ''}</p>
            <h1 className="board-title">{category?.name ?? 'Board'}</h1>
            {category && <p className="board-lede">{category.description}</p>}
          </div>
          <Link
            href={`/new?category=${encodeURIComponent(slug)}`}
            className="btn btn-primary"
          >
            New entry
          </Link>
        </div>

        {error && <Notice tone="error">{error}</Notice>}

        <SectionHead
          code="LOG"
          title="Entries"
          aside={
            <span className="mono section-aside">
              {threads.length}
              {cursor ? '+' : ''} listed
            </span>
          }
        />

        {loading ? (
          <Loading label="Reading the board…" />
        ) : threads.length ? (
          <>
            <div className="panel log">
              {threads.map((thread, index) => (
                <ThreadRow key={thread.id} thread={thread} index={index} />
              ))}
            </div>
            {cursor && (
              <div className="load-more">
                <button
                  className="btn btn-ghost"
                  onClick={() => void loadMore()}
                  disabled={loadingMore}
                >
                  {loadingMore ? 'Loading…' : 'Load older entries'}
                </button>
              </div>
            )}
          </>
        ) : (
          <Empty
            title="No entries on this board yet."
            body="Be the first to file something here. Short and specific beats long and vague."
            action={
              <Link
                href={`/new?category=${encodeURIComponent(slug)}`}
                className="btn btn-primary"
              >
                Start the first entry
              </Link>
            }
          />
        )}
      </div>
    </div>
  )
}
