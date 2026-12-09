import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import express from "express";
import helmet from "helmet";
import multer from "multer";
import pg from "pg";
import rateLimit from "express-rate-limit";

const { Pool } = pg;
const app = express();
const port = Number(process.env.API_PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const sessionCookieName = "house_of_sekar_session";
const sessionLifetimeMs = 1000 * 60 * 60 * 24 * 14;
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || "uploads");
const scrypt = promisify(crypto.scrypt);
if (!process.env.DATABASE_URL && !(process.env.PGHOST && process.env.PGDATABASE && process.env.PGUSER)) {
  throw new Error("Configure DATABASE_URL or PGHOST, PGDATABASE, and PGUSER in .env.");
}
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.PGHOST,
  port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : undefined,
});

await fs.mkdir(uploadDirectory, { recursive: true });
app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(express.json({ limit: "32kb" }));
app.use("/uploads", express.static(uploadDirectory, { dotfiles: "deny", index: false, maxAge: "1h" }));
app.use("/api", rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false }));

const sendError = (response, status, message) => response.status(status).json({ error: message });
const tokenHash = (token) => crypto.createHash("sha256").update(token).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("base64url");
const isUuid = (value) => typeof value === "string"
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const isCalendarDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const getCookie = (request, name) => {
  const cookies = request.headers.cookie || "";
  const prefix = `${name}=`;
  const cookie = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : "";
};
const setSessionCookie = (response, token) => {
  response.cookie(sessionCookieName, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: sessionLifetimeMs,
  });
};
const publicUser = (user) => ({
  id: user.id,
  fullName: user.full_name,
  email: user.email,
  whatsapp: user.whatsapp,
});

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
  const [algorithm, saltHex, keyHex] = storedHash.split("$");
  if (algorithm !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

async function issueSession(user, response) {
  const token = randomToken();
  await pool.query(
    "INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '14 days')",
    [user.id, tokenHash(token)],
  );
  setSessionCookie(response, token);
}

async function optionalUser(request) {
  const token = getCookie(request, sessionCookieName);
  if (!token) return null;
  const result = await pool.query(
    `SELECT u.id, u.full_name, u.email, u.whatsapp
     FROM auth_sessions AS s
     JOIN users AS u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND u.is_active = TRUE`,
    [tokenHash(token)],
  );
  return result.rows[0] || null;
}

const authRequired = async (request, response, next) => {
  try {
    const user = await optionalUser(request);
    if (!user) return sendError(response, 401, "Silakan masuk untuk melanjutkan.");
    request.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, callback) => callback(null, uploadDirectory),
    filename: (_request, file, callback) => {
      const extension = path.extname(path.basename(file.originalname)).toLowerCase().slice(0, 10);
      callback(null, `${crypto.randomUUID()}${extension}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_request, file, callback) => {
    const allowedImages = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
    const isAllowed = file.mimetype === "application/pdf" || allowedImages.has(file.mimetype);
    callback(isAllowed ? null : new Error("Lampiran harus berupa gambar atau PDF."));
  },
});

app.get("/api/health", async (_request, response, next) => {
  try {
    await pool.query("SELECT 1");
    response.json({ status: "ok", database: "connected" });
  } catch (error) {
    next(error);
  }
});

app.get("/api/rooms", async (_request, response, next) => {
  try {
    const result = await pool.query(`
      SELECT
        r.id, r.slug, r.name, r.room_type, r.description, r.size_label, r.size_sqm,
        r.bed_type, r.location, r.distance_info, r.status, r.rating, r.tag,
        r.image_url,
        COALESCE((
          SELECT jsonb_object_agg(rp.rental_period_code, rp.amount)
          FROM room_prices AS rp WHERE rp.room_id = r.id
        ), '{}'::jsonb) AS prices,
        COALESCE((
          SELECT rp.annual_saving
          FROM room_prices AS rp WHERE rp.room_id = r.id AND rp.rental_period_code = 'year'
        ), 0) AS annual_saving,
        COALESCE((
          SELECT jsonb_agg(ra.name ORDER BY ra.id)
          FROM room_amenities AS ra WHERE ra.room_id = r.id
        ), '[]'::jsonb) AS amenities
      FROM rooms AS r
      WHERE r.is_active = TRUE
        AND (SELECT COUNT(*) FROM room_prices AS complete_prices WHERE complete_prices.room_id = r.id) = 4
      ORDER BY CASE r.slug WHEN 'mawar' THEN 1 WHEN 'anggrek' THEN 2 WHEN 'melati' THEN 3 ELSE 4 END, r.id
    `);
    response.json(result.rows.map((room) => ({
      id: Number(room.id),
      name: room.name,
      type: room.room_type,
      description: room.description,
      location: room.location,
      distance: room.distance_info,
      status: room.status === "available" ? "Tersedia" : "Terisi",
      rating: Number(room.rating),
      tag: room.tag,
      size: room.size_label,
      bed: room.bed_type,
      amenities: room.amenities,
      prices: Object.fromEntries(Object.entries(room.prices).map(([period, amount]) => [period, Number(amount)])),
      annualSaving: Number(room.annual_saving),
      image: room.image_url,
    })));
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/register", async (request, response, next) => {
  const { fullName, email, password, whatsapp } = request.body || {};
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (typeof fullName !== "string" || !fullName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return sendError(response, 400, "Nama dan alamat email yang valid wajib diisi.");
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    return sendError(response, 400, "Kata sandi harus terdiri dari 8–128 karakter.");
  }
  if (whatsapp && !/^[0-9]{8,15}$/.test(whatsapp)) {
    return sendError(response, 400, "Nomor WhatsApp harus berisi 8–15 digit.");
  }

  try {
    const passwordHash = await hashPassword(password);
    const result = await pool.query(
      "INSERT INTO users (full_name, email, password_hash, whatsapp) VALUES ($1, $2, $3, $4) RETURNING id, full_name, email, whatsapp",
      [fullName.trim(), normalizedEmail, passwordHash, whatsapp || null],
    );
    await issueSession(result.rows[0], response);
    response.status(201).json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    if (error.code === "23505") return sendError(response, 409, "Email tersebut sudah terdaftar.");
    next(error);
  }
});

app.post("/api/auth/login", async (request, response, next) => {
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  const password = request.body?.password;
  if (!email || typeof password !== "string") return sendError(response, 400, "Email dan kata sandi wajib diisi.");
  try {
    const result = await pool.query(
      "SELECT id, full_name, email, whatsapp, password_hash FROM users WHERE LOWER(email) = $1 AND is_active = TRUE",
      [email],
    );
    const user = result.rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return sendError(response, 401, "Email atau kata sandi tidak sesuai.");
    }
    await issueSession(user, response);
    response.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/me", authRequired, (request, response) => {
  response.json({ user: publicUser(request.user) });
});

app.post("/api/auth/logout", async (request, response, next) => {
  try {
    const token = getCookie(request, sessionCookieName);
    if (token) await pool.query("DELETE FROM auth_sessions WHERE token_hash = $1", [tokenHash(token)]);
    response.clearCookie(sessionCookieName, { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/" });
    response.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post("/api/bookings", async (request, response, next) => {
  const body = request.body || {};
  const required = [
    "roomId", "duration", "checkIn", "fullName", "whatsapp", "email", "gender",
    "birthDate", "nik", "address", "occupation", "emergencyName", "emergencyPhone",
  ];
  if (required.some((field) => body[field] === undefined || body[field] === null || String(body[field]).trim() === "")) {
    return sendError(response, 400, "Lengkapi semua data pemesan.");
  }
  if (!/^[1-9][0-9]*$/.test(String(body.roomId)) || !Number.isSafeInteger(Number(body.roomId))) {
    return sendError(response, 400, "Kamar tidak valid.");
  }
  const bookingFieldLimits = {
    fullName: 150,
    whatsapp: 20,
    email: 254,
    gender: 20,
    nik: 16,
    address: 5000,
    occupation: 120,
    emergencyName: 150,
    emergencyPhone: 20,
  };
  if (Object.entries(bookingFieldLimits).some(([field, limit]) => String(body[field]).trim().length > limit)) {
    return sendError(response, 400, "Ada data pemesan yang melebihi batas panjang.");
  }
  if (!["day", "week", "month", "year"].includes(body.duration)) return sendError(response, 400, "Durasi sewa tidak valid.");
  if (!/^[0-9]{8,15}$/.test(body.whatsapp)) return sendError(response, 400, "Nomor WhatsApp harus berisi 8–15 digit.");
  if (!/^[0-9]{8,15}$/.test(body.emergencyPhone)) return sendError(response, 400, "Nomor kontak darurat harus berisi 8–15 digit.");
  if (!/^[0-9]{16}$/.test(body.nik)) return sendError(response, 400, "NIK harus terdiri dari 16 digit angka.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) return sendError(response, 400, "Alamat email tidak valid.");
  if (!["Perempuan", "Laki-laki"].includes(body.gender)) return sendError(response, 400, "Jenis kelamin tidak valid.");
  if (!isCalendarDate(body.checkIn) || body.checkIn < new Date().toISOString().slice(0, 10)) {
    return sendError(response, 400, "Tanggal check-in tidak valid atau sudah lewat.");
  }
  if (!isCalendarDate(body.birthDate) || body.birthDate >= new Date().toISOString().slice(0, 10)) {
    return sendError(response, 400, "Tanggal lahir tidak valid.");
  }

  const user = await optionalUser(request);
  const client = await pool.connect();
  const accessToken = randomToken();
  const bookingNumber = `HS-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  try {
    await client.query("BEGIN");
    const roomResult = await client.query(
      `SELECT r.id, r.name, r.image_url, rp.amount
       FROM rooms AS r
       JOIN room_prices AS rp ON rp.room_id = r.id AND rp.rental_period_code = $2
       WHERE r.id = $1 AND r.is_active = TRUE AND r.status = 'available'
       FOR UPDATE OF r`,
      [body.roomId, body.duration],
    );
    if (!roomResult.rowCount) {
      await client.query("ROLLBACK");
      return sendError(response, 409, "Kamar tidak tersedia untuk durasi tersebut.");
    }
    const room = roomResult.rows[0];
    const inserted = await client.query(
      `INSERT INTO bookings (
        booking_number, room_id, user_id, rental_period_code, price_snapshot, check_in,
        customer_name, whatsapp, email, gender, birth_date, nik, origin_address,
        occupation_status, emergency_contact_name, emergency_contact_whatsapp,
        status, access_token_hash
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'data_complete', $17
      ) RETURNING id, booking_number, room_id, rental_period_code, price_snapshot, check_in, status, created_at`,
      [
        bookingNumber, room.id, user?.id || null, body.duration, room.amount, body.checkIn,
        body.fullName.trim(), body.whatsapp, body.email.trim().toLowerCase(), body.gender,
        body.birthDate, body.nik, body.address.trim(), body.occupation.trim(),
        body.emergencyName.trim(), body.emergencyPhone, tokenHash(accessToken),
      ],
    );
    await client.query("COMMIT");
    response.status(201).json({
      booking: { ...inserted.rows[0], room_name: room.name, image_url: room.image_url },
      accessToken,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
});

app.get("/api/bookings/:id", async (request, response, next) => {
  if (!isUuid(request.params.id)) return sendError(response, 400, "ID pemesanan tidak valid.");
  const suppliedToken = request.get("X-Booking-Token") || "";
  if (!suppliedToken) return sendError(response, 401, "Token pemesanan tidak ditemukan.");
  try {
    const result = await pool.query(
      `SELECT b.id, b.booking_number, b.rental_period_code, b.price_snapshot,
              b.check_in, b.customer_name, b.whatsapp, b.email, b.gender, b.birth_date,
              b.nik, b.origin_address, b.occupation_status, b.emergency_contact_name,
              b.emergency_contact_whatsapp, b.status, b.created_at,
              r.id AS room_id, r.name AS room_name, r.image_url
       FROM bookings AS b
       JOIN rooms AS r ON r.id = b.room_id
       WHERE b.id = $1 AND b.access_token_hash = $2`,
      [request.params.id, tokenHash(suppliedToken)],
    );
    if (!result.rowCount) return sendError(response, 404, "Pemesanan tidak ditemukan.");
    response.json({ booking: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

app.post("/api/bookings/:id/payments", async (request, response, next) => {
  if (!isUuid(request.params.id)) return sendError(response, 400, "ID pemesanan tidak valid.");
  const suppliedToken = request.get("X-Booking-Token") || "";
  if (!suppliedToken) return sendError(response, 401, "Token pemesanan tidak ditemukan.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT id, booking_number, price_snapshot, status
       FROM bookings WHERE id = $1 AND access_token_hash = $2 FOR UPDATE`,
      [request.params.id, tokenHash(suppliedToken)],
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return sendError(response, 404, "Pemesanan tidak ditemukan.");
    }
    const booking = result.rows[0];
    const method = request.body?.method;
    if (!["bank_transfer", "e_wallet"].includes(method)) {
      await client.query("ROLLBACK");
      return sendError(response, 400, "Metode pembayaran tidak valid.");
    }
    if (booking.status === "confirmed") {
      const existing = await client.query("SELECT id, status, provider_reference FROM payments WHERE booking_id = $1 ORDER BY created_at DESC LIMIT 1", [booking.id]);
      await client.query("COMMIT");
      return response.json({ payment: existing.rows[0], bookingNumber: booking.booking_number });
    }
    if (booking.status !== "data_complete" && booking.status !== "awaiting_payment") {
      await client.query("ROLLBACK");
      return sendError(response, 409, "Pemesanan tidak dapat dibayar pada status saat ini.");
    }
    const providerReference = `MOCK-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    const payment = await client.query(
      `INSERT INTO payments (booking_id, method, amount, status, provider_reference, paid_at)
       VALUES ($1, $2, $3, 'paid', $4, NOW())
       RETURNING id, method, amount, status, provider_reference, paid_at`,
      [booking.id, method, booking.price_snapshot, providerReference],
    );
    await client.query("UPDATE bookings SET status = 'confirmed', updated_at = NOW() WHERE id = $1", [booking.id]);
    await client.query("COMMIT");
    response.status(201).json({ payment: payment.rows[0], bookingNumber: booking.booking_number });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
});

app.post("/api/complaints", imageUpload.array("attachments", 5), async (request, response, next) => {
  const body = request.body || {};
  const files = request.files || [];
  const categories = ["Fasilitas kamar", "Keamanan", "Listrik atau air", "Internet", "Kebersihan", "Lainnya"];
  const priorities = ["Rendah", "Sedang", "Tinggi"];
  if (![body.name, body.contact, body.location, body.category, body.description].every((value) => typeof value === "string" && value.trim())) {
    await Promise.all(files.map((file) => fs.unlink(file.path)));
    return sendError(response, 400, "Lengkapi semua data pengaduan.");
  }
  if (!categories.includes(body.category) || !priorities.includes(body.priority)) {
    await Promise.all(files.map((file) => fs.unlink(file.path)));
    return sendError(response, 400, "Kategori atau prioritas pengaduan tidak valid.");
  }
  if (body.name.trim().length > 150 || body.contact.trim().length > 254 || body.location.trim().length > 180 || body.description.trim().length > 10000) {
    await Promise.all(files.map((file) => fs.unlink(file.path)));
    return sendError(response, 400, "Ada data pengaduan yang melebihi batas panjang.");
  }

  const user = await optionalUser(request);
  const client = await pool.connect();
  const accessToken = randomToken();
  const ticketNumber = `HS-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  try {
    await client.query("BEGIN");
    const complaint = await client.query(
      `INSERT INTO complaints (
        ticket_number, user_id, reporter_name, contact, location, category, priority, description, status, access_token_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Diproses', $9)
      RETURNING id, ticket_number, reporter_name, contact, location, category, priority, description, status, created_at`,
      [ticketNumber, user?.id || null, body.name.trim(), body.contact.trim(), body.location.trim(), body.category, body.priority, body.description.trim(), tokenHash(accessToken)],
    );
    for (const file of files) {
      await client.query(
        `INSERT INTO complaint_attachments (complaint_id, file_name, file_url, mime_type, file_size_bytes)
         VALUES ($1, $2, $3, $4, $5)`,
        [complaint.rows[0].id, file.originalname, `/uploads/${path.basename(file.path)}`, file.mimetype, file.size],
      );
    }
    await client.query("COMMIT");
    response.status(201).json({ complaint: complaint.rows[0], attachments: files.map((file) => file.originalname), accessToken });
  } catch (error) {
    await client.query("ROLLBACK");
    await Promise.all(files.map((file) => fs.unlink(file.path)));
    next(error);
  } finally {
    client.release();
  }
});

app.get("/api/complaints", authRequired, async (request, response, next) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.ticket_number, c.reporter_name, c.contact, c.location, c.category, c.priority,
              c.description, c.status, c.created_at,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'name', a.file_name, 'url', a.file_url, 'type', a.mime_type
                ) ORDER BY a.created_at)
                FROM complaint_attachments AS a WHERE a.complaint_id = c.id
              ), '[]'::jsonb) AS attachments
       FROM complaints AS c
       WHERE c.user_id = $1
       ORDER BY c.created_at DESC`,
      [request.user.id],
    );
    response.json({ complaints: result.rows });
  } catch (error) {
    next(error);
  }
});

app.get("/api/complaints/:id", async (request, response, next) => {
  if (!isUuid(request.params.id)) return sendError(response, 400, "ID pengaduan tidak valid.");
  const suppliedToken = request.get("X-Complaint-Token") || "";
  if (!suppliedToken) return sendError(response, 401, "Token pengaduan tidak ditemukan.");
  try {
    const result = await pool.query(
      `SELECT c.id, c.ticket_number, c.reporter_name, c.contact, c.location, c.category, c.priority,
              c.description, c.status, c.created_at,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'name', a.file_name, 'url', a.file_url, 'type', a.mime_type
                ) ORDER BY a.created_at)
                FROM complaint_attachments AS a WHERE a.complaint_id = c.id
              ), '[]'::jsonb) AS attachments
       FROM complaints AS c
       WHERE c.id = $1 AND c.access_token_hash = $2`,
      [request.params.id, tokenHash(suppliedToken)],
    );
    if (!result.rowCount) return sendError(response, 404, "Pengaduan tidak ditemukan.");
    response.json({ complaint: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  if (error instanceof multer.MulterError) {
    const message = error.code === "LIMIT_FILE_SIZE"
      ? "Ukuran lampiran maksimal 5 MB."
      : "Jumlah lampiran maksimal 5 file.";
    return sendError(response, 400, message);
  }
  if (error.message === "Lampiran harus berupa gambar atau PDF.") {
    return sendError(response, 400, error.message);
  }
  console.error("API request failed:", error);
  return sendError(response, 500, "Terjadi kesalahan pada server. Coba lagi nanti.");
});

const server = app.listen(port, () => {
  console.log(`House of Sekar API listening on http://localhost:${port}`);
});

const shutdown = async () => {
  server.close();
  await pool.end();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
