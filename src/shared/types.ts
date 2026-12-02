export type Role = 'member' | 'moderator'

export type Member = {
  handle: string
  displayName: string
  bio: string
  region: string
  role: Role
  joinedAt: number
}

export type Session = {
  user: { sub: string; name?: string; email?: string } | null
  member: Member | null
  mode: 'local' | 'freebuff' | 'setup'
  database: boolean
  storage: boolean
}

export type Category = {
  id: string
  slug: string
  name: string
  description: string
  code: string
  threadCount: number
  lastActivityAt: number | null
}

export type ThreadSummary = {
  id: string
  title: string
  categorySlug: string
  categoryCode: string
  categoryName: string
  author: { handle: string; displayName: string }
  createdAt: number
  lastActivityAt: number
  replyCount: number
  pinned: boolean
  locked: boolean
  lastPoster: string | null
}

export type ThreadDetail = ThreadSummary & { body: string }

export type Attachment = {
  id: string
  url: string
  alt: string
  width: number | null
  height: number | null
}

export type Post = {
  id: string
  body: string
  createdAt: number
  editedAt: number | null
  isOpening: boolean
  canEdit: boolean
  canDelete: boolean
  thanks: number
  viewerThanked: boolean
  attachments: Attachment[]
  author: Member
}

export type ThreadResponse = {
  thread: ThreadDetail
  posts: Post[]
  viewer: { signedIn: boolean; canModerate: boolean; userId: string | null }
}

export type ThreadListResponse = {
  threads: ThreadSummary[]
  nextCursor: string | null
}

export type SearchResult = {
  id: string
  title: string
  categorySlug: string
  categoryCode: string
  excerpt: string
  lastActivityAt: number
  replyCount: number
}

export type ProfileResponse = {
  member: Member
  threadCount: number
  postCount: number
  threads: ThreadSummary[]
  replies: {
    id: string
    threadId: string
    title: string
    body: string
    createdAt: number
  }[]
}

export type UploadResponse = { attachment: Attachment }
