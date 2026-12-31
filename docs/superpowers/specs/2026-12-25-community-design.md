# Community: design

*Status: approved December 25, 2026. Adds to the [main design](2026-12-24-wisdom-reprinted-design.md), which left accounts and comments out of the first version. Several parts have changed since: see [the end](#changes-since-then).*

The owner asked for accounts, votes on whether a quote fits its story, quotes ordered by those votes, and comments. The numbers and the lines marked **(my call)** are the builder's choices, for the owner to correct.

## Why

Readers, not only the editors, should show which old words speak best to a story. Each side then leads with its most fitting quotes.

## Goals

- Anyone can read everything, including scores and comments, without an account.
- Members say whether a quote fits its story, and each side is ordered by the result.
- Members discuss quotes and stories.
- Reviewing comments stays a small job for one person.

## Not included

Passwords, profile pictures, private messages, followers, email notices, comments on historical figures, and votes on comments or stories.

Comments on historical figures were the owner's "if you see fit". They would become arguments about the person instead of the words.

## What would make it a failure

- Scores that measure which side or person people like, instead of fit.
- The site appearing to say that one side won.
- One person voting twice, or voting as someone else.
- A member's email address showing anywhere.
- A story that can't be read because the voting service is down.

## What people see

### Under each quote

```
Is this quote relevant?
[ Yes ]  [ No ]    41 of 52 readers say yes
Comments (6)
```

- One vote per person for each quote in each story. Pressing the other button changes it, and pressing the same button takes it back.
- A signed-out reader who presses a button goes to sign in, then returns to the same quote with the vote counted. **(my call)**
- With no votes yet, it reads "No votes yet".

### Order

- Votes order quotes **within** a side. They never rank one side against the other, move a side, or change a note that the record leans one way.
- A quote keeps its place in our order until it has 10 votes. Quotes with 10 or more are sorted among the places they hold.
- Sorting uses the share of "Yes" votes and how many there are, so 9 of 10 (scored 0.60) doesn't beat 85 of 100 (0.77). The formula is the lower end of the Wilson 95% range.
- The order updates **once a day**, when the site is rebuilt, and homepage cards follow it too. Quotes never move while someone is reading, and the order works without JavaScript. The counts themselves are live. **(my call)**
- A low score never removes a quote. The daily rebuild lists any quote with 10 or more votes that fewer than 40% say fits, so we can recheck it. **(my call)**

### Accounts

- Sign in with Google. The site never sees or stores a password.
- The first time, people choose a public name and confirm they are 13 or older. We don't ask for a birth date. Anyone who stops there can remove their sign-in with one button.
- Names are 3 to 24 letters, numbers and single spaces, unique whatever the capitals. The names of quoted people and of this site are reserved, so nobody can comment as Thomas Jefferson. **(my call)**
- The Account page shows the name, a sign-out button and a delete button. Deleting removes the account and its votes, and blanks its comments.

### Comments

- On each quote and at the end of each story. Closed by default, oldest first, with one level of replies.
- Plain text up to 1,000 characters. Links appear as text and can't be clicked. **(my call)**
- A member's comments wait for review until the first one is approved. After that they appear right away. At most 3 can wait at once, and at most 10 can be posted in an hour. **(my call)**
- Anyone signed in can report a comment, up to 10 a day. One report hides it until the owner looks. A comment the owner has cleared stays up, so repeat reports can't silence it. **(my call)**
- Members can delete their own comments but not edit them, because an edit could skip review. **(my call)**
- If a comment with replies is removed, "Comment removed" holds its place.

### Other pages

- **Review:** only for the owner. Lists waiting and reported comments, with buttons to approve, remove, or remove and block the member.
- **Comment rules:** short and plain. Argue about the words, not each other.
- **Privacy:** what is stored, who holds it (Supabase and Google), what is public and how to delete it. Questions go to the project's GitHub issues, so the owner's email stays private.
- **About** gains a short section on what votes do and don't change.

## If something goes wrong

- If the service is down or blocked, stories, quotes and their order still appear. The vote area says "Voting isn't available right now."
- If the daily rebuild can't get the scores, it uses our own order.
- If the service isn't set up, none of this appears. **So the site can launch before this is finished.**

## Approaches considered

1. **An outside service for accounts, votes and comments (chosen).** Supabase provides sign-in and a database, and the site stays on GitHub Pages. It's free up to 50,000 monthly users, but the free plan pauses a project after a week without activity. The paid plan starts at $25 a month.
2. **GitHub Discussions.** No new service, but every reader would need a GitHub account, which most of this audience doesn't have.
3. **Our own server.** Full control, but more to run, secure and pay for.

## How it's made (builder's calls)

- The browser may only call a short list of named actions in the database. No table can be read directly, and each action checks who is asking.
- Every database rule is tested against a real Postgres database that runs inside the test suite, so no account or password is needed to test.
- The sign-in library (about 60 KB) loads only for people who are signed in or signing in.
- The daily rebuild counts as use of the service. Supabase says a few requests a day are usually enough to avoid the pause, but only the paid plan guarantees it.

## The owner's part

- Create the Supabase project and the Google sign-in screen. The builder gives step-by-step help but never sees the passwords.
- Review waiting comments, ideally every day or two.
- Approve each of the two pull requests: votes and accounts first, then comments.

## Changes since then

- **One discussion per story**, after the quotes, instead of comments on each quote. A comment can be about one quote. The best liked rise, replies can have replies, and a reader can say that a comment changed their mind.
- **Votes on the story itself.** Readers choose between two answers or "Both have a point", with or without an account. A vote without one stays on the reader's device until they sign in. Results show once a story has 10 votes.
- **Your matches** compares those votes with the side each person's quotes are on.
- **Under each quote** there is now one short row: "Relevant? Yes No". The score appears after the first vote.
- **Order:** the front page keeps the quote the editors put first. Only the story page follows readers' votes.
- **The control panel** replaced the review page. It also has switches for comments, votes and new accounts, and messages from readers.
