import { useCallback, useEffect, useState } from 'react'
import type { Post, ThreadResponse } from '../../shared/types'
import { api, exactDate, jsonRequest, pad, shortDate, timeAgo } from '../api'
import { navigate, useRoute, useSession } from '../session'
import {
  Attachments,
  Composer,
  Link,
  Loading,
  Notice,
  SignInPrompt,
} from '../ui'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2)
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || '?'
}

export function ThreadPage({ id }: { id: string }) {
  const { session } = useSession()
  const route = useRoute()
  const [data, setData] = useState<ThreadResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const result = await api<ThreadResponse>(`/api/threads/${id}`)
      setData(result)
      setError('')
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not open that entry.',
      )
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    setLoading(true)
    setData(null)
    setEditing(null)
    void load()
  }, [load])

  async function thank(post: Post) {
    if (!session?.user) return
    try {
      const result = await api<{ thanked: boolean; count: number }>(
        `/api/posts/${post.id}/thanks`,
        { method: 'POST' },
      )
      setData((current) =>
        current
          ? {
              ...current,
              posts: current.posts.map((item) =>
                item.id === post.id
                  ? {
                      ...item,
                      thanks: result.count,
                      viewerThanked: result.thanked,
                    }
                  : item,
              ),
            }
          : current,
      )
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not record that.',
      )
    }
  }

  async function deletePost(post: Post) {
    if (!data) return
    const confirmed = window.confirm(
      post.isOpening
        ? 'Delete this entry and every reply under it? This cannot be undone.'
        : 'Delete this reply? This cannot be undone.',
    )
    if (!confirmed) return
    setBusy(true)
    try {
      await api(`/api/posts/${post.id}`, { method: 'DELETE' })
      if (post.isOpening) {
        navigate(`/c/${data.thread.categorySlug}`)
        return
      }
      await load()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not delete that entry.',
      )
    } finally {
      setBusy(false)
    }
  }

  async function removeThread() {
    if (!data) return
    const confirmed = window.confirm(
      'Remove this entry from the forum? It and every reply will be hidden. This cannot be undone.',
    )
    if (!confirmed) return
    setBusy(true)
    try {
      await api(`/api/threads/${id}`, { method: 'DELETE' })
      navigate(`/c/${data.thread.categorySlug}`)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not remove that entry.',
      )
      setBusy(false)
    }
  }

  async function moderate(action: 'lock' | 'pin', value: boolean) {
    try {
      await api(
        `/api/threads/${id}/${action}`,
        jsonRequest('POST', action === 'lock' ? { locked: value } : { pinned: value }),
      )
      await load()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not change that entry.',
      )
    }
  }

  if (loading && !data) return <Loading label="Pulling the entry…" />

  if (!data)
    return (
      <div className="narrow">
        <Notice tone="error">{error || 'Entry not found.'}</Notice>
        <Link href="/" className="btn btn-ghost">
          Back to the index
        </Link>
      </div>
    )

  const { thread, posts, viewer } = data
  const replyCount = Math.max(posts.length - 1, 0)

  return (
    <div className="thread-page">
      <nav className="breadcrumb mono" aria-label="Breadcrumb">
        <Link href="/">Index</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/c/${thread.categorySlug}`}>{thread.categoryCode}</Link>
        <span aria-hidden="true">/</span>
        <span>Entry</span>
      </nav>

      <header className="thread-head">
        <div className="thread-head-main">
          <p className="kicker">
            Board {thread.categoryCode} · Entry {id.slice(0, 8)}
          </p>
          <h1 className="thread-title">{thread.title}</h1>
          <p className="thread-meta mono">
            opened {exactDate(thread.createdAt)} by{' '}
            <Link href={`/u/${thread.author.handle}`}>
              @{thread.author.handle}
            </Link>
            <span className="dot">/</span>
            {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
          </p>
        </div>
        <div className="thread-flags">
          {thread.pinned && <span className="chip chip-pinned">Pinned</span>}
          {thread.locked && <span className="chip chip-locked">Locked</span>}
        </div>
      </header>

      {viewer.canModerate && (
        <div className="mod-tools">
          <span className="kicker">Moderator</span>
          <button
            className="btn btn-ghost btn-small"
            onClick={() => void moderate('pin', !thread.pinned)}
          >
            {thread.pinned ? 'Unpin' : 'Pin entry'}
          </button>
          <button
            className="btn btn-ghost btn-small"
            onClick={() => void moderate('lock', !thread.locked)}
          >
            {thread.locked ? 'Unlock replies' : 'Lock replies'}
          </button>
          <button
            className="btn btn-ghost btn-small danger"
            onClick={() => void removeThread()}
            disabled={busy}
          >
            Remove entry
          </button>
        </div>
      )}

      {error && <Notice tone="error">{error}</Notice>}

      <section className="entries panel" aria-label="Entries">
        {posts.map((post, index) => (
          <article
            key={post.id}
            className={post.isOpening ? 'entry entry-opening' : 'entry'}
          >
            <header className="entry-head">
              <span className="avatar mono" aria-hidden="true">
                {initials(post.author.displayName)}
              </span>
              <div className="entry-who">
                <Link
                  href={`/u/${post.author.handle}`}
                  className="entry-handle mono"
                >
                  @{post.author.handle}
                </Link>
                <span className="entry-name">{post.author.displayName}</span>
                <span className="mono entry-joined">
                  joined {shortDate(post.author.joinedAt)}
                  {post.author.region ? ` · ${post.author.region}` : ''}
                </span>
              </div>
              <div className="entry-stamp mono">
                <span className="entry-number">#{pad(index + 1, 3)}</span>
                <time dateTime={new Date(post.createdAt).toISOString()}>
                  {exactDate(post.createdAt)}
                </time>
                {post.editedAt && (
                  <span className="entry-edited">
                    edited {timeAgo(post.editedAt)}
                  </span>
                )}
              </div>
            </header>

            {editing === post.id ? (
              <Composer
                label="Edit entry"
                submitLabel="Save changes"
                placeholder="Revise your entry…"
                allowImages={false}
                initialBody={post.body}
                autoFocus
                onCancel={() => setEditing(null)}
                onSubmit={async (body) => {
                  await api(
                    `/api/posts/${post.id}`,
                    jsonRequest('PATCH', { body }),
                  )
                  setEditing(null)
                  await load()
                }}
              />
            ) : (
              <>
                {post.body && <div className="entry-body">{post.body}</div>}
                <Attachments items={post.attachments} />
                <footer className="entry-foot">
                  <button
                    className={
                      post.viewerThanked ? 'thanks is-on' : 'thanks'
                    }
                    onClick={() => void thank(post)}
                    disabled={!session?.user || busy}
                    aria-pressed={post.viewerThanked}
                    title={
                      session?.user
                        ? 'Thank the author'
                        : 'Sign in to thank the author'
                    }
                  >
                    <span aria-hidden="true">▲</span> Thanks
                    {post.thanks > 0 && (
                      <span className="mono thanks-count">{post.thanks}</span>
                    )}
                  </button>
                  {post.canEdit && (
                    <button
                      className="linkish"
                      onClick={() => setEditing(post.id)}
                    >
                      Edit
                    </button>
                  )}
                  {post.canDelete && (
                    <button
                      className="linkish danger"
                      onClick={() => void deletePost(post)}
                      disabled={busy}
                    >
                      Delete
                    </button>
                  )}
                </footer>
              </>
            )}
          </article>
        ))}
      </section>

      <section className="reply-section" aria-labelledby="reply-title">
        <div className="section-head">
          <div className="section-title">
            <span className="section-code mono">REP</span>
            <h2 id="reply-title">Add a reply</h2>
          </div>
          <span className="mono section-aside">{replyCount} on record</span>
        </div>

        {thread.locked ? (
          <Notice tone="brass">
            This entry is locked. It stays readable, but new replies are closed.
          </Notice>
        ) : session?.user ? (
          <div className="panel reply-panel">
            <Composer
              label="Your reply"
              submitLabel="Post reply"
              placeholder="Add context, a citation, or the part of the report you would handle differently…"
              onSubmit={async (body, attachments) => {
                await api(
                  `/api/threads/${id}/posts`,
                  jsonRequest('POST', { body, attachments }),
                )
                await load()
              }}
            />
          </div>
        ) : (
          <SignInPrompt returnTo={route} />
        )}
      </section>
    </div>
  )
}
