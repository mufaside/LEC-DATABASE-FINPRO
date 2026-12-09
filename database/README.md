# House of Sekar PostgreSQL and API

## Requirements

- Node.js 20+
- PostgreSQL 13+

## Database setup

1. Create a database named `house_of_sekar` using pgAdmin or `psql`:

   ```sql
   CREATE DATABASE house_of_sekar;
   ```

2. Run [`schema.sql`](./schema.sql) against that database:

   ```powershell
   psql -U postgres -d house_of_sekar -f database/schema.sql
   ```

   The schema creates the application tables and seeds the Mawar, Anggrek, and
   Melati rooms with their rates and amenities. It can be rerun to update seed
   data and apply the booking/complaint access-token and location columns.

## Configure and run

1. Copy `.env.example` to `.env` and set your PostgreSQL credentials. In
   PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   Keep `.env` private; it is ignored by Git.
2. In one terminal run the API:

   ```powershell
   npm.cmd run dev:api
   ```

3. In another terminal run the web app:

   ```powershell
   npm.cmd run dev
   ```

The Vite development server proxies `/api` and `/uploads` to the Express API at
`http://localhost:3000`. Check `http://localhost:3000/api/health` to verify the
API can reach PostgreSQL.

## API behavior

- Room listings and prices are read from PostgreSQL.
- Registration hashes passwords with scrypt; login sessions use HttpOnly cookies.
- Guest bookings and complaints are persisted in PostgreSQL. Their access
  tokens are kept in the user's browser to retrieve a single record; raw NIK,
  password, and booking form fields are not saved to local storage.
- Complaint attachments are limited to five image/PDF files, 5 MB each, and
  stored under `uploads/`. Back up that directory together with the database.
- Checkout records a **simulated** successful payment. No payment gateway or
  real money transfer is connected.

For production, serve the frontend and API on the same origin over HTTPS, set
`NODE_ENV=production`, configure PostgreSQL SSL as appropriate, and use durable
private storage for uploaded files.
