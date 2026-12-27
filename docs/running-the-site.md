# Running the site

## Every morning, about 15 minutes

1. **Drafts.** Open the [pull requests](https://github.com/Idodi-dev/wisdom-reprinted/pulls). Read each new story as a reader would, and open its sources. Merge it if you'd sign your name to it. Close it if not. Merging publishes it.
2. **Control panel.** On the site, open Account, then Control panel. Approve or remove what is waiting, reports first. Answer messages from your own email, then delete them, because the privacy page promises that.
3. **Summary.** The [morning task](https://claude.ai/code/routines)'s latest run ends with a short summary: votes, comments, quotes readers doubt, and stories to check again.

If you're away for a few days, turn on "Check every comment first" in the control panel. Nothing new appears until you're back.

## Alerts

GitHub emails you when a check fails. The name of the job that failed says what is wrong:

| Job that failed | What it means | How often it looks |
|---|---|---|
| The site is up | The site can't be opened | Every hour |
| Votes and comments work | Supabase isn't answering. Stories can still be read | Every hour |
| Nothing needs you | 5 or more reports, over 60 comments in an hour, or over 100 new accounts in an hour | Every hour |
| Nothing needs you | Something has waited over a day, a switch is still off, or the free database is over 80% full | Once a day |

You get another email every hour until it's fixed. Open the run for the exact reason, then follow [the crisis guide](crisis-guide.md).

GitHub can start these checks late when it's busy, so an alert may take over an hour. It also turns them off after 60 days without any change to the project. To turn them back on, open **Actions**, then **Watch the site**.

## Once a month

- In Supabase, open **Usage** and compare it with the free limits: 500 MB of database, 5 GB of traffic and 50,000 people signing in per month. Past those, votes and comments can stop.
- Send yourself a test alert (see below).
- Run `npm run check:external` and open the links it lists.

## At launch

Do these in order.

1. On GitHub, open **Settings**, then **Pages**, and set the source to **GitHub Actions**.
2. Open **Settings**, then **Secrets and variables**, then **Actions**, then **Variables**. Add `SITE_LIVE` with the value `true`. This turns on publishing and the alerts. Deleting it turns both off again.
3. Open **Actions**, then **Publish the site**, and press **Run workflow**.
4. Open **Actions**, then **Watch the site**, press **Run workflow** and tick **Send yourself a test alert**. If no email comes, open your GitHub **notification settings** and turn on email for Actions.
5. Open the [morning task](https://claude.ai/code/routines) and switch it on. Its environment needs **Full** network access, or it can't read news sites.
