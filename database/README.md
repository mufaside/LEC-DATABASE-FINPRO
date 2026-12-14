# House of Sekar Supabase

## Requirements

- Node.js 20+
- A Supabase project for live mode

## Local demo without a backend

The workspace is currently set to local demo mode through the ignored
`.env.local` file. It makes no API or Supabase requests; accounts, bookings,
complaints, and admin changes are stored only in this browser's local storage.
Complaint attachments are stored in IndexedDB. Use **Masuk sebagai Admin Demo**
on the login page to preview `/admin`. To reconnect this workspace to Supabase later, change
`VITE_DEMO_MODE=true` to `VITE_DEMO_MODE=false` in `.env.local` and restart Vite.

## Supabase setup

1. Copy `.env.example` to `.env` and set the project's **Project URL** and
   **publishable key** from Supabase Project Settings → API:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   VITE_DEMO_MODE=false
   ```

   `.env` is ignored by Git. Never use a service-role key in the browser.
   The local `.env.local` setting takes precedence, so set
   `VITE_DEMO_MODE=false` there too when reconnecting this workspace to Supabase.

2. In the Supabase Dashboard, open SQL Editor and run [`../supabase/schema.sql`](../supabase/schema.sql).
   It creates the tables, Row Level Security policies, auth profile trigger,
   storage buckets, RPCs, and seeded Mawar, Anggrek, and Melati rooms.

3. If users should be logged in immediately after registration, disable email
   confirmation under Authentication → Sign In / Providers → Email. Otherwise,
   users must confirm their email before signing in. For production, configure
   custom SMTP rather than relying on Supabase's limited default email sender.

   If registration reports `email rate limit exceeded`, stop retrying and wait
   for the limit to reset. Check Authentication → Users to see whether the
   account was created; if so, try logging in. Configure custom SMTP for ongoing
   use.

4. To enable **Google Sign-In**, open Supabase Dashboard → Authentication →
   Sign In / Providers → **Google**, turn it on, and paste the **Client ID**
   and **Client Secret** from a Google Cloud OAuth 2.0 Web Client whose
   Authorized redirect URI is
   `https://<your-project-ref>.supabase.co/auth/v1/callback`. Also set
   **Site URL** under Authentication → URL Configuration to
   `http://localhost:5173` (and add your production domain to Redirect URLs
   when deploying).

5. Register your first admin account in the app, then promote its profile in the
   Supabase SQL Editor:

   ```sql
   UPDATE public.profiles AS p
   SET role = 'admin'
   FROM auth.users AS u
   WHERE u.id = p.id AND lower(u.email) = lower('admin@example.com');
   ```

   Once at least one admin account exists, admins can promote or demote other
   accounts directly from the Admin Panel under `/admin/users` (backed by the
   `public.admin_set_user_role(uuid, text)` RPC, which blocks self-demotion).

6. Start the frontend:

   ```powershell
   npm.cmd run dev
   ```

## Data and access

- Supabase Auth manages registration, login, session persistence, and logout.
- The `profiles` table stores personal details, emergency contact, and avatar URL.
  Users can update only their own profile; profile photos use the owner-scoped
  `profile-photos` Storage bucket. Email remains tied to the authenticated login.
- Booking forms load the signed-in user's saved profile as editable defaults.
- Password changes re-verify the current password before updating Supabase Auth.
- The frontend accesses Supabase tables directly; RLS policies enforce public
  room browsing, owner-only bookings/complaints, and admin-only management.
- Admin actions that modify related records or privileged fields use database
  RPC functions so payment approval, room/tenant status changes, and user role
  management (`admin_set_user_role`) run safely on the server. Default
  `PUBLIC`/`anon` `EXECUTE` privileges are revoked from trigger functions and
  authenticated/admin-only RPCs.
- Room photos and authenticated complaint attachments use Supabase Storage.
- Guest complaints use a random access token; the token is hashed in the
  database and verified by a restricted RPC. Guest attachment uploads require
  login.
- NIK and booking form details are stored in Supabase, not browser storage.
- Payments remain simulated and wait for admin verification; no payment gateway
  or real money transfer is connected.

The old local PostgreSQL database is not connected or imported. The schema and
initial room data must be applied to the Supabase project before live data
features can work.

For production, configure the same two public environment variables in the
hosting provider and use Supabase Auth URL allowlists for the deployed domain.
