# Set up votes, accounts and comments

Do this once, in order. It uses two free accounts: Supabase, which stores votes and comments, and Google Cloud, which handles sign-in. Neither needs a payment card for this.

**Keep private:** the database password, the Google client secret, and any Supabase key that starts with `sb_secret_`. Never put them in the project, on GitHub or in a chat.

## 1. Create the Supabase project

1. Sign up at [supabase.com](https://supabase.com/dashboard) and create a project named `wisdom-reprinted`, on the Free plan, in a US region.
2. Let it generate the database password, and save that in your password manager. The site never needs it.

## 2. Add the voting rules

1. In Supabase, open **SQL Editor**.
2. Copy everything in [0001_members_and_votes.sql](../supabase/migrations/0001_members_and_votes.sql), paste it in and press **Run**. It should say it succeeded, with no rows returned.
3. Run it only once. If it shows an error, stop and copy the error text.

## 3. Create the Google sign-in

1. In Supabase, open **Authentication**, then **Sign In / Providers**, then **Google**. Copy the callback address, which ends in `/auth/v1/callback`.
2. In [Google Cloud](https://console.cloud.google.com/auth/overview), create a project named `Wisdom Reprinted` and fill in the app name. Google shows readers the support email you pick here, so choose one you don't mind people seeing.
3. Under **Audience**, choose **External**, then **Publish app**. Otherwise only test users can sign in.
4. Under **Data Access**, add only `openid`, `userinfo.email` and `userinfo.profile`. These are the basic ones.
5. Under **Clients**, create a client of type **Web application**.
   - Authorized JavaScript origins: `https://idodi-dev.github.io` and `http://localhost:4400`
   - Authorized redirect URI: the callback address from step 1
6. Copy the client ID and client secret straight into the Google page in Supabase, turn Google on and save.

## 4. Make Google the only way in

In the same Supabase list, turn **Email** off, and check that **anonymous sign-ins** are off. If email stays on, one person could make many accounts and vote many times.

## 5. Allow the site's address

In Supabase, open **Authentication**, then **URL Configuration**.

- Site URL: `https://idodi-dev.github.io/wisdom-reprinted/account/`
- Redirect URLs, one at a time:
  - `https://idodi-dev.github.io/wisdom-reprinted/account/`
  - `http://localhost:4400/wisdom-reprinted/account/`

## 6. Connect the site

In Supabase, find the **Project URL** and the **publishable key**, which starts with `sb_publishable_`. Both are safe to share, because every visitor's browser uses them.

- On this computer: put them in a file named `.env`, as `PUBLIC_COMMUNITY_URL=` and `PUBLIC_COMMUNITY_KEY=`.
- For the public site: add both as GitHub repository **variables** with the same names.

## 7. Turn on the discussion

1. In Supabase, open **SQL Editor**, paste everything in [0002_comments.sql](../supabase/migrations/0002_comments.sql) and press **Run**. Do this once, after step 2.
2. Open a new query, paste everything in [0003_discussion.sql](../supabase/migrations/0003_discussion.sql) and press **Run**. This one adds taking sides, likes and replies to replies. Do it once, after 0002. Without it, stories say votes can't be shown.
3. Sign in on the site and choose your public name.
4. Make that account the reviewer. Put your own public name between the quotes and press **Run**:

   ```sql
   update private.members set can_review = true where lower(name) = lower('Your Public Name') returning name;
   ```

   It should show one row, with your name. If it shows none, check the spelling.
5. Reload the Account page. It now has a link to your **Control panel**.

## 8. Add the switches and the contact form

In **SQL Editor**, paste everything in [0004_running_the_site.sql](../supabase/migrations/0004_running_the_site.sql) and press **Run**. Do it once, after 0003. It adds the switches and messages in your control panel, the contact form, and what the alerts look at. It also keeps the site quick when it gets busy. Votes and comments that are already there stay as they are.
