import { useEffect, useState, type FormEvent } from 'react'
import type { SearchResult } from '../../shared/types'
import { api, excerpt, timeAgo } from '../api'
import { navigate } from '../session'
import { Empty, Link, Loading, Notice } from '../ui'

export function SearchPage({ query }: { query: string }) {
  const [input, setInput] = useState(query)
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setInput(query)
    const term = query.trim()
    if (term.length < 2) {
      setResults([])
      return
    }
    let live = true
    setLoading(true)
    setError('')
    api<{ results: SearchResult[] }>(
      `/api/search?q=${encodeURIComponent(term)}`,
    )
      .then((result) => {
        if (live) setResults(result.results)
      })
      .catch((cause) => {
        if (live)
          setError(
            cause instanceof Error ? cause.message : 'Search failed.',
          )
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [query])

  function submit(event: FormEvent) {
    event.preventDefault()
    const term = input.trim()
    navigate(term ? `/search?q=${encodeURIComponent(term)}` : '/search')
  }

  return (
    <div className="narrow">
      <nav className="breadcrumb mono" aria-label="Breadcrumb">
        <Link href="/">Index</Link>
        <span aria-hidden="true">/</span>
        <span>Search</span>
      </nav>

      <header className="board-head">
        <div>
          <p className="kicker">Read the record</p>
          <h1 className="board-title">Search the log</h1>
          <p className="board-lede">
            Search entry titles, reports and replies. Two characters minimum.
          </p>
        </div>
      </header>

      <form className="search-form panel" onSubmit={submit} role="search">
        <label className="field">
          <span className="visually-hidden">Search the forum</span>
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="agency, statute, city, courthouse…"
            maxLength={80}
            autoFocus
          />
        </label>
        <button className="btn btn-primary">Search</button>
      </form>

      {error && <Notice tone="error">{error}</Notice>}

      {loading ? (
        <Loading label="Searching the record…" />
      ) : query.trim().length >= 2 && results.length === 0 ? (
        <Empty
          title="Nothing on record."
          body={`No entries or replies match “${query.trim()}”. Try a broader term.`}
        />
      ) : results.length > 0 ? (
        <>
          <p className="mono search-count">
            {results.length} {results.length === 1 ? 'entry' : 'entries'} match
            “{query.trim()}”
          </p>
          <ul className="search-results">
            {results.map((result) => (
              <li key={result.id} className="panel search-result">
                <p className="mono search-result-meta">
                  <span className="category-code">{result.categoryCode}</span>
                  <span className="dot">/</span>
                  {result.replyCount}{' '}
                  {result.replyCount === 1 ? 'reply' : 'replies'}
                  <span className="dot">/</span>
                  {timeAgo(result.lastActivityAt)}
                </p>
                <h2>
                  <Link href={`/t/${result.id}`} className="search-result-title">
                    {result.title}
                  </Link>
                </h2>
                {result.excerpt && (
                  <p className="search-excerpt">{excerpt(result.excerpt, 240)}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}
