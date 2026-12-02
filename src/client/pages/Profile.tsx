import { useCallback, useEffect, useState } from 'react'
import type { ProfileResponse } from '../../shared/types'
import { api, jsonRequest, shortDate, timeAgo } from '../api'
import { navigate, useSession } from '../session'
import {
  Empty,
  Link,
  Loading,
  Notice,
  SectionHead,
  ThreadRow,
} from '../ui'

export function ProfilePage({ handle }: { handle: string }) {
  const { session, refresh } = useSession()
  const [profile, setProfile] = useState<ProfileResponse | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    handle: '',
    displayName: '',
    region: '',
    bio: '',
  })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await api<ProfileResponse>(
        `/api/u/${encodeURIComponent(handle)}`,
      )
      setProfile(result)
      setForm({
        handle: result.member.handle,
        displayName: result.member.displayName,
        region: result.member.region,
        bio: result.member.bio,
      })
      setError('')
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not load that member.',
      )
    } finally {
      setLoading(false)
    }
  }, [handle])

  useEffect(() => {
    void load()
  }, [load])

  const isSelf = Boolean(
    session?.member && profile && session.member.handle === profile.member.handle,
  )

  async function save() {
    setSaving(true)
    setError('')
    try {
      const result = await api<{ member: { handle: string } }>(
        '/api/me',
        jsonRequest('PATCH', form),
      )
      await refresh()
      setEditing(false)
      if (result.member.handle !== handle) navigate(`/u/${result.member.handle}`)
      else await load()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not save that profile.',
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading && !profile) return <Loading label="Looking up the member…" />

  if (!profile)
    return (
      <div className="narrow">
        <Notice tone="error">{error || 'Member not found.'}</Notice>
        <Link href="/" className="btn btn-ghost">
          Back to the index
        </Link>
      </div>
    )

  const member = profile.member

  return (
    <div className="narrow">
      <nav className="breadcrumb mono" aria-label="Breadcrumb">
        <Link href="/">Index</Link>
        <span aria-hidden="true">/</span>
        <span>Members</span>
        <span aria-hidden="true">/</span>
        <span>@{member.handle}</span>
      </nav>

      <header className="profile-head">
        <div className="profile-title">
          <p className="kicker">
            Member since {shortDate(member.joinedAt)}
            {member.role === 'moderator' && ' · Moderator'}
          </p>
          <h1 className="board-title">{member.displayName}</h1>
          <p className="mono profile-handle">@{member.handle}</p>
        </div>
        <dl className="profile-stats mono">
          <div>
            <dt className="kicker">Entries</dt>
            <dd>{profile.threadCount}</dd>
          </div>
          <div>
            <dt className="kicker">Posts</dt>
            <dd>{profile.postCount}</dd>
          </div>
          <div>
            <dt className="kicker">Region</dt>
            <dd>{member.region || '—'}</dd>
          </div>
        </dl>
      </header>

      {member.bio && <p className="profile-bio">{member.bio}</p>}

      {error && <Notice tone="error">{error}</Notice>}

      {isSelf && !editing && (
        <button className="btn btn-ghost" onClick={() => setEditing(true)}>
          Edit profile
        </button>
      )}

      {isSelf && editing && (
        <section className="panel profile-edit" aria-label="Edit profile">
          <div className="composer-fields">
            <label className="field">
              <span className="field-label">Display name</span>
              <input
                value={form.displayName}
                maxLength={40}
                onChange={(event) =>
                  setForm({ ...form, displayName: event.target.value })
                }
              />
            </label>
            <label className="field">
              <span className="field-label">Handle</span>
              <input
                value={form.handle}
                maxLength={24}
                onChange={(event) =>
                  setForm({
                    ...form,
                    handle: event.target.value.toLowerCase(),
                  })
                }
              />
              <span className="mono field-help">
                lowercase letters, numbers, hyphen or underscore
              </span>
            </label>
            <label className="field">
              <span className="field-label">Region (optional)</span>
              <input
                value={form.region}
                maxLength={60}
                placeholder="State, province or city"
                onChange={(event) =>
                  setForm({ ...form, region: event.target.value })
                }
              />
            </label>
            <label className="field">
              <span className="field-label">Bio (optional)</span>
              <textarea
                value={form.bio}
                maxLength={400}
                rows={4}
                placeholder="Where you audit, how long, what you are working on."
                onChange={(event) =>
                  setForm({ ...form, bio: event.target.value })
                }
              />
            </label>
          </div>
          <div className="composer-actions">
            <button
              className="btn btn-ghost"
              onClick={() => setEditing(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              className="btn btn-primary"
              onClick={() => void save()}
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </section>
      )}

      <SectionHead
        code="ENT"
        title="Entries started"
        aside={
          <span className="mono section-aside">{profile.threadCount} total</span>
        }
      />
      {profile.threads.length ? (
        <div className="panel log">
          {profile.threads.map((thread, index) => (
            <ThreadRow key={thread.id} thread={thread} index={index} />
          ))}
        </div>
      ) : (
        <Empty
          title="No entries yet."
          body={`@${member.handle} has not filed a report on this forum.`}
        />
      )}

      <SectionHead
        code="REP"
        title="Recent replies"
        aside={
          <span className="mono section-aside">{profile.postCount} posts</span>
        }
      />
      {profile.replies.length ? (
        <ul className="reply-list">
          {profile.replies.map((reply) => (
            <li key={reply.id} className="panel reply-list-item">
              <p className="mono reply-list-meta">
                on{' '}
                <Link href={`/t/${reply.threadId}`} className="reply-list-title">
                  {reply.title}
                </Link>
                <span className="dot">/</span>
                {timeAgo(reply.createdAt)}
              </p>
              <p className="reply-list-body">{reply.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title="No replies yet."
          body="Replies to other members' entries will appear here."
        />
      )}
    </div>
  )
}
