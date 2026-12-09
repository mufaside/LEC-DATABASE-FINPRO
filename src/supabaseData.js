import { requireSupabase } from "./supabase.js";

const supabase = requireSupabase;

function unwrap(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function mapRoom(room) {
  const prices = Object.fromEntries((room.room_prices || []).map((price) => [
    price.rental_period_code,
    Number(price.amount),
  ]));
  const images = [...(room.room_images || [])].sort((a, b) => a.sort_order - b.sort_order);
  return {
    id: Number(room.id),
    slug: room.slug,
    name: room.name,
    type: room.room_type,
    location: room.location,
    distance: room.distance_info,
    status: room.status === "available" ? "Tersedia" : "Tidak tersedia",
    description: room.description,
    prices,
    annualSaving: Number(room.room_prices?.find((price) => price.rental_period_code === "year")?.annual_saving || 0),
    rating: Number(room.rating),
    tag: room.tag || "",
    size: room.size_label,
    bed: room.bed_type,
    amenities: (room.room_amenities || []).map((item) => item.name),
    image: room.image_url,
    capacity: Number(room.capacity),
    room_type: room.room_type,
    size_label: room.size_label,
    size_sqm: room.size_sqm === null ? null : Number(room.size_sqm),
    bed_type: room.bed_type,
    distance_info: room.distance_info,
    image_url: room.image_url,
    is_active: room.is_active,
    images,
  };
}

async function getRooms() {
  const client = supabase();
  const data = unwrap(await client.from("rooms")
    .select("*,room_prices(rental_period_code,amount,annual_saving),room_amenities(name),room_images(image_url,is_primary,sort_order)")
    .eq("is_active", true)
    .order("created_at", { ascending: true }));
  return data.map(mapRoom);
}

async function getBooking(id) {
  const client = supabase();
  const data = unwrap(await client.from("bookings")
    .select("*,rooms(id,name,image_url)")
    .eq("id", id)
    .single());
  return { booking: { ...data, room_name: data.rooms?.name, image_url: data.rooms?.image_url, room_id: data.rooms?.id } };
}

async function createBooking(options) {
  const client = supabase();
  const payload = JSON.parse(options.body || "{}");
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw new Error(authError.message);
  if (!authData.user) throw new Error("Silakan login untuk membuat pemesanan.");
  const result = unwrap(await client.rpc("create_booking", { p_payload: payload }));
  return { booking: result };
}

async function getMyBookings() {
  const client = supabase();
  const data = unwrap(await client.from("bookings")
    .select("id,booking_number,rental_period_code,price_snapshot,check_in,status,created_at,rooms(name,image_url)")
    .order("created_at", { ascending: false }));
  return { bookings: data.map((booking) => ({
    ...booking,
    room_name: booking.rooms?.name,
    image_url: booking.rooms?.image_url,
  })) };
}

async function getPaymentMethods() {
  const client = supabase();
  const data = unwrap(await client.from("site_settings").select("value").eq("key", "payment_methods").maybeSingle());
  return { paymentMethods: data?.value?.enabled || ["bank_transfer", "e_wallet"] };
}

async function createPayment(path, options) {
  const client = supabase();
  const bookingId = path.split("/")[2];
  const body = JSON.parse(options.body || "{}");
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw new Error(authError.message);
  if (!authData.user) throw new Error("Silakan login untuk melanjutkan pembayaran.");
  const result = unwrap(await client.rpc("submit_payment", {
    p_booking_id: bookingId,
    p_method: body.method,
  }));
  return { payment: result };
}

function makeAccessToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function createComplaint(options) {
  const client = supabase();
  const form = options.body;
  const accessToken = makeAccessToken();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw new Error(authError.message);
  const user = authData.user;
  const files = form.getAll("attachments");
  if (!user && files.length) throw new Error("Login diperlukan untuk mengunggah lampiran.");

  const uploadedPaths = [];
  try {
    const attachments = [];
    for (const file of files) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
      unwrap(await client.storage.from("complaint-attachments").upload(path, file, {
        contentType: file.type,
        upsert: false,
      }));
      uploadedPaths.push(path);
      attachments.push({
        file_name: file.name,
        file_url: path,
        mime_type: file.type,
        file_size_bytes: file.size,
      });
    }

    const payload = Object.fromEntries(form.entries());
    const complaint = unwrap(await client.rpc("create_complaint", {
      p_payload: payload,
      p_access_token: accessToken,
      p_attachments: attachments,
    }));
    return { complaint, accessToken, attachments: attachments.map((file) => file.file_name) };
  } catch (error) {
    if (uploadedPaths.length) await client.storage.from("complaint-attachments").remove(uploadedPaths);
    throw error;
  }
}

async function getMyComplaints() {
  const client = supabase();
  const data = unwrap(await client.from("complaints")
    .select("id,ticket_number,reporter_name,contact,location,category,priority,description,status,created_at,complaint_attachments(file_name,file_url)")
    .order("created_at", { ascending: false }));
  return { complaints: data.map((complaint) => ({
    ...complaint,
    attachments: (complaint.complaint_attachments || []).map((file) => ({ name: file.file_name, url: file.file_url })),
  })) };
}

function getGuestComplaint(path, options) {
  const client = supabase();
  const ticketNumber = path.split("/").at(-1);
  const token = new Headers(options.headers || {}).get("X-Complaint-Token");
  if (!token) throw new Error("Token pengaduan tidak ditemukan.");
  return client.rpc("get_guest_complaint", {
    p_ticket_number: ticketNumber,
    p_access_token: token,
  }).then((result) => ({ complaint: unwrap(result) }));
}

export async function appRequest(path, options = {}) {
  const method = options.method || "GET";
  if (path === "/rooms" && method === "GET") return getRooms();
  if (path === "/payment-methods" && method === "GET") return getPaymentMethods();
  if (path === "/bookings" && method === "POST") return createBooking(options);
  if (path === "/bookings" && method === "GET") return getMyBookings();
  if (/^\/bookings\/[^/]+\/payments$/.test(path) && method === "POST") return createPayment(path, options);
  if (/^\/bookings\/[^/]+$/.test(path) && method === "GET") return getBooking(path.split("/").at(-1));
  if (path === "/complaints" && method === "POST") return createComplaint(options);
  if (path === "/complaints" && method === "GET") return getMyComplaints();
  if (/^\/complaints\/[^/]+$/.test(path) && method === "GET") return getGuestComplaint(path, options);
  throw new Error(`Operasi Supabase belum didukung: ${method} ${path}`);
}
