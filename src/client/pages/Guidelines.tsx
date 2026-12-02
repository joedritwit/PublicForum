import { Link } from '../ui'

export function GuidelinesPage() {
  return (
    <article className="narrow prose-page">
      <nav className="breadcrumb mono" aria-label="Breadcrumb">
        <Link href="/">Index</Link>
        <span aria-hidden="true">/</span>
        <span>Guidelines</span>
      </nav>

      <header className="board-head">
        <div>
          <p className="kicker">Community standard · Rev. 01</p>
          <h1 className="board-title">How this forum works</h1>
          <p className="board-lede">
            ThePublicForum is a place for auditors to compare notes in writing.
            The rules are short because the point is simple: keep the record
            useful for the next person.
          </p>
        </div>
      </header>

      <section className="prose panel">
        <h2>
          <span className="mono article-number">01</span> Leave bystanders out
        </h2>
        <p>
          Do not post license plates, home addresses, phone numbers, workplaces
          or anything that identifies a private person who happened to be in
          frame. Public officials acting in their public role can be named.
          Blurring is not enough if the surrounding detail identifies someone.
        </p>

        <h2>
          <span className="mono article-number">02</span> Record, do not stage
        </h2>
        <p>
          Reports should describe an audit that happened. Do not post plans to
          provoke a physical confrontation, instructions for evading an officer,
          or a call to show up at someone's home. Anything that reads as a
          coordinated confrontation gets removed.
        </p>

        <h2>
          <span className="mono article-number">03</span> Say what you know
        </h2>
        <p>
          Quote the official where you can. Separate what you saw from what you
          believe. If a claim about the law matters, name the state and cite the
          statute or case. “I think” is a fine way to start a sentence; “the law
          says” needs a citation.
        </p>

        <h2>
          <span className="mono article-number">04</span> Not legal advice
        </h2>
        <p>
          Nothing on this forum is legal advice, and no one here is your lawyer.
          A reply that says you were right is not a defense. A moderator locking
          a thread is not a ruling on the law. If a situation is live, stop
          recording, ask for a lawyer, and protect yourself first.
        </p>

        <h2>
          <span className="mono article-number">05</span> Photos
        </h2>
        <p>
          Photos are supporting evidence, not the main event. Attach up to four
          per entry. The site strips camera metadata on upload, but it cannot
          strip what is visible in the frame: check faces, plates, addresses and
          screens before you post. Write a short description for every photo so
          the record works with a screen reader.
        </p>

        <h2>
          <span className="mono article-number">06</span> Accounts and accountability
        </h2>
        <p>
          Reading is open to everyone. Posting needs a sign-in, so an entry is
          attached to an account rather than an anonymous handle. You can edit
          your own entries and delete them; deleted entries are removed from the
          forum. Do not create accounts to harass other members.
        </p>

        <h2>
          <span className="mono article-number">07</span> Moderation
        </h2>
        <p>
          Moderators can pin an entry, lock replies, or remove an entry that
          breaks these rules. They do not edit your words. If you think a
          decision was wrong, post in Site Feedback rather than starting a new
          argument in the thread.
        </p>
      </section>

      <p className="mono prose-foot">
        This is a community forum. It is not affiliated with any agency, law
        firm, or training program.
      </p>
    </article>
  )
}
