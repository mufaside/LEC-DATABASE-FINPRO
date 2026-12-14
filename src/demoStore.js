import { initialRooms } from "./roomCatalog.js";
import { getDemoAttachmentUrl, removeDemoAttachment, saveDemoAttachment } from "./demoAttachments.js";

const DATABASE_KEY = "house-of-sekar-demo-database";
const SESSION_KEY = "house-of-sekar-demo-session";
const USERS_KEY = "house-of-sekar-demo-users";

export const demoAdminUser = {
  id: "demo-admin",
  name: "Admin Demo",
  email: "admin@demo.local",
  phone: "",
  role: "admin",
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readJson(key, fallback) {
  const saved = window.localStorage.getItem(key);
  if (!saved) return clone(fallback);
  try {
    return JSON.parse(saved);
  } catch (error) {
    console.error(`Data demo ${key} tidak valid.`, error);
    throw new Error("Data demo di browser rusak. Hapus data demo lalu muat ulang aplikasi.");
  }
}

function writeJson(key, value) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function slugify(value) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function createInitialState() {
  return {
    rooms: initialRooms.map((room, index) => ({
      ...clone(room),
      slug: slugify(room.name),
      room_type: room.type,
      size_label: room.size,
      size_sqm: null,
      bed_type: room.bed,
      distance_info: room.distance,
      image_url: room.image,
      capacity: index === 0 ? 1 : 2,
      is_active: true,
      status: "available",
      created_at: new Date().toISOString(),
    })),
    bookings: [],
    payments: [],
    tenants: [],
    complaints: [],
    profiles: {},
    notifications: [],
    settings: {
      property: { name: "House of Sekar", address: "", phone: "", email: "" },
      payment_methods: { enabled: ["bank_transfer", "e_wallet"] },
    },
  };
}

function readState() {
  const saved = window.localStorage.getItem(DATABASE_KEY);
  if (!saved) {
    const initial = createInitialState();
    writeJson(DATABASE_KEY, initial);
    return initial;
  }
  try {
    const state = JSON.parse(saved);
    if (!state || !Array.isArray(state.rooms) || !Array.isArray(state.bookings)) {
      throw new TypeError("Format database demo tidak valid.");
    }
    if (!state.profiles || typeof state.profiles !== "object") state.profiles = {};
    if (!Array.isArray(state.complaints)) state.complaints = [];
    if (!Array.isArray(state.notifications)) state.notifications = [];
    return state;
  } catch (error) {
    console.error("Gagal memuat database demo.", error);
    throw new Error("Data demo di browser rusak. Hapus data demo lalu muat ulang aplikasi.");
  }
}

function updateState(update) {
  const state = readState();
  const result = update(state);
  writeJson(DATABASE_KEY, state);
  return result;
}

function nextId(rows) {
  return rows.reduce((maximum, row) => Math.max(maximum, Number(row.id) || 0), 0) + 1;
}

function getRoom(state, roomId) {
  return state.rooms.find((room) => Number(room.id) === Number(roomId));
}

function getRoomName(state, roomId) {
  return getRoom(state, roomId)?.name || "Kamar tidak ditemukan";
}

function getPublicRoom(room) {
  return {
    ...room,
    type: room.room_type,
    size: room.size_label,
    bed: room.bed_type,
    distance: room.distance_info,
    image: room.image_url,
    status: room.status === "available" ? "Tersedia" : "Tidak tersedia",
  };
}

export function getDemoSession() {
  const user = readJson(SESSION_KEY, null);
  if (!user) return null;
  if (!user.id || !user.email || !["tenant", "admin"].includes(user.role)) {
    window.localStorage.removeItem(SESSION_KEY);
    throw new Error("Sesi demo tidak valid. Silakan login kembali.");
  }
  return user;
}

function passwordDigest(password, salt) {
  if (!window.crypto?.subtle) throw new Error("Browser ini tidak mendukung login demo lokal.");
  return window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${password}`))
    .then((hash) => Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join(""));
}

function getDemoProfile() {
  const user = currentUser();
  const saved = readState().profiles[user.id] || {};
  return {
    profile: {
      id: user.id,
      fullName: saved.fullName || user.name || "",
      email: user.email || "",
      whatsapp: saved.whatsapp || user.phone || "",
      gender: saved.gender || "",
      birthDate: saved.birthDate || "",
      nik: saved.nik || "",
      occupation: saved.occupation || "",
      address: saved.address || "",
      city: saved.city || "",
      emergencyName: saved.emergencyName || "",
      emergencyRelationship: saved.emergencyRelationship || "",
      emergencyPhone: saved.emergencyPhone || "",
      profilePhoto: saved.profilePhoto || "",
      role: user.role,
      isActive: true,
    },
  };
}

function updateDemoProfile(options) {
  const user = currentUser();
  const payload = JSON.parse(options.body || "{}");
  const clean = (value) => String(value || "").trim();
  const fullName = clean(payload.fullName);
  if (!fullName) throw new Error("Nama lengkap wajib diisi.");
  const profile = updateState((state) => {
    state.profiles[user.id] = {
      ...state.profiles[user.id],
      fullName,
      email: user.email,
      whatsapp: clean(payload.whatsapp),
      gender: clean(payload.gender),
      birthDate: clean(payload.birthDate),
      nik: clean(payload.nik),
      occupation: clean(payload.occupation),
      address: clean(payload.address),
      city: clean(payload.city),
      emergencyName: clean(payload.emergencyName),
      emergencyRelationship: clean(payload.emergencyRelationship),
      emergencyPhone: clean(payload.emergencyPhone),
      profilePhoto: clean(payload.profilePhoto),
      updatedAt: new Date().toISOString(),
    };
    return state.profiles[user.id];
  });
  const nextUser = { ...user, name: profile.fullName, phone: profile.whatsapp };
  writeJson(SESSION_KEY, nextUser);
  const users = readJson(USERS_KEY, []);
  const userIndex = users.findIndex((entry) => entry.id === user.id);
  if (userIndex >= 0) {
    users[userIndex] = { ...users[userIndex], name: profile.fullName, phone: profile.whatsapp };
    writeJson(USERS_KEY, users);
  }
  return { profile: { ...profile, id: user.id, role: user.role, isActive: true } };
}

async function updateDemoPassword(options) {
  const user = currentUser();
  const payload = JSON.parse(options.body || "{}");
  if (typeof payload.newPassword !== "string" || payload.newPassword.length < 8) {
    throw new Error("Password baru minimal 8 karakter.");
  }
  const users = readJson(USERS_KEY, []);
  const stored = users.find((entry) => entry.id === user.id);
  if (!stored) throw new Error("Akun demo ini tidak memiliki password yang dapat diubah.");
  if (stored.passwordHash !== await passwordDigest(String(payload.currentPassword || ""), stored.salt)) {
    throw new Error("Password lama tidak sesuai.");
  }
  const salt = window.crypto.randomUUID();
  stored.salt = salt;
  stored.passwordHash = await passwordDigest(String(payload.newPassword || ""), salt);
  writeJson(USERS_KEY, users);
  return { message: "Password berhasil diperbarui." };
}

export async function registerDemoUser(values) {
  const email = String(values.email || "").trim().toLowerCase();
  const users = readJson(USERS_KEY, []);
  if (users.some((user) => user.email === email)) throw new Error("Email ini sudah terdaftar di mode demo. Silakan login.");
  const id = window.crypto.randomUUID();
  const salt = window.crypto.randomUUID();
  const user = {
    id,
    name: String(values.fullName || "").trim(),
    email,
    phone: String(values.whatsapp || ""),
    role: "tenant",
    created_at: new Date().toISOString(),
  };
  users.push({ ...user, salt, passwordHash: await passwordDigest(values.password, salt) });
  writeJson(USERS_KEY, users);
  writeJson(SESSION_KEY, user);
  return user;
}

export async function loginDemoUser(values) {
  const email = String(values.identifier || "").trim().toLowerCase();
  const users = readJson(USERS_KEY, []);
  const stored = users.find((user) => user.email === email);
  if (!stored || stored.passwordHash !== await passwordDigest(values.password, stored.salt)) {
    throw new Error("Email atau password demo tidak sesuai.");
  }
  const { passwordHash, salt, ...user } = stored;
  writeJson(SESSION_KEY, user);
  return user;
}

export function loginDemoAdmin() {
  writeJson(SESSION_KEY, demoAdminUser);
  return demoAdminUser;
}

export function logoutDemoUser() {
  window.localStorage.removeItem(SESSION_KEY);
}

function currentUser() {
  const user = getDemoSession();
  if (!user) throw new Error("Silakan login untuk melanjutkan.");
  return user;
}

function ownedBooking(state, id) {
  const user = currentUser();
  const booking = state.bookings.find((item) => String(item.id) === String(id));
  if (!booking || (user.role !== "admin" && booking.user_id !== user.id)) {
    throw new Error("Pemesanan tidak ditemukan.");
  }
  return booking;
}

function mapBooking(state, booking) {
  const room = getRoom(state, booking.room_id);
  return {
    ...booking,
    room_name: room?.name || "Kamar tidak ditemukan",
    image_url: room?.image_url || "",
  };
}

function createBooking(options) {
  const user = currentUser();
  const payload = JSON.parse(options.body || "{}");
  return updateState((state) => {
    const room = getRoom(state, payload.roomId);
    const price = Number(room?.prices?.[payload.duration]);
    if (!room || !room.is_active || room.status !== "available") throw new Error("Kamar ini tidak tersedia.");
    if (!price) throw new Error("Harga kamar untuk durasi tersebut tidak tersedia.");
    const id = nextId(state.bookings);
    const booking = {
      id,
      user_id: user.id,
      booking_number: `HS-DEMO-${String(id).padStart(4, "0")}`,
      room_id: room.id,
      customer_name: String(payload.fullName || "").trim(),
      whatsapp: String(payload.whatsapp || ""),
      email: String(payload.email || user.email),
      gender: String(payload.gender || ""),
      birth_date: String(payload.birthDate || ""),
      nik: String(payload.nik || ""),
      origin_address: String(payload.address || ""),
      occupation_status: String(payload.occupation || ""),
      emergency_contact_name: String(payload.emergencyName || ""),
      emergency_contact_whatsapp: String(payload.emergencyPhone || ""),
      rental_period_code: payload.duration,
      price_snapshot: price,
      check_in: String(payload.checkIn || new Date().toISOString().slice(0, 10)),
      status: "data_complete",
      created_at: new Date().toISOString(),
    };
    state.bookings.unshift(booking);
    return { booking: mapBooking(state, booking) };
  });
}

function createPayment(path, options) {
  const bookingId = path.split("/")[2];
  const payload = JSON.parse(options.body || "{}");
  return updateState((state) => {
    const booking = ownedBooking(state, bookingId);
    const payment = {
      id: nextId(state.payments),
      booking_id: booking.id,
      amount: Number(booking.price_snapshot),
      method: payload.method,
      status: "awaiting_verification",
      proof_url: null,
      paid_at: null,
      created_at: new Date().toISOString(),
    };
    state.payments.unshift(payment);
    booking.status = "awaiting_payment";
    return { payment };
  });
}

function mapComplaint(complaint) {
  return {
    id: complaint.id,
    ticket_number: complaint.ticket_number,
    reporter_name: complaint.reporter_name,
    reporter_email: complaint.reporter_email || "",
    contact: complaint.contact,
    location: complaint.location,
    room_id: complaint.room_id || null,
    room_name: complaint.room_name || complaint.location,
    title: complaint.title || complaint.category,
    category: complaint.category,
    priority: complaint.priority,
    description: complaint.description,
    status: complaint.status,
    admin_note: complaint.admin_note || "",
    created_at: complaint.created_at,
    attachments: complaint.attachments.map((file) => ({ name: file.name, url: "" })),
  };
}

async function mapComplaintWithAttachments(complaint) {
  const mapped = mapComplaint(complaint);
  mapped.attachments = await Promise.all(complaint.attachments.map(async (file) => ({
    name: file.name,
    url: file.id ? await getDemoAttachmentUrl(file.id) : "",
  })));
  return mapped;
}

async function createComplaint(options) {
  const form = options.body;
  if (!(form instanceof FormData)) throw new Error("Data pengaduan tidak valid.");
  const user = getDemoSession();
  const files = form.getAll("attachments").filter((file) => file && typeof file.name === "string");
  if (files.length > 5) throw new Error("Lampiran maksimal 5 file.");
  const invalidFile = files.find((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024);
  if (invalidFile) throw new Error(`${invalidFile.name} tidak didukung atau ukurannya melebihi 5 MB.`);
  if (!user && files.length) throw new Error("Login diperlukan untuk mengunggah lampiran.");

  const attachments = files.map((file) => ({ id: window.crypto.randomUUID(), name: file.name }));
  const savedAttachmentIds = [];
  try {
    for (let index = 0; index < files.length; index += 1) {
      await saveDemoAttachment(attachments[index].id, files[index]);
      savedAttachmentIds.push(attachments[index].id);
    }

    const accessToken = window.crypto.randomUUID() + window.crypto.randomUUID();
    const complaint = updateState((state) => {
      const id = nextId(state.complaints);
      const created = {
        id,
        user_id: user?.id || null,
        access_token: accessToken,
        ticket_number: `HS-ADU-DEMO-${String(id).padStart(4, "0")}`,
        reporter_name: String(form.get("name") || ""),
        reporter_email: String(form.get("email") || ""),
        contact: String(form.get("contact") || ""),
        room_id: form.get("room_id") ? Number(form.get("room_id")) : null,
        room_name: form.get("room_id") ? getRoomName(state, form.get("room_id")) : "",
        location: String(form.get("location") || ""),
        title: String(form.get("title") || ""),
        category: String(form.get("category") || ""),
        priority: String(form.get("priority") || "Sedang"),
        description: String(form.get("description") || ""),
        status: "pending",
        admin_note: "",
        created_at: new Date().toISOString(),
        attachments,
      };
      state.complaints.unshift(created);
      addNotification(
        state,
        "complaint",
        "Pengaduan Baru",
        `${created.reporter_name} melaporkan ${created.title || created.category} di ${created.room_name || created.location}${created.priority === "Tinggi" ? " · Prioritas Tinggi" : ""}`,
        created.id,
      );
      return created;
    });

    return {
      complaint: mapComplaint(complaint),
      accessToken,
      attachments: complaint.attachments.map((file) => file.name),
    };
  } catch (error) {
    await Promise.all(savedAttachmentIds.map((id) => removeDemoAttachment(id)));
    throw error;
  }
}

async function getGuestComplaint(path, options) {
  const ticketNumber = path.split("/").at(-1);
  const token = new Headers(options.headers || {}).get("X-Complaint-Token");
  const state = readState();
  const complaint = state.complaints.find((item) => item.ticket_number === ticketNumber && item.access_token === token);
  if (!complaint) throw new Error("Pengaduan tidak ditemukan atau token tidak valid.");
  return { complaint: await mapComplaintWithAttachments(complaint) };
}

function getDemoBookingList() {
  const user = currentUser();
  const state = readState();
  return {
    bookings: state.bookings
      .filter((booking) => user.role === "admin" || booking.user_id === user.id)
      .map((booking) => ({
        id: booking.id,
        booking_number: booking.booking_number,
        rental_period_code: booking.rental_period_code,
        price_snapshot: booking.price_snapshot,
        check_in: booking.check_in,
        status: booking.status,
        created_at: booking.created_at,
        room_name: getRoomName(state, booking.room_id),
        image_url: getRoom(state, booking.room_id)?.image_url || "",
      })),
  };
}

function sixMonths() {
  const today = new Date();
  return Array.from({ length: 6 }, (_value, index) => {
    const month = new Date(today.getFullYear(), today.getMonth() - 5 + index, 1);
    return {
      date: month,
      key: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`,
      label: new Intl.DateTimeFormat("id-ID", { month: "short" }).format(month),
    };
  });
}

function getDemoDashboard() {
  const state = readState();
  const activeRooms = state.rooms.filter((room) => room.is_active);
  const activeTenants = state.tenants.filter((tenant) => tenant.status === "active");
  const occupiedRoomIds = new Set(activeTenants.map((tenant) => tenant.room_id));
  const months = sixMonths();
  const revenue = months.map((month) => ({
    label: month.label,
    total: state.payments.filter((payment) => payment.status === "paid" && payment.paid_at?.slice(0, 7) === month.key)
      .reduce((total, payment) => total + Number(payment.amount), 0),
  }));
  const occupancy = months.map((month) => {
    const nextMonth = new Date(month.date.getFullYear(), month.date.getMonth() + 1, 1);
    const count = activeTenants.filter((tenant) => new Date(`${tenant.start_date}T00:00:00`) < nextMonth
      && new Date(`${tenant.end_date}T00:00:00`) >= month.date).length;
    return { label: month.label, rate: activeRooms.length ? Math.round(count * 100 / activeRooms.length) : 0 };
  });
  return {
    dashboard: {
      stats: {
        total_rooms: activeRooms.length,
        occupied_rooms: activeRooms.filter((room) => room.status === "occupied" || occupiedRoomIds.has(room.id)).length,
        vacant_rooms: activeRooms.filter((room) => room.status === "available" && !occupiedRoomIds.has(room.id)).length,
        active_bookings: state.bookings.filter((booking) => ["data_complete", "awaiting_payment", "accepted", "active"].includes(booking.status)).length,
      },
      revenue,
      occupancy,
      recentBookings: state.bookings.slice(0, 8).map((booking) => ({
        ...booking,
        room_name: getRoomName(state, booking.room_id),
      })),
      notifications: state.notifications.slice(0, 8),
    },
  };
}

function dateOnly(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getDemoReport(search) {
  const params = new URLSearchParams(search);
  const period = params.get("period") || "month";
  if (!["day", "week", "month", "year"].includes(period)) throw new Error("Periode laporan tidak valid.");
  const today = new Date();
  const defaults = {
    day: new Date(today.getFullYear(), today.getMonth(), today.getDate()),
    week: new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7)),
    month: new Date(today.getFullYear(), today.getMonth(), 1),
    year: new Date(today.getFullYear(), 0, 1),
  };
  const from = params.get("from") || dateOnly(defaults[period]);
  const to = params.get("to") || dateOnly(today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    throw new Error("Rentang tanggal laporan tidak valid.");
  }
  const state = readState();
  const bookings = state.bookings.filter((booking) => booking.created_at.slice(0, 10) >= from && booking.created_at.slice(0, 10) <= to);
  const revenue = state.payments.reduce((total, payment) => {
    const day = payment.paid_at?.slice(0, 10);
    return payment.status === "paid" && day >= from && day <= to ? total + Number(payment.amount) : total;
  }, 0);
  const tenants = state.tenants.filter((tenant) => tenant.status === "active");
  const rooms = state.rooms.filter((room) => room.is_active);
  return { report: { revenue, bookings: bookings.length, tenants: tenants.length, occupancy: rooms.length ? tenants.length * 100 / rooms.length : 0 } };
}

function getAdminRooms() {
  const state = readState();
  return { rooms: state.rooms.filter((room) => room.is_active) };
}

function getAdminBookings() {
  const state = readState();
  return { bookings: state.bookings.map((booking) => ({
    ...booking,
    room_name: getRoomName(state, booking.room_id),
    image_url: getRoom(state, booking.room_id)?.image_url || "",
  })) };
}

function getAdminTenants() {
  const state = readState();
  return { tenants: state.tenants.map((tenant) => {
    const room = getRoom(state, tenant.room_id);
    return { ...tenant, room_name: room?.name || "Kamar tidak ditemukan", image_url: room?.image_url || "" };
  }) };
}

function getAdminUsers() {
  const actor = currentUser();
  if (actor.role !== "admin") throw new Error("Hanya admin yang dapat mengelola daftar user.");
  const state = readState();
  const storedUsers = readJson(USERS_KEY, []);
  const combined = [
    { ...demoAdminUser, created_at: "2025-01-01T00:00:00.000Z" },
    ...storedUsers.map(({ passwordHash, salt, ...entry }) => entry),
  ];
  const seen = new Set();
  const users = combined
    .filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    })
    .map((entry) => {
      const profile = state.profiles[entry.id] || {};
      return {
        id: entry.id,
        full_name: profile.fullName || entry.name || "Pengguna",
        email: entry.email || "",
        whatsapp: profile.whatsapp || entry.phone || "",
        role: entry.role || "tenant",
        is_active: true,
        profile_photo: profile.profilePhoto || "",
        created_at: entry.created_at || new Date().toISOString(),
      };
    })
    .sort((left, right) => left.role.localeCompare(right.role)
      || new Date(right.created_at) - new Date(left.created_at));
  return { users };
}

function setDemoUserRole(path, options) {
  const actor = currentUser();
  if (actor.role !== "admin") throw new Error("Hanya admin yang dapat mengubah peran user.");
  const targetId = decodeURIComponent(path.split("/")[2]);
  const payload = JSON.parse(options.body || "{}");
  if (!["admin", "tenant"].includes(payload.role)) throw new Error("Peran pengguna tidak valid.");
  if (targetId === actor.id && payload.role !== "admin") {
    throw new Error("Anda tidak dapat menurunkan peran akun admin Anda sendiri.");
  }
  if (targetId === demoAdminUser.id) {
    throw new Error("Peran akun Admin Demo bawaan tidak dapat diubah.");
  }
  const users = readJson(USERS_KEY, []);
  const index = users.findIndex((entry) => entry.id === targetId);
  if (index < 0) throw new Error("User tidak ditemukan.");
  users[index] = { ...users[index], role: payload.role };
  writeJson(USERS_KEY, users);
  const updated = users[index];
  return {
    user: {
      id: updated.id,
      full_name: updated.name,
      email: updated.email,
      whatsapp: updated.phone || "",
      role: updated.role,
      is_active: true,
      profile_photo: readState().profiles[updated.id]?.profilePhoto || "",
      created_at: updated.created_at || new Date().toISOString(),
    },
  };
}

function getAdminPayments() {
  const state = readState();
  return { payments: state.payments.map((payment) => {
    const booking = state.bookings.find((item) => item.id === payment.booking_id);
    return {
      ...payment,
      booking_number: booking?.booking_number || "",
      customer_name: booking?.customer_name || "",
      room_name: getRoomName(state, booking?.room_id),
    };
  }) };
}

function saveDemoRoom(path, options) {
  if (!(options.body instanceof FormData)) throw new Error("Data kamar tidak valid.");
  const roomId = path === "/rooms" ? null : Number(path.split("/").at(-1));
  const raw = Object.fromEntries([...options.body.entries()].filter(([key]) => key !== "images"));
  let prices;
  let amenities;
  try {
    prices = JSON.parse(raw.prices || "{}");
    amenities = JSON.parse(raw.amenities || "[]");
  } catch {
    throw new Error("Format harga atau fasilitas kamar tidak valid.");
  }
  return updateState((state) => {
    const existing = roomId ? getRoom(state, roomId) : null;
    if (roomId && !existing) throw new Error("Kamar tidak ditemukan.");
    const id = roomId || nextId(state.rooms);
    const room = {
      ...(existing || {}),
      id,
      slug: slugify(raw.name || "kamar"),
      name: String(raw.name || "").trim(),
      type: raw.roomType || "",
      room_type: raw.roomType || "",
      location: raw.location || "",
      distance: raw.distanceInfo || "",
      distance_info: raw.distanceInfo || "",
      status: raw.status || "available",
      description: raw.description || "",
      prices: Object.fromEntries(Object.entries(prices).map(([period, amount]) => [period, Number(amount) || 0])),
      annualSaving: Number(existing?.annualSaving || 0),
      rating: Number(existing?.rating || 0),
      tag: existing?.tag || "",
      size: raw.sizeLabel || "",
      size_label: raw.sizeLabel || "",
      size_sqm: raw.sizeSqm ? Number(raw.sizeSqm) : null,
      bed: raw.bedType || "",
      bed_type: raw.bedType || "",
      amenities: Array.isArray(amenities) ? amenities : [],
      image: raw.imageUrl || existing?.image_url || initialRooms[0].image,
      image_url: raw.imageUrl || existing?.image_url || initialRooms[0].image,
      capacity: Number(raw.capacity) || 1,
      is_active: true,
      created_at: existing?.created_at || new Date().toISOString(),
    };
    if (existing) Object.assign(existing, room);
    else state.rooms.push(room);
    return { id, message: "Data kamar demo berhasil disimpan." };
  });
}

function addNotification(state, kind, title, body, referenceId) {
  state.notifications.unshift({
    id: nextId(state.notifications),
    kind,
    title,
    body,
    reference_id: referenceId,
    read_at: null,
    created_at: new Date().toISOString(),
  });
}

function setBookingStatus(path, options) {
  const bookingId = path.split("/").at(-1);
  const payload = JSON.parse(options.body || "{}");
  return updateState((state) => {
    const booking = state.bookings.find((item) => String(item.id) === bookingId);
    if (!booking) throw new Error("Pemesanan tidak ditemukan.");
    booking.status = payload.status;
    addNotification(state, "booking", `Pemesanan ${payload.status}`, `${booking.booking_number} — ${booking.customer_name}`, booking.id);
    return { booking: { id: booking.id, booking_number: booking.booking_number, status: booking.status } };
  });
}

function setPaymentStatus(path, options) {
  const paymentId = path.split("/").at(-1);
  const payload = JSON.parse(options.body || "{}");
  return updateState((state) => {
    const payment = state.payments.find((item) => String(item.id) === paymentId);
    if (!payment) throw new Error("Pembayaran tidak ditemukan.");
    const booking = state.bookings.find((item) => item.id === payment.booking_id);
    payment.status = payload.status;
    payment.paid_at = payload.status === "paid" ? new Date().toISOString() : null;
    if (booking) booking.status = payload.status === "paid" ? "active" : "rejected";
    if (payload.status === "paid" && booking && !state.tenants.some((tenant) => tenant.booking_id === booking.id)) {
      const start = new Date(`${booking.check_in}T00:00:00`);
      const monthCounts = { day: 1, week: 7, month: 30, year: 365 };
      start.setDate(start.getDate() + (monthCounts[booking.rental_period_code] || 30));
      const room = getRoom(state, booking.room_id);
      if (room) room.status = "occupied";
      state.tenants.push({
        id: nextId(state.tenants),
        booking_id: booking.id,
        room_id: booking.room_id,
        full_name: booking.customer_name,
        email: booking.email,
        whatsapp: booking.whatsapp,
        status: "active",
        start_date: booking.check_in,
        end_date: dateOnly(start),
      });
    }
    addNotification(state, "payment", `Pembayaran ${payload.status}`, `${booking?.booking_number || ""} — Rp${Number(payment.amount).toLocaleString("id-ID")}`, payment.id);
    return { payment };
  });
}

function deactivateTenant(path) {
  const tenantId = path.split("/").at(-1);
  return updateState((state) => {
    const tenant = state.tenants.find((item) => String(item.id) === tenantId);
    if (!tenant) throw new Error("Penghuni tidak ditemukan.");
    tenant.status = "removed";
    const room = getRoom(state, tenant.room_id);
    if (room) room.status = "available";
    return { message: "Penghuni demo dinonaktifkan." };
  });
}

function saveDemoSettings(options) {
  const payload = JSON.parse(options.body || "{}");
  return updateState((state) => {
    state.settings = {
      property: payload.property || state.settings.property,
      payment_methods: { enabled: payload.paymentMethods || state.settings.payment_methods.enabled },
    };
    return { message: "Pengaturan demo disimpan." };
  });
}

export function demoAppRequest(path, options = {}) {
  const method = options.method || "GET";
  if (path === "/profile" && method === "GET") return getDemoProfile();
  if (path === "/profile" && method === "PATCH") return updateDemoProfile(options);
  if (path === "/profile/password" && method === "PATCH") return updateDemoPassword(options);
  if (path === "/rooms" && method === "GET") {
    return { rooms: readState().rooms.filter((room) => room.is_active).map(getPublicRoom) };
  }
  if (path === "/payment-methods" && method === "GET") {
    return { paymentMethods: readState().settings.payment_methods.enabled };
  }
  if (path === "/bookings" && method === "POST") return createBooking(options);
  if (path === "/bookings" && method === "GET") return getDemoBookingList();
  if (/^\/bookings\/[^/]+\/payments$/.test(path) && method === "POST") return createPayment(path, options);
  if (/^\/bookings\/[^/]+$/.test(path) && method === "GET") {
    const state = readState();
    return { booking: mapBooking(state, ownedBooking(state, path.split("/").at(-1))) };
  }
  if (path === "/complaints" && method === "POST") return createComplaint(options);
  if (path === "/complaints" && method === "GET") {
    const user = currentUser();
    return { complaints: readState().complaints.filter((item) => item.user_id === user.id).map(mapComplaint) };
  }
  if (/^\/complaints\/[^/]+$/.test(path) && method === "GET") return getGuestComplaint(path, options);
  throw new Error(`Operasi demo belum didukung: ${method} ${path}`);
}

export async function demoAdminRequest(path, options = {}) {
  const method = options.method || "GET";
  if (path === "/dashboard" && method === "GET") return getDemoDashboard();
  if (path === "/rooms" && method === "GET") return getAdminRooms();
  if ((path === "/rooms" && method === "POST") || (/^\/rooms\/\d+$/.test(path) && method === "PUT")) return saveDemoRoom(path, options);
  if (/^\/rooms\/\d+$/.test(path) && method === "DELETE") {
    return updateState((state) => {
      const room = getRoom(state, path.split("/").at(-1));
      if (!room) throw new Error("Kamar tidak ditemukan.");
      room.is_active = false;
      return { message: "Kamar demo diarsipkan." };
    });
  }
  if (path === "/bookings" && method === "GET") return getAdminBookings();
  if (/^\/bookings\/[^/]+$/.test(path) && method === "PATCH") return setBookingStatus(path, options);
  if (path === "/tenants" && method === "GET") return getAdminTenants();
  if (/^\/tenants\/[^/]+$/.test(path) && method === "DELETE") return deactivateTenant(path);
  if (path === "/users" && method === "GET") return getAdminUsers();
  if (/^\/users\/[^/]+\/role$/.test(path) && method === "PATCH") return setDemoUserRole(path, options);
  if (path === "/payments" && method === "GET") return getAdminPayments();
  if (/^\/payments\/[^/]+$/.test(path) && method === "PATCH") return setPaymentStatus(path, options);
  if (path === "/complaints" && method === "GET") {
    const user = currentUser();
    if (user.role !== "admin") throw new Error("Hanya admin yang dapat mengelola pengaduan.");
    const state = readState();
    return {
      complaints: state.complaints.map((complaint) => ({
        ...mapComplaint(complaint),
        room_name: getRoomName(state, complaint.room_id) || complaint.location,
      })).sort((left, right) => Number(right.priority === "Tinggi") - Number(left.priority === "Tinggi")
        || new Date(right.created_at) - new Date(left.created_at)),
    };
  }
  if (/^\/complaints\/[^/]+$/.test(path) && method === "GET") {
    const user = currentUser();
    if (user.role !== "admin") throw new Error("Hanya admin yang dapat melihat detail pengaduan.");
    const result = updateState((state) => {
      const complaint = state.complaints.find((item) => String(item.id) === path.split("/").at(-1));
      if (!complaint) throw new Error("Pengaduan tidak ditemukan.");
      state.notifications.forEach((notification) => {
        if (notification.kind === "complaint" && String(notification.reference_id) === String(complaint.id)) {
          notification.read_at ||= new Date().toISOString();
        }
      });
      return { complaint, room_name: getRoomName(state, complaint.room_id) || complaint.location };
    });
    return { complaint: { ...await mapComplaintWithAttachments(result.complaint), room_name: result.room_name } };
  }
  if (/^\/complaints\/[^/]+$/.test(path) && method === "PATCH") {
    const user = currentUser();
    if (user.role !== "admin") throw new Error("Hanya admin yang dapat memperbarui pengaduan.");
    const payload = JSON.parse(options.body || "{}");
    if (payload.status !== undefined && !["in_progress", "completed"].includes(payload.status)) {
      throw new Error("Status pengaduan tidak valid.");
    }
    return updateState((state) => {
      const complaint = state.complaints.find((item) => String(item.id) === path.split("/").at(-1));
      if (!complaint) throw new Error("Pengaduan tidak ditemukan.");
      if (payload.status !== undefined) complaint.status = payload.status;
      if (payload.admin_note !== undefined) complaint.admin_note = String(payload.admin_note).trim();
      complaint.updated_at = new Date().toISOString();
      return { complaint: mapComplaint(complaint) };
    });
  }
  if (path.startsWith("/reports") && method === "GET") return getDemoReport(path.split("?")[1] || "");
  if (path === "/settings" && method === "GET") return { settings: readState().settings };
  if (path === "/settings" && method === "PUT") return saveDemoSettings(options);
  if (path === "/notifications/unread-count" && method === "GET") {
    const user = currentUser();
    if (user.role !== "admin") throw new Error("Hanya admin yang dapat melihat notifikasi.");
    const unread = readState().notifications.filter((item) => !item.read_at);
    return { total: unread.length, complaints: unread.filter((item) => item.kind === "complaint").length };
  }
  if (path === "/notifications" && method === "GET") {
    const user = currentUser();
    if (user.role !== "admin") throw new Error("Hanya admin yang dapat melihat notifikasi.");
    const state = readState();
    return { notifications: state.notifications.slice().map((notification) => ({
      ...notification,
      priority: notification.kind === "complaint"
        ? state.complaints.find((item) => String(item.id) === String(notification.reference_id))?.priority || "Sedang"
        : null,
    })).sort((left, right) => Number(right.priority === "Tinggi") - Number(left.priority === "Tinggi")
      || new Date(right.created_at) - new Date(left.created_at)).slice(0, 50) };
  }
  if (/^\/notifications\/[^/]+\/read$/.test(path) && method === "PATCH") {
    const user = currentUser();
    if (user.role !== "admin") throw new Error("Hanya admin yang dapat mengubah notifikasi.");
    return updateState((state) => {
      const notification = state.notifications.find((item) => String(item.id) === path.split("/")[2]);
      if (notification && !notification.read_at) notification.read_at = new Date().toISOString();
      return { message: "Notifikasi demo ditandai dibaca." };
    });
  }
  throw new Error(`Operasi admin demo belum didukung: ${method} ${path}`);
}
