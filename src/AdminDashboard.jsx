import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { adminRequest } from "./supabaseAdmin.js";
import { isDemoMode } from "./demoMode.js";
import { requireSupabase } from "./supabase.js";

const navigation = [
  ["dashboard", "Ringkasan", "⌂"],
  ["rooms", "Kamar", "▦"],
  ["bookings", "Pemesanan", "▤"],
  ["tenants", "Penghuni", "♙"],
  ["users", "User", "◎"],
  ["payments", "Pembayaran", "◇"],
  ["pengaduan", "Pengaduan", "☷"],
  ["reports", "Laporan", "▥"],
  ["settings", "Pengaturan", "⚙"],
  ["notifications", "Notifikasi", "♧"],
];

const money = (value) => `Rp${Number(value || 0).toLocaleString("id-ID")}`;
const date = (value) => value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "—";
const statusNames = {
  available: "Tersedia", occupied: "Terisi", maintenance: "Perbaikan",
  pending: "Menunggu", data_complete: "Data lengkap", awaiting_payment: "Menunggu pembayaran",
  accepted: "Disetujui", rejected: "Ditolak", active: "Aktif", removed: "Nonaktif", completed: "Selesai",
  paid: "Dibayar", awaiting_verification: "Perlu verifikasi", processing: "Diproses", failed: "Gagal",
};
const complaintStatuses = [
  ["pending", "Menunggu"],
  ["in_progress", "Diproses"],
  ["completed", "Selesai"],
];

function ComplaintStatus({ value }) {
  const [label, className] = {
    pending: ["Menunggu", "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"],
    in_progress: ["Diproses", "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"],
    completed: ["Selesai", "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"],
  }[value] || ["—", "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"];
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>{label}</span>;
}

function Metric({ label, value, note, icon }) {
  return <article className="admin-metric-card rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <div className="flex items-start justify-between gap-2"><p className="text-sm text-slate-500 dark:text-slate-400">{label}</p><span className="metric-icon grid shrink-0 place-items-center rounded-xl bg-emerald-50 text-lg text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{icon}</span></div>
    <p className="metric-value font-semibold tracking-tight text-slate-900 dark:text-white">{value}</p>
    <p className="metric-note mt-1 text-xs text-slate-500 dark:text-slate-400">{note}</p>
  </article>;
}

function DataTable({ columns, rows, empty = "Belum ada data." }) {
  if (!rows.length) return <div className="p-10 text-center text-sm text-slate-500">{empty}</div>;
  return <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm">
    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/70 dark:text-slate-400"><tr>{columns.map((column) => <th className="px-5 py-3 font-medium" key={column.label}>{column.label}</th>)}</tr></thead>
    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{rows.map((row, index) => <tr className="text-slate-700 dark:text-slate-200" key={row.id || index}>{columns.map((column) => <td className="px-5 py-4 align-middle" key={column.label}>{column.render ? column.render(row) : row[column.key] ?? "—"}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Status({ value }) {
  const positive = ["available", "accepted", "active", "paid", "completed"].includes(value);
  const negative = ["rejected", "failed", "maintenance"].includes(value);
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${positive ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : negative ? "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"}`}>{statusNames[value] || value || "—"}</span>;
}

function RoomEditor({ room, onClose, onSaved }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(() => ({
    name: room?.name || "", roomType: room?.room_type || "", description: room?.description || "",
    sizeLabel: room?.size_label || "", sizeSqm: room?.size_sqm || "", bedType: room?.bed_type || "",
    location: room?.location || "", distanceInfo: room?.distance_info || "", capacity: room?.capacity || 1,
    status: room?.status || "available", prices: room?.prices || { day: "", week: "", month: "", year: "" },
    amenities: (room?.amenities || []).join(", "), imageUrl: room?.image_url || "",
  }));
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setPrice = (key, value) => setForm((current) => ({ ...current, prices: { ...current.prices, [key]: value } }));

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => body.append(key, typeof value === "object" ? JSON.stringify(value) : String(value)));
    body.set("amenities", JSON.stringify(form.amenities.split(",").map((item) => item.trim()).filter(Boolean)));
    Array.from(event.currentTarget.elements.images.files || []).forEach((file) => body.append("images", file));
    try {
      await adminRequest(room ? `/rooms/${room.id}` : "/rooms", { method: room ? "PUT" : "POST", body });
      onSaved();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setSaving(false);
    }
  };

  const field = (label, key, props = {}) => <label className="grid gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300" key={key}>{label}<input required={props.required} type={props.type || "text"} min={props.min} value={form[key]} onChange={(event) => set(key, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-white" /></label>;
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/60 p-4">
    <form onSubmit={submit} className="my-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900">
      <div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">Inventaris</p><h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">{room ? "Edit kamar" : "Tambah kamar"}</h2></div><button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Tutup">✕</button></div>
      {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("Nama kamar *", "name", { required: true })}{field("Tipe kamar", "roomType")}
        {field("Lokasi", "location")}{field("Info jarak", "distanceInfo")}
        {field("Ukuran", "sizeLabel")}{field("Ukuran m²", "sizeSqm", { type: "number", min: "0.1" })}
        {field("Tipe kasur", "bedType")}{field("Kapasitas", "capacity", { type: "number", min: "1", required: true })}
        <label className="grid gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">Status<select value={form.status} onChange={(event) => set("status", event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"><option value="available">Tersedia</option><option value="occupied">Terisi</option><option value="maintenance">Perbaikan</option></select></label>
        <label className="grid gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-2">Deskripsi<textarea rows="2" value={form.description} onChange={(event) => set("description", event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" /></label>
        <label className="grid gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-2">Fasilitas (pisahkan dengan koma)<input value={form.amenities} onChange={(event) => set("amenities", event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" /></label>
        {["day", "week", "month", "year"].map((period) => <label key={period} className="grid gap-1.5 text-xs font-medium capitalize text-slate-600 dark:text-slate-300">Harga {period === "day" ? "harian" : period === "week" ? "mingguan" : period === "month" ? "bulanan" : "tahunan"} *<input required type="number" min="0" value={form.prices[period]} onChange={(event) => setPrice(period, event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" /></label>)}
        <label className="grid gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-2">Foto kamar (maks. 6 JPG/PNG/WebP, 5 MB per file)<input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={isDemoMode} className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700" />{isDemoMode && <span className="font-normal">Unggah foto nonaktif di mode demo. Gunakan URL foto di bawah.</span>}</label>
        <label className="grid gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-2">URL foto utama (opsional)<input value={form.imageUrl} onChange={(event) => set("imageUrl", event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" /></label>
      </div>
      <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">Batal</button><button disabled={saving} className="rounded-lg bg-emerald-800 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60">{saving ? "Menyimpan..." : "Simpan kamar"}</button></div>
    </form>
  </div>;
}

function ComplaintDetail({ complaint, onClose, onUpdate }) {
  const [adminNote, setAdminNote] = useState(complaint?.admin_note || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setAdminNote(complaint?.admin_note || "");
  }, [complaint?.id, complaint?.admin_note]);

  const update = async (changes, successText) => {
    setSaving(true);
    try {
      await onUpdate({ ...changes, admin_note: adminNote }, successText);
    } finally {
      setSaving(false);
    }
  };

  const priorityClass = complaint.priority === "Tinggi" ? "complaint-priority-high" : "complaint-priority-normal";
  const reportedAt = new Date(complaint.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

  return <div className="admin-complaint-overlay fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="complaint-detail-title" className="admin-complaint-dialog my-auto max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-5 shadow-2xl sm:p-7">
      <header className="admin-complaint-header mb-6 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="admin-complaint-eyebrow">Kelola Pengaduan <span>·</span> {complaint.ticket_number}</p>
          <h2 id="complaint-detail-title" className="mt-1 truncate text-xl font-semibold sm:text-2xl">{complaint.title || complaint.category}</h2>
          <p className="admin-complaint-subtitle mt-1 text-sm">{complaint.category} <span>·</span> Dilaporkan {reportedAt}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Tutup detail pengaduan" className="admin-complaint-close shrink-0 rounded-xl p-2.5 transition">✕</button>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="admin-complaint-card rounded-xl border p-4 sm:p-5">
          <div className="admin-complaint-card-heading mb-4"><span className="admin-complaint-card-icon">01</span><h3>Data pelapor</h3></div>
          <dl className="admin-complaint-dl grid gap-3">
            {[["Nama lengkap", complaint.reporter_name], ["Email", complaint.reporter_email], ["WhatsApp", complaint.contact], ["Kamar", complaint.room_name || complaint.location]].map(([label, value]) => <div key={label} className="grid grid-cols-[104px_minmax(0,1fr)] gap-3"><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
          </dl>
        </section>
        <section className="admin-complaint-card rounded-xl border p-4 sm:p-5">
          <div className="admin-complaint-card-heading mb-4"><span className="admin-complaint-card-icon">02</span><h3>Data pengaduan</h3></div>
          <dl className="admin-complaint-dl grid gap-3">
            <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-3"><dt>Prioritas</dt><dd><span className={`admin-complaint-priority ${priorityClass}`}>{complaint.priority || "Sedang"}</span></dd></div>
            <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-3"><dt>Status</dt><dd><ComplaintStatus value={complaint.status} /></dd></div>
            <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-3"><dt>Tanggal</dt><dd>{reportedAt}</dd></div>
            <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-3"><dt>Kategori</dt><dd>{complaint.category || "—"}</dd></div>
          </dl>
        </section>
      </div>

      <section className="admin-complaint-card mt-4 rounded-xl border p-4 sm:p-5">
        <div className="admin-complaint-card-heading mb-3"><span className="admin-complaint-card-icon">03</span><h3>Ringkasan laporan</h3></div>
        <p className="admin-complaint-description whitespace-pre-wrap text-sm leading-6">{complaint.description || "Tidak ada deskripsi."}</p>
        <div className="admin-complaint-attachments mt-5 border-t pt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide">Lampiran foto</h4>
          {complaint.attachments?.length ? <div className="mt-3 flex flex-wrap gap-3">{complaint.attachments.map((file) => <a key={file.id || file.name} href={file.url || undefined} target="_blank" rel="noreferrer" className="admin-complaint-attachment group grid gap-2" aria-label={`Buka lampiran ${file.name}`}><span className="grid h-24 w-32 place-items-center overflow-hidden rounded-lg border">{file.url ? <img src={file.url} alt={file.name} className="h-full w-full object-cover transition group-hover:scale-105" /> : <span aria-hidden="true">▧</span>}</span><span className="max-w-32 truncate text-xs font-medium" title={file.name}>{file.name}</span></a>)}</div> : <p className="admin-complaint-muted mt-2 text-sm">Tidak ada lampiran.</p>}
        </div>
      </section>

      <form className="admin-complaint-response mt-4 rounded-xl border p-4 sm:p-5" onSubmit={(event) => { event.preventDefault(); update({}, "Tanggapan admin berhasil dikirim."); }}>
        <div className="admin-complaint-card-heading mb-3"><span className="admin-complaint-card-icon">04</span><h3>Tindak lanjut admin</h3></div>
        <label className="grid gap-2 text-sm font-semibold" htmlFor="complaint-admin-note">Catatan admin / tanggapan
          <textarea id="complaint-admin-note" rows="4" value={adminNote} onChange={(event) => setAdminNote(event.target.value)} placeholder="Jelaskan tindakan yang sudah atau akan dilakukan..." className="admin-complaint-note w-full resize-y rounded-xl border px-3.5 py-3 text-sm font-normal transition focus:outline-none focus:ring-2" />
        </label>
        <div className="admin-complaint-actions mt-4 flex flex-wrap justify-end gap-2.5 border-t pt-4">
          <button type="button" disabled={saving} onClick={() => update({ status: "in_progress" }, "Status pengaduan diubah menjadi Diproses.")} className="admin-complaint-button admin-complaint-button-process rounded-lg px-4 py-2.5 text-xs font-semibold transition disabled:opacity-50">Ubah ke Diproses</button>
          <button type="button" disabled={saving} onClick={() => update({ status: "completed" }, "Pengaduan ditandai selesai.")} className="admin-complaint-button admin-complaint-button-complete rounded-lg px-4 py-2.5 text-xs font-semibold transition disabled:opacity-50">Tandai Selesai</button>
          <button type="submit" disabled={saving} className="admin-complaint-button admin-complaint-button-reply rounded-lg px-4 py-2.5 text-xs font-semibold transition disabled:opacity-50">{saving ? "Mengirim..." : "Kirim Tanggapan"}</button>
        </div>
      </form>
    </section>
  </div>;
}

function DashboardHome({ data, onNavigate }) {
  const maxRevenue = Math.max(1, ...(data?.revenue || []).map((item) => item.total));
  return <>
    <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
      <Metric label="Total kamar" value={data?.stats?.total_rooms ?? "—"} note="Kamar aktif di properti" icon="▦" />
      <Metric label="Kamar terisi" value={data?.stats?.occupied_rooms ?? "—"} note={`${data?.stats?.vacant_rooms ?? 0} kamar masih tersedia`} icon="⌂" />
      <Metric label="Pemesanan aktif" value={data?.stats?.active_bookings ?? "—"} note="Perlu ditindaklanjuti" icon="▤" />
      <Metric label="Tingkat hunian" value={`${data?.occupancy?.at(-1)?.rate ?? 0}%`} note="Berdasarkan data penghuni" icon="◔" />
    </div>
    <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 flex items-start justify-between"><div><h2 className="font-semibold text-slate-900 dark:text-white">Pendapatan</h2><p className="mt-1 text-xs text-slate-500">Enam bulan terakhir</p></div><span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Lunas</span></div>
        <div className="flex h-48 items-end gap-3 border-b border-slate-100 pb-2 dark:border-slate-800">{(data?.revenue || []).map((item) => <div key={item.label} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><div title={money(item.total)} className="w-full max-w-12 rounded-t-md bg-emerald-700/80 transition hover:bg-emerald-600" style={{ height: `${Math.max(4, item.total / maxRevenue * 85)}%` }} /><span className="text-[10px] text-slate-500">{item.label}</span></div>)}</div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-5"><h2 className="font-semibold text-slate-900 dark:text-white">Tingkat hunian</h2><p className="mt-1 text-xs text-slate-500">Persentase kamar terisi per bulan</p></div>
        <div className="grid gap-3">{(data?.occupancy || []).map((item) => <div key={item.label}><div className="mb-1.5 flex justify-between text-xs"><span className="text-slate-500">{item.label}</span><strong className="text-slate-700 dark:text-slate-200">{item.rate}%</strong></div><div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-emerald-700" style={{ width: `${Math.min(100, item.rate)}%` }} /></div></div>)}</div>
      </section>
    </div>
    <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between px-5 py-4"><div><h2 className="font-semibold text-slate-900 dark:text-white">Pemesanan terbaru</h2><p className="mt-1 text-xs text-slate-500">Aktivitas masuk terbaru</p></div><button onClick={() => onNavigate("bookings")} className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Lihat semua →</button></div>
      <DataTable columns={[
        { label: "No. pemesanan", key: "booking_number" }, { label: "Pemesan", key: "customer_name" },
        { label: "Kamar", key: "room_name" }, { label: "Check-in", render: (row) => date(row.check_in) },
        { label: "Status", render: (row) => <Status value={row.status} /> },
      ]} rows={data?.recentBookings || []} />
    </section>
  </>;
}

export default function AdminDashboard({ user, onLogout }) {
  const location = useLocation();
  const navigate = useNavigate();
  const requestedPage = location.pathname.split("/")[2] || "dashboard";
  const activePage = navigation.some(([id]) => id === requestedPage) ? requestedPage : "dashboard";
  const selectedComplaintId = activePage === "pengaduan" ? location.pathname.split("/")[3] : null;
  const [dark, setDark] = useState(() => window.localStorage.getItem("admin-dark-mode") === "true");
  const [payload, setPayload] = useState({});
  const [unreadCounts, setUnreadCounts] = useState({ total: 0, complaints: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [complaintStatusFilter, setComplaintStatusFilter] = useState("all");
  const [complaintCategoryFilter, setComplaintCategoryFilter] = useState("all");
  const [userRoleFilter, setUserRoleFilter] = useState("all");
  const [updatingUserId, setUpdatingUserId] = useState(null);
  const [roomEditor, setRoomEditor] = useState(null);
  const [reportPeriod, setReportPeriod] = useState("month");
  const [reportDates, setReportDates] = useState({ from: "", to: "" });
  const [report, setReport] = useState(null);
  const [settings, setSettings] = useState({ property: { name: "House of Sekar", address: "", phone: "", email: "" }, paymentMethods: ["bank_transfer", "e_wallet"] });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      let result;
      if (activePage === "dashboard") result = await adminRequest("/dashboard");
      else if (activePage === "rooms") result = await adminRequest("/rooms");
      else if (activePage === "bookings") result = await adminRequest("/bookings");
      else if (activePage === "tenants") result = await adminRequest("/tenants");
      else if (activePage === "users") result = await adminRequest("/users");
      else if (activePage === "payments") result = await adminRequest("/payments");
      else if (activePage === "pengaduan") {
        result = await adminRequest("/complaints");
        if (selectedComplaintId) {
          const { complaint } = await adminRequest(`/complaints/${encodeURIComponent(selectedComplaintId)}`);
          result = { ...result, selectedComplaint: complaint };
        }
      }
      else if (activePage === "notifications") result = await adminRequest("/notifications");
      else if (activePage === "settings") {
        const { settings: saved } = await adminRequest("/settings");
        result = { settings: saved };
        if (saved.property || saved.payment_methods) setSettings((current) => ({
          property: saved.property || current.property,
          paymentMethods: saved.payment_methods?.enabled || current.paymentMethods,
        }));
      }
      if (activePage === "reports") result = {};
      const { total, complaints } = await adminRequest("/notifications/unread-count");
      setUnreadCounts({ total, complaints });
      setPayload(result || {});
    } catch (loadError) {
      setError(loadError.message);
      setPayload({});
    } finally {
      setLoading(false);
    }
  }, [activePage, selectedComplaintId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const { total, complaints } = await adminRequest("/notifications/unread-count");
        if (active) setUnreadCounts({ total, complaints });
        if (active && ["notifications", "pengaduan"].includes(activePage)) await load();
      } catch (refreshError) {
        if (active) setError(refreshError.message);
      }
    };
    const timer = window.setInterval(refresh, 15000);
    let channel;
    if (!isDemoMode) {
      try {
        channel = requireSupabase().channel(`admin-notifications-${user.id}`)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "admin_notifications" }, refresh)
          .subscribe((status) => {
            if (active && ["CHANNEL_ERROR", "TIMED_OUT"].includes(status)) {
              setError("Sambungan notifikasi realtime terputus; daftar akan disegarkan berkala.");
            }
          });
      } catch (subscriptionError) {
        setError(subscriptionError.message);
      }
    }
    return () => {
      active = false;
      window.clearInterval(timer);
      if (channel) requireSupabase().removeChannel(channel);
    };
  }, [activePage, load, user.id]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    window.localStorage.setItem("admin-dark-mode", String(dark));
  }, [dark]);

  const feedback = async (operation, successText) => {
    setError("");
    setNotice("");
    try {
      await operation();
      setNotice(successText);
      await load();
    } catch (actionError) {
      setError(actionError.message);
    }
  };

  const openNotification = async (notification) => {
    setError("");
    try {
      if (!notification.read_at) await adminRequest(`/notifications/${notification.id}/read`, { method: "PATCH" });
      if (notification.kind === "complaint" && notification.reference_id) {
        navigate(`/admin/pengaduan/${encodeURIComponent(notification.reference_id)}`);
      } else {
        setNotice("Notifikasi ditandai telah dibaca.");
        await load();
      }
    } catch (actionError) {
      setError(actionError.message);
    }
  };

  const filtered = (rows) => (rows || []).filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  const title = activePage === "pengaduan"
    ? "Kelola Pengaduan"
    : activePage === "users"
      ? "Kelola User"
      : navigation.find(([id]) => id === activePage)?.[1] || "Ringkasan";
  const reportQuery = useMemo(() => {
    const params = new URLSearchParams({ period: reportPeriod });
    if (reportDates.from) params.set("from", reportDates.from);
    if (reportDates.to) params.set("to", reportDates.to);
    return params.toString();
  }, [reportDates, reportPeriod]);

  const exportReport = () => {
    if (!report) return;
    const content = [["Metrik", "Nilai"], ["Pendapatan", report.revenue], ["Pemesanan", report.bookings], ["Penghuni aktif", report.tenants], ["Okupansi (%)", report.occupancy]]
      .map((row) => row.join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `laporan-house-of-sekar-${reportPeriod}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderPage = () => {
    if (activePage === "dashboard") return <DashboardHome data={payload.dashboard} onNavigate={(page) => navigate(`/admin/${page}`)} />;
    if (activePage === "rooms") return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5"><div><h2 className="font-semibold">Inventaris kamar</h2><p className="mt-1 text-xs text-slate-500">Tambah, perbarui, atau arsipkan kamar dan tarifnya.</p></div><button onClick={() => setRoomEditor({})} className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-medium text-white">＋ Tambah kamar</button></div>
      <DataTable columns={[
        { label: "Kamar", render: (room) => <div className="flex items-center gap-3"><img src={room.image_url} alt="" className="h-11 w-14 rounded-lg object-cover" /><div><strong>{room.name}</strong><p className="text-xs text-slate-500">{room.location}</p></div></div> },
        { label: "Harga bulanan", render: (room) => money(room.prices?.month) },
        { label: "Kapasitas", render: (room) => `${room.capacity} orang` }, { label: "Status", render: (room) => <Status value={room.status} /> },
        { label: "Aksi", render: (room) => <div className="flex gap-2"><button onClick={() => setRoomEditor(room)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700">Edit</button><button onClick={() => window.confirm(`Arsipkan ${room.name}?`) && feedback(() => adminRequest(`/rooms/${room.id}`, { method: "DELETE" }), "Kamar berhasil diarsipkan.")} className="rounded-md border border-rose-200 px-2.5 py-1.5 text-xs text-rose-700 dark:border-rose-900">Arsipkan</button></div> },
      ]} rows={filtered(payload.rooms)} empty="Belum ada kamar." />
    </section>;
    if (activePage === "bookings") return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><DataTable columns={[
      { label: "Pemesanan", render: (row) => <><strong>{row.booking_number}</strong><p className="text-xs text-slate-500">{date(row.created_at)}</p></> },
      { label: "Pemesan", render: (row) => <><span>{row.customer_name}</span><p className="text-xs text-slate-500">{row.whatsapp}</p></> },
      { label: "Kamar / durasi", render: (row) => <>{row.room_name}<p className="text-xs text-slate-500">{row.rental_period_code}</p></> },
      { label: "Harga", render: (row) => money(row.price_snapshot) }, { label: "Status", render: (row) => <Status value={row.status} /> },
      { label: "Tindakan", render: (row) => <div className="flex gap-2">{["pending", "data_complete"].includes(row.status) && <><button onClick={() => feedback(() => adminRequest(`/bookings/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "accepted" }) }), "Pemesanan disetujui.")} className="text-xs font-semibold text-emerald-700">Setujui</button><button onClick={() => feedback(() => adminRequest(`/bookings/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "rejected" }) }), "Pemesanan ditolak.")} className="text-xs text-rose-700">Tolak</button></>}</div> },
    ]} rows={filtered(payload.bookings)} empty="Belum ada pemesanan." /></section>;
    if (activePage === "tenants") return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><DataTable columns={[
      { label: "Penghuni", render: (row) => <div className="flex items-center gap-3"><img src={row.image_url} alt="" className="h-10 w-10 rounded-full object-cover" /><div><strong>{row.full_name}</strong><p className="text-xs text-slate-500">{row.email}</p></div></div> },
      { label: "Kamar", key: "room_name" }, { label: "WhatsApp", key: "whatsapp" }, { label: "Masa tinggal", render: (row) => `${date(row.start_date)} – ${date(row.end_date)}` },
      { label: "Status", render: (row) => <Status value={row.status} /> },
      { label: "Aksi", render: (row) => row.status === "active" ? <button onClick={() => window.confirm(`Nonaktifkan penghuni ${row.full_name}?`) && feedback(() => adminRequest(`/tenants/${row.id}`, { method: "DELETE" }), "Penghuni berhasil dinonaktifkan.")} className="text-xs font-semibold text-rose-700">Akhiri masa tinggal</button> : "—" },
    ]} rows={filtered(payload.tenants)} empty="Belum ada penghuni aktif." /></section>;
    if (activePage === "users") {
      const allUsers = payload.users || [];
      const adminCount = allUsers.filter((row) => row.role === "admin").length;
      const regularCount = allUsers.filter((row) => row.role !== "admin").length;
      const visibleUsers = allUsers
        .filter((row) => userRoleFilter === "all" || row.role === userRoleFilter)
        .filter((row) => !search.trim() || `${row.full_name} ${row.email} ${row.whatsapp || ""} ${row.role}`.toLowerCase().includes(search.trim().toLowerCase()));
      const changeUserRole = async (targetUser, nextRole) => {
        const roleLabel = nextRole === "admin" ? "Admin" : "User Biasa";
        const displayName = targetUser.full_name || targetUser.email;
        if (!window.confirm(`Ubah peran ${displayName} menjadi ${roleLabel}?`)) return;
        setUpdatingUserId(targetUser.id);
        try {
          await feedback(
            () => adminRequest(`/users/${encodeURIComponent(targetUser.id)}/role`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ role: nextRole }),
            }),
            `Peran ${displayName} berhasil diubah menjadi ${roleLabel}.`,
          );
        } finally {
          setUpdatingUserId(null);
        }
      };
      return <>
        <p className="mb-5 text-sm text-slate-500">Atur hak akses akun terdaftar untuk menentukan siapa yang menjadi Admin dan siapa yang menjadi User biasa.</p>
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Metric label="Total User" value={allUsers.length} note="Seluruh akun terdaftar" icon="◎" />
          <Metric label="Admin" value={adminCount} note="Memiliki akses panel admin" icon="★" />
          <Metric label="User Biasa" value={regularCount} note="Akun penyewa / penghuni" icon="♙" />
        </div>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-end justify-between gap-3 p-5">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Daftar user</h2>
              <p className="mt-1 text-xs text-slate-500">Perubahan peran akan aktif saat user memuat ulang halaman atau masuk kembali.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input aria-label="Cari user" placeholder="Cari nama atau email..." value={search} onChange={(event) => setSearch(event.target.value)} className="min-w-48 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <select aria-label="Filter peran user" value={userRoleFilter} onChange={(event) => setUserRoleFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
                <option value="all">Semua Peran</option>
                <option value="admin">Admin</option>
                <option value="tenant">User Biasa</option>
              </select>
            </div>
          </div>
          <DataTable columns={[
            {
              label: "Pengguna",
              render: (row) => <div className="flex items-center gap-3">
                {row.profile_photo
                  ? <img src={row.profile_photo} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded-full object-cover" />
                  : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{(row.full_name || row.email || "?").slice(0, 1).toUpperCase()}</span>}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="truncate">{row.full_name || "Pengguna"}</strong>
                    {row.id === user.id && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">Akun Anda</span>}
                  </div>
                  <p className="truncate text-xs text-slate-500">{row.email}</p>
                </div>
              </div>,
            },
            { label: "WhatsApp", render: (row) => row.whatsapp || "—" },
            { label: "Terdaftar", render: (row) => date(row.created_at) },
            {
              label: "Peran",
              render: (row) => row.role === "admin"
                ? <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">Admin</span>
                : <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">User Biasa</span>,
            },
            {
              label: "Aksi",
              render: (row) => {
                if (row.id === user.id) return <span className="text-xs text-slate-400">Akun sendiri</span>;
                const busy = updatingUserId === row.id;
                return row.role === "admin"
                  ? <button disabled={busy} onClick={() => changeUserRole(row, "tenant")} className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950">{busy ? "Menyimpan..." : "Jadikan User Biasa"}</button>
                  : <button disabled={busy} onClick={() => changeUserRole(row, "admin")} className="rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:opacity-50">{busy ? "Menyimpan..." : "Jadikan Admin"}</button>;
              },
            },
          ]} rows={visibleUsers} empty="Belum ada user yang sesuai filter." />
        </section>
      </>;
    }
    if (activePage === "payments") return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><DataTable columns={[
      { label: "Pemesanan", render: (row) => <><strong>{row.booking_number}</strong><p className="text-xs text-slate-500">{row.customer_name}</p></> },
      { label: "Kamar", key: "room_name" }, { label: "Metode", key: "method" }, { label: "Jumlah", render: (row) => money(row.amount) },
      { label: "Status", render: (row) => <Status value={row.status} /> },
      { label: "Bukti / tindakan", render: (row) => <div className="flex items-center gap-3">{row.proof_url && <a href={row.proof_url} target="_blank" rel="noreferrer" className="text-xs text-emerald-700 underline">Lihat bukti</a>}{["pending", "processing", "awaiting_verification"].includes(row.status) && <><button onClick={() => feedback(() => adminRequest(`/payments/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "paid" }) }), "Pembayaran disetujui; booking diaktifkan.")} className="text-xs font-semibold text-emerald-700">Setujui</button><button onClick={() => feedback(() => adminRequest(`/payments/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "rejected" }) }), "Pembayaran ditolak.")} className="text-xs text-rose-700">Tolak</button></>}</div> },
    ]} rows={filtered(payload.payments)} empty="Belum ada pembayaran." /></section>;
    if (activePage === "pengaduan") {
      const allComplaints = payload.complaints || [];
      const categoryMatches = (category) => {
        if (complaintCategoryFilter === "all") return true;
        const categoryTerms = {
          damage: ["Kerusakan Fasilitas", "Fasilitas kamar"],
          internet: ["Gangguan Internet", "Internet"],
          security: ["Keluhan Keamanan", "Keamanan"],
          cleaning: ["Keluhan Kebersihan", "Kebersihan"],
          other: ["Gangguan Penghuni Lain", "Air / Listrik", "Listrik atau air", "Lainnya"],
        };
        return categoryTerms[complaintCategoryFilter].includes(category);
      };
      const complaints = allComplaints
        .filter((row) => complaintStatusFilter === "all" || row.status === complaintStatusFilter)
        .filter((row) => categoryMatches(row.category))
        .filter((row) => !search.trim() || `${row.reporter_name} ${row.title} ${row.category} ${row.ticket_number} ${row.room_name} ${row.location}`.toLowerCase().includes(search.trim().toLowerCase()))
        .sort((left, right) => Number(right.priority === "Tinggi") - Number(left.priority === "Tinggi")
          || new Date(right.created_at) - new Date(left.created_at));
      const selectedComplaint = payload.selectedComplaint || allComplaints.find((row) => String(row.id) === selectedComplaintId);
      const updateComplaint = (complaint, changes, message) => feedback(() => adminRequest(`/complaints/${encodeURIComponent(complaint.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      }), message);
      return <>
        <p className="mb-5 text-sm text-slate-500">Kelola dan tindak lanjuti laporan yang dikirim oleh penghuni.</p>
        <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Metric label="Total Pengaduan" value={allComplaints.length} note="Seluruh laporan masuk" icon="☷" />
          <Metric label="Menunggu Tindak Lanjut" value={allComplaints.filter((row) => row.status === "pending").length} note="Belum ditangani" icon="!" />
          <Metric label="Sedang Diproses" value={allComplaints.filter((row) => row.status === "in_progress").length} note="Dalam penanganan" icon="↻" />
          <Metric label="Selesai" value={allComplaints.filter((row) => row.status === "completed").length} note="Sudah ditindaklanjuti" icon="✓" />
        </div>
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-end justify-between gap-3 p-5">
            <div><h2 className="font-semibold text-slate-900 dark:text-white">Daftar pengaduan</h2><p className="mt-1 text-xs text-slate-500">Prioritas tinggi ditampilkan lebih dahulu.</p></div>
            <div className="flex flex-wrap gap-2">
              <input aria-label="Cari pengaduan" placeholder="Cari nama atau judul..." value={search} onChange={(event) => setSearch(event.target.value)} className="min-w-48 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <select aria-label="Filter status pengaduan" value={complaintStatusFilter} onChange={(event) => setComplaintStatusFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
                <option value="all">Semua Status</option>{complaintStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <select aria-label="Filter kategori pengaduan" value={complaintCategoryFilter} onChange={(event) => setComplaintCategoryFilter(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
                <option value="all">Semua Kategori</option><option value="damage">Kerusakan</option><option value="internet">Internet</option><option value="security">Keamanan</option><option value="cleaning">Kebersihan</option><option value="other">Lainnya</option>
              </select>
            </div>
          </div>
          <DataTable columns={[
            { label: "ID Pengaduan", render: (row) => <strong>{row.ticket_number || row.id}</strong> },
            { label: "Nama Pelapor", render: (row) => <>{row.reporter_name}<p className="text-xs text-slate-500">{row.reporter_email || row.contact}</p></> },
            { label: "Nomor Kamar", render: (row) => row.room_name || row.location || "—" },
            { label: "Kategori", key: "category" },
            { label: "Tanggal Laporan", render: (row) => date(row.created_at) },
            { label: "Prioritas", render: (row) => <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.priority === "Tinggi" ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{row.priority || "Sedang"}</span> },
            { label: "Status", render: (row) => <ComplaintStatus value={row.status} /> },
            { label: "Aksi", render: (row) => <button onClick={() => navigate(`/admin/pengaduan/${encodeURIComponent(row.id)}`)} className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950">Detail</button> },
          ]} rows={complaints} empty="Belum ada pengaduan yang sesuai filter." />
        </section>
        {selectedComplaintId && (selectedComplaint
          ? <ComplaintDetail complaint={selectedComplaint} onClose={() => navigate("/admin/pengaduan")} onUpdate={(changes, message) => updateComplaint(selectedComplaint, changes, message)} />
          : <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4"><div className="rounded-2xl bg-white p-6 dark:bg-slate-900"><p>Pengaduan tidak ditemukan.</p><button className="mt-4 rounded-lg border px-3 py-2 text-sm" onClick={() => navigate("/admin/pengaduan")}>Kembali ke daftar</button></div></div>)}
      </>;
    }
    if (activePage === "reports") return <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-end gap-3"><label className="grid gap-1 text-xs text-slate-500">Periode<select value={reportPeriod} onChange={(event) => setReportPeriod(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"><option value="day">Hari ini</option><option value="week">Minggu ini</option><option value="month">Bulan ini</option><option value="year">Tahun ini</option></select></label><label className="grid gap-1 text-xs text-slate-500">Dari<input type="date" value={reportDates.from} onChange={(event) => setReportDates({ ...reportDates, from: event.target.value })} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" /></label><label className="grid gap-1 text-xs text-slate-500">Sampai<input type="date" value={reportDates.to} onChange={(event) => setReportDates({ ...reportDates, to: event.target.value })} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" /></label><button onClick={() => feedback(async () => setReport((      await adminRequest(`/reports?${reportQuery}`)).report), "Laporan berhasil dimuat.")} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm text-white">Buat laporan</button>{report && <button onClick={exportReport} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">Unduh CSV</button>}</div>
      {report && <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Pendapatan" value={money(report.revenue)} note="Pembayaran terverifikasi" icon="↗" /><Metric label="Pemesanan" value={report.bookings} note="Dalam rentang terpilih" icon="▤" /><Metric label="Penghuni aktif" value={report.tenants} note="Saat ini" icon="♙" /><Metric label="Okupansi" value={`${Number(report.occupancy).toFixed(1)}%`} note="Kamar aktif" icon="◔" /></div>}
      {!report && <p className="mt-8 text-sm text-slate-500">Pilih periode dan buat laporan untuk melihat ringkasan.</p>}
    </section>;
    if (activePage === "settings") return <form onSubmit={(event) => { event.preventDefault(); feedback(() => adminRequest("/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) }), "Pengaturan berhasil disimpan."); }} className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="font-semibold">Informasi properti</h2><p className="mb-5 mt-1 text-xs text-slate-500">{isDemoMode ? "Pengaturan tersimpan di browser ini." : "Pengaturan tersimpan ke database."}</p><div className="grid gap-4 sm:grid-cols-2">{Object.entries({ name: "Nama properti", address: "Alamat", phone: "Nomor telepon", email: "Email" }).map(([key, label]) => <label className="grid gap-1.5 text-xs text-slate-500" key={key}>{label}<input required={key === "name"} value={settings.property[key] || ""} onChange={(event) => setSettings({ ...settings, property: { ...settings.property, [key]: event.target.value } })} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white" /></label>)}</div>
      <h2 className="mb-3 mt-7 font-semibold">Metode pembayaran aktif</h2><div className="flex flex-wrap gap-4 text-sm">{[["bank_transfer", "Transfer bank"], ["e_wallet", "E-wallet"]].map(([value, label]) => <label className="flex items-center gap-2" key={value}><input type="checkbox" checked={settings.paymentMethods.includes(value)} onChange={(event) => setSettings({ ...settings, paymentMethods: event.target.checked ? [...settings.paymentMethods, value] : settings.paymentMethods.filter((method) => method !== value) })} />{label}</label>)}</div><button className="mt-7 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-medium text-white">Simpan pengaturan</button>
    </form>;
    return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"><DataTable columns={[
      { label: "Notifikasi", render: (row) => <div><strong>{row.title}</strong><p className="mt-1 text-xs text-slate-500">{row.body}</p></div> },
      { label: "Jenis Notifikasi", render: (row) => ({ complaint: "Pengaduan", booking: "Pemesanan", payment: "Pembayaran", tenant: "Penghuni" }[row.kind] || row.kind) },
      { label: "Waktu", render: (row) => new Date(row.created_at).toLocaleString("id-ID") },
      { label: "Status", render: (row) => row.read_at ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">Sudah Dibaca</span> : <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs text-rose-700 dark:bg-rose-950 dark:text-rose-300">Belum Dibaca</span> },
      { label: "Aksi", render: (row) => <button onClick={() => openNotification(row)} className="text-xs font-semibold text-emerald-700">{row.kind === "complaint" && row.reference_id ? "Buka pengaduan" : row.read_at ? "Lihat" : "Tandai dibaca"}</button> },
    ]} rows={payload.notifications || []} empty="Tidak ada notifikasi baru." /></section>;
  };

  return <div className="admin-shell min-h-screen bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
    <aside className="admin-sidebar fixed inset-x-0 top-0 z-20 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:inset-y-0 lg:right-auto lg:w-64 lg:border-b-0 lg:border-r">
      <div className="flex h-16 items-center justify-between px-5 lg:h-20"><a href="/admin" className="flex items-center gap-3 no-underline"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-900 font-serif text-sm text-white">HS</span><span><strong className="block text-sm text-slate-900 dark:text-white">House of Sekar</strong><small className="text-xs text-slate-500">ADMIN PANEL</small></span></a><button onClick={() => setDark(!dark)} className="admin-theme-toggle rounded-lg px-2.5 py-2 text-sm" title="Ubah tema">{dark ? "☀" : "☾"}</button></div>
      <nav className="admin-navigation flex gap-2 overflow-x-auto px-3 pb-3 lg:block lg:space-y-1 lg:px-3 lg:py-5">{navigation.map(([id, label, icon]) => {
        const badgeCount = id === "notifications" ? unreadCounts.total : id === "pengaduan" ? unreadCounts.complaints : 0;
        return <button key={id} onClick={() => navigate(`/admin/${id === "dashboard" ? "" : id}`)} aria-current={activePage === id ? "page" : undefined} className={`admin-nav-item flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition lg:w-full ${activePage === id ? "is-active shadow-sm" : "hover:bg-slate-100 dark:hover:bg-slate-800"}`}><span className="w-5 text-center text-base">{icon}</span><span>{label}</span>{badgeCount > 0 && <span className="ml-auto rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{badgeCount}</span>}</button>;
      })}</nav>
      <div className="hidden border-t border-slate-200 p-4 lg:absolute lg:inset-x-0 lg:bottom-0 lg:block dark:border-slate-800"><p className="truncate text-sm font-medium">{user.name}</p><p className="truncate text-xs text-slate-500">Administrator</p><button onClick={onLogout} className="mt-3 text-xs font-semibold text-rose-700">Keluar dari admin</button></div>
    </aside>
    <main className="admin-content min-h-screen pt-0 lg:ml-64">
      <header className="sticky top-0 z-10 hidden h-20 items-center justify-between border-b border-slate-200 bg-white/90 px-8 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 lg:flex"><div><p className="text-xs text-slate-500">Manajemen properti / {title}</p><h1 className="mt-1 text-xl font-semibold text-slate-900 dark:text-white">{title}</h1></div><div className="flex items-center gap-3"><input aria-label="Cari data" placeholder="Cari..." value={search} onChange={(event) => setSearch(event.target.value)} className="w-56 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-emerald-700 dark:border-slate-700 dark:bg-slate-950" /><button onClick={() => navigate("/")} className="rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-xs dark:border-slate-700">Lihat website ↗</button><div className="grid h-9 w-9 place-items-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-900">{user.name?.slice(0, 1)}</div></div></header>
      <div className="mx-auto max-w-[1500px] p-4 sm:p-6 lg:p-8">
        {isDemoMode && <div className="admin-demo-notice rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">Mode demo lokal · Perubahan tersimpan di browser ini saja.</div>}
        <div className="mb-5 flex items-center justify-between gap-3 lg:hidden"><div><p className="text-xs text-slate-500">ADMIN / {title.toUpperCase()}</p><h1 className="mt-1 text-xl font-semibold">{title}</h1></div><button onClick={onLogout} className="admin-mobile-logout rounded-lg px-3 py-2 text-xs">Keluar</button></div>
        {activePage === "dashboard" && <div className="mb-5"><p className="text-sm text-slate-500">Selamat datang kembali, {user.name}.</p></div>}
        {error && <div role="alert" className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"><span>{error}</span><button onClick={() => setError("")} aria-label="Tutup">✕</button></div>}
        {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
        {loading ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">Memuat data...</div> : renderPage()}
      </div>
    </main>
    {roomEditor && <RoomEditor room={roomEditor.id ? roomEditor : null} onClose={() => setRoomEditor(null)} onSaved={() => { setRoomEditor(null); setNotice("Data kamar berhasil disimpan."); load(); }} />}
  </div>;
}
