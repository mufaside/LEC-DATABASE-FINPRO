import { mapRoom } from "./supabaseData.js";
import { requireSupabase } from "./supabase.js";
import { isDemoMode } from "./demoMode.js";
import { demoAdminRequest } from "./demoStore.js";

function unwrap(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

async function currentUser(client) {
  const { data, error } = await client.auth.getUser();
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error("Silakan login kembali.");
  return data.user;
}

async function getRooms(client) {
  const data = unwrap(await client.from("rooms")
    .select("*,room_prices(rental_period_code,amount,annual_saving),room_amenities(name),room_images(image_url,is_primary,sort_order)")
    .eq("is_active", true)
    .order("created_at", { ascending: false }));
  return { rooms: data.map(mapRoom) };
}

async function getBookings(client) {
  const data = unwrap(await client.from("bookings")
    .select("*,rooms(id,name,image_url)")
    .order("created_at", { ascending: false }));
  return { bookings: data.map((booking) => ({
    ...booking,
    room_id: booking.rooms?.id,
    room_name: booking.rooms?.name,
    image_url: booking.rooms?.image_url,
  })) };
}

async function getTenants(client) {
  const data = unwrap(await client.from("tenants")
    .select("*,profiles(full_name,email,whatsapp),rooms(name,image_url)")
    .order("end_date", { ascending: true }));
  return { tenants: data.map((tenant) => ({
    ...tenant,
    full_name: tenant.profiles?.full_name,
    email: tenant.profiles?.email,
    whatsapp: tenant.profiles?.whatsapp,
    room_name: tenant.rooms?.name,
    image_url: tenant.rooms?.image_url,
  })) };
}

async function getPayments(client) {
  const data = unwrap(await client.from("payments")
    .select("*,bookings(booking_number,customer_name,rooms(name))")
    .order("created_at", { ascending: false }));
  return { payments: data.map((payment) => ({
    ...payment,
    booking_number: payment.bookings?.booking_number,
    customer_name: payment.bookings?.customer_name,
    room_name: payment.bookings?.rooms?.name,
  })) };
}

async function mapAdminComplaint(client, complaint, includeAttachmentUrls = false) {
  const attachments = await Promise.all((complaint.complaint_attachments || []).map(async (attachment) => {
    if (!includeAttachmentUrls) return { ...attachment, name: attachment.file_name, url: "" };
    const { data, error } = await client.storage.from("complaint-attachments").createSignedUrl(attachment.file_url, 3600);
    if (error) throw new Error(error.message);
    return { ...attachment, name: attachment.file_name, url: data.signedUrl };
  }));
  return {
    ...complaint,
    reporter_email: complaint.reporter_email || complaint.profiles?.email || "",
    reporter_name: complaint.reporter_name || complaint.profiles?.full_name || "",
    contact: complaint.contact || complaint.profiles?.whatsapp || "",
    room_name: complaint.rooms?.name || complaint.location || "",
    attachments,
  };
}

async function getAdminComplaints(client) {
  const rows = unwrap(await client.from("complaints")
    .select("*,profiles(full_name,email,whatsapp),rooms(name),complaint_attachments(id,file_name,file_url,mime_type)")
    .order("created_at", { ascending: false }));
  const complaints = await Promise.all(rows.map((row) => mapAdminComplaint(client, row)));
  complaints.sort((left, right) => Number(right.priority === "Tinggi") - Number(left.priority === "Tinggi")
    || new Date(right.created_at) - new Date(left.created_at));
  return { complaints };
}

async function getAdminComplaint(client, id) {
  const complaint = unwrap(await client.from("complaints")
    .select("*,profiles(full_name,email,whatsapp),rooms(name),complaint_attachments(id,file_name,file_url,mime_type)")
    .eq("id", id).single());
  unwrap(await client.from("admin_notifications").update({ read_at: new Date().toISOString() })
    .eq("kind", "complaint").eq("reference_id", id).is("read_at", null));
  return { complaint: await mapAdminComplaint(client, complaint, true) };
}

async function updateAdminComplaint(client, id, options) {
  let payload;
  try {
    payload = JSON.parse(options.body || "{}");
  } catch {
    throw new Error("Data tindak lanjut pengaduan tidak valid.");
  }
  const updates = { updated_at: new Date().toISOString() };
  if (payload.status !== undefined) {
    if (!["in_progress", "completed"].includes(payload.status)) throw new Error("Status pengaduan tidak valid.");
    updates.status = payload.status;
    if (payload.status === "completed") updates.resolved_at = new Date().toISOString();
    else updates.resolved_at = null;
  }
  if (payload.admin_note !== undefined) updates.admin_note = String(payload.admin_note).trim();
  if (Object.keys(updates).length === 1) throw new Error("Tidak ada perubahan tindak lanjut.");
  const complaint = unwrap(await client.from("complaints").update(updates).eq("id", id)
    .select("id,ticket_number,status,admin_note,updated_at").single());
  return { complaint };
}

async function getNotifications(client) {
  const rows = unwrap(await client.from("admin_notifications").select("*")
    .order("created_at", { ascending: false }).limit(50));
  const complaintIds = rows.filter((row) => row.kind === "complaint" && row.reference_id).map((row) => row.reference_id);
  const priorities = complaintIds.length
    ? unwrap(await client.from("complaints").select("id,priority").in("id", complaintIds))
    : [];
  const priorityById = new Map(priorities.map((row) => [row.id, row.priority]));
  const notifications = rows.map((row) => ({
    ...row,
    priority: row.kind === "complaint" ? priorityById.get(row.reference_id) || "Sedang" : null,
    related_id: row.reference_id,
  }));
  notifications.sort((left, right) => Number(right.priority === "Tinggi") - Number(left.priority === "Tinggi")
    || new Date(right.created_at) - new Date(left.created_at));
  return { notifications };
}

async function getUnreadNotificationCount(client) {
  const rows = unwrap(await client.from("admin_notifications").select("kind").is("read_at", null));
  return {
    total: rows.length,
    complaints: rows.filter((row) => row.kind === "complaint").length,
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

async function getDashboard(client) {
  const [rooms, tenants, bookings, payments, notifications] = await Promise.all([
    client.from("rooms").select("id,status,is_active"),
    client.from("tenants").select("room_id,status,start_date,end_date"),
    client.from("bookings").select("id,booking_number,customer_name,room_id,check_in,status,created_at,rooms(name)").order("created_at", { ascending: false }),
    client.from("payments").select("amount,status,paid_at"),
    client.from("admin_notifications").select("id,kind,title,body,reference_id,read_at,created_at").order("created_at", { ascending: false }).limit(8),
  ]);
  const roomRows = unwrap(rooms);
  const tenantRows = unwrap(tenants);
  const bookingRows = unwrap(bookings);
  const paymentRows = unwrap(payments);
  const notificationRows = unwrap(notifications);
  const activeRooms = roomRows.filter((room) => room.is_active);
  const activeTenants = tenantRows.filter((tenant) => tenant.status === "active");
  const occupiedRoomIds = new Set(activeTenants.map((tenant) => tenant.room_id));
  const months = sixMonths();
  const revenue = months.map((month) => ({
    label: month.label,
    total: paymentRows.filter((payment) => payment.status === "paid" && payment.paid_at?.slice(0, 7) === month.key)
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
        active_bookings: bookingRows.filter((booking) => ["data_complete", "awaiting_payment", "accepted", "active"].includes(booking.status)).length,
      },
      revenue,
      occupancy,
      recentBookings: bookingRows.slice(0, 8).map((booking) => ({
        ...booking,
        room_name: booking.rooms?.name,
      })),
      notifications: notificationRows,
    },
  };
}

function dateOnly(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function getReport(client, search) {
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
  const [bookings, payments, tenants, rooms] = await Promise.all([
    client.from("bookings").select("id,created_at"),
    client.from("payments").select("amount,status,bookings!inner(created_at)"),
    client.from("tenants").select("id,status").eq("status", "active"),
    client.from("rooms").select("id").eq("is_active", true),
  ]);
  const bookingRows = unwrap(bookings);
  const paymentRows = unwrap(payments);
  const tenantRows = unwrap(tenants);
  const roomRows = unwrap(rooms);
  const filteredBookings = bookingRows.filter((booking) => {
    const day = booking.created_at.slice(0, 10);
    return day >= from && day <= to;
  });
  const revenue = paymentRows.reduce((total, payment) => {
    const bookingDate = payment.bookings?.created_at?.slice(0, 10);
    return payment.status === "paid" && bookingDate >= from && bookingDate <= to
      ? total + Number(payment.amount) : total;
  }, 0);
  return { report: {
    revenue,
    bookings: filteredBookings.length,
    tenants: tenantRows.length,
    occupancy: roomRows.length ? tenantRows.length * 100 / roomRows.length : 0,
  } };
}

async function saveRoom(client, path, body) {
  if (!(body instanceof FormData)) throw new Error("Data kamar tidak valid.");
  const roomId = path === "/rooms" ? null : Number(path.split("/").at(-1));
  const raw = Object.fromEntries([...body.entries()].filter(([key]) => key !== "images"));
  let prices;
  let amenities;
  try {
    prices = JSON.parse(raw.prices || "{}");
    amenities = JSON.parse(raw.amenities || "[]");
  } catch {
    throw new Error("Format harga atau fasilitas kamar tidak valid.");
  }
  const user = await currentUser(client);
  const files = body.getAll("images").filter((file) => file instanceof File && file.size > 0);
  const uploaded = [];
  try {
    for (const file of files) {
      const filename = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100);
      const objectPath = `${user.id}/${roomId || "new"}/${crypto.randomUUID()}-${filename}`;
      unwrap(await client.storage.from("room-images").upload(objectPath, file, {
        contentType: file.type,
        upsert: false,
      }));
      uploaded.push(objectPath);
    }
    const imageUrls = uploaded.map((objectPath) => client.storage.from("room-images").getPublicUrl(objectPath).data.publicUrl);
    const payload = {
      name: raw.name,
      roomType: raw.roomType,
      description: raw.description,
      sizeLabel: raw.sizeLabel,
      sizeSqm: raw.sizeSqm,
      bedType: raw.bedType,
      location: raw.location,
      distanceInfo: raw.distanceInfo,
      capacity: raw.capacity,
      status: raw.status,
      prices,
      amenities,
      imageUrl: imageUrls[0] || raw.imageUrl,
      imageUrls,
    };
    const id = unwrap(await client.rpc("admin_save_room", {
      p_room_id: roomId,
      p_payload: payload,
    }));
    return { id: Number(id), message: "Data kamar berhasil disimpan." };
  } catch (error) {
    if (uploaded.length) await client.storage.from("room-images").remove(uploaded);
    throw error;
  }
}

async function getSettings(client) {
  const rows = unwrap(await client.from("site_settings").select("key,value"));
  return { settings: Object.fromEntries(rows.map((row) => [row.key, row.value])) };
}

async function getUsers(client) {
  const users = unwrap(await client
    .from("profiles")
    .select("id,full_name,email,whatsapp,role,is_active,profile_photo,created_at")
    .order("role", { ascending: true })
    .order("created_at", { ascending: false }));
  return { users };
}

export async function adminRequest(path, options = {}) {
  if (isDemoMode) return demoAdminRequest(path, options);
  const client = requireSupabase();
  const method = options.method || "GET";

  if (path === "/dashboard" && method === "GET") return getDashboard(client);
  if (path === "/rooms" && method === "GET") return getRooms(client);
  if (path === "/rooms" && method === "POST") return saveRoom(client, path, options.body);
  if (/^\/rooms\/\d+$/.test(path) && method === "PUT") return saveRoom(client, path, options.body);
  if (/^\/rooms\/\d+$/.test(path) && method === "DELETE") {
    unwrap(await client.from("rooms").update({ is_active: false }).eq("id", path.split("/").at(-1)));
    return { message: "Kamar diarsipkan." };
  }
  if (path === "/bookings" && method === "GET") return getBookings(client);
  if (/^\/bookings\/[^/]+$/.test(path) && method === "PATCH") {
    const user = await currentUser(client);
    const payload = JSON.parse(options.body || "{}");
    const booking = unwrap(await client.from("bookings").update({
      status: payload.status,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    }).eq("id", path.split("/").at(-1)).select("id,booking_number,status").single());
    return { booking };
  }
  if (path === "/tenants" && method === "GET") return getTenants(client);
  if (/^\/tenants\/[^/]+$/.test(path) && method === "DELETE") {
    unwrap(await client.rpc("admin_deactivate_tenant", { p_tenant_id: path.split("/").at(-1) }));
    return { message: "Penghuni telah dinonaktifkan." };
  }
  if (path === "/users" && method === "GET") return getUsers(client);
  if (/^\/users\/[^/]+\/role$/.test(path) && method === "PATCH") {
    const payload = JSON.parse(options.body || "{}");
    const user = unwrap(await client.rpc("admin_set_user_role", {
      p_user_id: decodeURIComponent(path.split("/")[2]),
      p_role: payload.role,
    }));
    return { user };
  }
  if (path === "/payments" && method === "GET") return getPayments(client);
  if (/^\/payments\/[^/]+$/.test(path) && method === "PATCH") {
    const payload = JSON.parse(options.body || "{}");
    const payment = unwrap(await client.rpc("admin_review_payment", {
      p_payment_id: path.split("/").at(-1),
      p_status: payload.status,
    }));
    return { payment };
  }
  if (path.startsWith("/reports") && method === "GET") return getReport(client, path.split("?")[1] || "");
  if (path === "/complaints" && method === "GET") return getAdminComplaints(client);
  if (/^\/complaints\/[^/]+$/.test(path) && method === "GET") return getAdminComplaint(client, path.split("/").at(-1));
  if (/^\/complaints\/[^/]+$/.test(path) && method === "PATCH") return updateAdminComplaint(client, path.split("/").at(-1), options);
  if (path === "/settings" && method === "GET") return getSettings(client);
  if (path === "/settings" && method === "PUT") {
    const user = await currentUser(client);
    const payload = JSON.parse(options.body || "{}");
    unwrap(await client.from("site_settings").upsert([
      { key: "property", value: payload.property, updated_by: user.id },
      { key: "payment_methods", value: { enabled: payload.paymentMethods }, updated_by: user.id },
    ], { onConflict: "key" }));
    return { message: "Pengaturan berhasil disimpan." };
  }
  if (path === "/notifications/unread-count" && method === "GET") return getUnreadNotificationCount(client);
  if (path === "/notifications" && method === "GET") return getNotifications(client);
  if (/^\/notifications\/[^/]+\/read$/.test(path) && method === "PATCH") {
    unwrap(await client.from("admin_notifications").update({ read_at: new Date().toISOString() })
      .eq("id", path.split("/")[2]).is("read_at", null));
    return { message: "Notifikasi ditandai telah dibaca." };
  }
  throw new Error(`Operasi admin Supabase belum didukung: ${method} ${path}`);
}
