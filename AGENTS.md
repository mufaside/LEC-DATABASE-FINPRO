# Project Instructions

- Keep Supabase in sync with application changes. When a feature changes
  persisted data, authentication, storage, or access policies, update
  `supabase/schema.sql` and `database/README.md` in the same change.
- Treat `supabase/schema.sql` as the source of truth for the active database.
  Protect data with Supabase Row Level Security; never rely on client-side role
  checks as authorization.
- Never request, print, or commit service-role keys or database credentials.
  Only the Supabase publishable key may be exposed to the browser. If a live
  Supabase project cannot be configured or reached, report which SQL setup or
  dashboard steps remain.
