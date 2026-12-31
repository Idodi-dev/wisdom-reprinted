# When something goes wrong

Your control panel is under Account on the site. Its switches work right away, for everyone, and nothing they do is permanent. When unsure, switch off first and think after.

## Too many comments, or bad ones

1. Turn on **Check every comment first**. Everyone can keep reading, and new comments wait for you.
2. If that isn't enough, turn **Comments** off. If fake accounts are pouring in, turn **New accounts** off.
3. For a comment people can already see, press **Report** on it. When you do it, it's hidden right away. Then remove it in the control panel.
4. Use **Remove and block** on the people behind it. To clear many at once, tick them and press **Remove selected**.
5. Turn the switches back on. You get a reminder every day until you do.

## Votes that look fake

Turn **Votes and likes** off, and **New accounts** too if they come from new members. If the people behind them also comment, **Remove and block** stops their votes from counting right away. If they only vote, delete their accounts in Supabase, under **Authentication**, then **Users**. Their votes go too, and it can't be undone.

## A story is wrong

1. On GitHub, open the story's file in `content/stories`.
2. **Small mistake:** press the pencil and fix it, everywhere it appears: the front page uses `card`, and the story uses `summary` and `background`. If the meaning changed, add a dated line under `updates:` so readers can see it.
   **Serious mistake:** delete the file. The rest of the site works without any one story. Its votes and comments are kept, and return if the story does.
3. Choose **Propose changes**, open the pull request, wait for both checks to pass, then merge. The site updates a few minutes later.

If a pull request you merged broke something, open it and press **Revert**, then merge the new one.

## The site is down

1. Look at [GitHub's status page](https://www.githubstatus.com). If they have a problem, wait.
2. If not, open **Actions**, then **Publish the site**. If the last run failed, open it, read the red line and press **Re-run jobs**.

## Votes and comments don't work

Stories can still be read, so there is time.

1. Look at [Supabase's status page](https://status.supabase.com).
2. Open the [Supabase dashboard](https://supabase.com/dashboard). Free projects pause when nobody uses them for a week. If yours is paused, restore it there.
3. If it says a free limit is used up, you can wait for the next month or pay for a plan. Nothing else brings it back sooner.

## Someone wants something removed

- **Private details or a threat:** hide it first, then work out who is right. If someone is in danger, call the police.
- **Their own account:** they can delete it on the Account page. If they can't sign in, find them in Supabase under **Authentication**, then **Users**, and delete them there. Everything they wrote goes too, and it can't be undone, so make sure they're the owner: ask them to write from that account's email address.
- **A picture or a text they say they own:** take it down while you check.
- **A letter from a lawyer:** save it, don't argue, and get advice before you answer.

## Someone got into your account

1. Change your Google and GitHub passwords, and sign out of all other devices in both.
2. In Supabase, open **SQL Editor** and take away your account's control panel until it's safe:

   ```sql
   update private.members set can_review = false where can_review returning name;
   ```

3. When it's safe again, follow step 7 of [the setup guide](community-setup.md) to get the panel back.

## Something was lost

Stories, quotes and pages are safe on GitHub, with every past version. Votes, comments and accounts are only in Supabase, and the free plan keeps no backups. If they're deleted there, they're gone.
