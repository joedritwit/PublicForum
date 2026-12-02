import { useEffect, useState } from 'react'
import type { Category } from '../../shared/types'
import { api, jsonRequest } from '../api'
import { navigate, useRoute, useSession } from '../session'
import { Composer, Link, Loading, Notice, SignInPrompt } from '../ui'

export function NewThreadPage({ category }: { category: string }) {
  const { session, loading: sessionLoading } = useSession()
  const route = useRoute()
  const [categories, setCategories] = useState<Category[]>([])
  const [selected, setSelected] = useState(category)
  const [title, setTitle] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let live = true
    api<{ categories: Category[] }>('/api/categories')
      .then((result) => {
        if (!live) return
        setCategories(result.categories)
        if (!category && result.categories[0])
          setSelected(result.categories[0].slug)
      })
      .catch(() => undefined)
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [category])

  if (!sessionLoading && !session?.user)
    return (
      <div className="narrow">
        <nav className="breadcrumb mono" aria-label="Breadcrumb">
          <Link href="/">Index</Link>
          <span aria-hidden="true">/</span>
          <span>New entry</span>
        </nav>
        <h1 className="board-title">Start an entry</h1>
        <SignInPrompt returnTo={route} />
      </div>
    )

  return (
    <div className="narrow">
      <nav className="breadcrumb mono" aria-label="Breadcrumb">
        <Link href="/">Index</Link>
        <span aria-hidden="true">/</span>
        <span>New entry</span>
      </nav>
      <header className="board-head">
        <div>
          <p className="kicker">File a report</p>
          <h1 className="board-title">Start an entry</h1>
          <p className="board-lede">
            Specific beats long. What happened, in order, and what the next
            person should know.
          </p>
        </div>
      </header>

      <aside className="panel format-note">
        <p className="kicker">Field report shape</p>
        <dl>
          <div>
            <dt className="mono">01 / Where</dt>
            <dd>Public building or sidewalk, agency, date and time.</dd>
          </div>
          <div>
            <dt className="mono">02 / What you did</dt>
            <dd>Where you stood, what you recorded, whether you announced it.</dd>
          </div>
          <div>
            <dt className="mono">03 / What happened</dt>
            <dd>What the official said and did, in order, with direct quotes.</dd>
          </div>
          <div>
            <dt className="mono">04 / Outcome</dt>
            <dd>Citation, detention, release, complaint filed, or nothing.</dd>
          </div>
          <div>
            <dt className="mono">05 / Next time</dt>
            <dd>The change that would help the next auditor.</dd>
          </div>
        </dl>
        <p className="mono format-caution">
          Leave out plates, addresses and bystanders. Public officials acting in
          public can be named.
        </p>
      </aside>

      {loading ? (
        <Loading label="Opening the boards…" />
      ) : categories.length ? (
        <div className="panel compose-panel">
          <Composer
            label="Your report"
            submitLabel="File entry"
            placeholder={'WHAT AND WHERE —\n\nWHAT YOU DID —\n\nWHAT HAPPENED —\n\nOUTCOME —\n\nWHAT YOU WOULD CHANGE —'}
            onSubmit={async (body, attachments) => {
              if (title.trim().length < 5)
                throw new Error('Give the entry a title of at least 5 characters.')
              if (!selected) throw new Error('Choose a board for this entry.')
              const result = await api<{ id: string }>(
                '/api/threads',
                jsonRequest('POST', {
                  categorySlug: selected,
                  title: title.trim(),
                  body,
                  attachments,
                }),
              )
              navigate(`/t/${result.id}`)
            }}
            fields={
              <div className="composer-fields">
                <label className="field">
                  <span className="field-label">Board</span>
                  <select
                    value={selected}
                    onChange={(event) => setSelected(event.target.value)}
                    required
                  >
                    {categories.map((item) => (
                      <option key={item.id} value={item.slug}>
                        {item.code} · {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Title</span>
                  <input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    maxLength={200}
                    placeholder="One line that says what happened"
                    required
                  />
                  <span className="mono field-help">
                    {title.length} / 200
                  </span>
                </label>
              </div>
            }
          />
        </div>
      ) : (
        <Notice tone="error">
          The boards could not be loaded. Refresh the page and try again.
        </Notice>
      )}
    </div>
  )
}
