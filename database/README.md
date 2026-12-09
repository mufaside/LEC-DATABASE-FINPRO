# House of Sekar Supabase

## Requirements

- Node.js 20+
- A Supabase project

## Supabase setup

1. Copy `.env.example` to `.env` and set the project's **Project URL** and
   **publishable key** from Supabase Project Settings → API:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

   `.env` is ignored by Git. Never use a service-role key in the browser.

2. In the Supabase Dashboard, open SQL Editor and run [`../supabase/schema.sql`](../supabase/schema.sql).
   It creates the tables, Row Level Security policies, auth profile trigger,
   storage buckets, RPCs, and seeded Mawar, Anggrek, and Melati rooms.

3. If users should be logged in immediately after registration, disable email
   confirmation under Authentication → Sign In / Providers → Email. Otherwise,
   users must confirm their email before signing in.

4. Register your admin account in the app, then promote its profile in the
   Supabase SQL Editor:

   ```sql
   UPDATE public.profiles AS p
   SET role = 'admin'
   FROM auth.users AS u
   WHERE u.id = p.id AND lower(u.email) = lower('admin@example.com');
   ```

5. Start the frontend:

   ```powershell
   npm.cmd run dev
   ```

## Data and access

- Supabase Auth manages registration, login, session persistence, and logout.
- The frontend accesses Supabase tables directly; RLS policies enforce public
  room browsing, owner-only bookings/complaints, and admin-only management.
- Admin actions that modify related records use database RPC functions so
  payment approval and room/tenant status changes run transactionally.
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
