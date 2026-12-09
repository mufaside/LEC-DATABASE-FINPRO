import React, { createContext, lazy, Suspense, useContext, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { appRequest } from "./supabaseData.js";
import { requireSupabase, setSupabaseSessionPersistence } from "./supabase.js";
import "./styles.css";

const AdminDashboard = lazy(() => import("./AdminDashboard.jsx"));

const initialRooms = [
  {
    id: 1,
    name: "Kamar Mawar",
    type: "Kamar standar",
    location: "Margonda, Depok",
    distance: "3 menit ke kampus",
    status: "Tersedia",
    description: "Kamar praktis dan nyaman untuk beristirahat maupun belajar, dengan kebutuhan utama yang sudah tersedia.",
    prices: { day: 80000, week: 450000, month: 850000, year: 9500000 },
    annualSaving: 700000,
    rating: 4.9,
    tag: "Favorit",
    size: "±3 × 3 m",
    bed: "Single bed",
    amenities: ["Lemari pakaian", "Meja dan kursi belajar", "Kipas angin", "WiFi gratis", "Kamar mandi luar bersama"],
    image: "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=900&q=85",
  },
  {
    id: 2,
    name: "Kamar Anggrek",
    type: "Kamar luas",
    location: "Babarsari, Yogyakarta",
    distance: "Dekat pusat kuliner",
    status: "Tersedia",
    description: "Kamar yang lebih lega dengan queen bed dan kamar mandi dalam, cocok untuk tinggal nyaman dengan privasi lebih.",
    prices: { day: 120000, week: 650000, month: 1200000, year: 13500000 },
    annualSaving: 900000,
    rating: 4.7,
    tag: "Promo",
    size: "±3 × 4 m",
    bed: "Queen bed",
    amenities: ["Lemari pakaian besar", "Meja dan kursi belajar", "AC", "WiFi gratis", "Kamar mandi dalam", "Water heater"],
    image: "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=900&q=85",
  },
  {
    id: 3,
    name: "Kamar Melati",
    type: "Kamar balkon",
    location: "Kemang, Jakarta Selatan",
    distance: "Dekat stasiun MRT",
    status: "Tersedia",
    description: "Kamar premium yang luas dengan fasilitas lengkap, area kerja ergonomis, dan layanan kebersihan mingguan.",
    prices: { day: 200000, week: 1100000, month: 2000000, year: 22500000 },
    annualSaving: 1500000,
    rating: 4.8,
    tag: "Baru",
    size: "±4 × 5 m",
    bed: "Queen / king bed",
    amenities: ["Lemari pakaian premium", "Meja kerja dan kursi ergonomis", "AC", "Smart TV", "WiFi kecepatan tinggi", "Kamar mandi dalam + water heater", "Mini kulkas", "Cleaning service mingguan"],
    image: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=900&q=85",
  },
];

const rentalOptions = [
  { id: "day", label: "Per hari", period: "hari", durationName: "Harian" },
  { id: "week", label: "Per minggu", period: "minggu", durationName: "Mingguan" },
  { id: "month", label: "Per bulan", period: "bulan", durationName: "Bulanan" },
  { id: "year", label: "Per tahun", period: "tahun", durationName: "Tahunan" },
];

const BOOKING_STORAGE_KEY = "house-of-sekar-booking";
const COMPLAINT_STORAGE_KEY = "house-of-sekar-complaints";

function readComplaintHistory() {
  try {
    const saved = window.localStorage.getItem(COMPLAINT_STORAGE_KEY);
    const history = saved ? JSON.parse(saved) : [];
    if (!Array.isArray(history)) throw new TypeError("Format riwayat pengaduan tidak valid.");
    const safeHistory = history
      .filter((entry) => entry && entry.id && entry.accessToken)
      .map(({ id, ticketNumber, accessToken, createdAt }) => ({ id, ticketNumber, accessToken, createdAt }));
    if (safeHistory.length !== history.length) {
      window.localStorage.setItem(COMPLAINT_STORAGE_KEY, JSON.stringify(safeHistory));
    }
    return safeHistory;
  } catch (error) {
    console.error("Gagal memuat riwayat pengaduan.", error);
    return [];
  }
}

async function apiRequest(path, options = {}) {
  return appRequest(path, options);
}

const AuthContext = createContext(null);

function mapAuthUser(user) {
  return {
    id: user.id,
    name: user.fullName,
    email: user.email,
    phone: user.whatsapp || "",
    role: user.role || "tenant",
  };
}

async function loadProfile(client, authUser) {
  const { data: profile, error } = await client.from("profiles")
    .select("id,full_name,email,whatsapp,role,is_active")
    .eq("id", authUser.id)
    .single();
  if (error) throw new Error(error.message);
  if (!profile.is_active) throw new Error("Akun ini sudah dinonaktifkan.");
  return mapAuthUser({
    id: profile.id,
    fullName: profile.full_name,
    email: profile.email,
    whatsapp: profile.whatsapp,
    role: profile.role,
  });
}

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    let client;
    try {
      client = requireSupabase();
    } catch (error) {
      setNotice(error.message);
      setLoading(false);
      return () => { active = false; };
    }

    const syncUser = async (session) => {
      if (!session?.user) {
        if (active) {
          setUser(null);
          setLoading(false);
        }
        return;
      }
      try {
        const currentUser = await loadProfile(client, session.user);
        if (active) setUser(currentUser);
      } catch (error) {
        if (active) {
          setUser(null);
          setNotice(error.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    client.auth.getSession()
      .then(({ data, error }) => {
        if (error) throw new Error(error.message);
        return syncUser(data.session);
      })
      .catch((error) => {
        if (active) {
          setNotice(error.message);
          setLoading(false);
        }
      });
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => { if (active) void syncUser(session); }, 0);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const authenticate = async (mode, formValues) => {
    const client = requireSupabase();
    if (mode === "register") {
      const { data, error } = await client.auth.signUp({
        email: formValues.email.trim().toLowerCase(),
        password: formValues.password,
        options: { data: { full_name: formValues.fullName.trim(), whatsapp: formValues.whatsapp } },
      });
      if (error) throw new Error(error.message);
      if (!data.session) {
        setNotice("Akun dibuat. Konfirmasi email terlebih dahulu sebelum login.");
        return false;
      }
      setSupabaseSessionPersistence(true);
      setUser(await loadProfile(client, data.user));
      setNotice("Akun berhasil dibuat. Selamat datang!");
      return true;
    }
    const email = formValues.identifier.trim().toLowerCase();
    if (!email.includes("@")) throw new Error("Masukkan email akun Supabase.");
    setSupabaseSessionPersistence(formValues.rememberMe === "true");
    const { data, error } = await client.auth.signInWithPassword({ email, password: formValues.password });
    if (error) throw new Error(error.message);
    setUser(await loadProfile(client, data.user));
    setNotice("Berhasil login.");
    return true;
  };

  const logout = async () => {
    const { error } = await requireSupabase().auth.signOut();
    if (error) throw new Error(error.message);
    setUser(null);
    setNotice("Kamu berhasil logout.");
  };

  return (
    <AuthContext.Provider value={{ user, loading, notice, setNotice, authenticate, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth harus digunakan di dalam AuthProvider.");
  return auth;
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <main className="booking-flow-page"><div className="booking-empty-state"><p>Memeriksa sesi akun...</p></div></main>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

function AdminRoute() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  if (loading) return <main className="booking-flow-page"><div className="booking-empty-state"><p>Memeriksa sesi admin...</p></div></main>;
  if (!user) return <Navigate to="/login" replace state={{ from: { pathname: location.pathname } }} />;
  if (user.role !== "admin") return <Navigate to="/" replace />;
  const handleLogout = async () => {
    if (!window.confirm("Yakin ingin keluar dari panel admin?")) return;
    try {
      await logout();
      navigate("/", { replace: true });
    } catch (error) {
      window.alert(error.message);
    }
  };
  return <Suspense fallback={<main className="booking-flow-page"><div className="booking-empty-state"><p>Memuat dashboard admin...</p></div></main>}><AdminDashboard user={user} onLogout={handleLogout} /></Suspense>;
}

function AuthNotice() {
  const { notice, setNotice } = useAuth();
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice, setNotice]);
  return notice ? <div className="toast" role="status" aria-live="polite">{notice}</div> : null;
}

function AuthenticationPage({ mode }) {
  const { user, loading, authenticate } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isRegister = mode === "register";
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const destination = location.state?.from?.pathname?.startsWith("/")
    ? `${location.state.from.pathname}${location.state.from.search || ""}`
    : "/";

  useEffect(() => {
    if (!loading && user) navigate(destination, { replace: true });
  }, [destination, loading, navigate, user]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (isRegister) {
      if (values.password.length < 8) {
        setErrorMessage("Kata sandi minimal 8 karakter.");
        return;
      }
      if (values.password !== values.confirmPassword) {
        setErrorMessage("Konfirmasi kata sandi tidak sama.");
        return;
      }
      if (!/^[0-9]{8,15}$/.test(values.whatsapp)) {
        setErrorMessage("Nomor WhatsApp wajib berisi 8–15 digit angka.");
        return;
      }
    }

    setSubmitting(true);
    setErrorMessage("");
    try {
      const signedIn = await authenticate(isRegister ? "register" : "login", values);
      navigate(signedIn ? destination : "/login", { replace: true, state: location.state });
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-panel">
        <button className="login-back" onClick={() => navigate("/")} aria-label="Kembali ke beranda">
          <span>←</span> Kembali
        </button>
        <a className="brand login-brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>
          <span className="brand-mark">HS</span><span>House of Sekar</span>
        </a>
        <div className="login-content">
          <p className="eyebrow">{isRegister ? "MULAI BERSAMA HOUSE OF SEKAR" : "SELAMAT DATANG KEMBALI"}</p>
          <h1>{isRegister ? "Buat akun baru" : "Masuk ke akunmu"}</h1>
          <p className="login-description">Kelola pemesanan dan temukan tempat singgah favoritmu.</p>
          <form className="login-form" onSubmit={handleSubmit}>
            {errorMessage && <p className="flow-error" role="alert">{errorMessage}</p>}
            {isRegister && (
              <>
                <label>Nama Lengkap
                  <input name="fullName" autoComplete="name" maxLength="150" required />
                </label>
                <label>Email
                  <input name="email" type="email" autoComplete="email" maxLength="254" required />
                </label>
                <label>Nomor WhatsApp
                  <input name="whatsapp" type="tel" inputMode="numeric" pattern="[0-9]{8,15}" autoComplete="tel" required />
                </label>
              </>
            )}
            {!isRegister && (
              <label>Email
                <input name="identifier" type="email" autoComplete="email" required />
              </label>
            )}
            <label>Password
              <div className="password-input">
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  minLength={isRegister ? 8 : undefined}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  required
                />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? "Sembunyikan" : "Tampilkan"}
                </button>
              </div>
            </label>
            {isRegister ? (
              <label>Konfirmasi Password
                <input
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  minLength="8"
                  autoComplete="new-password"
                  required
                />
              </label>
            ) : (
              <label className="remember-option auth-remember">
                <input name="rememberMe" type="checkbox" value="true" />
                <span>Remember Me</span>
              </label>
            )}
            <button className="login-submit" type="submit" disabled={submitting || loading}>
              {submitting ? "Memproses..." : isRegister ? "Daftar" : "Login"}
            </button>
          </form>
          <p className="register-text">
            {isRegister ? "Sudah punya akun?" : "Belum punya akun?"}{" "}
            <button
              type="button"
              onClick={() => navigate(isRegister ? "/login" : "/register", { state: location.state })}
            >
              {isRegister ? "Login" : "Daftar"}
            </button>
          </p>
        </div>
      </section>
      <section className="login-visual" aria-label="Interior House of Sekar">
        <img src="https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1400&q=90" alt="Interior rumah yang nyaman" />
        <div className="login-quote"><span>“</span><p>Tempat yang terasa seperti rumah, dari hari pertama kamu tiba.</p></div>
      </section>
    </main>
  );
}

function readBooking() {
  try {
    const saved = window.localStorage.getItem(BOOKING_STORAGE_KEY);
    if (!saved) return null;
    const booking = JSON.parse(saved);
    if (booking && typeof booking === "object") {
      const { customer, ...privateSafeBooking } = booking;
      if (customer) window.localStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify(privateSafeBooking));
      return privateSafeBooking;
    }
    return null;
  } catch (error) {
    console.error("Gagal memuat data booking.", error);
    return null;
  }
}

function BookingProgress({ activeStep }) {
  const navigate = useNavigate();
  const booking = readBooking();
  const steps = ["Pilih Kamar", "Data Pemesan", "Pembayaran", "Selesai"];
  return (
    <ol className="booking-progress">
      {steps.map((step, index) => {
        const stepNumber = index + 1;
        const complete = stepNumber < activeStep;
        const canNavigate = stepNumber <= activeStep;
        const destinations = ["/", booking?.roomId ? `/booking/${booking.roomId}` : "/", "/checkout", "/confirmation"];
        return (
          <li className={`${stepNumber === activeStep ? "active" : ""} ${complete ? "complete" : ""}`} key={step}>
            <button
              className="booking-step-number"
              type="button"
              disabled={!canNavigate}
              aria-label={`Ke langkah ${stepNumber}: ${step}`}
              aria-current={stepNumber === activeStep ? "step" : undefined}
              onClick={() => navigate(destinations[index])}
            >
              {complete ? "✓" : stepNumber}
            </button>
            <strong>{step}</strong>
          </li>
        );
      })}
    </ol>
  );
}

function BookingPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const [booking, setBooking] = useState(readBooking);
  const isSavedBooking = ["data_complete", "awaiting_payment", "accepted", "active", "confirmed"].includes(booking?.status);
  const [customer, setCustomer] = useState({});
  const [savedBookingLoaded, setSavedBookingLoaded] = useState(!isSavedBooking);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const roomIsValid = booking && String(booking.roomId) === roomId;
  const dateMinimum = new Date().toISOString().slice(0, 10);
  const selectedRentalOption = rentalOptions.find((option) => option.id === booking?.duration);

  useEffect(() => {
    if (!isSavedBooking || !booking?.id) {
      setSavedBookingLoaded(true);
      return undefined;
    }
    let active = true;
    setSavedBookingLoaded(false);
    apiRequest(`/bookings/${booking.id}`)
      .then(({ booking: saved }) => {
        if (!active) return;
        setCustomer({
          fullName: saved.customer_name,
          whatsapp: saved.whatsapp,
          email: saved.email,
          gender: saved.gender,
          birthDate: saved.birth_date.slice(0, 10),
          nik: saved.nik,
          address: saved.origin_address,
          occupation: saved.occupation_status,
          emergencyName: saved.emergency_contact_name,
          emergencyPhone: saved.emergency_contact_whatsapp,
        });
      })
      .catch((error) => {
        if (active) setErrorMessage(error.message);
      })
      .finally(() => {
        if (active) setSavedBookingLoaded(true);
      });
    return () => { active = false; };
  }, [booking?.id, isSavedBooking]);

  const persistBooking = (nextBooking) => {
    try {
      window.localStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify(nextBooking));
      setBooking(nextBooking);
      setErrorMessage("");
      return true;
    } catch (error) {
      console.error("Gagal menyimpan data booking.", error);
      setErrorMessage("Data booking tidak dapat disimpan di browser ini. Periksa ruang penyimpanan lalu coba lagi.");
      return false;
    }
  };

  const handleCustomerChange = (event) => {
    const { name, value } = event.target;
    setCustomer((current) => ({ ...current, [name]: value }));
  };

  const handleCheckInChange = (event) => {
    persistBooking({ ...booking, checkIn: event.target.value });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSavedBooking) {
      navigate(["awaiting_payment", "active", "confirmed"].includes(booking.status) ? "/confirmation" : "/checkout");
      return;
    }
    const formData = new FormData(event.currentTarget);
    const nextCustomer = Object.fromEntries(formData.entries());
    nextCustomer.fullName = String(nextCustomer.fullName).trim();
    nextCustomer.emergencyName = String(nextCustomer.emergencyName).trim();
    if (!nextCustomer.fullName || !nextCustomer.emergencyName) {
      setErrorMessage("Nama lengkap dan nama kontak darurat wajib diisi.");
      return;
    }
    setIsSubmitting(true);
    setErrorMessage("");
    try {
      const result = await apiRequest("/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: booking.roomId,
          duration: booking.duration,
          checkIn: formData.get("checkIn"),
          ...nextCustomer,
        }),
      });
      const nextBooking = {
        ...booking,
        id: result.booking.id,
        bookingNumber: result.booking.booking_number,
        price: Number(result.booking.price_snapshot),
        checkIn: result.booking.check_in.slice(0, 10),
        status: result.booking.status,
      };
      if (persistBooking(nextBooking)) navigate("/checkout");
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!roomIsValid || !selectedRentalOption) {
    return (
      <main className="booking-flow-page">
        <div className="booking-empty-state">
          <h1>Data pemesanan belum tersedia</h1>
          <p>Pilih kamar dan durasi sewa terlebih dahulu untuk melanjutkan booking.</p>
          <button className="flow-primary-button" onClick={() => navigate("/")}>Pilih kamar</button>
        </div>
      </main>
    );
  }

  if (isSavedBooking && !savedBookingLoaded) {
    return <main className="booking-flow-page"><div className="booking-empty-state"><p>Memuat data pemesan tersimpan...</p></div></main>;
  }

  return (
    <main className="booking-flow-page">
      <header className="flow-header">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>
          <span className="brand-mark">HS</span><span>House of Sekar</span>
        </a>
        <span className="secure-label">Pemesanan aman</span>
      </header>
      <div className="flow-container">
        <BookingProgress activeStep={2} />
        <div className="booking-flow-heading">
          <p className="eyebrow">LANGKAH 2 DARI 4</p>
          <h1>Data pemesan</h1>
          <p>Lengkapi data diri untuk melanjutkan pemesanan kamar.</p>
        </div>
        <div className="booking-content-grid">
          <form className="customer-form" onSubmit={handleSubmit}>
            <h2>{isSavedBooking ? "Data pemesan tersimpan" : "Data diri"}</h2>
            {isSavedBooking && <p className="booking-saved-note">Data ini sudah tercatat dan ditampilkan hanya untuk ditinjau.</p>}
            {errorMessage && <p className="flow-error" role="alert">{errorMessage}</p>}
            <div className="form-grid">
              <label className="form-span-2">Nama Lengkap *
                <input name="fullName" autoComplete="name" value={customer.fullName || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
              <label>Nomor WhatsApp *
                <input name="whatsapp" type="tel" inputMode="numeric" pattern="[0-9]+" title="Masukkan angka saja" autoComplete="tel" value={customer.whatsapp || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
              <label>Email *
                <input name="email" type="email" autoComplete="email" value={customer.email || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
              <label>Jenis Kelamin *
                <select name="gender" value={customer.gender || ""} onChange={handleCustomerChange} required disabled={isSavedBooking}>
                  <option value="" disabled>Pilih jenis kelamin</option><option value="Perempuan">Perempuan</option><option value="Laki-laki">Laki-laki</option>
                </select>
              </label>
              <label>Tanggal Lahir *
                <input name="birthDate" type="date" max={dateMinimum} value={customer.birthDate || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
              <label>Nomor KTP/NIK *
                <input name="nik" inputMode="numeric" pattern="[0-9]{16}" minLength="16" maxLength="16" title="NIK harus terdiri dari 16 digit angka" value={customer.nik || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
              <label className="form-span-2">Alamat Asal *
                <textarea name="address" rows="3" autoComplete="street-address" value={customer.address || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
              <label className="form-span-2">Pekerjaan/Status *
                <input name="occupation" placeholder="Contoh: Mahasiswa, Karyawan" value={customer.occupation || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
            </div>
            <h2 className="emergency-heading">Kontak darurat</h2>
            <div className="form-grid">
              <label>Nama Kontak Darurat *
                <input name="emergencyName" value={customer.emergencyName || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
              <label>Nomor Kontak Darurat *
                <input name="emergencyPhone" type="tel" inputMode="numeric" pattern="[0-9]+" title="Masukkan angka saja" value={customer.emergencyPhone || ""} onChange={handleCustomerChange} required disabled={isSavedBooking} />
              </label>
              <label className="form-span-2 checkin-field">Tanggal Check-in *
                <input name="checkIn" type="date" min={dateMinimum} value={booking.checkIn || ""} onChange={handleCheckInChange} required disabled={isSavedBooking} />
              </label>
            </div>
            <div className="flow-actions">
              <button type="button" className="flow-back-button" onClick={() => navigate("/")}>Kembali</button>
              <button type="submit" className="flow-primary-button" disabled={isSubmitting}>{isSubmitting ? "Menyimpan..." : isSavedBooking ? "Lihat status pemesanan" : "Lanjut ke Pembayaran"} <Icon name="arrow" size={16} /></button>
            </div>
          </form>

          <BookingSummary booking={booking} rentalOption={selectedRentalOption} />
        </div>
      </div>
    </main>
  );
}

function BookingSummary({ booking, rentalOption }) {
  const checkInDate = booking.checkIn
    ? new Date(`${booking.checkIn}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })
    : "Pilih tanggal check-in";
  return (
    <aside className="order-summary">
      <h2>Ringkasan Pesanan</h2>
      <img src={booking.image} alt={booking.roomName} />
      <div className="summary-room-name">{booking.roomName}</div>
      <div className="summary-line"><span>Kamar</span><strong>{booking.roomName.replace("Kamar ", "")}</strong></div>
      <div className="summary-line"><span>Durasi</span><strong>{rentalOption.durationName}</strong></div>
      <div className="summary-line"><span>Check-in</span><strong>{checkInDate}</strong></div>
      <div className="summary-total"><span>Harga sewa</span><strong>Rp {booking.price.toLocaleString("id-ID")}</strong><small>/{rentalOption.period}</small></div>
    </aside>
  );
}

function CheckoutPage() {
  const navigate = useNavigate();
  const [booking, setBooking] = useState(readBooking);
  const [errorMessage, setErrorMessage] = useState("");
  const rentalOption = rentalOptions.find((option) => option.id === booking?.duration);
  const [paymentMethod, setPaymentMethod] = useState(booking?.paymentMethod === "transfer" ? "bank_transfer" : booking?.paymentMethod || "");
  const [availablePaymentMethods, setAvailablePaymentMethods] = useState([]);

  useEffect(() => {
    if (availablePaymentMethods.length && !availablePaymentMethods.includes(paymentMethod)) {
      setPaymentMethod(availablePaymentMethods[0]);
    }
  }, [availablePaymentMethods, paymentMethod]);

  useEffect(() => {
    let active = true;
    apiRequest("/payment-methods")
      .then(({ paymentMethods }) => {
        if (active) setAvailablePaymentMethods(paymentMethods);
      })
      .catch((error) => {
        if (active) setErrorMessage(error.message);
      });
    return () => { active = false; };
  }, []);

  const handleCheckout = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    try {
      const { payment } = await apiRequest(`/bookings/${booking.id}/payments`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ method: paymentMethod }),
      });
      const nextBooking = { ...booking, paymentMethod, paymentStatus: payment?.status || "awaiting_verification", status: "awaiting_payment" };
      window.localStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify(nextBooking));
      setBooking(nextBooking);
      navigate("/confirmation");
    } catch (error) {
      setErrorMessage(error.message);
    }
  };

  if (["awaiting_payment", "confirmed", "active"].includes(booking?.status) && rentalOption) {
    return (
      <main className="booking-flow-page">
        <header className="flow-header">
          <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>
            <span className="brand-mark">HS</span><span>House of Sekar</span>
          </a>
          <span className="secure-label">Pemesanan aman</span>
        </header>
        <div className="flow-container">
          <BookingProgress activeStep={4} />
          <section className="booking-empty-state">
            <h1>{booking.status === "active" || booking.status === "confirmed" ? "Pembayaran telah dikonfirmasi" : "Menunggu verifikasi pembayaran"}</h1>
            <p>{booking.status === "active" || booking.status === "confirmed" ? "Pemesanan sudah aktif." : "Admin akan memverifikasi pembayaran dan mengaktifkan pemesanan kamu."} Nomor pemesanan {booking.bookingNumber || ""}.</p>
            <BookingSummary booking={booking} rentalOption={rentalOption} />
            <button className="flow-primary-button" onClick={() => navigate("/confirmation")}>Lihat konfirmasi</button>
          </section>
        </div>
      </main>
    );
  }

  if (!booking?.id || !["data_complete", "accepted"].includes(booking.status) || !rentalOption) {
    return <BookingRequired onBack={() => navigate("/")} />;
  }

  return (
    <main className="booking-flow-page">
      <header className="flow-header"><a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}><span className="brand-mark">HS</span><span>House of Sekar</span></a><span className="secure-label">Pemesanan aman</span></header>
      <div className="flow-container">
        <BookingProgress activeStep={3} />
        <div className="booking-flow-heading"><p className="eyebrow">LANGKAH 3 DARI 4</p><h1>Pembayaran</h1><p>Pilih metode pembayaran untuk menyelesaikan pemesanan.</p></div>
        <div className="checkout-layout">
          <form className="customer-form checkout-form" onSubmit={handleCheckout}>
            <h2>Metode pembayaran</h2>
            {errorMessage && <p className="flow-error" role="alert">{errorMessage}</p>}
            {availablePaymentMethods.includes("bank_transfer") && <label className={`payment-option ${paymentMethod === "bank_transfer" ? "selected" : ""}`}>
              <input type="radio" name="payment" value="bank_transfer" checked={paymentMethod === "bank_transfer"} onChange={(event) => setPaymentMethod(event.target.value)} required />
              <span><strong>Transfer bank</strong><small>Instruksi pembayaran diberikan setelah pemesanan</small></span>
            </label>}
            {availablePaymentMethods.includes("e_wallet") && <label className={`payment-option ${paymentMethod === "e_wallet" ? "selected" : ""}`}>
              <input type="radio" name="payment" value="e_wallet" checked={paymentMethod === "e_wallet"} onChange={(event) => setPaymentMethod(event.target.value)} required />
              <span><strong>E-wallet</strong><small>Instruksi pembayaran diberikan setelah pemesanan</small></span>
            </label>}
            {!availablePaymentMethods.length && <p className="flow-error">Belum ada metode pembayaran aktif. Hubungi admin.</p>}
            <div className="flow-actions">
              <button type="button" className="flow-back-button" onClick={() => navigate(`/booking/${booking.roomId}`)}>Kembali</button>
              <button type="submit" className="flow-primary-button" disabled={!paymentMethod}>Bayar sekarang <Icon name="arrow" size={16} /></button>
            </div>
          </form>
          <BookingSummary booking={booking} rentalOption={rentalOption} />
        </div>
      </div>
    </main>
  );
}

function BookingRequired({ onBack }) {
  return <main className="booking-flow-page"><div className="booking-empty-state"><h1>Data pemesanan belum tersedia</h1><p>Silakan pilih kamar dan lengkapi data pemesan terlebih dahulu.</p><button className="flow-primary-button" onClick={onBack}>Kembali ke daftar kamar</button></div></main>;
}

function BookingIndexRedirect() {
  const booking = readBooking();
  return <Navigate to={booking?.roomId ? `/booking/${booking.roomId}` : "/"} replace />;
}

function MyBookingsPage() {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest("/bookings")
      .then(({ bookings: savedBookings }) => {
        if (active) setBookings(savedBookings);
      })
      .catch((error) => {
        if (active) setErrorMessage(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <main className="booking-flow-page">
      <header className="flow-header">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>
          <span className="brand-mark">HS</span><span>House of Sekar</span>
        </a>
        <button className="text-button" onClick={() => navigate("/profile")}>Profil Saya</button>
      </header>
      <section className="flow-container account-page">
        <p className="eyebrow">AKUN SAYA</p>
        <h1>Pesanan Saya</h1>
        {loading && <p role="status">Memuat daftar pesanan...</p>}
        {errorMessage && <p className="flow-error" role="alert">{errorMessage}</p>}
        {!loading && !errorMessage && bookings.length === 0 && (
          <div className="booking-empty-state">
            <h2>Belum ada pesanan</h2>
            <p>Pesanan kamar kamu akan muncul di sini.</p>
            <button className="flow-primary-button" onClick={() => navigate("/")}>Cari kamar</button>
          </div>
        )}
        {bookings.length > 0 && (
          <div className="my-booking-list">
            {bookings.map((booking) => (
              <article className="my-booking-card" key={booking.id}>
                <img src={booking.image_url} alt={booking.room_name} />
                <div>
                  <p className="eyebrow">{booking.booking_number}</p>
                  <h2>{booking.room_name}</h2>
                  <p>{rentalOptions.find((option) => option.id === booking.rental_period_code)?.durationName} · Rp {Number(booking.price_snapshot).toLocaleString("id-ID")}</p>
                  <p>Check-in: {new Date(`${String(booking.check_in).slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</p>
                  <strong className="booking-status">{booking.status}</strong>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [errorMessage, setErrorMessage] = useState("");

  const handleLogout = async () => {
    if (!window.confirm("Yakin ingin logout dari akun House of Sekar?")) return;
    try {
      await logout();
      navigate("/", { replace: true });
    } catch (error) {
      setErrorMessage(error.message);
    }
  };

  return (
    <main className="booking-flow-page">
      <header className="flow-header">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>
          <span className="brand-mark">HS</span><span>House of Sekar</span>
        </a>
        <button className="text-button" onClick={() => navigate("/my-booking")}>Pesanan Saya</button>
      </header>
      <section className="flow-container account-page">
        <p className="eyebrow">AKUN SAYA</p>
        <h1>Profil Saya</h1>
        <div className="profile-card">
          <div className="summary-line"><span>Nama</span><strong>{user.name}</strong></div>
          <div className="summary-line"><span>Email</span><strong>{user.email}</strong></div>
          <div className="summary-line"><span>Nomor WhatsApp</span><strong>{user.phone || "Belum diisi"}</strong></div>
          {errorMessage && <p className="flow-error" role="alert">{errorMessage}</p>}
          <div className="flow-actions">
            <button className="flow-back-button" onClick={() => navigate("/")}>Beranda</button>
            <button className="flow-primary-button" onClick={handleLogout}>Logout</button>
          </div>
        </div>
      </section>
    </main>
  );
}

function ConfirmationPage() {
  const navigate = useNavigate();
  const booking = readBooking();
  const [bookingDetails, setBookingDetails] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const rentalOption = rentalOptions.find((option) => option.id === booking?.duration);
  useEffect(() => {
    if (!booking?.id) return;
    apiRequest(`/bookings/${booking.id}`)
      .then((result) => {
        setBookingDetails(result.booking);
        if (result.booking.status === "data_complete" && booking.status === "awaiting_payment") {
          window.localStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify({ ...booking, status: "data_complete" }));
          navigate("/checkout", { replace: true });
        }
      })
      .catch((error) => setErrorMessage(error.message));
  }, [booking?.id, booking?.status, navigate]);

  if (!["awaiting_payment", "confirmed", "active"].includes(booking?.status) || !booking?.id || !rentalOption) {
    return <BookingRequired onBack={() => navigate("/")} />;
  }
  if (!bookingDetails && !errorMessage) {
    return <main className="booking-flow-page"><div className="booking-empty-state"><p>Memuat konfirmasi pemesanan...</p></div></main>;
  }
  if (errorMessage) {
    return <main className="booking-flow-page"><div className="booking-empty-state"><h1>Konfirmasi belum dapat dimuat</h1><p>{errorMessage}</p><button className="flow-primary-button" onClick={() => navigate("/")}>Kembali ke beranda</button></div></main>;
  }
  return (
    <main className="booking-flow-page">
      <header className="flow-header"><a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}><span className="brand-mark">HS</span><span>House of Sekar</span></a></header>
      <div className="flow-container confirmation-container">
        <BookingProgress activeStep={bookingDetails?.status === "active" || bookingDetails?.status === "confirmed" ? 4 : 3} />
        <section className="confirmation-card">
          <span className="confirmation-check">{bookingDetails.status === "active" || bookingDetails.status === "confirmed" ? "✓" : "…"}</span>
          <p className="eyebrow">{bookingDetails.status === "active" || bookingDetails.status === "confirmed" ? "PEMESANAN AKTIF" : "PEMBAYARAN MENUNGGU VERIFIKASI"}</p>
          <h1>Terima kasih, {bookingDetails.customer_name}!</h1>
          <p>{bookingDetails.status === "active" || bookingDetails.status === "confirmed" ? "Pembayaran sudah diverifikasi dan kamar kamu telah dipesan." : "Pembayaran kamu telah dicatat dan akan diverifikasi oleh admin."} Nomor pemesanan <strong>{bookingDetails.booking_number}</strong>.</p>
          <div className="confirmation-details">
            <BookingSummary booking={booking} rentalOption={rentalOption} />
            <div><span>Metode pembayaran</span><strong>{booking.paymentMethod === "bank_transfer" || booking.paymentMethod === "transfer" ? "Transfer bank" : "E-wallet"}</strong></div>
            <div><span>Nomor WhatsApp</span><strong>{bookingDetails.whatsapp}</strong></div>
          </div>
          <button className="flow-primary-button" onClick={() => navigate("/")}>Kembali ke beranda</button>
        </section>
      </div>
    </main>
  );
}

const Icon = ({ name, size = 18 }) => {
  const paths = {
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    star: <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>,
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.5a5.5 5.5 0 0 0 1.1-8.9Z"/>,
    arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
    menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
    bed: <><path d="M2 4v16M22 20v-8H2M2 12h20M6 12V8h5a3 3 0 0 1 3 3v1"/></>,
    wifi: <><path d="M5 13a10 10 0 0 1 14 0M8 16a6 6 0 0 1 8 0"/><circle cx="12" cy="20" r="1"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
};

function HomePage() {
  const navigate = useNavigate();
  const { user, loading: authLoading, logout } = useAuth();
  const [rooms, setRooms] = useState(initialRooms);
  const [roomsError, setRoomsError] = useState("");
  const [roomsLoading, setRoomsLoading] = useState(true);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const [selectedDuration, setSelectedDuration] = useState("month");
  const selectedRentalOption = rentalOptions.find((option) => option.id === selectedDuration);
  const [location, setLocation] = useState("");
  const [searchDate, setSearchDate] = useState("");
  const [liked, setLiked] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("house-of-sekar-favorites") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch (error) {
      console.error("Gagal memuat kamar favorit.", error);
      return [];
    }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [detailRoom, setDetailRoom] = useState(null);
  const [complaintFiles, setComplaintFiles] = useState([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [toast, setToast] = useState("");
  const [showComplaint, setShowComplaint] = useState(false);
  const [complaintSent, setComplaintSent] = useState(false);
  const [showComplaintHistory, setShowComplaintHistory] = useState(false);
  const [submittedComplaint, setSubmittedComplaint] = useState(null);
  const [complaintHistory, setComplaintHistory] = useState(readComplaintHistory);
  const [historyDetails, setHistoryDetails] = useState([]);
  const [historyError, setHistoryError] = useState("");
  const [complaintSubmitting, setComplaintSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest("/rooms")
      .then((result) => {
        if (active) setRooms(result);
      })
      .catch((error) => {
        if (active) setRoomsError(error.message);
      })
      .finally(() => {
        if (active) setRoomsLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!user && !complaintHistory.length) {
      setHistoryDetails([]);
      setHistoryError("");
      return () => { active = false; };
    }
    const historyRequest = user
      ? apiRequest("/complaints").then(({ complaints }) => complaints)
      : Promise.all(complaintHistory.map((complaint) =>
        apiRequest(`/complaints/${complaint.ticketNumber || complaint.id}`, {
          headers: { "X-Complaint-Token": complaint.accessToken },
        }),
      )).then((results) => results.map(({ complaint }) => complaint));
    historyRequest
      .then((complaints) => {
        if (active) setHistoryDetails(complaints.map((complaint) => ({
          id: complaint.ticket_number,
          name: complaint.reporter_name,
          contact: complaint.contact,
          location: complaint.location,
          category: complaint.category,
          priority: complaint.priority,
          description: complaint.description,
          status: complaint.status,
          createdAt: complaint.created_at,
          attachments: complaint.attachments.map((attachment) => attachment.name),
        })));
      })
      .catch((error) => {
        if (active) setHistoryError(error.message);
      });
    return () => { active = false; };
  }, [complaintHistory, user]);

  const filteredRooms = useMemo(() => {
    const term = location.trim().toLowerCase();
    return term ? rooms.filter((room) => `${room.location} ${room.name}`.toLowerCase().includes(term)) : rooms;
  }, [location]);

  const toggleLiked = (id) => {
    const updated = liked.includes(id) ? liked.filter((item) => item !== id) : [...liked, id];
    setLiked(updated);
    try {
      window.localStorage.setItem("house-of-sekar-favorites", JSON.stringify(updated));
    } catch (error) {
      console.error("Gagal menyimpan kamar favorit.", error);
      setToast("Favorit berubah, tetapi gagal disimpan di perangkat ini.");
      window.setTimeout(() => setToast(""), 3200);
    }
  };

  const getPriceForDuration = (room, stayDuration) => {
    return room.prices[stayDuration];
  };

  const formatPrice = (price) => `Rp ${price.toLocaleString("id-ID")}`;

  const handleComplaintFiles = (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length > 5) {
      setComplaintFiles([]);
      setAttachmentError("Lampiran maksimal 5 file.");
      event.target.value = "";
      return;
    }
    const invalidFile = files.find((file) => {
      const isSupported = file.type.startsWith("image/") || file.type === "application/pdf";
      return !isSupported || file.size > 5 * 1024 * 1024;
    });

    if (invalidFile) {
      setComplaintFiles([]);
      setAttachmentError(`${invalidFile.name} tidak didukung atau ukurannya melebihi 5 MB.`);
      event.target.value = "";
      return;
    }

    setComplaintFiles(files);
    setAttachmentError("");
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setMenuOpen(false);
    document.querySelector("#rooms")?.scrollIntoView({ behavior: "smooth" });
  };

  const showRoomDetails = (room) => {
    setDetailRoom(room);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const beginBooking = (room) => {
    if (authLoading) {
      setToast("Sedang memeriksa status login. Coba tekan Pesan Sekarang lagi sebentar.");
      window.setTimeout(() => setToast(""), 3200);
      return;
    }
    if (!selectedDuration || !room.prices[selectedDuration]) {
      setToast("Silakan pilih durasi sewa terlebih dahulu.");
      window.setTimeout(() => setToast(""), 3200);
      return;
    }

    const booking = {
      roomId: room.id,
      roomName: room.name,
      duration: selectedDuration,
      price: room.prices[selectedDuration],
      checkIn: searchDate,
      image: room.image,
    };
    try {
      window.localStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify(booking));
      const bookingPath = `/booking/${room.id}`;
      if (user) navigate(bookingPath);
      else navigate("/login", { state: { from: { pathname: bookingPath } } });
    } catch (error) {
      console.error("Gagal menyimpan data booking.", error);
      setToast("Data booking tidak dapat disimpan. Coba lagi.");
      window.setTimeout(() => setToast(""), 3200);
    }
  };

  const handleLogout = async () => {
    if (!window.confirm("Yakin ingin logout dari akun House of Sekar?")) return;
    try {
      await logout();
    } catch (error) {
      setToast(error.message);
      window.setTimeout(() => setToast(""), 3200);
    }
  };

  const submitComplaint = async (event) => {
    event.preventDefault();
    if (attachmentError) {
      setToast("Periksa kembali lampiran sebelum mengirim pengaduan.");
      window.setTimeout(() => setToast(""), 3200);
      return;
    }
    const formData = new FormData(event.currentTarget);
    complaintFiles.forEach((file) => formData.append("attachments", file));
    setComplaintSubmitting(true);
    try {
      const result = await apiRequest("/complaints", { method: "POST", body: formData });
      const saved = result.complaint;
      const complaint = {
        id: saved.ticket_number,
        name: saved.reporter_name,
        contact: saved.contact,
        location: saved.location,
        category: saved.category,
        priority: saved.priority,
        description: saved.description,
        attachments: result.attachments,
        createdAt: saved.created_at,
        status: saved.status,
      };
      const historyEntry = {
        id: saved.id,
        ticketNumber: saved.ticket_number,
        accessToken: result.accessToken,
        createdAt: saved.created_at,
      };
      const updatedHistory = [historyEntry, ...complaintHistory];
      window.localStorage.setItem(COMPLAINT_STORAGE_KEY, JSON.stringify(updatedHistory));
      setComplaintHistory(updatedHistory);
      setSubmittedComplaint(complaint);
      setComplaintSent(true);
      setComplaintFiles([]);
      setAttachmentError("");
    } catch (error) {
      setToast(error.message);
      window.setTimeout(() => setToast(""), 4000);
    } finally {
      setComplaintSubmitting(false);
    }
  };

  if (detailRoom) {
    return (
      <main className="room-detail-page">
        <header className="detail-header">
          <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setDetailRoom(null); }}>
            <span className="brand-mark">HS</span>
            <span>House of Sekar</span>
          </a>
          <button className="detail-back" onClick={() => setDetailRoom(null)}><span>←</span> Kembali ke kamar</button>
        </header>

        <div className="room-detail-shell">
          <div className="detail-breadcrumb">
            <button onClick={() => setDetailRoom(null)}>Beranda</button><span>/</span><button onClick={() => setDetailRoom(null)}>Kamar</button><span>/</span><strong>{detailRoom.name}</strong>
          </div>
          <div className="detail-layout">
            <section className="detail-main">
              <div className="detail-image">
                <img src={detailRoom.image} alt={`Interior ${detailRoom.name}`} />
                <span className="room-tag">{detailRoom.tag}</span>
              </div>
              <div className="detail-title-row">
                <div>
                  <p className="eyebrow">{detailRoom.type}</p>
                  <h1>{detailRoom.name}</h1>
                  <p className="detail-location"><Icon name="pin" size={16} /> {detailRoom.location} · {detailRoom.distance}</p>
                </div>
                <span className="detail-rating"><Icon name="star" size={15} /> {detailRoom.rating} <small>ulasan penghuni</small></span>
              </div>

              <span className={`room-status ${detailRoom.status === "Tersedia" ? "available" : "occupied"}`}>{detailRoom.status}</span>
              <p className="detail-description">{detailRoom.description}</p>

              <div className="room-specs">
                <div><span className="spec-icon">↔</span><span><small>Ukuran kamar</small><strong>{detailRoom.size}</strong></span></div>
                <div><span className="spec-icon">⌂</span><span><small>Tempat tidur</small><strong>{detailRoom.bed}</strong></span></div>
                <div><span className="spec-icon"><Icon name="pin" size={17} /></span><span><small>Lokasi</small><strong>{detailRoom.location}</strong></span></div>
              </div>

              <section className="price-plans">
                <p className="eyebrow">PILIH DURASI TINGGAL</p>
                <h2>Harga sewa</h2>
                <div className="price-plans-grid">
                  {rentalOptions.map((option) => (
                    <button
                      className={`price-plan ${option.id === "year" ? "annual-plan" : ""} ${selectedDuration === option.id ? "selected" : ""}`}
                      key={option.id}
                      type="button"
                      aria-pressed={selectedDuration === option.id}
                      onClick={() => setSelectedDuration(option.id)}
                    >
                      <span className="price-plan-heading">
                        <span>{option.period}</span>
                        {selectedDuration === option.id && <span className="selected-badge"><span>✓</span> Dipilih</span>}
                      </span>
                      <strong>{formatPrice(detailRoom.prices[option.id])}</strong>
                      <small>per {option.period}</small>
                      {option.id === "year" && <em>Hemat {formatPrice(detailRoom.annualSaving)}</em>}
                    </button>
                  ))}
                </div>
                <div className="duration-summary" aria-live="polite">
                  <strong>Durasi dipilih: <span>{selectedRentalOption.durationName}</span></strong>
                  <strong>Harga: <span>{formatPrice(detailRoom.prices[selectedDuration])}</span></strong>
                  <strong>Kamar: <span>{detailRoom.name.replace("Kamar ", "")}</span></strong>
                </div>
              </section>

              <section className="amenities-section">
                <p className="eyebrow">YANG TERSEDIA</p>
                <h2>Fasilitas kamar</h2>
                <div className="amenities-grid">
                  {detailRoom.amenities.map((amenity) => (
                    <div className="amenity-item" key={amenity}><span>✓</span>{amenity}</div>
                  ))}
                </div>
              </section>
            </section>

            <aside className="detail-booking-card">
              <p className="eyebrow">MULAI DARI</p>
              <p className="detail-price">{formatPrice(detailRoom.prices[selectedDuration])}<span> /{selectedRentalOption.period}</span></p>
              <p className="price-note">Pilih durasi dan tanggal saat melanjutkan pemesanan.</p>
              <button className="detail-book-button" disabled={detailRoom.status !== "Tersedia"} onClick={() => beginBooking(detailRoom)}>
                {detailRoom.status === "Tersedia"
                  ? "Pesan Sekarang"
                  : "Kamar Sedang Terisi"}
              </button>
              <p className="detail-booking-note">{detailRoom.status === "Tersedia" ? "Belum ada biaya yang dikenakan saat mengajukan." : "Silakan pilih kamar lain atau cek kembali nanti."}</p>
              <button className={liked.includes(detailRoom.id) ? "detail-favorite saved" : "detail-favorite"} onClick={() => toggleLiked(detailRoom.id)}>
                <Icon name="heart" size={16} /> {liked.includes(detailRoom.id) ? "Tersimpan di favorit" : "Simpan ke favorit"}
              </button>
            </aside>
          </div>
        </div>
        {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
      </main>
    );
  }

  if (showComplaintHistory) {
    return (
      <main className="complaint-page">
        <header className="complaint-header">
          <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setShowComplaintHistory(false); setShowComplaint(false); }}>
            <span className="brand-mark">HS</span>
            <span>House of Sekar</span>
          </a>
          <button className="history-new-button" onClick={() => { setShowComplaintHistory(false); setShowComplaint(true); setComplaintSent(false); }}>
            Buat pengaduan
          </button>
        </header>

        <section className="history-shell">
          <div className="history-heading">
            <div>
              <p className="eyebrow">LAYANAN PENGHUNI</p>
              <h1>Riwayat pengaduan</h1>
              <p>Pantau laporan dan perkembangan penanganannya di sini.</p>
            </div>
            <span className="history-count">{historyDetails.length} laporan</span>
          </div>

            {historyError && <p className="flow-error" role="alert">{historyError}</p>}
            {complaintHistory.length === 0 ? (
            <div className="history-empty">
              <span className="history-empty-icon">☷</span>
              <h2>Belum ada pengaduan</h2>
              <p>Pengaduan yang kamu kirim akan tampil di halaman ini.</p>
              <button onClick={() => { setShowComplaintHistory(false); setShowComplaint(true); setComplaintSent(false); }}>Buat pengaduan pertama</button>
            </div>
          ) : historyDetails.length === 0 && !historyError ? (
            <p className="history-note">Memuat riwayat pengaduan...</p>
          ) : (
            <div className="history-list">
              {historyDetails.map((complaint) => (
                <article className="history-card" key={complaint.id}>
                  <div className="history-card-top">
                    <div>
                      <span className="history-category">{complaint.category}</span>
                      <h2>{complaint.location}</h2>
                    </div>
                    <span className={`status-pill ${complaint.status === "Selesai" ? "status-done" : ""}`}>{complaint.status}</span>
                  </div>
                  <div className="history-meta">
                    <span>#{complaint.id}</span>
                    <span>{new Date(complaint.createdAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</span>
                    <span>Prioritas {complaint.priority}</span>
                  </div>
                  <details>
                    <summary>Lihat detail laporan</summary>
                    <p>{complaint.description}</p>
                    <span>Dilaporkan oleh {complaint.name} · Kontak: {complaint.contact}</span>
                    {complaint.attachments?.length > 0 && <span className="history-attachments">Lampiran: {complaint.attachments.join(", ")}</span>}
                  </details>
                </article>
              ))}
            </div>
          )}
          <p className="history-note">Riwayat akun tersinkron; pengaduan tamu tersimpan di browser ini.</p>
        </section>
      </main>
    );
  }

  if (showComplaint) {
    return (
      <main className="complaint-page">
        <header className="complaint-header">
          <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setShowComplaint(false); }}>
            <span className="brand-mark">HS</span>
            <span>House of Sekar</span>
          </a>
          <div className="complaint-header-actions">
            <button className="history-link" onClick={() => setShowComplaintHistory(true)}>Riwayat saya</button>
            <button className="login-back complaint-back" onClick={() => setShowComplaint(false)}>
              <span>←</span> Kembali
            </button>
          </div>
        </header>

        <section className="complaint-shell">
          <aside className="complaint-intro">
            <p className="eyebrow">LAYANAN PENGHUNI</p>
            <h1>Adukan dengan<br /><em>mudah dan cepat.</em></h1>
            <p>Ceritakan kendala yang kamu alami. Tim kami akan meninjau laporanmu dan memberikan pembaruan.</p>
            <div className="support-card">
              <span className="support-icon">24</span>
              <div>
                <strong>Pusat bantuan</strong>
                <p>Respons rata-rata 2 x 24 jam</p>
              </div>
            </div>
          </aside>

          {complaintSent ? (
            <section className="complaint-success">
              <span className="success-mark">✓</span>
              <p className="eyebrow">LAPORAN TERKIRIM</p>
              <h2>Pengaduan berhasil dikirim</h2>
              <p>Nomor tiket: <strong>#{submittedComplaint?.id}</strong></p>
              <p className="success-copy">Tim House of Sekar akan menghubungi kamu melalui email atau WhatsApp.</p>
              <button onClick={() => setShowComplaintHistory(true)}>Lihat riwayat pengaduan</button>
              <button className="secondary-success" onClick={() => { setShowComplaint(false); setComplaintSent(false); }}>Kembali ke beranda</button>
              <button className="secondary-success" onClick={() => setComplaintSent(false)}>Buat pengaduan baru</button>
            </section>
          ) : (
            <form className="complaint-form" onSubmit={submitComplaint}>
              <div className="complaint-form-heading">
                <div>
                  <p className="eyebrow">FORMULIR PENGADUAN</p>
                  <h2>Detail kendala</h2>
                </div>
                <span>Semua bidang bertanda * wajib diisi</span>
              </div>

              <div className="complaint-row">
                <label>Nama lengkap *
                  <input name="name" type="text" placeholder="Masukkan nama kamu" required />
                </label>
                <label>Email / No. telepon *
                  <input name="contact" type="text" placeholder="Kontak yang dapat dihubungi" required />
                </label>
              </div>

              <div className="complaint-row">
                <label>Kamar atau lokasi *
                  <input name="location" type="text" placeholder="Contoh: Kamar Mawar, Margonda" required />
                </label>
                <label>Kategori pengaduan *
                  <select name="category" required defaultValue="">
                    <option value="" disabled>Pilih kategori</option>
                    <option>Fasilitas kamar</option>
                    <option>Keamanan</option>
                    <option>Listrik atau air</option>
                    <option>Internet</option>
                    <option>Kebersihan</option>
                    <option>Lainnya</option>
                  </select>
                </label>
              </div>

              <fieldset className="priority-field">
                <legend>Tingkat prioritas *</legend>
                <div>
                  {["Rendah", "Sedang", "Tinggi"].map((priority, index) => (
                    <label key={priority}>
                      <input type="radio" name="priority" value={priority} defaultChecked={index === 1} />
                      <span>{priority}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label>Uraikan kendala *
                <textarea name="description" rows="5" placeholder="Tuliskan kronologi atau detail masalah yang kamu alami..." required />
              </label>

              <label className="upload-field">
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,.pdf" multiple onChange={handleComplaintFiles} />
                <span className="upload-icon">＋</span>
                <span>
                  <strong>{complaintFiles.length ? `${complaintFiles.length} lampiran dipilih` : "Unggah foto atau dokumen"}</strong>
                  <small>{complaintFiles.length ? complaintFiles.map((file) => file.name).join(", ") : "PNG, JPG, atau PDF · Maks. 5 MB per file"}</small>
                  {attachmentError && <small className="attachment-error" role="alert">{attachmentError}</small>}
                </span>
              </label>

              <button className="complaint-submit" type="submit" disabled={complaintSubmitting}>
                {complaintSubmitting ? "Mengirim..." : "Kirim pengaduan"} <Icon name="arrow" size={16} />
              </button>
            </form>
          )}
        </section>
        {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
      </main>
    );
  }

  return (
    <>
      <header className="nav">
        <a className="brand" href="#" aria-label="House of Sekar">
          <span className="brand-mark">HS</span>
          <span>House of Sekar</span>
        </a>
        <nav className={menuOpen ? "nav-links open" : "nav-links"}>
          <a href="#rooms" onClick={() => setMenuOpen(false)}>Temukan Kamar</a>
          <a href="#facilities" onClick={() => setMenuOpen(false)}>Fasilitas</a>
          <button className="nav-complaint" onClick={() => { setMenuOpen(false); setShowComplaint(true); setComplaintSent(false); }}>Pengaduan</button>
          <button className="nav-history" onClick={() => { setMenuOpen(false); setShowComplaintHistory(true); }}>Riwayat</button>
          <a href="#about" onClick={() => setMenuOpen(false)}>Tentang Kami</a>
          <button className="mobile-login" onClick={() => { setMenuOpen(false); user ? handleLogout() : navigate("/login"); }}>
            {user ? "Keluar" : "Login"}
          </button>
          {!user && <button className="mobile-login mobile-register" onClick={() => { setMenuOpen(false); navigate("/register"); }}>Register</button>}
          {user && <>
            {user.role === "admin" && <button className="nav-history" onClick={() => { setMenuOpen(false); navigate("/admin"); }}>Admin</button>}
            <button className="nav-history" onClick={() => { setMenuOpen(false); navigate("/profile"); }}>Profil Saya</button>
            <button className="nav-history" onClick={() => { setMenuOpen(false); navigate("/my-booking"); }}>Pesanan Saya</button>
          </>}
        </nav>
        <div className="nav-actions">
          {user ? (
            <>
              <span className="nav-user-name">{user.name}</span>
              {user.role === "admin" && <button className="text-button" onClick={() => navigate("/admin")}>Admin</button>}
              <button className="text-button" onClick={() => navigate("/profile")}>Profil Saya</button>
              <button className="text-button" onClick={() => navigate("/my-booking")}>Pesanan Saya</button>
              <button className="outline-button" onClick={handleLogout}>Logout</button>
            </>
          ) : (
            <>
              <button className="text-button" onClick={() => navigate("/login")}>Login</button>
              <button className="outline-button" onClick={() => navigate("/register")}>Register</button>
            </>
          )}
          <button className="menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Buka menu">
            <Icon name="menu" />
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">TEMPAT TINGGAL YANG TENANG</p>
            <h1>Tinggal nyaman,<br /><em>seperti di rumah.</em></h1>
            <p className="hero-text">Temukan kamar pilihan dengan suasana hangat, fasilitas lengkap, dan lokasi yang mudah dijangkau.</p>

            <form className="search-card" onSubmit={submitSearch}>
              <div className="field location-field">
                <label>Lokasi</label>
                <div className="input-wrap">
                  <Icon name="pin" size={17} />
                  <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Cari kota atau daerah" />
                </div>
              </div>
              <div className="field">
                <label>Mulai menginap</label>
                <div className="input-wrap">
                  <Icon name="calendar" size={17} />
                  <input type="date" min={today} value={searchDate} onChange={(event) => setSearchDate(event.target.value)} aria-label="Pilih tanggal mulai menginap" />
                </div>
              </div>
              <button className="search-button" type="submit" aria-label="Cari kamar">
                <Icon name="search" />
              </button>
            </form>

            <div className="duration-row">
              <span>Tinggal:</span>
              {rentalOptions.map((option) => (
              <button key={option.id} type="button" className={selectedDuration === option.id ? "active" : ""} aria-pressed={selectedDuration === option.id} onClick={() => setSelectedDuration(option.id)}>{option.label}</button>
              ))}
            </div>
          </div>

          <div className="hero-visual">
            <div className="arch-image">
              <img src="https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1100&q=90" alt="Interior kamar yang hangat dan nyaman" />
            </div>
            <div className="leaf-decoration" aria-hidden="true">❋</div>
          </div>
        </section>

        <section className="rooms-section" id="rooms">
          <div className="section-heading">
            <div>
              <p className="eyebrow">PILIHAN TERBAIK</p>
              <h2>Kamar pilihan untukmu</h2>
            </div>
          </div>

          {roomsError && (
            <p className="flow-error" role="alert">
              {roomsError} Katalog awal tetap ditampilkan; data terbaru memerlukan konfigurasi Supabase.
            </p>
          )}
          {roomsLoading && <p role="status">Memuat daftar kamar...</p>}
          <div className="room-grid">
            {filteredRooms.map((room) => (
              <article className="room-card" key={room.id}>
                <div className="room-image">
                  <img src={room.image} alt={room.name} />
                  <span className="room-tag">{room.tag}</span>
                  <button className={liked.includes(room.id) ? "heart-button liked" : "heart-button"} onClick={() => toggleLiked(room.id)} aria-label={liked.includes(room.id) ? `Hapus ${room.name} dari favorit` : `Simpan ${room.name} ke favorit`} aria-pressed={liked.includes(room.id)}>
                    <Icon name="heart" size={17} />
                  </button>
                </div>
                <div className="room-info">
                  <div className="room-title-row">
                    <div>
                      <p>{room.type}</p>
                      <h3>{room.name}</h3>
                    </div>
                    <span className="rating"><Icon name="star" size={13} /> {room.rating}</span>
                  </div>
                  <div className="room-location"><Icon name="pin" size={14} /> {room.location} · {room.distance}</div>
                  <div className="room-footer">
                    <p><strong>{formatPrice(getPriceForDuration(room, selectedDuration))}</strong><span> /{selectedRentalOption.period}</span></p>
                    <button onClick={() => showRoomDetails(room)}>Lihat detail <Icon name="arrow" size={15} /></button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {!roomsLoading && !roomsError && filteredRooms.length === 0 && <div className="empty-state">Belum ada kamar di lokasi tersebut.</div>}
        </section>

        <section className="facilities" id="facilities">
          <p className="eyebrow">KENYAMANAN TANPA KOMPROMI</p>
          <h2>Semua yang kamu butuhkan,<br />telah tersedia</h2>
          <div className="facility-grid">
            <div><span><Icon name="wifi" /></span><strong>Wi-Fi cepat</strong><p>Koneksi stabil untuk bekerja dan belajar.</p></div>
            <div><span><Icon name="bed" /></span><strong>Kamar siap huni</strong><p>Dilengkapi furnitur dan peralatan dasar.</p></div>
            <div><span>✦</span><strong>Lingkungan aman</strong><p>Area terjaga dan pengelolaan profesional.</p></div>
          </div>
        </section>
      </main>

      <footer id="about">
        <a className="brand" href="#"><span className="brand-mark">HS</span><span>House of Sekar</span></a>
        <p>Tempat singgah yang nyaman, aman, dan terasa seperti rumah.</p>
        <span>© 2026 House of Sekar</span>
      </footer>

      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<AuthenticationPage mode="login" />} />
          <Route path="/register" element={<AuthenticationPage mode="register" />} />
          <Route path="/booking" element={<ProtectedRoute><BookingIndexRedirect /></ProtectedRoute>} />
          <Route path="/booking/:roomId" element={<ProtectedRoute><BookingPage /></ProtectedRoute>} />
          <Route path="/checkout" element={<ProtectedRoute><CheckoutPage /></ProtectedRoute>} />
          <Route path="/payment" element={<ProtectedRoute><CheckoutPage /></ProtectedRoute>} />
          <Route path="/my-booking" element={<ProtectedRoute><MyBookingsPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/confirmation" element={<ProtectedRoute><ConfirmationPage /></ProtectedRoute>} />
          <Route path="/admin/*" element={<AdminRoute />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <AuthNotice />
      </AuthProvider>
    </BrowserRouter>
  );
}

createRoot(document.getElementById("root")).render(<App />);
