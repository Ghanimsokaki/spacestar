# Cloud saves with Supabase

Spacestar always saves to **IndexedDB** in the player's browser. If you connect Supabase, players can also make a **cloud account** with an email address. Their fleet is then saved to Supabase and follows them to any device. Guests and local accounts keep working as before.

You can leave Supabase out entirely. If the two settings below are missing, the game runs local-only and never downloads the Supabase library.

## What gets stored

| Table | What's in it | Who can see it |
|---|---|---|
| `spacestar_saves` | One row per player: the whole save as JSON | Only the player who owns it (Row Level Security) |
| `spacestar_leaderboard` | Commander name, raiders destroyed, waves repelled, ships owned | Everyone can read it; players can only write their own row |

Accounts use Supabase Auth with email and password. The commander name is stored as user metadata.

## Setup

1. **Create or pick a project** at <https://supabase.com/dashboard>. The tables are prefixed with `spacestar_`, so they can share a project with another app. Note that the app's sign-ins would then be shared too.
2. **Create the tables.** Open **SQL Editor**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
3. **Set up email sign-in.** In **Authentication → Sign In / Providers**, make sure **Email** is enabled. You have two choices:
   - Leave **Confirm email** on. New players get an email, click the link, then log in.
   - Turn **Confirm email** off. Players are logged in as soon as they sign up.
4. **Set the URLs.** In **Authentication → URL Configuration**:
   - **Site URL**: your site, for example `https://your-game.vercel.app`
   - **Redirect URLs**: add `https://your-game.vercel.app/play/`, plus `http://localhost:5173/play/` if you develop locally.
5. **Copy the keys.** In **Project Settings → API Keys**, copy the **Project URL** and either the **publishable key** (`sb_publishable_…`) or the legacy **anon** key. Both keys are meant to be public. Row Level Security is what protects the data. Never put the `service_role` or secret key in the game.
6. **Add them to Vercel.** In **Project → Settings → Environment Variables**, add these for Production (and Preview if you want):
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = the publishable or anon key
7. **Redeploy.** Vite builds these values in, so a new deployment is needed before they take effect.

For local development, copy `.env.example` to `.env.local`, fill in the values, and run `npm run dev`.

## How saving works

- Every 15 seconds the game saves to IndexedDB.
- For cloud accounts it also uploads to Supabase, at most every 30 seconds, plus immediately when the tab is hidden, when the player logs out, or when they press **Sync now** in Settings.
- On login the game compares the cloud copy with the one on the device and uses the newer one. If the cloud can't be reached, the player keeps going on the device copy and it syncs later.
- Settings → Account shows whether cloud save is on and when it last synced. The Quests menu shows the leaderboard.
