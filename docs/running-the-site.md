# Running the site

## Every morning, about 15 minutes

1. **Drafts.** Open the latest run of the [morning task](https://claude.ai/code/routines). For each new story, it ends with a private page that shows the story as the site would. Read it as a reader would, and open its sources. The top of the page also shows its sentence for the front page. Then use the link there to go to GitHub. Merge the pull request if you'd sign your name to the story, and close it if not. Merging publishes it. Small updates to older stories come in a second pull request.
2. **Control panel.** On the site, open Account, then Control panel. Approve or remove what is waiting, reports first. Answer messages from your own email, then delete them, because the privacy page promises that.
3. **Summary.** The same run ends with a short summary: votes, comments, quotes readers doubt, and stories to check again.

If you're away for a few days, turn on "Check every comment first" in the control panel. Nothing new appears until you're back.

If you want to see a draft page yourself, run `npm run draft -- <story id>` and open the file it names. Drafts are private pages, but the project on GitHub is public, so anyone who looks there can read a draft's text in its pull request.

## Alerts

GitHub emails you when a check fails. The name of the job that failed says what is wrong:

| Job that failed | What it means | How often it looks |
|---|---|---|
| The site is up | The site can't be opened | Several times a day |
| Votes and comments work | Supabase isn't answering. Stories can still be read | Several times a day |
| Nothing needs you | 5 or more reports, over 60 comments in an hour, or over 100 new accounts in an hour | Several times a day |
| Nothing needs you | Something has waited over a day, a switch is still off, or the free database is over 80% full | Once a day |

You get another email after each failed check until it's fixed. Open the run for the exact reason, then follow [the crisis guide](crisis-guide.md).

The project asks GitHub to look every hour, but GitHub skips many of those. In the first 19 hours it looked three times, once with a gap of seven hours. So an alert can come hours after something breaks. On a day with many visitors, look at the site yourself. GitHub also turns the checks off after 60 days without any change to the project. To turn them back on, open **Actions**, then **Watch the site**.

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
