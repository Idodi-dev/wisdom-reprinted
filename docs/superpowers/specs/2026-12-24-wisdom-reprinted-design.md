# Wisdom Reprinted: design

*Status: approved December 24, 2026. The page design below is as of the second design review, December 30.*

The purpose, goals and news-first approach come from you. The exact numbers, rules, page details and tools are my calls, for you to correct. **(proposed)** marks additions you may not expect, so check those first.

## What it is and why

A website that links past wisdom to present struggles. Each page starts with a verifiable, current news story in politics, geopolitics, economics or social life. Widely respected American voices, with the founders at the center, then "reply" in their own proven words. Readers can go on to the full letter or paper.

It should feel more modern than Goodreads or A-Z Quotes without being flashy.

## Goals

- News stories lead, and are as current as accuracy allows.
- Each story has a good selection of quotes, some a paragraph or two long.
- Every quote is proven to belong to its speaker and clears a relevance bar.
- Every quote has a short note on its original context.
- Readers can read the full source document, on the site or through a link.
- The site shows no overall opinion on AI, the president or anything else.

## Not in the first version

Accounts, comments, likes, newsletters, ads, and automatic publishing. *(Accounts, votes and comments were added on December 25: see the [community design](2026-12-25-community-design.md).)*

## What would make it a failure

- One fake or misattributed quote.
- A quote that shares only a keyword with its story.
- A speaker most readers don't know or would call fringe.
- A story leaning because of what we chose or how we worded it, rather than because of the historical record.
- Stale stories presented as current.

## Approaches considered

1. **Organized by news story (chosen).** Best fit for linking past and present. Stories age, so they need dates and upkeep.
2. **Organized by quote.** Ages slowly, but the news becomes a footnote.
3. **Automatic matching of live news to quotes.** Most current, but nobody checks the facts, fit or balance. Rejected.

## What visitors see

### Home page

```
                    WISDOM REPRINTED
All stories v   People   Your matches   About   Search   Sign in   (moon)

Today's news, and what famous Americans said about the same questions.

[photo]   WORLD   2 days ago
          Who decides when America goes to war?
          One sentence on what happened.
          (Read the story)
          One short quote and who said it
          What do you think?  [choice] [choice] [Both have a point]

[card]  [card]  [card]
[card]  [card]  [card]
See all stories
```

- The newest story with a photo leads, and six more follow as cards, newest first. The rest are under "All stories".
- A card is one link: photo, topic, how long ago it happened or changed, the question, one sentence and one short quote shown whole. Cards take turns showing each side, unless that would quote someone twice.
- A vote on the first story is answered right there, with one quote that matches it and one from the other side.
- One menu runs across the top of every page, and the topics open under "All stories". On a phone, the whole menu opens from one button.

### Story page

1. A cover: the photo, topic, date, when it was last checked, and the question. All centered.
2. The summary, 60 to 120 words, beside "What do you think?". Readers choose between two answers of up to 5 words about the news itself, such as "Require a label" and "Don't require a label", or "Both have a point". The two mirror each other and never repeat the names over the quotes. A vote is answered with one quote that matches it and one from the other side. If a side has none, the page says so.
3. A bar that stays at the top: The story, Quotes, Discussion.
4. **The story:** the newest update, if there is one. Then 150 to 450 words of plain-language background under short headings, written for someone new to the subject. The news sources and earlier updates are one line each, and open.
5. **Quotes from history:** a change of background color, and a short note saying these people were not talking about this news. The replies come in two or more groups with names of up to 5 words, such as "For more control" and "For more limits". On a computer the first two sit side by side, so neither leads. On a phone they take turns, each with its side's name.
6. "What do you think now?", which is the same vote again.
7. The discussion, then three other stories.

### Each reply

From most to least prominent:

1. The year, speaker and document.
2. The key sentence, in large type.
3. **Why it matters today:** the question it shares with this story.
4. **What was happening then:** what the speaker was addressing, including anything that complicates the quote.
5. One row of controls: "Read the full passage", "Discuss" and "Relevant?". The passage (up to about 300 words) unfolds in place with the key sentence highlighted, above links to the full document and to this quote. Every passage starts closed, and opening one leaves the others alone.

If the speaker was quoting another writer, the reply names that writer. Everything works by keyboard, and passages open without JavaScript.

### Other pages

- **Document:** the full letter or paper, with the quoted passage highlighted and a link to the archive. It opens in a new tab and keeps a "Back to the story" bar in view, which returns to the same quote. All outside links also open in new tabs. For copyrighted works, "Full document" goes to an authorized copy elsewhere instead.
- **Person:** short biography, then all their quotes and the stories they reply to. The poll numbers and the portrait's credit come last.
- **Your matches:** one story at a time, under the faces of everyone quoted. A vote lights up the people whose quotes agree with it. After three votes the best match shows, and each person opens to show the quotes that match and the ones that don't.
- **About:** the proof, relevance and neutrality rules below.
- **Wrongly credited quotes:** famous quotes that fail the proof rule. **(proposed)**

### Look

A restrained magazine style. Heavy sans-serif type for the present, serif for the past, a cream and light brown palette (charcoal in dark mode), forest green and wheat for a story's two sides, and one printing-inspired touch: the site name, years and people's names look printed twice, slightly out of line. No carousels, pop-ups or scroll effects.

- **Words:** titles and buttons use everyday words, are as short as they can be, and say what the reader will find. A page says each thing once, where it's needed.
- **Sizes:** all text uses the seven sizes in `src/styles/global.css`.
- **Movement** only answers something the reader did: a vote brings a quote or lights up a face. Nothing moves by itself, and readers who ask their device for less motion get none.
- **Phones:** everything that stands on its own is at least 44 pixels tall.

It must work well on phones, by keyboard, and in light and dark modes. The browser tests check the sizes, the contrast and the 44 pixels.

## Editorial rules

### Proof

- Every quote points to a specific dated document, never to another quote site.
- For public-domain works, the original text is saved in the project. An automatic check confirms each quote appears in it word for word. If the check fails, the site cannot publish.
- For copyrighted works, a person compares the quote with an authorized copy. The quote's file records the link, who checked it and when, and the site cannot publish without that record.
- Original spelling is kept. Cuts are shown with [...].
- Disputed authorship is stated. If it can't be traced, it isn't used.

### Relevance

A quote must pass all three tests:

1. **Same question:** it addresses the issue underneath the story, not just the same word.
2. **True to context:** the original passage is really about that issue.
3. **Short bridge:** the link can be explained in two sentences without guessing what the speaker would think today.

Stories aim for 4 to 8 replies. A story with fewer than 2 passing quotes isn't published. Numbers are never padded.

### Neutrality

- Headlines are questions, and summaries contain only sourced facts.
- Replies pull in at least two directions when the record is divided.
- **A story may lean when the historical record does.** *(Added December 24, at the owner's request.)* The lean has to come from the record, never from our own view. All of these must be true **(proposed)**:
  1. We searched for the other side, and the pull request lists what we found and why any of it was left out.
  2. At least three quarters of the quotes that pass the relevance tests point the same way.
  3. They come from at least three speakers, so one person's view doesn't count as precedent.
- A story that leans says so in its introduction. If a genuine opposing quote exists, the strongest one is still included.
- The lean is about the lasting question, not about a party, a politician or who is right in today's news. Summaries and background stay factual either way.
- The site never claims which side a speaker would take today.
- Groups are named for arguments, never parties, and their order varies between stories.

### News

- Each factual claim needs an official document (ruling, bill, report) or two independent news outlets.
- Summaries are written fresh, not copied from articles.
- A developing story not checked for 14 days shows a "may be out of date" notice. **(proposed)**

## Whose voices

**Essential:** Franklin, Washington, Jefferson, Hamilton, Madison and John Adams. Every story includes at least one of them where a quote passes the relevance test.

**Wider voices**, earlier or later, must pass all of these:

1. **Known:** at least 60% of Americans know who they are.
2. **Respected:** at least 60% of the people who know them view them positively.
3. **Relevant:** they had real experience or influence on the topic at hand.
4. **Settled:** they died at least 50 years ago, which keeps out figures from today's party politics. **(proposed)**

The first two use a published national poll, recorded with its date in the person's file. No poll means not eligible yet. Support is judged by how people see them today, not in their lifetime: Gallup found 63% of Americans viewed King unfavorably in 1966, while 81% told Pew in 2023 that he had a positive impact.

| Person | Know them | Positive, of everyone | Positive, of those who know them |
|---|---|---|---|
| Martin Luther King Jr. | 98% | 82% | 84% |
| Abraham Lincoln | 96% | 77% | 80% |
| John F. Kennedy | 98% | 75% | 77% |
| Theodore Roosevelt | 95% | 69% | 73% |
| Eleanor Roosevelt | 91% | 68% | 75% |
| Franklin D. Roosevelt | 94% | 67% | 71% |
| Dwight D. Eisenhower | 94% | 63% | 67% |
| Frederick Douglass | 87% | 59% | 68% |

Source: YouGov Ratings, Q3 2026, read December 24. The last column is calculated from the other two.

- **Abigail Adams** also qualifies, narrowly. In YouGov's June 2026 poll, 53% viewed her favorably, 8% unfavorably and 39% were unsure.
- **State founders** (William Penn, Roger Williams, John Winthrop) did not appear in the polls checked, so they are not in the launch set. They can join if a poll supports it.

## Copyright

Older works are in the public domain and can be shown in full. King's speeches are not: his estate holds the copyright and has enforced it, including against CBS and USA Today. Other modern private writing may be protected too.

For protected works, the site shows only a short excerpt (up to about 60 words), has no "See it in context" passage, and links to an authorized copy. Short excerpts with commentary are lower risk, not risk-free. Each modern work's status is checked before use.

## Staying current

A scheduled Claude task looks for significant stories each morning, following [its own rules](../../morning-task.md). When one passes, it drafts the story and replies and opens a pull request on GitHub. The automatic checks run, you read it, and merging publishes it. Nothing goes live without you.

This runs on your Claude plan, so it uses some of your allowance. It can be paused at any time, and stories can also be added by hand.

## How it's made (builder's calls)

- **Astro**, producing a static site. No server or database.
- **GitHub Pages** hosting, updated on each merge to `main`. The project is public.
- **Content as files**, in four sets: `stories`, `quotes`, `people` and `documents`. A story lists its quotes, so one quote can serve several stories. The link note belongs to that story-and-quote pair; the context note belongs to the quote.
- **Pagefind** for search, which runs in the browser.
- **Checks before publishing:** the key sentence and full passage both match the saved document; every story has valid sources, dates and two reply groups (or a stated exception); every wider voice has poll evidence; all internal links work. Outside links are checked separately and reported, because news sites often block automated visits.

### Source archives, tested December 24

| Archive | Result | Use |
|---|---|---|
| Project Gutenberg | Full text retrieved | Saved text |
| Avalon Project (Yale) | Full text retrieved | Saved text and links |
| Wikisource | Full text retrieved | Saved text, compared with a second source where possible |
| Library of Congress guide | Page retrieved | Second source and links |
| Founders Online | Returned empty pages to automated requests | Links, opened by hand to check |

Only the original historical text is saved, not modern editors' notes. Founders Online is the best source for letters, so letters may need a manual look.

## Launch size

8 stories and about 40 quotes, across at least 5 topics.

## Pace

| Day | Built | Your part |
|---|---|---|
| Sat Dec 26 | Project on GitHub, story and document pages, one complete story, quote checker | React to the look and tone |
| Sun Dec 27 | Four more stories with replies | Read, cut weak quotes, adjust notes |
| Mon Dec 28 | Last three stories, topic tabs, search, people pages | Read and cut |
| Tue Dec 29 | Rules and misattributed pages, phone and accessibility checks, launch, morning drafts | Final read and go-ahead |

If time runs short, cut the misattributed page first, then people pages, then the number of stories. Proof checks are never cut.

## Done means

- The site is live at a public address.
- All 8 stories meet the rules above, and all checks pass.
- Every public-domain quote opens to its full document with the passage highlighted, and every copyrighted one links to an authorized copy.
- Every wider voice has recorded poll evidence.
- You have read and approved every story.

## Changes from the design reviews (December 2026)

The page design above includes these. The main ones, and why:

- **Less on the front page (December 30).** Each card had about 100 words and 5 links. Now it has one sentence, one whole quote and one link. The sentence is `card` in the story's file, and the quote is the first one in its group, so the clearest quote goes first. Readers' votes still reorder the quotes on the story page, but not the one on the card, which has to make sense on its own.
- **Quotes before the discussion (December 30).** The discussion had moved up so people would notice it, which pushed the quotes far down on phones. It now follows the quotes, and the bar at the top still leads to it.
- **Results after 10 votes (December 30).** "100%" from one vote says nothing about readers. Until then, a vote is answered with quotes.
- **People page:** lists everyone quoted, oldest first.
- **Portraits:** only images that are free for anyone to use, credited on the person's page. The picture is `public/portraits/<id>.jpg` (400 by 500 pixels, gray), and the credit goes under `portrait` in the person's file. `npm run pictures` makes the lighter copies. The site prints them all in the same brown.
