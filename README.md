# Wisdom Reprinted

Current news stories, answered with proven quotes from influential Americans.

Each story is framed as a lasting question. Quotes from the past reply to it, each with its original context and a link to the full document. They pull in different directions when the historical record is divided. When it leans one way, the page says so.

*In progress: not launched yet.*

## Run it

Needs Node 24.

    npm install
    npm run dev

- `npm test` runs the unit tests.
- `npm run build` checks the content and every link inside the site, and builds it into `dist/`.
- `npm run test:e2e` runs the browser tests.
- `npm run check:external` lists outside links to open by hand.
- `npm run preview` shows the built site.
- `npm run demo` runs the whole site on this computer with sample readers, votes and comments. Nothing is saved when it stops.

Search needs a build first. After that it works in `npm run dev` too, with results as of the last build.

## Pictures

Each story can have a photo in `public/pictures/`: `<story id>.jpg` (1600 by 900) and `<story id>-small.jpg` (800 by 450). Describe and credit it under `picture:` in the story's file. Use only pictures that are free for anyone to use. A story without one gets a drawing of a newspaper.

## Votes and discussion

Votes, accounts and comments appear only when the community service is connected: see [the setup guide](docs/community-setup.md).

The [design](docs/superpowers/specs/2026-12-24-wisdom-reprinted-design.md) explains the editorial rules.
