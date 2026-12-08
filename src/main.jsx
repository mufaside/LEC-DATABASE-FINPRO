import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const rooms = [
  {
    id: 1,
    name: "Kamar Mawar",
    type: "Kamar standar",
    location: "Margonda, Depok",
    distance: "3 menit ke kampus",
    price: 850000,
    rating: 4.9,
    tag: "Favorit",
    image: "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=900&q=85",
  },
  {
    id: 2,
    name: "Kamar Melati",
    type: "Kamar balkon",
    location: "Kemang, Jakarta Selatan",
    distance: "Dekat stasiun MRT",
    price: 1200000,
    rating: 4.8,
    tag: "Baru",
    image: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=900&q=85",
  },
  {
    id: 3,
    name: "Kamar Anggrek",
    type: "Kamar luas",
    location: "Babarsari, Yogyakarta",
    distance: "Dekat pusat kuliner",
    price: 950000,
    rating: 4.7,
    tag: "Promo",
    image: "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=900&q=85",
  },
];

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

function App() {
  const [duration, setDuration] = useState("Per bulan");
  const [location, setLocation] = useState("");
  const [liked, setLiked] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [toast, setToast] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showComplaint, setShowComplaint] = useState(false);
  const [complaintSent, setComplaintSent] = useState(false);
  const [showComplaintHistory, setShowComplaintHistory] = useState(false);
  const [submittedComplaint, setSubmittedComplaint] = useState(null);
  const [complaintHistory, setComplaintHistory] = useState(() => {
    try {
      const saved = window.localStorage.getItem("house-of-sekar-complaints");
      const history = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(history)) {
        throw new TypeError("Format riwayat pengaduan tidak valid.");
      }
      return history;
    } catch (error) {
      console.error("Gagal memuat riwayat pengaduan.", error);
      return [];
    }
  });

  const filteredRooms = useMemo(() => {
    const term = location.trim().toLowerCase();
    return term ? rooms.filter((room) => `${room.location} ${room.name}`.toLowerCase().includes(term)) : rooms;
  }, [location]);

  const toggleLiked = (id) => {
    setLiked((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const submitBooking = (event) => {
    event.preventDefault();
    setSelectedRoom(null);
    setToast("Permintaan booking berhasil dikirim");
    window.setTimeout(() => setToast(""), 3200);
  };

  const submitLogin = (event) => {
    event.preventDefault();
    setToast("Berhasil masuk");
    window.setTimeout(() => setToast(""), 3200);
  };

  const submitComplaint = (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const complaint = {
      id: `HS-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`,
      name: formData.get("name"),
      contact: formData.get("contact"),
      location: formData.get("location"),
      category: formData.get("category"),
      priority: formData.get("priority"),
      description: formData.get("description"),
      createdAt: new Date().toISOString(),
      status: "Diproses",
    };
    const updatedHistory = [complaint, ...complaintHistory];
    setComplaintHistory(updatedHistory);
    setSubmittedComplaint(complaint);
    try {
      window.localStorage.setItem("house-of-sekar-complaints", JSON.stringify(updatedHistory));
    } catch (error) {
      console.error("Gagal menyimpan riwayat pengaduan.", error);
      setToast("Pengaduan terkirim, tetapi riwayat gagal disimpan di perangkat ini.");
      window.setTimeout(() => setToast(""), 4000);
    }
    setComplaintSent(true);
  };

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
            <span className="history-count">{complaintHistory.length} laporan</span>
          </div>

          {complaintHistory.length === 0 ? (
            <div className="history-empty">
              <span className="history-empty-icon">☷</span>
              <h2>Belum ada pengaduan</h2>
              <p>Pengaduan yang kamu kirim akan tampil di halaman ini.</p>
              <button onClick={() => { setShowComplaintHistory(false); setShowComplaint(true); setComplaintSent(false); }}>Buat pengaduan pertama</button>
            </div>
          ) : (
            <div className="history-list">
              {complaintHistory.map((complaint) => (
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
                  </details>
                </article>
              ))}
            </div>
          )}
          <p className="history-note">Riwayat ini tersimpan di browser pada perangkat yang kamu gunakan.</p>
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
                <input type="file" accept="image/*,.pdf" multiple />
                <span className="upload-icon">＋</span>
                <span><strong>Unggah foto atau dokumen</strong><small>PNG, JPG, atau PDF · Maks. 5 MB</small></span>
              </label>

              <button className="complaint-submit" type="submit">Kirim pengaduan <Icon name="arrow" size={16} /></button>
            </form>
          )}
        </section>
        {toast && <div className="toast">{toast}</div>}
      </main>
    );
  }

  if (showLogin) {
    return (
      <main className="login-page">
        <section className="login-panel">
          <button className="login-back" onClick={() => setShowLogin(false)} aria-label="Kembali ke beranda">
            <span>←</span> Kembali
          </button>
          <a className="brand login-brand" href="#" onClick={(event) => { event.preventDefault(); setShowLogin(false); }}>
            <span className="brand-mark">HS</span>
            <span>House of Sekar</span>
          </a>

          <div className="login-content">
            <p className="eyebrow">SELAMAT DATANG KEMBALI</p>
            <h1>Masuk ke akunmu</h1>
            <p className="login-description">Kelola pemesanan dan temukan tempat singgah favoritmu.</p>

            <form className="login-form" onSubmit={submitLogin}>
              <label>
                Email
                <input type="email" placeholder="nama@email.com" required />
              </label>
              <label>
                Kata sandi
                <div className="password-input">
                  <input type={showPassword ? "text" : "password"} placeholder="Masukkan kata sandi" required />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}>
                    {showPassword ? "Sembunyikan" : "Tampilkan"}
                  </button>
                </div>
              </label>
              <div className="login-options">
                <label className="remember-option">
                  <input type="checkbox" />
                  <span>Ingat saya</span>
                </label>
                <a href="#">Lupa kata sandi?</a>
              </div>
              <button className="login-submit" type="submit">Masuk</button>
            </form>

            <p className="register-text">Belum punya akun? <button type="button" onClick={() => setShowLogin(false)}>Daftar sekarang</button></p>
          </div>
        </section>

        <section className="login-visual" aria-label="Interior House of Sekar">
          <img src="https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1400&q=90" alt="Interior rumah yang nyaman" />
          <div className="login-quote">
            <span>“</span>
            <p>Tempat yang terasa seperti rumah, dari hari pertama kamu tiba.</p>
          </div>
        </section>
        {toast && <div className="toast">{toast}</div>}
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
          <button className="mobile-login" onClick={() => { setMenuOpen(false); setShowLogin(true); }}>Masuk</button>
        </nav>
        <div className="nav-actions">
          <button className="text-button" onClick={() => setShowLogin(true)}>Masuk</button>
          <button className="outline-button">Daftar</button>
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

            <div className="search-card">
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
                  <input type="text" placeholder="Pilih tanggal" onFocus={(event) => event.target.type = "date"} />
                </div>
              </div>
              <button className="search-button" onClick={() => document.querySelector("#rooms")?.scrollIntoView({ behavior: "smooth" })} aria-label="Cari kamar">
                <Icon name="search" />
              </button>
            </div>

            <div className="duration-row">
              <span>Tinggal:</span>
              {["Per hari", "Per minggu", "Per bulan", "Per tahun"].map((item) => (
                <button key={item} className={duration === item ? "active" : ""} onClick={() => setDuration(item)}>{item}</button>
              ))}
            </div>
          </div>

          <div className="hero-visual">
            <div className="arch-image">
              <img src="https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1100&q=90" alt="Interior kamar yang hangat dan nyaman" />
            </div>
            <div className="floating-card">
              <div className="guest-stack">
                <img src="https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=100&q=80" alt="" />
                <img src="https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=100&q=80" alt="" />
                <img src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80" alt="" />
              </div>
              <div><strong>1.200+ penghuni</strong><span>nyaman bersama kami</span></div>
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
            <a href="#rooms">Lihat semua <Icon name="arrow" size={16} /></a>
          </div>

          <div className="room-grid">
            {filteredRooms.map((room) => (
              <article className="room-card" key={room.id}>
                <div className="room-image">
                  <img src={room.image} alt={room.name} />
                  <span className="room-tag">{room.tag}</span>
                  <button className={liked.includes(room.id) ? "heart-button liked" : "heart-button"} onClick={() => toggleLiked(room.id)} aria-label="Simpan kamar">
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
                    <p><strong>Rp {room.price.toLocaleString("id-ID")}</strong><span> /bulan</span></p>
                    <button onClick={() => setSelectedRoom(room)}>Lihat detail <Icon name="arrow" size={15} /></button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {filteredRooms.length === 0 && <div className="empty-state">Belum ada kamar di lokasi tersebut.</div>}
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

      {selectedRoom && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSelectedRoom(null)}>
          <div className="booking-modal" role="dialog" aria-modal="true" aria-label={`Booking ${selectedRoom.name}`}>
            <button className="modal-close" onClick={() => setSelectedRoom(null)}><Icon name="close" /></button>
            <img src={selectedRoom.image} alt={selectedRoom.name} />
            <div className="modal-content">
              <p className="eyebrow">{selectedRoom.type}</p>
              <h2>{selectedRoom.name}</h2>
              <p className="modal-location"><Icon name="pin" size={15} /> {selectedRoom.location}</p>
              <form onSubmit={submitBooking}>
                <label>Durasi menginap
                  <select defaultValue={duration}>
                    <option>Per hari</option><option>Per minggu</option><option>Per bulan</option><option>Per tahun</option>
                  </select>
                </label>
                <label>Tanggal mulai
                  <input type="date" required />
                </label>
                <button type="submit" className="book-button">Ajukan Booking · Rp {selectedRoom.price.toLocaleString("id-ID")}</button>
              </form>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
