import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react'
import type {
  Attachment,
  Category,
  ThreadSummary,
} from '../shared/types'
import { api, pad, timeAgo } from './api'
import { navigate } from './session'

export function Link({
  href,
  className,
  children,
  ariaLabel,
}: {
  href: string
  className?: string
  children: ReactNode
  ariaLabel?: string
}) {
  return (
    <a
      href={href}
      className={className}
      aria-label={ariaLabel}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          href.startsWith('http')
        )
          return
        event.preventDefault()
        navigate(href)
      }}
    >
      {children}
    </a>
  )
}

export function Loading({ label = 'Loading the log…' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <span className="loading-bar" aria-hidden="true" />
      <span className="mono">{label}</span>
    </div>
  )
}

export function Notice({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'error' | 'brass'
  children: ReactNode
}) {
  return (
    <p
      className={`notice notice-${tone}`}
      role={tone === 'error' ? 'alert' : undefined}
    >
      {children}
    </p>
  )
}

export function SectionHead({
  code,
  title,
  aside,
}: {
  code: string
  title: string
  aside?: ReactNode
}) {
  return (
    <div className="section-head">
      <div className="section-title">
        <span className="section-code mono">{code}</span>
        <h2>{title}</h2>
      </div>
      {aside}
    </div>
  )
}

export function ThreadRow({
  thread,
  index,
}: {
  thread: ThreadSummary
  index: number
}) {
  return (
    <Link href={`/t/${thread.id}`} className="log-row">
      <div className="log-code mono" aria-hidden="true">
        <span className="log-code-tag">{thread.categoryCode}</span>
        <span className="log-code-index">{pad(index + 1, 3)}</span>
      </div>
      <div className="log-main">
        {(thread.pinned || thread.locked) && (
          <div className="log-flags">
            {thread.pinned && <span className="chip chip-pinned">Pinned</span>}
            {thread.locked && <span className="chip chip-locked">Locked</span>}
          </div>
        )}
        <h3 className="log-title">{thread.title}</h3>
        <p className="log-meta mono">
          <span className="log-author">@{thread.author.handle}</span>
          <span className="dot">/</span>
          {thread.categoryName}
          <span className="dot">/</span>
          {thread.replyCount} {thread.replyCount === 1 ? 'reply' : 'replies'}
          {thread.lastPoster && (
            <>
              <span className="dot">/</span>
              last @{thread.lastPoster}
            </>
          )}
        </p>
      </div>
      <time
        className="log-time mono"
        dateTime={new Date(thread.lastActivityAt).toISOString()}
      >
        {timeAgo(thread.lastActivityAt)}
      </time>
    </Link>
  )
}

export function CategoryRail({
  categories,
  active,
}: {
  categories: Category[]
  active?: string
}) {
  return (
    <nav className="rail" aria-label="Categories">
      <p className="kicker">Boards</p>
      <ul className="rail-list">
        {categories.map((category) => (
          <li key={category.id}>
            <Link
              href={`/c/${category.slug}`}
              className={
                category.slug === active ? 'rail-link is-active' : 'rail-link'
              }
            >
              <span className="mono rail-code">{category.code}</span>
              <span className="rail-name">{category.name}</span>
              <span className="mono rail-count">{category.threadCount}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/new" className="btn btn-primary rail-new">
        New entry
      </Link>
      <p className="rail-note mono">
        Reading is open.
        <br />
        Posting needs an account.
      </p>
    </nav>
  )
}

export function Attachments({ items }: { items: Attachment[] }) {
  if (!items.length) return null
  return (
    <div className="attachments">
      {items.map((item) => {
        const ratio: CSSProperties['aspectRatio'] =
          item.width && item.height ? `${item.width} / ${item.height}` : '4 / 3'
        return (
          <figure key={item.id} className="attachment">
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              aria-label={item.alt || 'Open photo full size'}
            >
              <img
                src={item.url}
                alt={item.alt}
                loading="lazy"
                style={{ aspectRatio: ratio }}
              />
            </a>
            <figcaption className="mono">
              <span aria-hidden="true">IMG</span> {item.alt || 'Photo'}
            </figcaption>
          </figure>
        )
      })}
    </div>
  )
}

type PickedImage = {
  key: string
  file: File
  preview: string
  alt: string
  width: number
  height: number
}

const MAX_PIXELS = 2000
const MAX_BYTES = 5 * 1024 * 1024

async function normalise(file: File) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_PIXELS / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot resize images.')
  context.fillStyle = '#0d0f11'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', 0.86),
  )
  if (!blob) throw new Error('Could not prepare that image.')
  const name = file.name.replace(/\.[^.]+$/, '') || 'photo'
  return {
    file: new File([blob], `${name}.webp`, { type: 'image/webp' }),
    width,
    height,
  }
}

export function Composer({
  label,
  submitLabel,
  placeholder,
  onSubmit,
  allowImages = true,
  initialBody = '',
  onCancel,
  autoFocus,
  fields,
}: {
  label: string
  submitLabel: string
  placeholder: string
  onSubmit: (
    body: string,
    attachments: { id: string; alt: string }[],
  ) => Promise<void>
  allowImages?: boolean
  initialBody?: string
  onCancel?: () => void
  autoFocus?: boolean
  fields?: ReactNode
}) {
  const [body, setBody] = useState(initialBody)
  const [images, setImages] = useState<PickedImage[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const imagesRef = useRef<PickedImage[]>([])
  imagesRef.current = images
  const textRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (autoFocus) textRef.current?.focus()
  }, [autoFocus])

  useEffect(
    () => () => {
      imagesRef.current.forEach((image) => URL.revokeObjectURL(image.preview))
    },
    [],
  )

  async function addFiles(list: FileList | null) {
    if (!list) return
    setError('')
    const room = 4 - images.length
    const chosen = Array.from(list).slice(0, Math.max(room, 0))
    if (!room) {
      setError('Attach up to 4 photos per entry.')
      return
    }
    for (const file of chosen) {
      if (!file.type.startsWith('image/')) {
        setError('Only image files can be attached.')
        continue
      }
      if (file.size > MAX_BYTES) {
        setError('Photos are limited to 5 MB each.')
        continue
      }
      try {
        const prepared = await normalise(file)
        setImages((current) =>
          current.length >= 4
            ? current
            : [
                ...current,
                {
                  key: crypto.randomUUID(),
                  file: prepared.file,
                  preview: URL.createObjectURL(prepared.file),
                  alt: '',
                  width: prepared.width,
                  height: prepared.height,
                },
              ],
        )
      } catch {
        setError('That image could not be read. Try a JPEG, PNG or WebP.')
      }
    }
    if (inputRef.current) inputRef.current.value = ''
  }

  function removeImage(key: string) {
    setImages((current) => {
      const target = current.find((image) => image.key === key)
      if (target) URL.revokeObjectURL(target.preview)
      return current.filter((image) => image.key !== key)
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!body.trim() && !images.length) {
      setError('Write something or attach a photo.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const uploaded: { id: string; alt: string }[] = []
      for (const [index, image] of images.entries()) {
        setProgress(
          `Uploading photo ${index + 1} of ${images.length}…`,
        )
        const form = new FormData()
        form.append('file', image.file)
        form.append('alt', image.alt)
        form.append('width', String(image.width))
        form.append('height', String(image.height))
        const result = await api<{ attachment: { id: string } }>(
          '/api/uploads',
          { method: 'POST', body: form },
        )
        uploaded.push({ id: result.attachment.id, alt: image.alt })
      }
      setProgress('Posting…')
      await onSubmit(body.trim(), uploaded)
      setBody('')
      images.forEach((image) => URL.revokeObjectURL(image.preview))
      setImages([])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not post that.')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  return (
    <form className="composer" onSubmit={submit}>
      {fields}
      <label className="field">
        <span className="field-label">{label}</span>
        <textarea
          ref={textRef}
          value={body}
          maxLength={20_000}
          onChange={(event) => setBody(event.target.value)}
          placeholder={placeholder}
          disabled={busy}
          rows={6}
        />
      </label>

      {allowImages && (
        <div className="image-tools">
          <input
            ref={inputRef}
            id="photo-input"
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => void addFiles(event.target.files)}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => inputRef.current?.click()}
            disabled={busy || images.length >= 4}
          >
            + Attach photos
          </button>
          <span className="mono image-hint">
            up to 4 · 5 MB each · metadata stripped
          </span>
        </div>
      )}

      {images.length > 0 && (
        <div className="image-previews">
          {images.map((image, index) => (
            <figure key={image.key} className="preview">
              <img src={image.preview} alt="" />
              <div className="preview-body">
                <label className="alt-field">
                  <span className="visually-hidden">
                    Description for photo {index + 1}
                  </span>
                  <input
                    value={image.alt}
                    maxLength={200}
                    placeholder="Describe the photo (alt text)"
                    onChange={(event) =>
                      setImages((current) =>
                        current.map((item) =>
                          item.key === image.key
                            ? { ...item, alt: event.target.value }
                            : item,
                        ),
                      )
                    }
                    disabled={busy}
                  />
                </label>
                <button
                  type="button"
                  className="preview-remove mono"
                  onClick={() => removeImage(image.key)}
                  disabled={busy}
                  aria-label={`Remove photo ${index + 1}`}
                >
                  Remove
                </button>
              </div>
            </figure>
          ))}
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="composer-foot">
        <span className="mono composer-count">
          {body.length.toLocaleString('en-US')} / 20,000
        </span>
        <div className="composer-actions">
          {onCancel && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onCancel}
              disabled={busy}
            >
              Cancel
            </button>
          )}
          <button
            className="btn btn-primary"
            disabled={busy || (!body.trim() && !images.length)}
          >
            {busy ? progress || 'Posting…' : submitLabel}
          </button>
        </div>
      </div>
    </form>
  )
}

export function Empty({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty-mark mono" aria-hidden="true">
        [ ]
      </span>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  )
}

export function SignInPrompt({ returnTo }: { returnTo: string }) {
  return (
    <div className="signin-prompt panel">
      <p className="kicker">Account required</p>
      <h3>Sign in to post</h3>
      <p>
        Reading is open to everyone. Posting a report or a reply needs a
        Freebuff account so entries stay attributable.
      </p>
      <a
        className="btn btn-primary"
        href={`/auth/freebuff/signin?returnTo=${encodeURIComponent(returnTo)}`}
      >
        Sign in with Freebuff
      </a>
    </div>
  )
}
