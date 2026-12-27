# Wisdom Reprinted

Current news stories, answered with proven quotes from influential Americans.

Each story is framed as a lasting question. Quotes from the past reply to it, each with its original context and a link to the full document. They pull in different directions when the historical record is divided. When it leans one way, the page says so.

**Read it here: [idodi-dev.github.io/wisdom-reprinted](https://idodi-dev.github.io/wisdom-reprinted/)**

## Run it

Needs Node 24.

    npm install
    npm run dev

- `npm test` runs the unit tests.
- `npm run build` checks the content and every link inside the site, and builds it into `dist/`.
- `npm run test:e2e` runs the browser tests.
- `npm run check:external` lists outside links to open by hand.
- `npm run preview` shows the built site.
- `npm run draft -- <story id>` makes one file that shows a story as the site would, to read before it goes live.
- `npm run demo` runs the whole site on this computer, with votes and comments that work. It starts empty, and nothing is saved when it stops.

Search needs a build first. After that it works in `npm run dev` too, with results as of the last build.

## Pictures

Each story can have a photo in `public/pictures/`: `<story id>.jpg` (1600 by 900). Add it, then run `npm run pictures`, which makes the smaller copies. Portraits work the same way, in `public/portraits/`. Describe and credit it under `picture:` in the story's file. Use only pictures that are free for anyone to use. A story without one gets a drawing of a newspaper.

## Votes and discussion

Votes, accounts and comments appear only when the community service is connected: see [the setup guide](docs/community-setup.md).

## Running the live site

- [Running the site](docs/running-the-site.md): the daily routine, the alerts, and how to turn publishing on or off.
- [When something goes wrong](docs/crisis-guide.md): what to do, in order.
- [The morning task](docs/morning-task.md): the rules for drafting new stories. It never publishes.

The [design](docs/superpowers/specs/2026-12-24-wisdom-reprinted-design.md) explains the editorial rules.
