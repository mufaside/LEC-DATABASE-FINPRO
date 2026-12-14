import React, { createContext, lazy, Suspense, useContext, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { appRequest, uploadProfilePhoto } from "./supabaseData.js";
import { isDemoMode } from "./demoMode.js";
import { getDemoSession, loginDemoAdmin, loginDemoUser, logoutDemoUser, registerDemoUser } from "./demoStore.js";
import { initialRooms } from "./roomCatalog.js";
import { requireSupabase, setSupabaseSessionPersistence } from "./supabase.js";
import "./styles.css";

const AdminDashboard = lazy(() => import("./AdminDashboard.jsx"));
const House3D = lazy(() => import("./House3D.jsx"));

const rentalOptions = [
  { id: "day", label: "Per hari", period: "hari", durationName: "Harian" },
  { id: "week", label: "Per minggu", period: "minggu", durationName: "Mingguan" },
  { id: "month", label: "Per bulan", period: "bulan", durationName: "Bulanan" },
  { id: "year", label: "Per tahun", period: "tahun", durationName: "Tahunan" },
];

const BOOKING_STORAGE_KEY = isDemoMode ? "house-of-sekar-demo-booking" : "house-of-sekar-booking";
const COMPLAINT_STORAGE_KEY = isDemoMode ? "house-of-sekar-demo-complaints" : "house-of-sekar-complaints";
const complaintStatusLabels = { pending: "Menunggu", in_progress: "Diproses", completed: "Selesai", Diproses: "Diproses", Selesai: "Selesai", Ditolak: "Ditolak" };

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

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error("Foto profil tidak dapat dibaca."));
    reader.onerror = () => reject(new Error("Foto profil tidak dapat dibaca."));
    reader.readAsDataURL(file);
  });
}

const OAUTH_NEXT_STORAGE_KEY = "house-of-sekar-oauth-next";

const GoogleLogo = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29v-3.1H1.29a12 12 0 0 0 0 10.78l4-3.1Z" />
    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76Z" />
  </svg>
);

const AuthContext = createContext(null);

function mapAuthUser(user) {
  return {
    id: user.id,
    name: user.fullName,
    email: user.email,
    phone: user.whatsapp || "",
    role: user.role || "tenant",
    gender: user.gender || "",
    birthDate: user.birthDate || "",
    nik: user.nik || "",
    occupation: user.occupation || "",
    address: user.address || "",
    city: user.city || "",
    emergencyName: user.emergencyName || "",
    emergencyRelationship: user.emergencyRelationship || "",
    emergencyPhone: user.emergencyPhone || "",
    profilePhoto: user.profilePhoto || "",
  };
}

async function loadProfile(client, authUser) {
  const { data: profile, error } = await client.from("profiles")
    .select("id,full_name,email,whatsapp,gender,birth_date,nik,occupation,address,city,emergency_name,emergency_relationship,emergency_phone,profile_photo,role,is_active")
    .eq("id", authUser.id)
    .single();
  if (error) throw new Error(error.message);
  if (!profile.is_active) throw new Error("Akun ini sudah dinonaktifkan.");
  return mapAuthUser({
    id: profile.id,
    fullName: profile.full_name,
    email: profile.email,
    whatsapp: profile.whatsapp,
    gender: profile.gender,
    birthDate: profile.birth_date,
    nik: profile.nik?.trim(),
    occupation: profile.occupation,
    address: profile.address,
    city: profile.city,
    emergencyName: profile.emergency_name,
    emergencyRelationship: profile.emergency_relationship,
    emergencyPhone: profile.emergency_phone,
    profilePhoto: profile.profile_photo,
    role: profile.role,
  });
}

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (isDemoMode) {
      try {
        setUser(getDemoSession());
      } catch (error) {
        setNotice(error.message);
      } finally {
        setLoading(false);
      }
      return undefined;
    }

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
    if (isDemoMode) {
      const demoUser = mode === "demo-admin"
        ? loginDemoAdmin()
        : mode === "register"
          ? await registerDemoUser(formValues)
          : await loginDemoUser(formValues);
      setUser(demoUser);
      setNotice(mode === "demo-admin" ? "Masuk sebagai Admin Demo." : mode === "register" ? "Akun demo berhasil dibuat." : "Berhasil login.");
      return true;
    }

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

  const signInWithGoogle = async (redirectPath = "/") => {
    if (isDemoMode) {
      throw new Error("Login Google hanya tersedia saat terhubung ke Supabase (VITE_DEMO_MODE=false).");
    }
    const client = requireSupabase();
    setSupabaseSessionPersistence(true);
    try {
      if (redirectPath && redirectPath !== "/") {
        window.sessionStorage.setItem(OAUTH_NEXT_STORAGE_KEY, redirectPath);
      } else {
        window.sessionStorage.removeItem(OAUTH_NEXT_STORAGE_KEY);
      }
    } catch {}
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) throw new Error(error.message);
  };

  const logout = async () => {
    if (isDemoMode) {
      logoutDemoUser();
      setUser(null);
      setNotice("Kamu berhasil logout dari mode demo.");
      return;
    }

    const { error } = await requireSupabase().auth.signOut();
    if (error) throw new Error(error.message);
    setUser(null);
    setNotice("Kamu berhasil logout.");
  };

  const updateUserProfile = (profile) => {
    setUser((current) => current ? {
      ...current,
      name: profile.fullName || current.name,
      phone: profile.whatsapp ?? current.phone,
      gender: profile.gender || "",
      birthDate: profile.birthDate || "",
      nik: profile.nik || "",
      occupation: profile.occupation || "",
      address: profile.address || "",
      city: profile.city || "",
      emergencyName: profile.emergencyName || "",
      emergencyRelationship: profile.emergencyRelationship || "",
      emergencyPhone: profile.emergencyPhone || "",
      profilePhoto: profile.profilePhoto || "",
    } : current);
  };

  return (
    <AuthContext.Provider value={{ user, loading, notice, setNotice, authenticate, signInWithGoogle, logout, updateUserProfile }}>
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
  const { user, loading, notice, setNotice } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("error_description") || params.get("error");
    if (oauthError) {
      setNotice(`Login Google gagal: ${oauthError}`);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [setNotice]);

  useEffect(() => {
    if (loading || !user) return;
    try {
      const nextPath = window.sessionStorage.getItem(OAUTH_NEXT_STORAGE_KEY);
      if (nextPath && nextPath.startsWith("/")) {
        window.sessionStorage.removeItem(OAUTH_NEXT_STORAGE_KEY);
        navigate(nextPath, { replace: true });
      }
    } catch {}
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 3800);
    return () => window.clearTimeout(timer);
  }, [notice, setNotice]);
  return notice ? <div className="toast" role="status" aria-live="polite">{notice}</div> : null;
}

function formatAuthenticationError(error) {
  const message = typeof error?.message === "string" ? error.message : "Autentikasi gagal.";
  const lower = message.toLowerCase();
  if (lower.includes("email rate limit exceeded")) {
    return "Batas pengiriman email pendaftaran Supabase tercapai. Tunggu sebelum mencoba lagi atau konfigurasi SMTP khusus di Supabase. Jika akun sudah dibuat, coba login.";
  }
  if (lower.includes("provider is not enabled") || lower.includes("unsupported provider")) {
    return "Login Google belum diaktifkan di Supabase Dashboard (Authentication → Sign In / Providers → Google).";
  }
  return message;
}

function AuthenticationPage({ mode }) {
  const { user, loading, authenticate, signInWithGoogle } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isRegister = mode === "register";
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const destination = location.state?.from?.pathname?.startsWith("/")
    ? `${location.state.from.pathname}${location.state.from.search || ""}`
    : "/";

  useEffect(() => {
    if (!loading && user) navigate(destination, { replace: true });
  }, [destination, loading, navigate, user]);

  const handleGoogleLogin = async () => {
    setGoogleSubmitting(true);
    setErrorMessage("");
    try {
      await signInWithGoogle(destination);
    } catch (error) {
      setErrorMessage(formatAuthenticationError(error));
      setGoogleSubmitting(false);
    }
  };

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
      setErrorMessage(formatAuthenticationError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoAdminLogin = async () => {
    setSubmitting(true);
    setErrorMessage("");
    try {
      await authenticate("demo-admin", {});
      navigate(destination === "/" ? "/admin" : destination, { replace: true });
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <header className="login-topbar">
        <button className="login-back" onClick={() => navigate("/")} aria-label="Kembali ke beranda">
          <span>←</span> Beranda
        </button>
        <a className="brand login-brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>
          <span className="brand-mark">HS</span><span>House of Sekar</span>
        </a>
        <span className="login-top-spacer" aria-hidden="true" />
      </header>

      <section className="login-stage">
        <div className="login-card">
          <div className="auth-mode-tabs" role="tablist" aria-label="Pilih mode akun">
            <button
              type="button"
              role="tab"
              aria-selected={!isRegister}
              className={!isRegister ? "active" : ""}
              onClick={() => navigate("/login", { state: location.state, replace: true })}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRegister}
              className={isRegister ? "active" : ""}
              onClick={() => navigate("/register", { state: location.state, replace: true })}
            >
              Daftar
            </button>
          </div>

          <div className="login-content">
            <p className="eyebrow">{isRegister ? "AKUN BARU" : "SELAMAT DATANG KEMBALI"}</p>
            <h1>{isRegister ? "Buat akun baru" : "Masuk ke akunmu"}</h1>
            <p className="login-description">Kelola pemesanan kamar dan temukan tempat singgah favoritmu.</p>
            {isDemoMode && <p className="demo-mode-note">Mode demo lokal: akun dan data hanya tersimpan di browser ini.</p>}
            {errorMessage && <p className="flow-error" role="alert">{errorMessage}</p>}

            <button
              className="google-auth-button"
              type="button"
              onClick={handleGoogleLogin}
              disabled={submitting || googleSubmitting || loading}
            >
              <GoogleLogo size={18} />
              <span>{googleSubmitting ? "Mengarahkan ke Google..." : isRegister ? "Daftar dengan Google" : "Masuk dengan Google"}</span>
            </button>

            <div className="auth-divider" aria-hidden="true"><span>atau dengan email</span></div>

            <form className="login-form" onSubmit={handleSubmit}>
              {isRegister && (
                <>
                  <label>Nama Lengkap
                    <input name="fullName" autoComplete="name" maxLength="150" placeholder="Nama lengkapmu" required />
                  </label>
                  <label>Email
                    <input name="email" type="email" autoComplete="email" maxLength="254" placeholder="nama@email.com" required />
                  </label>
                  <label>Nomor WhatsApp
                    <input name="whatsapp" type="tel" inputMode="numeric" pattern="[0-9]{8,15}" autoComplete="tel" placeholder="081234567890" required />
                  </label>
                </>
              )}
              {!isRegister && (
                <label>Email
                  <input name="identifier" type="email" autoComplete="email" placeholder="nama@email.com" required />
                </label>
              )}
              <label>Password
                <div className="password-input">
                  <input
                    name="password"
                    type={showPassword ? "text" : "password"}
                    minLength={isRegister ? 8 : undefined}
                    autoComplete={isRegister ? "new-password" : "current-password"}
                    placeholder="Masukkan kata sandi"
                    required
                  />
                  <button type="button" onClick={() => setShowPassword((visible) => !visible)}>
                    {showPassword ? "Tutup" : "Lihat"}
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
                    placeholder="Ulangi kata sandi"
                    required
                  />
                </label>
              ) : (
                <label className="remember-option auth-remember">
                  <input name="rememberMe" type="checkbox" value="true" />
                  <span>Ingat saya di perangkat ini</span>
                </label>
              )}
              <button className="login-submit" type="submit" disabled={submitting || loading}>
                {submitting ? "Memproses..." : isRegister ? "Buat Akun" : "Masuk"}
              </button>
              {!isRegister && isDemoMode && (
                <button className="login-submit demo-admin-login" type="button" onClick={handleDemoAdminLogin} disabled={submitting || loading}>
                  Masuk sebagai Admin Demo
                </button>
              )}
            </form>
          </div>
        </div>
        <p className="login-footnote">Tempat yang terasa seperti rumah, dari hari pertama kamu tiba.</p>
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
        const destinations = ["/rooms", booking?.roomId ? `/booking/${booking.roomId}` : "/rooms", "/checkout", "/confirmation"];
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
  const { user } = useAuth();
  const [booking, setBooking] = useState(readBooking);
  const isSavedBooking = ["data_complete", "awaiting_payment", "accepted", "active", "confirmed"].includes(booking?.status);
  const [customer, setCustomer] = useState(() => ({
    fullName: user?.name || "",
    whatsapp: user?.phone || "",
    email: user?.email || "",
  }));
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

  useEffect(() => {
    if (!user || isSavedBooking) return undefined;
    let active = true;
    apiRequest("/profile")
      .then(({ profile }) => {
        if (!active) return;
        setCustomer({
          fullName: profile.fullName || user.name || "",
          whatsapp: profile.whatsapp || user.phone || "",
          email: profile.email || user.email || "",
          gender: profile.gender || "",
          birthDate: profile.birthDate || "",
          nik: profile.nik || "",
          address: profile.address || "",
          occupation: profile.occupation || "",
          emergencyName: profile.emergencyName || "",
          emergencyPhone: profile.emergencyPhone || "",
        });
      })
      .catch((error) => {
        if (active) setErrorMessage(error.message);
      });
    return () => { active = false; };
  }, [isSavedBooking, user]);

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
    <div className="page-shell">
      <SiteHeader />
      <main className="booking-flow-page has-site-nav">
        <section className="flow-container account-page">
          <div className="page-intro-row">
            <div>
              <p className="eyebrow">AKUN SAYA</p>
              <h1>Pesanan Saya</h1>
            </div>
            <button className="flow-primary-button" type="button" onClick={() => navigate("/rooms")}>
              Pesan Kamar Baru <Icon name="arrow" size={15} />
            </button>
          </div>
          {loading && <p role="status">Memuat daftar pesanan...</p>}
          {errorMessage && <p className="flow-error" role="alert">{errorMessage}</p>}
          {!loading && !errorMessage && bookings.length === 0 && (
            <div className="booking-empty-state">
              <h2>Belum ada pesanan</h2>
              <p>Pesanan kamar kamu akan muncul di sini setelah mengajukan pemesanan.</p>
              <button className="flow-primary-button" onClick={() => navigate("/rooms")}>Pilih Kamar</button>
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
      <SiteFooter />
    </div>
  );
}

function profileDefaults(user) {
  return {
    fullName: user?.name || "",
    email: user?.email || "",
    whatsapp: user?.phone || "",
    gender: "",
    birthDate: "",
    nik: "",
    occupation: "",
    address: "",
    city: "",
    emergencyName: "",
    emergencyRelationship: "",
    emergencyPhone: "",
    profilePhoto: "",
  };
}

function ProfilePage() {
  const { user, logout, updateUserProfile } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(() => profileDefaults(user));
  const [draft, setDraft] = useState(() => profileDefaults(user));
  const [emergencyDraft, setEmergencyDraft] = useState({ emergencyName: "", emergencyPhone: "" });
  const [activeSection, setActiveSection] = useState("profile");
  const [isEditing, setIsEditing] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [profileLoading, setProfileLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [toast, setToast] = useState("");
  const [bookings, setBookings] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [favoriteIds] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("house-of-sekar-favorites") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch (error) {
      console.error("Gagal memuat kamar favorit.", error);
      return [];
    }
  });
  const [tabLoading, setTabLoading] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState(null);
  const [passwordDraft, setPasswordDraft] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [passwordVisible, setPasswordVisible] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest("/profile")
      .then(({ profile: saved }) => {
        if (!active) return;
        const nextProfile = { ...profileDefaults(user), ...saved };
        setProfile(nextProfile);
        setDraft(nextProfile);
        setEmergencyDraft({
          emergencyName: nextProfile.emergencyName,
          emergencyPhone: nextProfile.emergencyPhone,
        });
      })
      .catch((error) => {
        if (active) setErrorMessage(error.message);
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => { active = false; };
  }, [user, updateUserProfile]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!["bookings", "favorites", "complaints"].includes(activeSection)) return undefined;
    let active = true;
    setTabLoading(true);
    setErrorMessage("");
    const request = activeSection === "bookings"
      ? apiRequest("/bookings").then(({ bookings: saved }) => { if (active) setBookings(saved); })
      : activeSection === "complaints"
        ? apiRequest("/complaints").then(({ complaints: saved }) => { if (active) setComplaints(saved); })
        : apiRequest("/rooms").then((result) => { if (active) setRooms(Array.isArray(result) ? result : result.rooms); });
    request
      .catch((error) => { if (active) setErrorMessage(error.message); })
      .finally(() => { if (active) setTabLoading(false); });
    return () => { active = false; };
  }, [activeSection]);

  const completionFields = [
    ["Nama lengkap", profile.fullName],
    ["Email", profile.email],
    ["WhatsApp", profile.whatsapp],
    ["Jenis kelamin", profile.gender],
    ["Tanggal lahir", profile.birthDate],
    ["NIK", profile.nik],
    ["Pekerjaan", profile.occupation],
    ["Alamat asal", profile.address],
    ["Kota asal", profile.city],
    ["Kontak darurat", profile.emergencyName],
    ["Hubungan kontak darurat", profile.emergencyRelationship],
    ["Nomor kontak darurat", profile.emergencyPhone],
  ];
  const completedFields = completionFields.filter(([, value]) => String(value || "").trim()).length;
  const completionPercent = Math.round((completedFields / completionFields.length) * 100);
  const profileTabs = [
    ["profile", "Profil Saya"],
    ["bookings", "Riwayat Booking"],
    ["favorites", "Favorit"],
    ["complaints", "Pengaduan Saya"],
    ["settings", "Pengaturan Akun"],
  ];
  const today = new Date().toISOString().slice(0, 10);
  const handleProfileChange = (event) => {
    const { name, value } = event.target;
    setDraft((current) => ({ ...current, [name]: value }));
  };
  const handleEmergencyChange = (event) => {
    const { name, value } = event.target;
    setEmergencyDraft((current) => ({ ...current, [name]: value }));
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setBusy("profile");
    setErrorMessage("");
    try {
      let profilePhoto = profile.profilePhoto;
      if (photoFile) {
        if (photoFile.size > 2 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(photoFile.type)) {
          throw new Error("Foto profil harus JPG, PNG, atau WebP dan maksimal 2 MB.");
        }
        profilePhoto = isDemoMode ? await readFileAsDataUrl(photoFile) : await uploadProfilePhoto(photoFile);
      }
      const payload = { ...draft, ...emergencyDraft, profilePhoto };
      const { profile: saved } = await apiRequest("/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setProfile(saved);
      setDraft(saved);
      setEmergencyDraft({ emergencyName: saved.emergencyName, emergencyPhone: saved.emergencyPhone });
      updateUserProfile(saved);
      setPhotoFile(null);
      setIsEditing(false);
      setToast("Profil berhasil diperbarui");
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy("");
    }
  };

  const saveEmergencyContact = async (event) => {
    event.preventDefault();
    setBusy("emergency");
    setErrorMessage("");
    try {
      const payload = { ...profile, ...draft, ...emergencyDraft };
      const { profile: saved } = await apiRequest("/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setProfile(saved);
      setDraft(saved);
      setEmergencyDraft({ emergencyName: saved.emergencyName, emergencyPhone: saved.emergencyPhone });
      updateUserProfile(saved);
      setToast("Kontak darurat berhasil disimpan.");
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy("");
    }
  };

  const handlePhotoChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setErrorMessage("Foto profil harus JPG, PNG, atau WebP dan maksimal 2 MB.");
      event.target.value = "";
      return;
    }
    setErrorMessage("");
    setPhotoFile(file);
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    if (passwordDraft.newPassword.length < 8) {
      setErrorMessage("Password baru minimal 8 karakter.");
      return;
    }
    if (passwordDraft.newPassword !== passwordDraft.confirmPassword) {
      setErrorMessage("Konfirmasi password baru tidak sama.");
      return;
    }
    setBusy("password");
    setErrorMessage("");
    try {
      await apiRequest("/profile/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: passwordDraft.currentPassword,
          newPassword: passwordDraft.newPassword,
        }),
      });
      setPasswordDraft({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setToast("Password berhasil diperbarui.");
    } catch (error) {
      setErrorMessage(error.message);
    } finally {
      setBusy("");
    }
  };

  const handleLogout = async () => {
    if (!window.confirm("Yakin ingin logout dari akun House of Sekar?")) return;
    try {
      await logout();
      navigate("/", { replace: true });
    } catch (error) {
      setErrorMessage(error.message);
    }
  };

  const statusLabels = {
    pending: "Menunggu",
    data_complete: "Menunggu",
    awaiting_payment: "Menunggu",
    awaiting_verification: "Menunggu",
    paid: "Menunggu",
    accepted: "Diterima",
    active: "Diterima",
    confirmed: "Diterima",
    rejected: "Ditolak",
    cancelled: "Ditolak",
    completed: "Selesai",
  };
  const favoriteRooms = rooms.filter((room) => favoriteIds.includes(room.id) || favoriteIds.includes(String(room.id)));
  const selectedBooking = bookings.find((booking) => booking.id === selectedBookingId);

  return (
    <div className="page-shell">
      <SiteHeader />
      <main className="booking-flow-page profile-page has-site-nav">
        <section className="flow-container account-page">
        <p className="eyebrow">AKUN SAYA</p>
        <h1>Pusat Profil</h1>
        <div className="profile-layout">
          <aside className="profile-sidebar" aria-label="Navigasi profil">
            <div className="profile-sidebar-user">
              <span className="profile-sidebar-avatar">{profile.fullName?.slice(0, 1) || "U"}</span>
              <div><strong>{profile.fullName || "Pengguna"}</strong><small>{profile.email || "Email belum tersedia"}</small></div>
            </div>
            <nav className="profile-navigation">
              {profileTabs.map(([id, label]) => (
                <button key={id} type="button" className={activeSection === id ? "active" : ""} aria-current={activeSection === id ? "page" : undefined} onClick={() => setActiveSection(id)}>
                  {label}
                </button>
              ))}
              <button type="button" className="profile-logout" onClick={handleLogout}>Logout</button>
            </nav>
          </aside>

          <div className="profile-main">
            {errorMessage && <p className="flow-error" role="alert">{errorMessage}</p>}
            {profileLoading && <p role="status">Memuat data profil...</p>}

            {!profileLoading && activeSection === "profile" && (
              <>
                <section className="profile-completion profile-panel">
                  <div className="profile-completion-heading">
                    <div><p className="eyebrow">KELENGKAPAN PROFIL</p><h2>{completionPercent}% Lengkap</h2></div>
                    <strong>{completedFields}/{completionFields.length}</strong>
                  </div>
                  <div className="profile-progress-track"><span style={{ width: `${completionPercent}%` }} /></div>
                  <div className="profile-checklist">
                    {completionFields.map(([label, value]) => <span className={value ? "complete" : ""} key={label}>{value ? "✓" : "○"} {label}</span>)}
                  </div>
                  <p>Lengkapi profil agar data pemesan terisi otomatis saat booking.</p>
                </section>

                <form className="profile-panel profile-form" onSubmit={saveProfile}>
                  <div className="profile-panel-heading">
                    <div><p className="eyebrow">DATA PRIBADI</p><h2>Informasi profil</h2></div>
                    {!isEditing && <button className="flow-back-button" type="button" onClick={() => { setDraft(profile); setIsEditing(true); }}>Edit Profil</button>}
                  </div>
                  <div className="profile-photo-row">
                    {photoPreview || profile.profilePhoto
                      ? <img className="profile-avatar" src={photoPreview || profile.profilePhoto} alt="Foto profil" />
                      : <div className="profile-avatar profile-avatar-fallback" aria-label="Foto profil belum diatur">{profile.fullName?.slice(0, 1) || "U"}</div>}
                    <div><strong>Foto Profil</strong><small>JPG, PNG, atau WebP · Maks. 2 MB</small>
                      {isEditing && <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} aria-label="Pilih foto profil" />}
                    </div>
                  </div>
                  <div className="profile-form-grid">
                    <label>Nama Lengkap
                      <input name="fullName" value={draft.fullName} onChange={handleProfileChange} placeholder="Masukkan nama lengkap" disabled={!isEditing} required />
                    </label>
                    <label>Email
                      <input type="email" value={profile.email} readOnly aria-describedby="profile-email-note" />
                      <small id="profile-email-note">Email akun digunakan untuk login dan tidak dapat diubah di sini.</small>
                    </label>
                    <label>Nomor WhatsApp
                      <input name="whatsapp" type="tel" inputMode="numeric" pattern="[0-9]{8,15}" value={draft.whatsapp} onChange={handleProfileChange} placeholder="Contoh: 081234567890" disabled={!isEditing} />
                    </label>
                    <label>Jenis Kelamin
                      <select name="gender" value={draft.gender} onChange={handleProfileChange} disabled={!isEditing}>
                        <option value="">Pilih jenis kelamin</option><option value="Perempuan">Perempuan</option><option value="Laki-laki">Laki-laki</option>
                      </select>
                    </label>
                    <label>Tanggal Lahir
                      <input name="birthDate" type="date" max={today} value={draft.birthDate} onChange={handleProfileChange} disabled={!isEditing} />
                    </label>
                    <label>NIK/KTP
                      <input name="nik" inputMode="numeric" pattern="[0-9]{16}" maxLength="16" value={draft.nik} onChange={handleProfileChange} placeholder="16 digit NIK" disabled={!isEditing} />
                    </label>
                    <label>Pekerjaan/Status
                      <input name="occupation" value={draft.occupation} onChange={handleProfileChange} placeholder="Contoh: Mahasiswa" disabled={!isEditing} />
                    </label>
                    <label>Kota Asal
                      <input name="city" value={draft.city} onChange={handleProfileChange} placeholder="Masukkan kota asal" disabled={!isEditing} />
                    </label>
                    <label className="profile-form-span">Alamat Asal
                      <textarea name="address" rows="3" value={draft.address} onChange={handleProfileChange} placeholder="Masukkan alamat asal" disabled={!isEditing} />
                    </label>
                  </div>
                  {isEditing && <div className="profile-form-actions">
                    <button className="flow-back-button" type="button" onClick={() => { setDraft(profile); setPhotoFile(null); setIsEditing(false); }}>Batal</button>
                    <button className="flow-primary-button" type="submit" disabled={busy === "profile"}>{busy === "profile" ? "Menyimpan..." : "Simpan Perubahan"}</button>
                  </div>}
                </form>

                <form className="profile-panel profile-form" onSubmit={saveEmergencyContact}>
                  <div className="profile-panel-heading"><div><p className="eyebrow">KONTAK DARURAT</p><h2>Orang yang dapat dihubungi</h2></div></div>
                  <div className="profile-form-grid">
                    <label>Nama Kontak Darurat
                      <input name="emergencyName" value={emergencyDraft.emergencyName} onChange={handleEmergencyChange} placeholder="Nama kontak darurat" />
                    </label>
                    <label>Hubungan
                      <input name="emergencyRelationship" value={draft.emergencyRelationship || ""} onChange={handleProfileChange} placeholder="Contoh: Orang tua, saudara" />
                    </label>
                    <label>Nomor WhatsApp Kontak Darurat
                      <input name="emergencyPhone" type="tel" inputMode="numeric" pattern="[0-9]{8,15}" value={emergencyDraft.emergencyPhone} onChange={handleEmergencyChange} placeholder="Nomor WhatsApp" />
                    </label>
                  </div>
                  <div className="profile-form-actions"><button className="flow-primary-button" type="submit" disabled={busy === "emergency"}>{busy === "emergency" ? "Menyimpan..." : "Simpan"}</button></div>
                </form>
              </>
            )}

            {!profileLoading && activeSection === "bookings" && (
              <section className="profile-panel">
                <div className="profile-panel-heading"><div><p className="eyebrow">PEMESANAN KAMU</p><h2>Riwayat Booking</h2></div></div>
                {tabLoading && <p role="status">Memuat riwayat booking...</p>}
                {!tabLoading && !bookings.length && <div className="profile-empty"><h3>Belum ada pemesanan</h3><p>Pesanan kamar kamu akan muncul di sini.</p><button className="flow-primary-button" onClick={() => navigate("/")}>Cari Kamar</button></div>}
                {!!bookings.length && <div className="profile-table-wrap"><table className="profile-booking-table">
                  <thead><tr><th>ID Booking</th><th>Nama Kamar</th><th>Durasi</th><th>Check In</th><th>Status</th><th></th></tr></thead>
                  <tbody>{bookings.map((booking) => {
                    const status = statusLabels[booking.status] || "Menunggu";
                    const statusClass = status === "Diterima" ? "accepted" : status === "Ditolak" ? "rejected" : status === "Selesai" ? "completed" : "pending";
                    return <tr key={booking.id}>
                      <td>{booking.booking_number || booking.id}</td>
                      <td>{booking.room_name || "Kamar"}</td>
                      <td>{rentalOptions.find((option) => option.id === booking.rental_period_code)?.durationName || "—"}</td>
                      <td>{booking.check_in ? new Date(`${String(booking.check_in).slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID") : "—"}</td>
                      <td><span className={`profile-status ${statusClass}`}>{status}</span></td>
                      <td><button className="profile-detail-button" type="button" onClick={() => setSelectedBookingId(selectedBookingId === booking.id ? null : booking.id)}>Detail Booking</button></td>
                    </tr>;
                  })}</tbody>
                </table></div>}
                {selectedBooking && <div className="profile-booking-detail">
                  <h3>Detail Booking · {selectedBooking.booking_number || selectedBooking.id}</h3>
                  <p>Kamar: <strong>{selectedBooking.room_name || "—"}</strong></p>
                  <p>Durasi: <strong>{rentalOptions.find((option) => option.id === selectedBooking.rental_period_code)?.durationName || "—"}</strong></p>
                  <p>Tanggal check-in: <strong>{selectedBooking.check_in ? new Date(`${String(selectedBooking.check_in).slice(0, 10)}T00:00:00`).toLocaleDateString("id-ID") : "—"}</strong></p>
                  <p>Status: <strong>{statusLabels[selectedBooking.status] || "Menunggu"}</strong></p>
                </div>}
              </section>
            )}

            {!profileLoading && activeSection === "favorites" && (
              <section className="profile-panel">
                <div className="profile-panel-heading"><div><p className="eyebrow">KAMAR TERSIMPAN</p><h2>Favorit</h2></div></div>
                {tabLoading && <p role="status">Memuat kamar favorit...</p>}
                {!tabLoading && !favoriteRooms.length && <div className="profile-empty"><h3>Belum ada kamar favorit</h3><p>Simpan kamar yang kamu sukai untuk menemukannya kembali di sini.</p><button className="flow-primary-button" onClick={() => navigate("/#rooms")}>Temukan Kamar</button></div>}
                <div className="profile-favorite-grid">{favoriteRooms.map((room) => <article className="profile-favorite-card" key={room.id}>
                  <img src={room.image_url || room.image} alt={room.name} />
                  <div><h3>{room.name}</h3><p>{room.location}</p><button className="profile-favorite-room-button" type="button" onClick={() => navigate(`/rooms/${encodeURIComponent(room.id)}`)}>Lihat Kamar</button></div>
                </article>)}</div>
              </section>
            )}

            {!profileLoading && activeSection === "complaints" && (
              <section className="profile-panel">
                <div className="profile-panel-heading"><div><p className="eyebrow">BANTUAN PENGHUNI</p><h2>Pengaduan Saya</h2></div></div>
                {tabLoading && <p role="status">Memuat pengaduan...</p>}
                {!tabLoading && !complaints.length && <div className="profile-empty"><h3>Belum ada pengaduan</h3><p>Pengaduan yang kamu kirim akan tercatat di sini.</p></div>}
                <div className="profile-complaint-list">{complaints.map((complaint) => <article key={complaint.id} className="profile-complaint-card">
                  <div><strong>{complaint.ticket_number}</strong><span>{new Date(complaint.created_at).toLocaleDateString("id-ID")}</span></div>
                  <h3>{complaint.title || complaint.category}</h3><p>{complaint.description}</p><span className={`profile-status ${complaint.status === "completed" || complaint.status === "Selesai" ? "complaint-completed" : complaint.status === "in_progress" || complaint.status === "Diproses" ? "complaint-processing" : "complaint-pending"}`}>{complaintStatusLabels[complaint.status] || complaint.status}</span>
                  {complaint.admin_note && <p className="profile-complaint-response"><strong>Tanggapan admin:</strong> {complaint.admin_note}</p>}
                </article>)}</div>
              </section>
            )}

            {!profileLoading && activeSection === "settings" && (
              <section className="profile-panel profile-form">
                <div className="profile-panel-heading"><div><p className="eyebrow">KEAMANAN AKUN</p><h2>Ubah Password</h2></div></div>
                {isDemoMode && user.role === "admin" ? <p className="profile-muted">Akun Admin Demo menggunakan akses khusus dan tidak memiliki password yang dapat diubah.</p> : (
                  <form onSubmit={handlePasswordSubmit}>
                    <div className="profile-form-grid">
                      <label className="profile-form-span">Password Lama
                        <input type="password" autoComplete="current-password" value={passwordDraft.currentPassword} onChange={(event) => setPasswordDraft((current) => ({ ...current, currentPassword: event.target.value }))} required />
                      </label>
                      <label>Password Baru
                        <input type={passwordVisible ? "text" : "password"} autoComplete="new-password" minLength="8" value={passwordDraft.newPassword} onChange={(event) => setPasswordDraft((current) => ({ ...current, newPassword: event.target.value }))} required />
                      </label>
                      <label>Konfirmasi Password Baru
                        <input type={passwordVisible ? "text" : "password"} autoComplete="new-password" minLength="8" value={passwordDraft.confirmPassword} onChange={(event) => setPasswordDraft((current) => ({ ...current, confirmPassword: event.target.value }))} required />
                      </label>
                    </div>
                    <label className="profile-password-toggle"><input type="checkbox" checked={passwordVisible} onChange={(event) => setPasswordVisible(event.target.checked)} /> Tampilkan password</label>
                    <div className="profile-form-actions"><button className="flow-primary-button" type="submit" disabled={busy === "password"}>{busy === "password" ? "Memperbarui..." : "Update Password"}</button></div>
                  </form>
                )}
              </section>
            )}
          </div>
        </div>
      </section>
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </main>
    <SiteFooter />
  </div>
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
    shield: <><path d="M12 3 20 6v5c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10V6l8-3Z"/><path d="m9 12 2 2 4-4"/></>,
    car: <><path d="m5 11 2-5h10l2 5M3 11h18v7H3zM6 18v2M18 18v2"/><circle cx="7" cy="15" r="1"/><circle cx="17" cy="15" r="1"/></>,
    camera: <><path d="M4 7h3l2-2h6l2 2h3v12H4z"/><circle cx="12" cy="13" r="3"/></>,
    users: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2zM16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 4v2h-4"/></>,
    kitchen: <><path d="M4 3v7M7 3v7M4 7h3M5.5 10v11M14 3v8h5V3M16.5 11v10"/></>,
    laundry: <><rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6h.01M11 6h.01M12 11a2 2 0 0 1 2 2"/></>,
    sparkle: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></>,
    message: <><path d="M4 5h16v12H9l-5 4V5Z"/><path d="M8 9h8M8 13h5"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
};

function getRoomStartingPrice(room) {
  const prices = rentalOptions
    .map((option) => ({ period: option.period, amount: Number(room.prices?.[option.id]) }))
    .filter((price) => Number.isFinite(price.amount) && price.amount > 0);

  return prices.find((price) => price.period === "bulan") || prices.sort((a, b) => a.amount - b.amount)[0] || null;
}

function getRoomHighlights(room) {
  const amenities = Array.isArray(room.amenities) ? room.amenities.filter(Boolean) : [];
  const candidates = [...new Set([...amenities, room.bed].filter(Boolean))];
  const priority = [/^ac$|pendingin udara/i, /smart tv/i, /kulkas/i, /wi-?fi/i, /kamar mandi dalam/i, /kasur|bed|tempat tidur/i, /lemari/i];
  const rank = (amenity) => {
    const index = priority.findIndex((pattern) => pattern.test(amenity));
    return index < 0 ? priority.length : index;
  };
  return candidates.sort((a, b) => rank(a) - rank(b)).slice(0, 3);
}

function SiteHeader({ activeSection = "" }) {
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [routeLocation.pathname, routeLocation.hash]);

  const goHomeSection = (sectionId) => {
    setMenuOpen(false);
    if (routeLocation.pathname === "/") {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate(`/#${sectionId}`);
    }
  };

  const handleLogout = async () => {
    if (!window.confirm("Yakin ingin keluar dari akun House of Sekar?")) return;
    try {
      await logout();
      navigate("/");
    } catch (error) {
      setToast(error.message);
      window.setTimeout(() => setToast(""), 3200);
    }
  };

  const isRooms = routeLocation.pathname.startsWith("/rooms");
  const isComplaint = routeLocation.pathname === "/pengaduan";
  const isHistory = routeLocation.pathname === "/riwayat";

  return (
    <>
      <header className={`nav${scrolled ? " nav-scrolled" : ""}`}>
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }} aria-label="House of Sekar">
          <span className="brand-mark">HS</span>
          <span>House of Sekar</span>
        </a>
        <nav className={menuOpen ? "nav-links open" : "nav-links"} aria-label="Navigasi utama">
          <button type="button" className={isRooms ? "active" : ""} onClick={() => navigate("/rooms")}>Temukan Kamar</button>
          <button type="button" className={routeLocation.pathname === "/" && activeSection === "facilities" ? "active" : ""} onClick={() => goHomeSection("facilities")}>Fasilitas</button>
          <button type="button" className={routeLocation.pathname === "/" && activeSection === "about" ? "active" : ""} onClick={() => goHomeSection("about")}>Tentang Kami</button>
          <button type="button" className={`nav-complaint${isComplaint ? " active" : ""}`} onClick={() => navigate("/pengaduan")}>Pengaduan</button>
          <button type="button" className={`nav-history${isHistory ? " active" : ""}`} onClick={() => navigate("/riwayat")}>Riwayat</button>

          <button className="mobile-login mobile-only-nav" type="button" onClick={() => { setMenuOpen(false); user ? handleLogout() : navigate("/login"); }}>
            {user ? "Keluar" : "Login"}
          </button>
          {!user && <button className="mobile-login mobile-register mobile-only-nav" type="button" onClick={() => navigate("/register")}>Register</button>}
          {user && (
            <>
              {user.role === "admin" && <button className="nav-history mobile-only-nav" type="button" onClick={() => navigate("/admin")}>Admin</button>}
              <button className="nav-history mobile-only-nav" type="button" onClick={() => navigate("/profile")}>Profil Saya</button>
              <button className="nav-history mobile-only-nav" type="button" onClick={() => navigate("/my-booking")}>Pesanan Saya</button>
            </>
          )}
        </nav>

        <div className="nav-actions">
          {user ? (
            <details className="account-menu">
              <summary className="account-menu-trigger">
                <span className="account-menu-name">{user.name || "Akun"}</span>
              </summary>
              <div className="account-menu-panel">
                {user.role === "admin" && <button type="button" onClick={() => navigate("/admin")}>Admin</button>}
                <button type="button" onClick={() => navigate("/profile")}>Profil Saya</button>
                <button type="button" onClick={() => navigate("/my-booking")}>Pesanan Saya</button>
                <div className="account-menu-divider" />
                <button type="button" className="account-menu-logout" onClick={handleLogout}>Keluar</button>
              </div>
            </details>
          ) : (
            <>
              <button className="text-button" type="button" onClick={() => navigate("/login")}>Login</button>
              <button className="outline-button" type="button" onClick={() => navigate("/register")}>Register</button>
            </>
          )}
          <button className="menu-button" type="button" onClick={() => setMenuOpen((v) => !v)} aria-label="Buka menu">
            <Icon name={menuOpen ? "close" : "menu"} />
          </button>
        </div>
      </header>
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </>
  );
}

function SiteFooter() {
  const navigate = useNavigate();
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>
            <span className="brand-mark">HS</span><span>House of Sekar</span>
          </a>
          <p>Hunian tenang yang nyaman, aman, dan terasa seperti rumah sejak hari pertama.</p>
        </div>
        <div className="site-footer-col">
          <span>Navigasi</span>
          <button type="button" onClick={() => navigate("/rooms")}>Temukan Kamar</button>
          <button type="button" onClick={() => navigate("/#facilities")}>Fasilitas</button>
          <button type="button" onClick={() => navigate("/#about")}>Tentang Kami</button>
        </div>
        <div className="site-footer-col">
          <span>Layanan</span>
          <button type="button" onClick={() => navigate("/pengaduan")}>Pengaduan</button>
          <button type="button" onClick={() => navigate("/riwayat")}>Riwayat</button>
          <button type="button" onClick={() => navigate("/my-booking")}>Pesanan Saya</button>
        </div>
        <div className="site-footer-col">
          <span>Kontak</span>
          <a href="https://wa.me/6281216103080" target="_blank" rel="noreferrer">+62 812-1610-3080</a>
          <a href="mailto:info@houseofsekar.com">info@houseofsekar.com</a>
          <small>Pandanwangi, Kota Malang</small>
        </div>
      </div>
      <div className="site-footer-bottom">
        <span>© 2026 House of Sekar</span>
        <span>Kost &amp; Hunian Modern</span>
      </div>
    </footer>
  );
}

function RoomsPage() {
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const { user, loading: authLoading } = useAuth();
  const [rooms, setRooms] = useState(initialRooms);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const [selectedDuration, setSelectedDuration] = useState("month");
  const selectedRentalOption = rentalOptions.find((option) => option.id === selectedDuration) || rentalOptions[2];
  const [searchQuery, setSearchQuery] = useState("");
  const [searchDate, setSearchDate] = useState("");
  const [toast, setToast] = useState("");
  const [liked, setLiked] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("house-of-sekar-favorites") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const requestedRoomId = new URLSearchParams(routeLocation.search).get("roomId");

  useEffect(() => {
    if (routeLocation.hash) {
      const target = document.getElementById(routeLocation.hash.slice(1));
      if (target) {
        window.setTimeout(() => target.scrollIntoView({ behavior: "smooth" }), 120);
        return;
      }
    }
    window.scrollTo({ top: 0 });
  }, [routeLocation.hash]);

  useEffect(() => {
    if (requestedRoomId) {
      navigate(`/rooms/${encodeURIComponent(requestedRoomId)}`, { replace: true });
    }
  }, [requestedRoomId, navigate]);

  useEffect(() => {
    let active = true;
    setRoomsLoading(true);
    setRoomsError("");

    apiRequest("/rooms")
      .then((result) => {
        const loadedRooms = Array.isArray(result) ? result : result?.rooms;
        if (!Array.isArray(loadedRooms)) throw new Error("Data kamar tidak dapat dimuat.");
        if (active && loadedRooms.length > 0) setRooms(loadedRooms);
      })
      .catch((error) => {
        if (active) setRoomsError(error.message);
      })
      .finally(() => {
        if (active) setRoomsLoading(false);
      });

    return () => { active = false; };
  }, [reloadCount]);

  const filteredRooms = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return term
      ? rooms.filter((room) => `${room.location || ""} ${room.name || ""} ${room.type || ""}`.toLowerCase().includes(term))
      : rooms;
  }, [rooms, searchQuery]);

  const formatPrice = (amount) => `Rp ${Number(amount || 0).toLocaleString("id-ID")}`;
  const getPriceForDuration = (room, stayDuration) => room.prices?.[stayDuration] ?? getRoomStartingPrice(room)?.amount ?? 0;

  const toggleLiked = (id) => {
    const updated = liked.includes(id) ? liked.filter((item) => item !== id) : [...liked, id];
    setLiked(updated);
    try {
      window.localStorage.setItem("house-of-sekar-favorites", JSON.stringify(updated));
    } catch {
      setToast("Gagal menyimpan favorit di perangkat ini.");
      window.setTimeout(() => setToast(""), 3000);
    }
  };

  const openRoomDetail = (room) => {
    navigate(`/rooms/${encodeURIComponent(room.id)}`, {
      state: { duration: selectedDuration, checkIn: searchDate },
    });
  };

  const beginDirectBooking = (room) => {
    if (authLoading) {
      setToast("Sedang memeriksa status login...");
      window.setTimeout(() => setToast(""), 2500);
      return;
    }
    const price = getPriceForDuration(room, selectedDuration);
    const booking = {
      roomId: room.id,
      roomName: room.name,
      duration: selectedDuration,
      price,
      checkIn: searchDate,
      image: room.image || room.image_url,
    };
    try {
      window.localStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify(booking));
      const bookingPath = `/booking/${room.id}`;
      if (user) navigate(bookingPath);
      else navigate("/login", { state: { from: { pathname: bookingPath } } });
    } catch {
      setToast("Data pemesanan tidak dapat disimpan. Coba lagi.");
      window.setTimeout(() => setToast(""), 3000);
    }
  };

  const submitSearch = (event) => {
    event.preventDefault();
    document.getElementById("rooms-catalog-list")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="page-shell">
      <SiteHeader />
      <main className="rooms-page has-site-nav">
        <section className="rooms-catalog-shell">
          <div className="rooms-top-header">
            <div>
              <p className="eyebrow">PILIH &amp; PESAN KAMAR</p>
              <h1>Temukan ruang terbaikmu</h1>
              <p className="rooms-catalog-description">Eksplorasi rumah secara interaktif dalam 3D atau bandingkan tipe kamar di bawah untuk langsung memesan.</p>
            </div>
            <div className="rooms-jump-links">
              <a href="#house-3d">Denah 3D</a>
              <a href="#rooms-catalog-list">Semua Kamar ({filteredRooms.length})</a>
            </div>
          </div>

          <form className="rooms-toolbar" onSubmit={submitSearch}>
            <div className="rooms-toolbar-field">
              <Icon name="pin" size={16} />
              <input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Cari nama kamar atau lokasi..." aria-label="Cari kamar atau lokasi" />
            </div>
            <div className="rooms-toolbar-field rooms-toolbar-date">
              <Icon name="calendar" size={16} />
              <input type="date" min={today} value={searchDate} onChange={(event) => setSearchDate(event.target.value)} aria-label="Pilih tanggal mulai menginap" />
            </div>
            <div className="duration-row" role="group" aria-label="Durasi sewa">
              {rentalOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={selectedDuration === option.id ? "active" : ""}
                  aria-pressed={selectedDuration === option.id}
                  onClick={() => setSelectedDuration(option.id)}
                >
                  {option.durationName}
                </button>
              ))}
            </div>
          </form>

          <div className="rooms-3d-wrap" id="house-3d">
            <div className="section-heading">
              <div>
                <p className="eyebrow">TUR ARSITEKTUR 3D</p>
                <h2>Jelajahi bangunan &amp; isi kamar</h2>
              </div>
              <p className="house3d-sub">Putar 360° dengan kursor atau klik kamar untuk animasi buka atap dan tampilan denah dari atas.</p>
            </div>
            <Suspense fallback={<div className="house3d-stage" style={{ display: "grid", placeItems: "center", color: "var(--green)" }}>Memuat model rumah 3D...</div>}>
              <House3D
                rooms={[0, 1, 2].map((i) => rooms[i] || initialRooms[i])}
                formatPrice={formatPrice}
                getPrice={getPriceForDuration}
                durationLabel={selectedRentalOption.period}
                selectedDuration={selectedDuration}
                onDetail={openRoomDetail}
                onBook={beginDirectBooking}
              />
            </Suspense>
          </div>

          <div className="rooms-list-section" id="rooms-catalog-list">
            <div className="section-heading">
              <div>
                <p className="eyebrow">KOLEKSI KAMAR</p>
                <h2>Pilih &amp; pesan sesuai kebutuhanmu</h2>
              </div>
              <span className="rooms-active-duration">Harga ditampilkan: <strong>{selectedRentalOption.durationName}</strong></span>
            </div>

            {roomsError && (
              <div className="rooms-catalog-message rooms-catalog-error" role="alert">
                <p>{roomsError} Menampilkan katalog kamar awal.</p>
                <button type="button" onClick={() => setReloadCount((count) => count + 1)}>Muat ulang</button>
              </div>
            )}

            {roomsLoading && rooms.length === 0 && (
              <div className="rooms-loading" role="status" aria-live="polite">
                <span className="rooms-loading-spinner" aria-hidden="true" />
                Memuat daftar kamar...
              </div>
            )}

            {filteredRooms.length === 0 ? (
              <div className="rooms-catalog-message rooms-catalog-empty">
                <span aria-hidden="true">⌂</span>
                <h2>Kamar tidak ditemukan</h2>
                <p>Coba ubah kata kunci pencarian untuk melihat pilihan kamar lainnya.</p>
              </div>
            ) : (
              <div className="rooms-editorial-list">
                {filteredRooms.map((room, index) => {
                  const isAvailable = room.status === "Tersedia" || room.status === "available";
                  const image = room.image || room.image_url;
                  const activePrice = getPriceForDuration(room, selectedDuration);
                  const amenitiesList = Array.isArray(room.amenities) ? room.amenities : getRoomHighlights(room);

                  return (
                    <article className="room-showcase-row" key={room.id}>
                      <div className="room-showcase-media">
                        {image
                          ? <img src={image} alt={`Foto ${room.name}`} />
                          : <div className="rooms-image-placeholder">Foto kamar belum tersedia</div>}
                        <span className={`rooms-status-badge ${isAvailable ? "available" : "occupied"}`}>
                          {room.status || "Tersedia"}
                        </span>
                        <button
                          className={liked.includes(room.id) ? "heart-button liked" : "heart-button"}
                          type="button"
                          onClick={() => toggleLiked(room.id)}
                          aria-label={liked.includes(room.id) ? `Hapus ${room.name} dari favorit` : `Simpan ${room.name} ke favorit`}
                          aria-pressed={liked.includes(room.id)}
                        >
                          <Icon name="heart" size={17} />
                        </button>
                      </div>

                      <div className="room-showcase-body">
                        <div className="room-showcase-top">
                          <span className="room-index-num">{String(index + 1).padStart(2, "0")} · {room.type || room.room_type || "Kamar"}</span>
                          {room.rating && <span className="rating"><Icon name="star" size={13} /> {room.rating}</span>}
                        </div>
                        <h3>{room.name}</h3>
                        <p className="room-showcase-loc">{room.location}{room.distance ? ` · ${room.distance}` : ""}</p>
                        {room.description && <p className="room-showcase-desc">{room.description}</p>}

                        <div className="room-showcase-specs">
                          {room.size && <span>{room.size}</span>}
                          {room.bed && <span>{room.bed}</span>}
                          {amenitiesList.slice(0, 4).map((item) => <span key={item}>{item}</span>)}
                        </div>

                        <div className="room-showcase-footer">
                          <div className="room-showcase-price">
                            <small>Sewa {selectedRentalOption.durationName.toLowerCase()}</small>
                            <strong>{formatPrice(activePrice)}<span> /{selectedRentalOption.period}</span></strong>
                          </div>
                          <div className="room-showcase-actions">
                            <button className="rooms-outline-button" type="button" onClick={() => openRoomDetail(room)}>
                              Lihat Detail
                            </button>
                            <button
                              className="rooms-detail-button"
                              type="button"
                              disabled={!isAvailable}
                              onClick={() => beginDirectBooking(room)}
                            >
                              {isAvailable ? <>Pesan Sekarang <Icon name="arrow" size={15} /></> : "Sedang Terisi"}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

function RoomDetailPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const { user, loading: authLoading } = useAuth();
  const [rooms, setRooms] = useState(initialRooms);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const [selectedDuration, setSelectedDuration] = useState(routeLocation.state?.duration || "month");
  const [checkInDate, setCheckInDate] = useState(routeLocation.state?.checkIn || "");
  const selectedRentalOption = rentalOptions.find((option) => option.id === selectedDuration) || rentalOptions[2];
  const [toast, setToast] = useState("");
  const [liked, setLiked] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("house-of-sekar-favorites") || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [roomId]);

  useEffect(() => {
    let active = true;
    apiRequest("/rooms")
      .then((result) => {
        const loadedRooms = Array.isArray(result) ? result : result?.rooms;
        if (active && Array.isArray(loadedRooms) && loadedRooms.length > 0) setRooms(loadedRooms);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingRooms(false);
      });
    return () => { active = false; };
  }, []);

  const detailRoom = useMemo(
    () => rooms.find((room) => String(room.id) === String(roomId)) || initialRooms.find((room) => String(room.id) === String(roomId)),
    [rooms, roomId],
  );

  const formatPrice = (price) => `Rp ${Number(price || 0).toLocaleString("id-ID")}`;

  const toggleLiked = (id) => {
    const updated = liked.includes(id) ? liked.filter((item) => item !== id) : [...liked, id];
    setLiked(updated);
    try {
      window.localStorage.setItem("house-of-sekar-favorites", JSON.stringify(updated));
    } catch {
      setToast("Gagal menyimpan favorit.");
      window.setTimeout(() => setToast(""), 3000);
    }
  };

  const beginBooking = (room) => {
    if (authLoading) {
      setToast("Sedang memeriksa status login. Coba tekan Pesan Sekarang lagi sebentar.");
      window.setTimeout(() => setToast(""), 3000);
      return;
    }
    if (!selectedDuration || !room.prices?.[selectedDuration]) {
      setToast("Silakan pilih durasi sewa terlebih dahulu.");
      window.setTimeout(() => setToast(""), 3000);
      return;
    }
    const booking = {
      roomId: room.id,
      roomName: room.name,
      duration: selectedDuration,
      price: room.prices[selectedDuration],
      checkIn: checkInDate,
      image: room.image || room.image_url,
    };
    try {
      window.localStorage.setItem(BOOKING_STORAGE_KEY, JSON.stringify(booking));
      const bookingPath = `/booking/${room.id}`;
      if (user) navigate(bookingPath);
      else navigate("/login", { state: { from: { pathname: bookingPath } } });
    } catch {
      setToast("Data booking tidak dapat disimpan. Coba lagi.");
      window.setTimeout(() => setToast(""), 3000);
    }
  };

  if (!detailRoom && !loadingRooms) {
    return (
      <div className="page-shell">
        <SiteHeader />
        <main className="booking-flow-page has-site-nav">
          <div className="booking-empty-state">
            <h1>Kamar tidak ditemukan</h1>
            <p>Kamar yang kamu cari tidak tersedia. Silakan kembali ke daftar kamar.</p>
            <button className="flow-primary-button" type="button" onClick={() => navigate("/rooms")}>Kembali ke Pilih Kamar</button>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (!detailRoom) {
    return (
      <div className="page-shell">
        <SiteHeader />
        <main className="room-detail-page has-site-nav">
          <div className="rooms-loading" role="status"><span className="rooms-loading-spinner" /> Memuat detail kamar...</div>
        </main>
      </div>
    );
  }

  const isAvailable = detailRoom.status === "Tersedia" || detailRoom.status === "available";

  return (
    <div className="page-shell">
      <SiteHeader />
      <main className="room-detail-page has-site-nav">
        <div className="room-detail-shell">
          <div className="detail-top-bar">
            <div className="detail-breadcrumb">
              <button type="button" onClick={() => navigate("/")}>Beranda</button>
              <span>/</span>
              <button type="button" onClick={() => navigate("/rooms")}>Pilih Kamar</button>
              <span>/</span>
              <strong>{detailRoom.name}</strong>
            </div>
            <button className="detail-back" type="button" onClick={() => navigate("/rooms")}><span>←</span> Semua kamar</button>
          </div>

          <div className="detail-image">
            <img src={detailRoom.image || detailRoom.image_url} alt={`Interior ${detailRoom.name}`} />
            {detailRoom.tag && <span className="room-tag">{detailRoom.tag}</span>}
          </div>

          <div className="detail-layout">
            <section className="detail-main">
              <div className="detail-title-row">
                <div>
                  <p className="eyebrow">{detailRoom.type}</p>
                  <h1>{detailRoom.name}</h1>
                  <p className="detail-location"><Icon name="pin" size={16} /> {detailRoom.location}{detailRoom.distance ? ` · ${detailRoom.distance}` : ""}</p>
                </div>
                {detailRoom.rating && <span className="detail-rating"><Icon name="star" size={15} /> {detailRoom.rating} <small>ulasan penghuni</small></span>}
              </div>

              <span className={`room-status ${isAvailable ? "available" : "occupied"}`}>{detailRoom.status || "Tersedia"}</span>
              <p className="detail-description">{detailRoom.description}</p>

              <div className="room-specs">
                <div><span className="spec-icon">↔</span><span><small>Ukuran kamar</small><strong>{detailRoom.size}</strong></span></div>
                <div><span className="spec-icon">⌂</span><span><small>Tempat tidur</small><strong>{detailRoom.bed}</strong></span></div>
                <div><span className="spec-icon"><Icon name="pin" size={17} /></span><span><small>Lokasi</small><strong>{detailRoom.location}</strong></span></div>
              </div>

              <section className="price-plans">
                <p className="eyebrow">PILIH DURASI TINGGAL</p>
                <h2>Paket harga sewa</h2>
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
                        <span>{option.durationName}</span>
                        {selectedDuration === option.id && <span className="selected-badge"><span>✓</span></span>}
                      </span>
                      <strong>{formatPrice(detailRoom.prices?.[option.id])}</strong>
                      <small>per {option.period}</small>
                      {option.id === "year" && detailRoom.annualSaving > 0 && <em>Hemat {formatPrice(detailRoom.annualSaving)}</em>}
                    </button>
                  ))}
                </div>
              </section>

              <section className="amenities-section">
                <p className="eyebrow">YANG TERSEDIA</p>
                <h2>Fasilitas kamar</h2>
                <div className="amenities-grid">
                  {(detailRoom.amenities || []).map((amenity) => (
                    <div className="amenity-item" key={amenity}><span>✓</span>{amenity}</div>
                  ))}
                </div>
              </section>
            </section>

            <aside className="detail-booking-card">
              <p className="eyebrow">RINGKASAN SEWA</p>
              <p className="detail-price">{formatPrice(detailRoom.prices?.[selectedDuration])}<span> /{selectedRentalOption.period}</span></p>
              <p className="price-note">Durasi terpilih: <strong>{selectedRentalOption.durationName}</strong></p>

              <label className="detail-duration-label">
                Rencana mulai menginap (opsional)
                <input type="date" min={today} value={checkInDate} onChange={(event) => setCheckInDate(event.target.value)} />
              </label>

              <button className="detail-book-button" disabled={!isAvailable} onClick={() => beginBooking(detailRoom)}>
                {isAvailable ? <>Pesan Sekarang <Icon name="arrow" size={16} /></> : "Kamar Sedang Terisi"}
              </button>
              <p className="detail-booking-note">{isAvailable ? "Belum ada biaya yang dikenakan saat mengajukan." : "Silakan pilih kamar lain atau cek kembali nanti."}</p>
              <button className={liked.includes(detailRoom.id) ? "detail-favorite saved" : "detail-favorite"} onClick={() => toggleLiked(detailRoom.id)}>
                <Icon name="heart" size={16} /> {liked.includes(detailRoom.id) ? "Tersimpan di favorit" : "Simpan ke favorit"}
              </button>
            </aside>
          </div>
        </div>
      </main>
      <SiteFooter />
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

function AboutSections() {
  const navigate = useNavigate();
  const address = "Jl. Araya Megah No. 15, Kelurahan Pandanwangi, Kecamatan Blimbing, Kota Malang, Jawa Timur 65126";
  const whatsapp = "+62 812-1610-3080";
  const whatsappNumber = whatsapp.replace(/\D/g, "");
  const email = "info@houseofsekar.com";
  const mapsUrl = "https://maps.app.goo.gl/2MDKG8UBapWxB3p46";
  const mapEmbedUrl = `https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`;
  const advantages = [
    { icon: <Icon name="shield" />, title: "Lingkungan Aman", description: "CCTV dan sistem keamanan yang terjaga." },
    { icon: <Icon name="bed" />, title: "Fasilitas Lengkap", description: "WiFi, AC, kamar mandi, area bersama, dan fasilitas pendukung lainnya." },
    { icon: <Icon name="pin" />, title: "Lokasi Strategis", description: "Dekat kampus, perkantoran, pusat kuliner, dan transportasi umum." },
    { icon: <Icon name="message" />, title: "Pelayanan Responsif", description: "Admin siap membantu kebutuhan penghuni." },
  ];
  const facilities = [
    { icon: <Icon name="wifi" />, label: "WiFi 24 Jam" },
    { icon: <Icon name="car" />, label: "Area Parkir" },
    { icon: <Icon name="camera" />, label: "CCTV" },
    { icon: <Icon name="users" />, label: "Ruang Bersama" },
    { icon: <Icon name="kitchen" />, label: "Dapur Bersama" },
    { icon: <Icon name="laundry" />, label: "Laundry Area" },
    { icon: <Icon name="shield" />, label: "Keamanan Lingkungan" },
    { icon: <Icon name="sparkle" />, label: "Area Bersih dan Terawat" },
  ];
  const gallery = [
    { title: "Tampak Depan Bangunan", placeholder: true },
    { title: "Kamar Mawar", image: initialRooms[0].image },
    { title: "Kamar Anggrek", image: initialRooms[1].image },
    { title: "Kamar Melati", image: initialRooms[2].image },
    { title: "Area Parkir", placeholder: true },
    { title: "Area Bersama", placeholder: true },
  ];
  const testimonials = [
    { name: "Ahmad Rizki", rating: 5, quote: "Kamar bersih, fasilitas lengkap, dan lingkungan kost sangat nyaman. Lokasinya juga dekat dengan berbagai fasilitas umum." },
    { name: "Nabila Putri", rating: 5, quote: "Proses pemesanan mudah dan admin sangat responsif. Saya betah tinggal di House of Sekar karena suasananya tenang dan aman." },
    { name: "Dimas Pratama", rating: 4, quote: "WiFi stabil untuk belajar dan bekerja. Area kost selalu terjaga kebersihannya, hanya saja parkir terkadang cukup ramai." },
    { name: "Siti Aulia", rating: 5, quote: "Kamar sesuai dengan foto yang ditampilkan. Fasilitas AC dan kamar mandi sangat terawat." },
    { name: "Fajar Nugroho", rating: 4, quote: "Lokasi strategis dekat kampus dan tempat makan. Harga yang ditawarkan cukup sebanding dengan fasilitas yang diberikan." },
    { name: "Maya Lestari", rating: 5, quote: "Saya merasa aman tinggal di sini karena ada CCTV dan pengelolaan kost yang baik. Sangat direkomendasikan untuk mahasiswa maupun pekerja." },
    { name: "Raka Saputra", rating: 5, quote: "House of Sekar memiliki suasana yang nyaman seperti di rumah sendiri. Pelayanan admin cepat dan ramah." },
    { name: "Intan Permata", rating: 4, quote: "Fasilitas lengkap, kamar nyaman, dan lingkungan sekitar tidak bising sehingga sangat mendukung untuk belajar maupun bekerja." },
  ];

  const [quoteIdx, setQuoteIdx] = useState(0);
  const currentQuote = testimonials[quoteIdx];
  const prevQuote = () => setQuoteIdx((i) => (i - 1 + testimonials.length) % testimonials.length);
  const nextQuote = () => setQuoteIdx((i) => (i + 1) % testimonials.length);

  return (
    <div className="about-content">
      <section className="about-min-section" id="about">
        <div className="about-min-grid">
          <div className="about-min-story">
            <p className="eyebrow">TENTANG HOUSE OF SEKAR</p>
            <h2>Hunian tenang yang terasa seperti rumah.</h2>
            <p className="about-min-lead">
              House of Sekar dirancang untuk mahasiswa maupun pekerja yang mengutamakan kenyamanan,
              kebersihan, dan lingkungan aman dengan pengelolaan yang ramah dan responsif.
            </p>
            <div className="about-min-pillars">
              <div>
                <span>Visi</span>
                <p>Menjadi pilihan hunian kost yang nyaman, aman, dan terpercaya untuk keseharianmu.</p>
              </div>
              <div>
                <span>Komitmen</span>
                <p>Kamar bersih siap huni, keamanan CCTV 24 jam, dan layanan pengelola yang cepat tanggap.</p>
              </div>
            </div>
            <div className="about-min-contacts" id="about-contact">
              <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer">WhatsApp {whatsapp} ↗</a>
              <a href={`mailto:${email}`}>{email} ↗</a>
              <a href={mapsUrl} target="_blank" rel="noreferrer">Google Maps ↗</a>
            </div>
          </div>

          <div className="about-min-location" id="about-location">
            <div className="about-map-frame">
              <iframe
                title="Peta lokasi House of Sekar"
                src={mapEmbedUrl}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>
            <address className="about-min-address">
              <Icon name="pin" size={15} />
              <span>{address}</span>
            </address>
          </div>
        </div>
      </section>

      <section className="about-quote-spotlight">
        <div className="about-quote-spotlight-inner">
          <p className="eyebrow">SUARA PENGHUNI</p>
          <span className="about-testimonial-stars" aria-label={`${currentQuote.rating} dari 5 bintang`}>
            {"★".repeat(currentQuote.rating)}{"☆".repeat(5 - currentQuote.rating)}
          </span>
          <blockquote key={currentQuote.name}>“{currentQuote.quote}”</blockquote>
          <div className="about-quote-footer">
            <div>
              <strong>{currentQuote.name}</strong>
              <small>Penghuni House of Sekar</small>
            </div>
            <div className="about-quote-nav">
              <button type="button" onClick={prevQuote} aria-label="Testimoni sebelumnya">←</button>
              <span>{String(quoteIdx + 1).padStart(2, "0")} / {String(testimonials.length).padStart(2, "0")}</span>
              <button type="button" onClick={nextQuote} aria-label="Testimoni berikutnya">→</button>
            </div>
          </div>
        </div>
      </section>

      <section className="about-cta-section">
        <p className="eyebrow">MULAI TINGGAL NYAMAN</p>
        <h2>Siap menemukan kamar pilihanmu?</h2>
        <p>Eksplorasi bangunan 3D dan pilih durasi harian, mingguan, bulanan, atau tahunan.</p>
        <div className="about-hero-actions">
          <button className="about-primary-button" type="button" onClick={() => navigate("/rooms")}>Pesan &amp; Pilih Kamar <Icon name="arrow" size={16} /></button>
          <button className="about-cta-register" type="button" onClick={() => navigate("/register")}>Daftar Akun</button>
        </div>
      </section>
    </div>
  );
}

function ComplaintPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [rooms, setRooms] = useState(initialRooms);
  const [complaintFiles, setComplaintFiles] = useState([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [complaintSent, setComplaintSent] = useState(false);
  const [submittedComplaint, setSubmittedComplaint] = useState(null);
  const [complaintSubmitting, setComplaintSubmitting] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    window.scrollTo({ top: 0 });
    let active = true;
    apiRequest("/rooms")
      .then((result) => {
        const loadedRooms = Array.isArray(result) ? result : result?.rooms;
        if (active && Array.isArray(loadedRooms) && loadedRooms.length > 0) setRooms(loadedRooms);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const handleComplaintFiles = (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length > 5) {
      setComplaintFiles([]);
      setAttachmentError("Lampiran maksimal 5 file.");
      event.target.value = "";
      return;
    }
    const invalidFile = files.find((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024);
    if (invalidFile) {
      setComplaintFiles([]);
      setAttachmentError(`${invalidFile.name} tidak didukung atau ukurannya melebihi 5 MB.`);
      event.target.value = "";
      return;
    }
    setComplaintFiles(files);
    setAttachmentError("");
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
      const historyEntry = {
        id: saved.id,
        ticketNumber: saved.ticket_number,
        accessToken: result.accessToken,
        createdAt: saved.created_at,
      };
      const updatedHistory = [historyEntry, ...readComplaintHistory()];
      window.localStorage.setItem(COMPLAINT_STORAGE_KEY, JSON.stringify(updatedHistory));
      setSubmittedComplaint({ id: saved.ticket_number });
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

  return (
    <div className="page-shell">
      <SiteHeader />
      <main className="complaint-page has-site-nav">
        <section className="complaint-shell">
          <aside className="complaint-intro">
            <p className="eyebrow">LAYANAN PENGHUNI</p>
            <h1>Adukan kendala<br /><em>dengan tenang.</em></h1>
            <p>Ceritakan kendala yang kamu alami. Tim pengelola akan meninjau laporanmu dan memberikan pembaruan status secara transparan.</p>
            <div className="support-card">
              <span className="support-icon">24</span>
              <div>
                <strong>Pusat bantuan</strong>
                <p>Respons rata-rata 2 × 24 jam</p>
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
              <button type="button" onClick={() => navigate("/riwayat")}>Lihat riwayat pengaduan</button>
              <button type="button" className="secondary-success" onClick={() => setComplaintSent(false)}>Buat pengaduan baru</button>
            </section>
          ) : (
            <form className="complaint-form" onSubmit={submitComplaint}>
              <div className="complaint-form-heading">
                <div>
                  <p className="eyebrow">FORMULIR PENGADUAN</p>
                  <h2>Detail kendala</h2>
                </div>
                <button type="button" className="history-link" onClick={() => navigate("/riwayat")}>Lihat riwayat →</button>
              </div>

              <div className="complaint-row">
                <label>Nama lengkap *
                  <input name="name" type="text" placeholder="Masukkan nama kamu" defaultValue={user?.name || ""} required />
                </label>
                <label>Email *
                  <input name="email" type="email" placeholder="nama@email.com" defaultValue={user?.email || ""} required />
                </label>
              </div>

              <div className="complaint-row">
                <label>Nomor WhatsApp *
                  <input name="contact" type="tel" placeholder="Kontak yang dapat dihubungi" defaultValue={user?.phone || ""} required />
                </label>
                <label>Kamar (opsional)
                  <select name="room_id" defaultValue="">
                    <option value="">Pilih kamar</option>
                    {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
                  </select>
                </label>
              </div>

              <div className="complaint-row">
                <label>Lokasi / nomor kamar *
                  <input name="location" type="text" placeholder="Contoh: Kamar Mawar, Lantai 1" required />
                </label>
                <label>Kategori pengaduan *
                  <select name="category" required defaultValue="">
                    <option value="" disabled>Pilih kategori</option>
                    <option>Kerusakan Fasilitas</option>
                    <option>Keluhan Kebersihan</option>
                    <option>Gangguan Internet</option>
                    <option>Keluhan Keamanan</option>
                    <option>Gangguan Penghuni Lain</option>
                    <option>Air / Listrik</option>
                    <option>Lainnya</option>
                  </select>
                </label>
              </div>

              <label>Judul Pengaduan *
                <input name="title" type="text" maxLength={180} placeholder="Contoh: AC kamar tidak dingin" required />
              </label>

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
                <textarea name="description" rows="4" placeholder="Tuliskan kronologi atau detail masalah yang kamu alami..." required />
              </label>

              <label className="upload-field">
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handleComplaintFiles} />
                <span className="upload-icon">＋</span>
                <span>
                  <strong>{complaintFiles.length ? `${complaintFiles.length} lampiran dipilih` : "Unggah foto kerusakan atau screenshot"}</strong>
                  <small>{complaintFiles.length ? complaintFiles.map((file) => file.name).join(", ") : "JPG, PNG, atau WEBP · Maks. 5 file · 5 MB per file"}</small>
                  {attachmentError && <small className="attachment-error" role="alert">{attachmentError}</small>}
                </span>
              </label>

              <button className="complaint-submit" type="submit" disabled={complaintSubmitting}>
                {complaintSubmitting ? "Mengirim..." : "Kirim Pengaduan"} <Icon name="arrow" size={16} />
              </button>
            </form>
          )}
        </section>
      </main>
      <SiteFooter />
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  );
}

function ComplaintHistoryPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [complaintHistory] = useState(readComplaintHistory);
  const [historyDetails, setHistoryDetails] = useState([]);
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    let active = true;
    if (!user && !complaintHistory.length) {
      setHistoryDetails([]);
      setHistoryError("");
      setLoading(false);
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
          title: complaint.title,
          category: complaint.category,
          priority: complaint.priority,
          description: complaint.description,
          status: complaint.status,
          admin_note: complaint.admin_note,
          createdAt: complaint.created_at,
          attachments: (complaint.attachments || []).map((attachment) => attachment.name),
        })));
      })
      .catch((error) => {
        if (active) setHistoryError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [complaintHistory, user]);

  return (
    <div className="page-shell">
      <SiteHeader />
      <main className="complaint-page has-site-nav">
        <section className="history-shell">
          <div className="history-heading">
            <div>
              <p className="eyebrow">LAYANAN PENGHUNI</p>
              <h1>Riwayat pengaduan</h1>
              <p>Pantau laporan dan perkembangan penanganannya di sini.</p>
            </div>
            <div className="history-heading-actions">
              <span className="history-count">{historyDetails.length} laporan</span>
              <button className="history-new-button" type="button" onClick={() => navigate("/pengaduan")}>+ Buat Pengaduan</button>
            </div>
          </div>

          {historyError && <p className="flow-error" role="alert">{historyError}</p>}
          {loading ? (
            <p className="history-note">Memuat riwayat pengaduan...</p>
          ) : historyDetails.length === 0 ? (
            <div className="history-empty">
              <span className="history-empty-icon">☷</span>
              <h2>Belum ada pengaduan</h2>
              <p>Pengaduan yang kamu kirim akan tampil di halaman ini.</p>
              <button type="button" onClick={() => navigate("/pengaduan")}>Buat pengaduan pertama</button>
            </div>
          ) : (
            <div className="history-list">
              {historyDetails.map((complaint) => (
                <article className="history-card" key={complaint.id}>
                  <div className="history-card-top">
                    <div>
                      <span className="history-category">{complaint.category}</span>
                      <h2>{complaint.title || complaint.location}</h2>
                    </div>
                    <span className={`status-pill ${complaint.status === "completed" || complaint.status === "Selesai" ? "status-done" : complaint.status === "pending" ? "status-pending" : ""}`}>{complaintStatusLabels[complaint.status] || complaint.status}</span>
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
                    {complaint.admin_note && <p className="history-admin-note"><strong>Tanggapan admin:</strong> {complaint.admin_note}</p>}
                  </details>
                </article>
              ))}
            </div>
          )}
          <p className="history-note">Riwayat akun tersinkron; pengaduan tamu tersimpan di browser ini.</p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function HomePage() {
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const [rooms, setRooms] = useState(initialRooms);
  const [activeSection, setActiveSection] = useState("");
  const requestedRoomId = new URLSearchParams(routeLocation.search).get("roomId");

  useEffect(() => {
    let active = true;
    apiRequest("/rooms")
      .then((result) => {
        const loadedRooms = Array.isArray(result) ? result : result?.rooms;
        if (active && Array.isArray(loadedRooms) && loadedRooms.length > 0) setRooms(loadedRooms);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!requestedRoomId) return;
    navigate(`/rooms/${encodeURIComponent(requestedRoomId)}`, { replace: true });
  }, [requestedRoomId, navigate]);

  useEffect(() => {
    if (routeLocation.hash) {
      const target = document.getElementById(routeLocation.hash.slice(1));
      if (target) {
        window.setTimeout(() => target.scrollIntoView({ behavior: "smooth" }), 80);
      }
    }
  }, [routeLocation.hash]);

  useEffect(() => {
    const updateSection = () => {
      const current = ["about", "facilities"].find((id) => {
        const el = document.getElementById(id);
        return el && el.getBoundingClientRect().top <= 160;
      });
      setActiveSection(current || "");
    };
    updateSection();
    window.addEventListener("scroll", updateSection, { passive: true });
    return () => window.removeEventListener("scroll", updateSection);
  }, []);

  const formatPrice = (price) => `Rp ${Number(price || 0).toLocaleString("id-ID")}`;

  return (
    <div className="page-shell">
      <SiteHeader activeSection={activeSection} />

      <main className="has-site-nav">
        <section className="hero-arch">
          <div className="hero-arch-top">
            <div>
              <p className="eyebrow">HOUSE OF SEKAR · HUNIAN TENANG</p>
              <h1>Tinggal tenang,<br /><em>seperti di rumah.</em></h1>
            </div>
            <div className="hero-arch-aside">
              <p>Hunian kost modern dengan kamar siap huni, tur bangunan 3D interaktif, dan durasi sewa fleksibel.</p>
              <div className="hero-cta-row">
                <button className="about-primary-button" type="button" onClick={() => navigate("/rooms")}>
                  Pesan &amp; Pilih Kamar <Icon name="arrow" size={16} />
                </button>
                <button className="hero-secondary-link" type="button" onClick={() => navigate("/rooms#house-3d")}>
                  Tur Rumah 3D
                </button>
              </div>
            </div>
          </div>

          <div className="hero-diptych">
            <figure className="hero-diptych-photo">
              <img src="https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1600&q=90" alt="Interior kamar House of Sekar yang tenang dan hangat" />
            </figure>
            <aside className="hero-diptych-ledger">
              <p className="eyebrow">RINGKASAN HUNIAN</p>
              <dl>
                <div><dt>Tipe Kamar</dt><dd>{String(rooms.length || 3).padStart(2, "0")} Pilihan</dd></div>
                <div><dt>Rating Penghuni</dt><dd>4.8 / 5.0</dd></div>
                <div><dt>Keamanan</dt><dd>24 Jam · CCTV</dd></div>
                <div><dt>Durasi Sewa</dt><dd>Harian – Tahunan</dd></div>
              </dl>
              <button type="button" className="hero-ledger-cta" onClick={() => navigate("/rooms")}>
                Jelajahi semua kamar <Icon name="arrow" size={15} />
              </button>
            </aside>
          </div>
        </section>

        <section className="home-index-section">
          <div className="home-index-head">
            <div>
              <p className="eyebrow">KOLEKSI HUNIAN</p>
              <h2>Tiga pilihan ruang untuk keseharianmu</h2>
            </div>
            <button type="button" className="section-link-btn" onClick={() => navigate("/rooms")}>
              Buka halaman pesan kamar <Icon name="arrow" size={15} />
            </button>
          </div>

          <div className="home-index-list">
            {rooms.slice(0, 3).map((room, i) => (
              <button
                key={room.id}
                type="button"
                className="home-index-row"
                onClick={() => navigate(`/rooms/${encodeURIComponent(room.id)}`)}
              >
                <span className="home-index-num">{String(i + 1).padStart(2, "0")}</span>
                <img src={room.image || room.image_url} alt={room.name} />
                <div className="home-index-title">
                  <strong>{room.name}</strong>
                  <span>{room.type} · {room.size} · {room.bed}</span>
                </div>
                <span className="home-index-price">
                  {formatPrice(room.prices?.month || getRoomStartingPrice(room)?.amount)}
                  <small>/bulan</small>
                </span>
                <span className="home-index-arrow" aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </section>

        <section className="facilities-min" id="facilities">
          <div className="facilities-min-inner">
            <div className="facilities-min-lead">
              <p className="eyebrow">KENYAMANAN SEHARI-HARI</p>
              <h2>Semua yang kamu butuhkan, telah tersedia.</h2>
              <p>Dirancang agar belajar, bekerja, dan beristirahat terasa lebih tenang tanpa repot.</p>
            </div>
            <ul className="facilities-min-list">
              <li><span>01</span><div><strong>Wi-Fi Cepat 24 Jam</strong><p>Koneksi stabil untuk kerja dan kuliah.</p></div></li>
              <li><span>02</span><div><strong>Kamar Siap Huni</strong><p>Furnitur lengkap, bersih, dan terawat.</p></div></li>
              <li><span>03</span><div><strong>Keamanan &amp; CCTV</strong><p>Area aman dengan pengelola responsif.</p></div></li>
              <li><span>04</span><div><strong>Dapur &amp; Ruang Bersama</strong><p>Area nyaman untuk memasak dan bersantai.</p></div></li>
              <li><span>05</span><div><strong>Area Parkir &amp; Laundry</strong><p>Fasilitas pendukung harian yang praktis.</p></div></li>
              <li><span>06</span><div><strong>Lingkungan Tenang</strong><p>Strategis namun tetap nyaman untuk istirahat.</p></div></li>
            </ul>
          </div>
        </section>

        <AboutSections />
      </main>

      <SiteFooter />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/rooms" element={<RoomsPage />} />
          <Route path="/rooms/:roomId" element={<RoomDetailPage />} />
          <Route path="/pengaduan" element={<ComplaintPage />} />
          <Route path="/riwayat" element={<ComplaintHistoryPage />} />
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
