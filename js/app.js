/**
 * FRONTEND ENGINE - CBT SEKOLAH (VANILLA JS SPA)
 */

const AppState = {
  config: {
    nama_sekolah: "CBT SEKOLAH",
    logo_url: "https://cdn-icons-png.flaticon.com/512/2997/2997322.png",
    alamat: ""
  },
  session: null,
  dashboard: null,
  adminTab: "sekolah",
  guruTab: "soal",
  exam: {
    active: false,
    soals: [],
    currentIndex: 0,
    answers: {},
    ragu: {},
    serverEndEpoch: 0,
    waktuMulaiStr: "",
    timerInterval: null,
    sessionCheckInterval: null,
    draftSyncInterval: null,
    violations: 0,
    maxViolations: 3,
    isSubmitting: false,
    submissionId: ""
  },
  wordPreviewItems: [],
  selectedHasilId: null
};

const STORAGE_KEY_SESSION = "cbt_sekolah_session_v1";
const STORAGE_KEY_EXAM_PROGRESS = "cbt_sekolah_exam_progress_v1";

function isStudentExamActive() {
  return !!(
    AppState.session &&
    AppState.session.role === "siswa" &&
    AppState.exam.active &&
    !AppState.exam.isSubmitting
  );
}

document.addEventListener("DOMContentLoaded", async () => {
  await loadPublicConfig();

  const savedSession = localStorage.getItem(STORAGE_KEY_SESSION);
  if (savedSession) {
    try {
      AppState.session = JSON.parse(savedSession);
      const val = await apiCall({
        action: "validateSession",
        user_id: AppState.session.userId,
        session_id: AppState.session.session_id,
        id_jadwal: AppState.session.role === "siswa" ? (AppState.session.extra?.jadwal?.id_jadwal || "-") : "-"
      });

      if (!val.success) {
        await forceCleanToHome(val.message || "Sesi Anda telah berakhir.");
        return;
      }

      if (AppState.session.role === "admin") {
        await renderAdminPanel();
      } else if (AppState.session.role === "guru") {
        await renderGuruPanel();
      } else if (AppState.session.role === "siswa") {
        const cekHasil = await apiCall({
          action: "cekHasilSiswa",
          user_id: AppState.session.userId,
          id_jadwal: AppState.session.extra.jadwal.id_jadwal
        });
        if (cekHasil.exists) {
          renderExamFinishedScreen(cekHasil.hasil);
        } else {
          renderStudentConfirmationScreen();
        }
      }
    } catch (e) {
      await forceCleanToHome();
    }
  } else {
    showHome(false);
  }
});

async function apiCall(payload) {
  if (!API_URL || API_URL.includes("GANTI_DENGAN_ID_WEB_APP_ANDA")) {
    throw new Error("API_URL di js/config.js belum diisi dengan URL Web App Google Apps Script.");
  }

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error("Koneksi ke server gagal (HTTP " + response.status + ")");
  }

  return await response.json();
}

async function loadPublicConfig() {
  try {
    const res = await apiCall({ action: "getPublicConfig" });
    if (res.success && res.data) {
      AppState.config = res.data;
    }
  } catch (err) {
    console.warn("Gagal memuat konfigurasi publik:", err.message);
  }
}

function showBlockingOverlay(messageText) {
  const overlay = document.getElementById("blocking-overlay");
  const textEl = document.getElementById("blocking-overlay-text");
  textEl.textContent = messageText;
  overlay.classList.remove("hidden");
}

function hideBlockingOverlay() {
  document.getElementById("blocking-overlay").classList.add("hidden");
}

function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  const colors = {
    success: "bg-emerald-600 text-white",
    error: "bg-red-600 text-white",
    warning: "bg-amber-500 text-slate-950",
    info: "bg-slate-800 text-white"
  };
  const toast = document.createElement("div");
  toast.className = `${colors[type] || colors.info} px-4 py-3 rounded-xl shadow-lg text-sm font-semibold pointer-events-auto transition transform duration-300`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add("opacity-0");
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

async function enterFullscreenMode() {
  const elem = document.documentElement;
  try {
    if (!document.fullscreenElement) {
      if (elem.requestFullscreen) await elem.requestFullscreen();
      else if (elem.webkitRequestFullscreen) await elem.webkitRequestFullscreen();
      else if (elem.msRequestFullscreen) await elem.msRequestFullscreen();
    }
  } catch (err) {
    console.warn("Fullscreen request butuh interaksi pengguna:", err);
  }
}

async function exitFullscreenMode() {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
    }
  } catch (err) {
    console.warn("Exit fullscreen error:", err);
  }
}

async function showHome(callApiLogout = true) {
  stopExamGuards();
  await exitFullscreenMode();

  const currentSession = AppState.session;
  if (callApiLogout && currentSession) {
    try {
      await apiCall({
        action: "logout",
        user_id: currentSession.userId,
        session_id: currentSession.session_id
      });
    } catch (e) {
      console.warn("Logout API warning:", e);
    }
  }

  localStorage.removeItem(STORAGE_KEY_SESSION);
  localStorage.removeItem(STORAGE_KEY_EXAM_PROGRESS);
  AppState.session = null;
  AppState.dashboard = null;
  AppState.exam.active = false;

  try {
    window.history.replaceState({ page: "home" }, "", window.location.pathname);
    window.history.pushState({ page: "home" }, "", window.location.pathname);
  } catch (e) {}

  window.onpopstate = function () {
    if (!AppState.session) {
      window.history.pushState({ page: "home" }, "", window.location.pathname);
      renderLandingPage();
    }
  };

  renderLandingPage();
}

async function forceCleanToHome(alertMessage) {
  if (alertMessage) showToast(alertMessage, "error");
  await showHome(false);
}

function renderLandingPage(activeLoginRole = null) {
  const root = document.getElementById("app-root");
  const cfg = AppState.config;

  root.innerHTML = `
    <div class="flex-1 flex flex-col justify-between bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100">
      <main class="flex-1 flex flex-col items-center justify-center px-4 py-10">
        <div class="text-center max-w-xl mx-auto mb-8">
          <div class="w-24 h-24 sm:w-28 sm:h-28 mx-auto mb-4 rounded-2xl bg-white shadow-md border border-slate-200/80 p-3 flex items-center justify-center">
            <img src="${escapeHtml(cfg.logo_url || 'https://cdn-icons-png.flaticon.com/512/2997/2997322.png')}"
                 alt="Logo Sekolah"
                 class="max-h-full max-w-full object-contain"
                 onerror="this.src='https://cdn-icons-png.flaticon.com/512/2997/2997322.png'" />
          </div>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            ${escapeHtml(cfg.nama_sekolah || "CBT SEKOLAH")}
          </h1>
          <p class="text-sm sm:text-base text-slate-500 mt-1">${escapeHtml(cfg.alamat || "Sistem Ujian Berbasis Komputer")}</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl mb-8">
          <button onclick="renderLandingPage('siswa')"
            class="group p-5 rounded-2xl border-2 transition-all text-left shadow-sm ${activeLoginRole === 'siswa' ? 'border-blue-600 bg-blue-600 text-white shadow-blue-200' : 'border-slate-200 bg-white hover:border-blue-500 text-slate-800'}">
            <div class="text-xs font-bold uppercase tracking-wider ${activeLoginRole === 'siswa' ? 'text-blue-100' : 'text-blue-600'} mb-1">Peserta Ujian</div>
            <div class="text-lg font-extrabold">Login Siswa</div>
            <p class="text-xs mt-1 ${activeLoginRole === 'siswa' ? 'text-blue-100' : 'text-slate-500'}">Masuk dengan akun & token ujian</p>
          </button>

          <button onclick="renderLandingPage('guru')"
            class="group p-5 rounded-2xl border-2 transition-all text-left shadow-sm ${activeLoginRole === 'guru' ? 'border-emerald-600 bg-emerald-600 text-white shadow-emerald-200' : 'border-slate-200 bg-white hover:border-emerald-500 text-slate-800'}">
            <div class="text-xs font-bold uppercase tracking-wider ${activeLoginRole === 'guru' ? 'text-emerald-100' : 'text-emerald-600'} mb-1">Pendidik</div>
            <div class="text-lg font-extrabold">Login Guru</div>
            <p class="text-xs mt-1 ${activeLoginRole === 'guru' ? 'text-emerald-100' : 'text-slate-500'}">Kelola soal, nilai esai & sesi siswa</p>
          </button>

          <button onclick="renderLandingPage('admin')"
            class="group p-5 rounded-2xl border-2 transition-all text-left shadow-sm ${activeLoginRole === 'admin' ? 'border-slate-900 bg-slate-900 text-white shadow-slate-300' : 'border-slate-200 bg-white hover:border-slate-800 text-slate-800'}">
            <div class="text-xs font-bold uppercase tracking-wider ${activeLoginRole === 'admin' ? 'text-slate-300' : 'text-slate-500'} mb-1">Operator</div>
            <div class="text-lg font-extrabold">Login Admin</div>
            <p class="text-xs mt-1 ${activeLoginRole === 'admin' ? 'text-slate-300' : 'text-slate-500'}">Pengaturan sistem, jadwal & sesi</p>
          </button>
        </div>

        ${activeLoginRole ? renderLoginFormCard(activeLoginRole) : `
          <div class="text-center text-xs text-slate-400">
            Pilih salah satu peran di atas untuk masuk ke dalam sistem.
          </div>
        `}
      </main>

      <footer class="py-4 text-center text-xs text-slate-400 border-t border-slate-200/60 bg-white/60">
        &copy; ${new Date().getFullYear()} ${escapeHtml(cfg.nama_sekolah || "CBT Sekolah")} &bull; Computer-Based Test System
      </footer>
    </div>
  `;
}

function renderLoginFormCard(role) {
  const roleTitles = {
    siswa: { title: "Login Peserta Ujian (Siswa)", badge: "bg-blue-600", hint: "Demo: siswa1 / siswa123 / Token: KJP" },
    guru: { title: "Login Guru Pengampu", badge: "bg-emerald-600", hint: "Demo: guru1 / guru123" },
    admin: { title: "Login Administrator", badge: "bg-slate-900", hint: "Demo: admin / admin123" }
  };
  const info = roleTitles[role];

  return `
    <div class="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8">
      <div class="flex items-center justify-between mb-6">
        <h2 class="text-lg sm:text-xl font-extrabold text-slate-900">${info.title}</h2>
        <span class="px-2.5 py-1 rounded-full text-[11px] font-bold text-white uppercase ${info.badge}">${role}</span>
      </div>

      <form onsubmit="handleLoginSubmit(event, '${role}')" class="space-y-4">
        <div>
          <label class="block text-xs font-bold uppercase text-slate-600 mb-1.5">Username</label>
          <input type="text" id="login-username" required autocomplete="off"
                 placeholder="Masukkan username"
                 class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 outline-none text-sm font-medium" />
        </div>

        <div>
          <label class="block text-xs font-bold uppercase text-slate-600 mb-1.5">Password</label>
          <input type="password" id="login-password" required
                 placeholder="Masukkan password"
                 class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 outline-none text-sm font-medium" />
        </div>

        ${role === "siswa" ? `
          <div>
            <label class="block text-xs font-bold uppercase text-slate-600 mb-1.5">Token Ujian (3 Huruf)</label>
            <input type="text" id="login-token" required maxlength="6" autocomplete="off"
                   placeholder="Contoh: KJP"
                   class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 outline-none text-base font-extrabold uppercase tracking-widest text-center" />
          </div>
        ` : ""}

        <div id="login-error-box" class="hidden p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-semibold"></div>

        <button type="submit" id="btn-submit-login"
                class="w-full py-3.5 px-6 rounded-xl ${info.badge} hover:opacity-95 text-white font-bold text-sm sm:text-base shadow-md transition">
          Masuk Sekarang
        </button>

        <p class="text-[11px] text-center text-slate-400 pt-1">${info.hint}</p>
      </form>
    </div>
  `;
}

async function handleLoginSubmit(event, role) {
  event.preventDefault();
  const username = document.getElementById("login-username").value.trim();
  const password = document.getElementById("login-password").value.trim();
  const tokenEl = document.getElementById("login-token");
  const token = tokenEl ? tokenEl.value.trim().toUpperCase() : "";
  const errBox = document.getElementById("login-error-box");
  const btn = document.getElementById("btn-submit-login");

  errBox.classList.add("hidden");
  btn.disabled = true;

  if (role === "siswa") {
    showBlockingOverlay("Silahkan menunggu Ujian akan segera dimulai");
  } else {
    btn.textContent = "Memverifikasi...";
  }

  try {
    const res = await apiCall({
      action: "login",
      role: role,
      username: username,
      password: password,
      token: token,
      device_info: navigator.userAgent.substring(0, 80)
    });

    hideBlockingOverlay();
    btn.disabled = false;
    btn.textContent = "Masuk Sekarang";

    if (!res.success) {
      errBox.textContent = res.message;
      errBox.classList.remove("hidden");
      return;
    }

    AppState.session = {
      role: res.role,
      userId: res.userId,
      session_id: res.session_id,
      user: res.user,
      extra: res.extra || {}
    };
    localStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(AppState.session));

    if (role === "admin") {
      await renderAdminPanel();
    } else if (role === "guru") {
      await renderGuruPanel();
    } else if (role === "siswa") {
      renderStudentConfirmationScreen();
    }
  } catch (err) {
    hideBlockingOverlay();
    btn.disabled = false;
    btn.textContent = "Masuk Sekarang";
    errBox.textContent = err.message;
    errBox.classList.remove("hidden");
  }
}

function renderStudentConfirmationScreen() {
  const s = AppState.session;
  const user = s.user;
  const jadwal = s.extra.jadwal;
  const root = document.getElementById("app-root");

  root.innerHTML = `
    <div class="min-h-screen bg-slate-100 flex flex-col">
      <header class="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <img src="${escapeHtml(AppState.config.logo_url)}" class="w-9 h-9 object-contain" alt="Logo" />
          <div>
            <div class="text-sm font-extrabold text-slate-900">${escapeHtml(AppState.config.nama_sekolah)}</div>
            <div class="text-xs text-slate-500">Konfirmasi Data Peserta Ujian</div>
          </div>
        </div>
        <button onclick="showHome(true)" class="px-4 py-2 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 text-xs font-bold">
          Logout
        </button>
      </header>

      <main class="flex-1 flex items-center justify-center p-4">
        <div class="bg-white rounded-2xl shadow-lg border border-slate-200 max-w-xl w-full p-6 sm:p-8">
          <div class="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold mb-3">
            JADWAL AKTIF &bull; ${escapeHtml(jadwal.tanggal)} (${escapeHtml(jadwal.jam_mulai)} - ${escapeHtml(jadwal.jam_selesai)} WIB)
          </div>
          <h1 class="text-xl sm:text-2xl font-extrabold text-slate-900 mb-1">${escapeHtml(jadwal.nama_pelajaran)}</h1>
          <p class="text-xs text-slate-500 mb-6">Kode Mapel: ${escapeHtml(jadwal.kode_mapel)} &bull; Token: ${escapeHtml(jadwal.token)}</p>

          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5 text-sm mb-6">
            <div class="flex justify-between"><span class="text-slate-500">Nama Peserta</span><span class="font-bold text-slate-900">${escapeHtml(user.nama_siswa)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">NIS</span><span class="font-bold text-slate-900">${escapeHtml(user.NIS)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Kelas / Jurusan</span><span class="font-bold text-slate-900">${escapeHtml(s.extra.nama_kelas)} - ${escapeHtml(s.extra.nama_jurusan)}</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Jumlah Soal</span><span class="font-bold text-blue-700">${s.extra.jumlah_soal} Butir</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Alokasi Waktu</span><span class="font-bold text-blue-700">${jadwal.durasi_menit} Menit</span></div>
            <div class="flex justify-between"><span class="text-slate-500">Batas Pelanggaran</span><span class="font-bold text-red-600">Maksimal ${jadwal.max_pelanggaran} Kali</span></div>
          </div>

          <div class="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed mb-6">
            <strong>Perhatian:</strong> Setelah menekan tombol <em>Mulai Ujian</em>, layar akan masuk ke mode <strong>Fullscreen</strong>. Jika sebelumnya sempat terputus dan di-reset oleh guru/admin, jawaban dan sisa waktu Anda akan dilanjutkan otomatis.
          </div>

          <button id="btn-mulai-ujian" onclick="startStudentExam()"
                  class="w-full py-4 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-base shadow-lg shadow-blue-600/20 transition">
            Mulai / Lanjutkan Ujian
          </button>
        </div>
      </main>
    </div>
  `;
}

async function startStudentExam() {
  const btn = document.getElementById("btn-mulai-ujian");
  if (btn) btn.disabled = true;

  await enterFullscreenMode();
  showBlockingOverlay("Silahkan menunggu Ujian akan segera dimulai");

  try {
    const s = AppState.session;
    let res = await apiCall({
      action: "requestMulaiUjian",
      user_id: s.userId,
      session_id: s.session_id,
      id_jadwal: s.extra.jadwal.id_jadwal
    });

    if (!res.success) {
      hideBlockingOverlay();
      await exitFullscreenMode();
      if (res.invalidSession || res.scheduleExpired) {
        await forceCleanToHome(res.message);
      } else {
        showToast(res.message, "error");
        if (btn) btn.disabled = false;
      }
      return;
    }

    while (res.status === "MENUNGGU") {
      await new Promise(r => setTimeout(r, 1500));
      res = await apiCall({
        action: "cekStatusAntrian",
        id_antrian: res.id_antrian
      });
    }

    const examData = res.examData;
    AppState.exam.active = true;
    AppState.exam.soals = examData.soals;
    AppState.exam.currentIndex = 0;
    AppState.exam.serverEndEpoch = examData.serverEndEpoch;
    AppState.exam.waktuMulaiStr = examData.waktuMulaiStr;
    AppState.exam.violations = examData.currentViolations || 0;
    AppState.exam.maxViolations = examData.maxPelanggaran || 3;
    AppState.exam.answers = examData.savedAnswers || {};
    AppState.exam.ragu = examData.savedRagu || {};
    AppState.exam.isSubmitting = false;
    AppState.exam.submissionId = "SUB-" + s.userId + "-" + s.extra.jadwal.id_jadwal + "-" + (examData.waktuMulaiStr || Date.now());

    const savedProg = localStorage.getItem(STORAGE_KEY_EXAM_PROGRESS);
    if (savedProg) {
      try {
        const parsed = JSON.parse(savedProg);
        if (parsed.id_jadwal === s.extra.jadwal.id_jadwal && parsed.user_id === s.userId) {
          AppState.exam.answers = Object.assign({}, examData.savedAnswers || {}, parsed.answers || {});
          AppState.exam.ragu = Object.assign({}, examData.savedRagu || {}, parsed.ragu || {});
        }
      } catch (e) {}
    }

    hideBlockingOverlay();
    activateExamGuards();
    renderExamWorkspace();
    if (examData.resumed) {
      showToast("Progres jawaban & sisa waktu Anda berhasil dilanjutkan.", "success");
    }
  } catch (err) {
    hideBlockingOverlay();
    await exitFullscreenMode();
    showToast("Gagal memulai ujian: " + err.message, "error");
    if (btn) btn.disabled = false;
  }
}

function renderExamWorkspace() {
  const s = AppState.session;
  const ex = AppState.exam;
  const soal = ex.soals[ex.currentIndex];
  const root = document.getElementById("app-root");

  if (!soal) {
    root.innerHTML = `<div class="p-8 text-center">Belum ada soal tersedia untuk mata pelajaran ini.</div>`;
    return;
  }

  const currentAns = ex.answers[soal.id_soal] || {};
  const isRagu = !!ex.ragu[soal.id_soal];
  const isFirst = ex.currentIndex === 0;
  const isLast = ex.currentIndex === ex.soals.length - 1;

  root.innerHTML = `
    <div class="min-h-screen bg-slate-100 flex flex-col exam-protected-area">
      <header class="bg-slate-900 text-white px-4 py-3 shadow-md sticky top-0 z-30">
        <div class="cbt-container flex items-center justify-between gap-2">
          <div class="truncate">
            <div class="text-xs text-slate-400 font-semibold truncate">${escapeHtml(s.extra.jadwal.nama_pelajaran)}</div>
            <div class="text-sm sm:text-base font-extrabold truncate">${escapeHtml(s.user.nama_siswa)} (${escapeHtml(s.user.NIS)})</div>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <div class="hidden sm:block text-right">
              <div class="text-[10px] uppercase text-slate-400">Pelanggaran</div>
              <div class="text-xs font-bold text-amber-400">${ex.violations} / ${ex.maxViolations}</div>
            </div>
            <div class="px-3.5 py-1.5 rounded-xl bg-blue-600 font-mono text-base sm:text-lg font-extrabold tracking-wider" id="exam-timer-display">
              --:--:--
            </div>
          </div>
        </div>
      </header>

      <main class="flex-1 cbt-container py-5">
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-8">
          <div class="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
            <div class="flex items-center gap-2.5">
              <span class="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white font-extrabold text-sm">
                Soal No. ${ex.currentIndex + 1} <span class="font-normal opacity-80">/ ${ex.soals.length}</span>
              </span>
              <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold">
                ${escapeHtml(soal.jenis_soal)}
              </span>
            </div>

            <label class="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs sm:text-sm font-bold">
              <input type="checkbox" ${isRagu ? "checked" : ""} onchange="toggleRaguSoal('${soal.id_soal}', this.checked)"
                     class="w-4 h-4 accent-amber-500 rounded" />
              Ragu-Ragu
            </label>
          </div>

          ${soal.gambar_url ? `
            <div class="mb-6">
              <img src="${escapeHtml(soal.gambar_url)}" alt="Gambar Soal"
                   class="max-h-72 sm:max-h-96 w-auto rounded-xl border border-slate-200 shadow-sm object-contain" />
            </div>
          ` : ""}

          <div class="cbt-question-text text-slate-900 font-medium whitespace-pre-line mb-6">
            ${escapeHtml(soal.pertanyaan)}
          </div>

          ${String(soal.jenis_soal).toLowerCase() === "pilihan ganda" ? `
            <div class="space-y-3">
              ${(soal.opsi_acak || []).map(opt => {
                const checked = currentAns.origKey === opt.origKey;
                return `
                  <label onclick="selectPgAnswer('${soal.id_soal}', '${opt.origKey}', '${opt.displayKey}', '${encodeURIComponent(opt.text)}')"
                         class="flex items-start gap-3.5 p-4 rounded-xl border-2 cursor-pointer transition ${checked ? 'border-blue-600 bg-blue-50/70' : 'border-slate-200 hover:border-blue-300 bg-white'}">
                    <input type="radio" name="opt_${soal.id_soal}" ${checked ? "checked" : ""}
                           class="mt-1 w-4 h-4 accent-blue-600 shrink-0" />
                    <span class="w-7 h-7 rounded-lg ${checked ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'} font-extrabold text-xs flex items-center justify-center shrink-0">
                      ${opt.displayKey}
                    </span>
                    <span class="text-sm sm:text-base text-slate-800 leading-relaxed pt-0.5">${escapeHtml(opt.text)}</span>
                  </label>
                `;
              }).join("")}
            </div>
          ` : `
            <div>
              <label class="block text-xs font-bold uppercase text-slate-500 mb-2">Ketik Jawaban Esai Anda:</label>
              <textarea rows="6"
                        oninput="inputEsaiAnswer('${soal.id_soal}', this.value)"
                        placeholder="Tuliskan jawaban lengkap Anda di sini..."
                        class="exam-essay-input w-full p-4 rounded-xl border-2 border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 outline-none text-sm sm:text-base text-slate-900">${escapeHtml(currentAns.text || "")}</textarea>
            </div>
          `}

          <div class="flex items-center justify-between gap-3 mt-8 pt-5 border-t border-slate-100">
            ${!isFirst ? `
              <button type="button" onclick="navigateSoal(${ex.currentIndex - 1})"
                      class="px-5 py-3 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-sm transition">
                &larr; Kembali
              </button>
            ` : `<div></div>`}

            ${!isLast ? `
              <button type="button" onclick="navigateSoal(${ex.currentIndex + 1})"
                      class="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md transition">
                Selanjutnya &rarr;
              </button>
            ` : `
              <button type="button" id="btn-kirim-jawaban" onclick="confirmAndSubmitExam()"
                      class="px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm sm:text-base shadow-lg shadow-emerald-600/20 transition">
                Kirim Jawaban
              </button>
            `}
          </div>
        </div>

        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 mt-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-600">Navigasi Nomor Soal</h3>
            <div class="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700">
              <span class="flex items-center gap-1.5">
                <span class="w-4 h-4 rounded bg-white border border-slate-300 inline-block"></span> Belum Dijawab
              </span>
              <span class="flex items-center gap-1.5">
                <span class="w-4 h-4 rounded bg-emerald-500 border border-emerald-600 inline-block"></span> Selesai Jawab
              </span>
              <span class="flex items-center gap-1.5">
                <span class="w-4 h-4 rounded bg-amber-400 border border-amber-500 inline-block"></span> Ragu-Ragu
              </span>
            </div>
          </div>

          <div class="cbt-nav-grid">
            ${ex.soals.map((item, idx) => {
              const ans = ex.answers[item.id_soal];
              const hasAnswer = ans && ((ans.origKey && ans.origKey !== "") || (ans.text && ans.text.trim() !== ""));
              const ragu = !!ex.ragu[item.id_soal];
              const isCurrent = idx === ex.currentIndex;

              let statusClass = "bg-white border border-slate-300 text-slate-800 hover:bg-slate-50";
              if (ragu) {
                statusClass = "bg-amber-400 border border-amber-500 text-slate-950 hover:bg-amber-500";
              } else if (hasAnswer) {
                statusClass = "bg-emerald-500 border border-emerald-600 text-white hover:bg-emerald-600";
              }

              const activeClass = isCurrent ? "ring-2 ring-blue-600 ring-offset-2" : "";

              return `
                <button type="button"
                        onclick="navigateSoal(${idx})"
                        title="Soal No. ${idx + 1}"
                        class="cbt-nav-box ${statusClass} ${activeClass}">
                  ${idx + 1}
                </button>
              `;
            }).join("")}
          </div>
        </div>
      </main>
    </div>
  `;

  updateTimerDisplay();
}

function selectPgAnswer(idSoal, origKey, displayKey, encodedText) {
  AppState.exam.answers[idSoal] = {
    jenis: "Pilihan Ganda",
    origKey: origKey,
    displayKey: displayKey,
    text: decodeURIComponent(encodedText)
  };
  persistExamProgressLocal();
  syncDraftToServer();
  renderExamWorkspace();
}

function inputEsaiAnswer(idSoal, val) {
  AppState.exam.answers[idSoal] = {
    jenis: "Esai",
    text: val
  };
  persistExamProgressLocal();
}

function toggleRaguSoal(idSoal, checked) {
  AppState.exam.ragu[idSoal] = checked;
  persistExamProgressLocal();
  syncDraftToServer();
  renderExamWorkspace();
}

function navigateSoal(index) {
  if (index >= 0 && index < AppState.exam.soals.length) {
    syncDraftToServer();
    AppState.exam.currentIndex = index;
    renderExamWorkspace();
  }
}

function persistExamProgressLocal() {
  const s = AppState.session;
  if (!s) return;
  localStorage.setItem(STORAGE_KEY_EXAM_PROGRESS, JSON.stringify({
    user_id: s.userId,
    id_jadwal: s.extra.jadwal.id_jadwal,
    answers: AppState.exam.answers,
    ragu: AppState.exam.ragu
  }));
}

async function syncDraftToServer() {
  if (!isStudentExamActive()) return;
  const s = AppState.session;
  const ex = AppState.exam;
  try {
    await apiCall({
      action: "simpanDrafUjian",
      user_id: s.userId,
      session_id: s.session_id,
      id_jadwal: s.extra.jadwal.id_jadwal,
      answers: ex.answers,
      ragu: ex.ragu,
      server_end_epoch: ex.serverEndEpoch,
      waktu_mulai_str: ex.waktuMulaiStr
    });
  } catch (e) {}
}

function activateExamGuards() {
  if (!AppState.session || AppState.session.role !== "siswa") return;
  const ex = AppState.exam;

  if (ex.timerInterval) clearInterval(ex.timerInterval);
  ex.timerInterval = setInterval(() => {
    const remainingMs = ex.serverEndEpoch - Date.now();
    if (remainingMs <= 0) {
      clearInterval(ex.timerInterval);
      executeSubmitExam(true, "Waktu ujian telah habis.");
    } else {
      updateTimerDisplay();
    }
  }, 1000);

  if (ex.draftSyncInterval) clearInterval(ex.draftSyncInterval);
  ex.draftSyncInterval = setInterval(() => {
    syncDraftToServer();
  }, 15000);

  if (ex.sessionCheckInterval) clearInterval(ex.sessionCheckInterval);
  ex.sessionCheckInterval = setInterval(async () => {
    if (!isStudentExamActive()) return;
    try {
      const val = await apiCall({
        action: "validateSession",
        user_id: AppState.session.userId,
        session_id: AppState.session.session_id,
        id_jadwal: AppState.session.extra.jadwal.id_jadwal
      });
      if (!val.success) {
        if (val.invalidSession) {
          await forceCleanToHome(val.message);
        } else if (val.scheduleExpired) {
          executeSubmitExam(true, val.message);
        }
      }
    } catch (e) {}
  }, 25000);

  window.history.pushState({ exam: true }, "", window.location.href);
  window.onpopstate = function () {
    if (isStudentExamActive()) {
      window.history.pushState({ exam: true }, "", window.location.href);
      showToast("Tombol Back dinonaktifkan selama ujian berlangsung.", "warning");
    }
  };

  document.addEventListener("fullscreenchange", onFullscreenChangeGuard);
  document.addEventListener("webkitfullscreenchange", onFullscreenChangeGuard);
  document.addEventListener("visibilitychange", onVisibilityChangeGuard);
  window.addEventListener("blur", onWindowBlurGuard);
  document.addEventListener("contextmenu", onContextMenuGuard);
  document.addEventListener("keydown", onKeydownGuard);
}

function stopExamGuards() {
  const ex = AppState.exam;
  if (ex.timerInterval) clearInterval(ex.timerInterval);
  if (ex.sessionCheckInterval) clearInterval(ex.sessionCheckInterval);
  if (ex.draftSyncInterval) clearInterval(ex.draftSyncInterval);
  document.removeEventListener("fullscreenchange", onFullscreenChangeGuard);
  document.removeEventListener("webkitfullscreenchange", onFullscreenChangeGuard);
  document.removeEventListener("visibilitychange", onVisibilityChangeGuard);
  window.removeEventListener("blur", onWindowBlurGuard);
  document.removeEventListener("contextmenu", onContextMenuGuard);
  document.removeEventListener("keydown", onKeydownGuard);
  document.getElementById("violation-modal").classList.add("hidden");
}

let violationDebounce = false;
async function triggerViolation(reason) {
  if (!isStudentExamActive() || violationDebounce) return;
  violationDebounce = true;
  setTimeout(() => { violationDebounce = false; }, 1500);

  const s = AppState.session;
  try {
    const res = await apiCall({
      action: "catatPelanggaran",
      user_id: s.userId,
      session_id: s.session_id,
      id_jadwal: s.extra.jadwal.id_jadwal,
      jenis_pelanggaran: reason
    });

    if (res.invalidSession) {
      await forceCleanToHome(res.message);
      return;
    }

    AppState.exam.violations = res.jumlah_pelanggaran;
    const maxV = res.max_pelanggaran || AppState.exam.maxViolations;

    if (res.exceeded) {
      await executeSubmitExam(true, "Batas maksimal pelanggaran terlampaui. Ujian otomatis dikunci.");
      return;
    }

    const modal = document.getElementById("violation-modal");
    document.getElementById("violation-message").textContent = reason;
    document.getElementById("violation-counter-text").textContent = `${res.jumlah_pelanggaran} / ${maxV}`;
    modal.classList.remove("hidden");

    document.getElementById("btn-violation-ok").onclick = async () => {
      modal.classList.add("hidden");
      await enterFullscreenMode();
      renderExamWorkspace();
    };
  } catch (e) {
    console.error("Gagal mencatat pelanggaran:", e);
  }
}

function onFullscreenChangeGuard() {
  if (isStudentExamActive() && !document.fullscreenElement) {
    triggerViolation("Keluar dari mode Fullscreen");
  }
}

function onVisibilityChangeGuard() {
  if (isStudentExamActive() && document.hidden) {
    triggerViolation("Pindah Tab atau Minimize Browser");
  }
}

function onWindowBlurGuard() {
  if (isStudentExamActive()) {
    triggerViolation("Membuka Aplikasi Lain / Kehilangan Fokus Layar (Alt+Tab)");
  }
}

function onContextMenuGuard(e) {
  if (isStudentExamActive()) {
    e.preventDefault();
  }
}

function onKeydownGuard(e) {
  if (!isStudentExamActive()) return;
  const key = e.key.toLowerCase();
  if (
    e.key === "F12" ||
    (e.ctrlKey && ["c", "v", "u", "p", "s", "a"].includes(key)) ||
    (e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(key))
  ) {
    if (e.target.classList.contains("exam-essay-input") && !["p", "u", "s"].includes(key) && e.key !== "F12" && !e.shiftKey) {
      return;
    }
    e.preventDefault();
  }
}

function updateTimerDisplay() {
  const el = document.getElementById("exam-timer-display");
  if (!el) return;
  const remaining = Math.max(0, Math.floor((AppState.exam.serverEndEpoch - Date.now()) / 1000));
  const hrs = String(Math.floor(remaining / 3600)).padStart(2, "0");
  const mins = String(Math.floor((remaining % 3600) / 60)).padStart(2, "0");
  const secs = String(remaining % 60).padStart(2, "0");
  el.textContent = `${hrs}:${mins}:${secs}`;
  if (remaining <= 300) {
    el.classList.remove("bg-blue-600");
    el.classList.add("bg-red-600", "animate-pulse");
  }
}

function confirmAndSubmitExam() {
  const ex = AppState.exam;
  const unanswered = ex.soals.filter(s => {
    const a = ex.answers[s.id_soal];
    return !a || (!a.origKey && (!a.text || a.text.trim() === ""));
  }).length;

  const msg = unanswered > 0
    ? `Masih ada ${unanswered} soal yang belum dijawab. Yakin ingin mengirim jawaban sekarang?`
    : "Apakah Anda yakin ingin mengirim semua jawaban ujian sekarang? Jawaban tidak dapat diubah setelah dikirim.";

  if (window.confirm(msg)) {
    executeSubmitExam(false);
  }
}

async function executeSubmitExam(forceSubmit = false, reasonText = "") {
  const ex = AppState.exam;
  if (ex.isSubmitting) return;
  ex.isSubmitting = true;
  ex.active = false;

  const btn = document.getElementById("btn-kirim-jawaban");
  if (btn) btn.disabled = true;

  stopExamGuards();
  showBlockingOverlay("Silahkan menunggu hasil anda sedang direkap");

  if (reasonText) showToast(reasonText, "warning");

  try {
    const s = AppState.session;
    let res = await apiCall({
      action: "submitJawaban",
      user_id: s.userId,
      session_id: s.session_id,
      id_jadwal: s.extra.jadwal.id_jadwal,
      submission_id: ex.submissionId,
      answers: ex.answers,
      waktu_mulai: ex.waktuMulaiStr,
      force_submit: forceSubmit
    });

    while (res.status === "MENUNGGU") {
      await new Promise(r => setTimeout(r, 1500));
      res = await apiCall({
        action: "cekStatusAntrian",
        id_antrian: res.id_antrian
      });
    }

    localStorage.removeItem(STORAGE_KEY_EXAM_PROGRESS);
    hideBlockingOverlay();
    await exitFullscreenMode();

    if (!res.success) {
      if (res.invalidSession) {
        await forceCleanToHome(res.message);
        return;
      }
      showToast(res.message || "Terjadi kendala saat menyimpan jawaban.", "error");
      return;
    }

    renderExamFinishedScreen(res.hasil);
  } catch (err) {
    hideBlockingOverlay();
    await exitFullscreenMode();
    showToast("Gagal mengirim jawaban: " + err.message, "error");
  }
}

function renderExamFinishedScreen(hasil) {
  const s = AppState.session;
  const root = document.getElementById("app-root");

  window.history.replaceState({ finished: true }, "", window.location.pathname);
  window.history.pushState({ finished: true }, "", window.location.pathname);
  window.onpopstate = function () {
    showHome(true);
  };

  root.innerHTML = `
    <div class="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div class="bg-white rounded-3xl shadow-xl border border-slate-200 max-w-lg w-full p-6 sm:p-10 text-center">
        <div class="w-20 h-20 mx-auto mb-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-4xl font-extrabold">
          &#10003;
        </div>
        <h1 class="text-2xl font-extrabold text-slate-900 mb-2">Ujian Telah Selesai</h1>
        <p class="text-sm text-slate-500 mb-6">
          Terima kasih, <strong>${escapeHtml(s.user.nama_siswa)}</strong>. Jawaban Anda telah berhasil direkap oleh sistem.
        </p>

        <div class="bg-slate-50 rounded-2xl p-5 border border-slate-200 text-left space-y-2.5 text-sm mb-8">
          <div class="flex justify-between"><span class="text-slate-500">Mata Pelajaran</span><span class="font-bold text-slate-900">${escapeHtml(s.extra.jadwal.nama_pelajaran)}</span></div>
          <div class="flex justify-between"><span class="text-slate-500">PG Benar / Salah</span><span class="font-bold text-slate-900">${hasil.jumlah_benar} Benar / ${hasil.jumlah_salah} Salah</span></div>
          <div class="flex justify-between"><span class="text-slate-500">Nilai Pilihan Ganda</span><span class="font-extrabold text-blue-600 text-base">${hasil.nilai_pg}</span></div>
          <div class="flex justify-between"><span class="text-slate-500">Status Esai</span><span class="font-bold text-amber-700">${hasil.status_esai === "BELUM_DINILAI" ? "Menunggu Penilaian Guru" : hasil.status_esai}</span></div>
          <div class="flex justify-between"><span class="text-slate-500">Waktu Selesai</span><span class="font-semibold text-slate-700">${escapeHtml(hasil.waktu_selesai)}</span></div>
        </div>

        <div class="space-y-3">
          <button onclick="showHome(true)"
                  class="w-full py-4 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-base shadow-lg transition">
            Kembali ke Halaman Depan
          </button>
          <button onclick="showHome(true)"
                  class="w-full py-3 px-6 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition">
            Logout
          </button>
        </div>
      </div>
    </div>
  `;
}

async function refreshDashboardData() {
  const s = AppState.session;
  const res = await apiCall({
    action: "getDashboardData",
    user_id: s.userId,
    session_id: s.session_id,
    role: s.role
  });

  if (!res.success) {
    if (res.invalidSession) {
      await forceCleanToHome(res.message);
      return false;
    }
    showToast(res.message, "error");
    return false;
  }

  AppState.dashboard = res.data;
  AppState.config = res.data.config || AppState.config;
  return true;
}

async function renderAdminPanel() {
  stopExamGuards();
  const ok = await refreshDashboardData();
  if (!ok) return;

  const menus = [
    { id: "sekolah", label: "1. Sekolah & Logo" },
    { id: "admin", label: "2. Manajemen Admin" },
    { id: "kelas_jurusan", label: "3. Kelas & Jurusan" },
    { id: "guru_mapel", label: "4. Guru & Mapel" },
    { id: "tahun_siswa", label: "5. Tahun Ajaran & Siswa" },
    { id: "bank_soal", label: "6. Bank Soal & Word" },
    { id: "jadwal", label: "7. Jadwal Ujian" },
    { id: "cetak_pengawas", label: "8. Cetak Pengawas" },
    { id: "hasil_sesi", label: "9. Hasil & Reset Sesi" }
  ];

  const root = document.getElementById("app-root");
  root.innerHTML = `
    <div class="min-h-screen bg-slate-100 flex flex-col">
      <header class="bg-slate-900 text-white px-4 py-3.5 shadow no-print">
        <div class="cbt-container flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <img src="${escapeHtml(AppState.config.logo_url)}" class="w-9 h-9 rounded-lg bg-white p-1 object-contain" alt="Logo" />
            <div>
              <div class="font-extrabold text-sm sm:text-base">${escapeHtml(AppState.config.nama_sekolah)}</div>
              <div class="text-xs text-slate-400">Panel Administrator &bull; ${escapeHtml(AppState.session.user.nama_admin)}</div>
            </div>
          </div>
          <button onclick="showHome(true)" class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition">
            Logout
          </button>
        </div>
      </header>

      <nav class="bg-white border-b border-slate-200 overflow-x-auto no-print">
        <div class="cbt-container flex gap-1.5 py-2.5">
          ${menus.map(m => `
            <button onclick="switchAdminTab('${m.id}')"
                    class="px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${AppState.adminTab === m.id ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}">
              ${m.label}
            </button>
          `).join("")}
        </div>
      </nav>

      <main class="flex-1 cbt-container py-6">
        <div id="admin-tab-content"></div>
      </main>
    </div>
  `;

  renderAdminTabContent();
}

function switchAdminTab(tabId) {
  AppState.adminTab = tabId;
  AppState.selectedHasilId = null;
  renderAdminPanel();
}

function renderAdminTabContent() {
  const container = document.getElementById("admin-tab-content");
  const d = AppState.dashboard;

  switch (AppState.adminTab) {
    case "sekolah":
      container.innerHTML = `
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 max-w-2xl">
          <h2 class="text-lg font-extrabold text-slate-900 mb-4">Pengaturan Identitas & Logo Sekolah</h2>
          <form onsubmit="saveConfigSekolah(event)" class="space-y-4">
            <div class="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <img id="preview-logo-sekolah" src="${escapeHtml(d.config.logo_url)}" class="w-20 h-20 rounded-xl bg-white border object-contain p-2" alt="Logo" />
              <div class="flex-1">
                <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Upload Logo Baru (.png/.jpg/.svg/.webp)</label>
                <input type="file" id="input-logo-file" accept="image/*" onchange="handleUploadLogoSekolah(this)"
                       class="block w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 file:font-bold" />
                <input type="hidden" id="cfg-logo-url" value="${escapeHtml(d.config.logo_url)}" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Nama Sekolah</label>
              <input type="text" id="cfg-nama-sekolah" required value="${escapeHtml(d.config.nama_sekolah)}"
                     class="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium" />
            </div>
            <div>
              <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Alamat Sekolah</label>
              <textarea id="cfg-alamat-sekolah" rows="2" class="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm">${escapeHtml(d.config.alamat)}</textarea>
            </div>
            <button type="submit" class="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm">
              Simpan Pengaturan Sekolah
            </button>
          </form>
        </div>
      `;
      break;

    case "admin":
      container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 class="text-lg font-extrabold text-slate-900 mb-1">Ubah Username & Password Saya</h2>
            <p class="text-xs text-slate-500 mb-4">Akun aktif saat ini: <strong>${escapeHtml(AppState.session.user.username)}</strong></p>
            <form onsubmit="updateOwnAdminCreds(event)" class="space-y-3">
              <div>
                <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Username Baru</label>
                <input type="text" id="own-admin-username" required value="${escapeHtml(AppState.session.user.username)}"
                       class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Password Lama (Wajib Verifikasi)</label>
                <input type="password" id="own-admin-oldpass" required placeholder="Masukkan password lama"
                       class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Password Baru (Kosongkan jika tidak diubah)</label>
                <input type="password" id="own-admin-newpass" placeholder="Masukkan password baru"
                       class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              </div>
              <button type="submit" class="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs">
                Perbarui Akun Saya
              </button>
            </form>
          </div>

          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 class="text-lg font-extrabold text-slate-900 mb-4">Tambah Akun Admin Baru</h2>
            <form onsubmit="createNewAdmin(event)" class="space-y-3">
              <input type="text" id="new-adm-nama" required placeholder="Nama Lengkap Admin" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input type="text" id="new-adm-user" required placeholder="Username Login" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <input type="password" id="new-adm-pass" required placeholder="Password Login" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
              <select id="new-adm-status" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">
                <option value="AKTIF">AKTIF</option>
                <option value="NONAKTIF">NONAKTIF</option>
              </select>
              <button type="submit" class="px-5 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs">
                + Tambah Admin
              </button>
            </form>
          </div>
        </div>

        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mt-6 overflow-x-auto">
          <h3 class="text-base font-extrabold text-slate-900 mb-4">Daftar Akun Administrator</h3>
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th class="p-3">ID</th>
                <th class="p-3">Nama Admin</th>
                <th class="p-3">Username</th>
                <th class="p-3">Status</th>
                <th class="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${(d.admins || []).map(a => `
                <tr>
                  <td class="p-3 font-mono text-xs">${escapeHtml(a.id_admin)}</td>
                  <td class="p-3 font-bold">${escapeHtml(a.nama_admin)}</td>
                  <td class="p-3">${escapeHtml(a.username)}</td>
                  <td class="p-3"><span class="px-2.5 py-1 rounded-full text-xs font-bold ${a.status_aktif === 'AKTIF' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">${escapeHtml(a.status_aktif)}</span></td>
                  <td class="p-3 flex flex-wrap gap-2">
                    <button onclick="promptEditAdmin('${a.id_admin}', '${escapeHtml(a.nama_admin)}', '${escapeHtml(a.username)}', '${a.status_aktif}')"
                            class="px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold">Edit / Ubah Pass</button>
                    <button onclick="deleteRowCrud('Admin', 'id_admin', '${a.id_admin}')"
                            class="px-3 py-1.5 rounded-lg bg-red-100 text-red-700 text-xs font-bold">Hapus</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
      break;

    case "kelas_jurusan":
      container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 class="text-lg font-extrabold mb-3">Data Kelas</h2>
            <form onsubmit="addKelas(event)" class="flex gap-2 mb-4">
              <input type="text" id="input-nama-kelas" required placeholder="Nama Kelas (cth: X-TKJ-1)" class="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs">+ Tambah</button>
            </form>
            <table class="w-full text-sm">
              <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="p-2.5 text-left">ID</th><th class="p-2.5 text-left">Nama Kelas</th><th class="p-2.5 text-right">Aksi</th></tr></thead>
              <tbody class="divide-y">
                ${d.kelas.map(k => `
                  <tr>
                    <td class="p-2.5 font-mono text-xs">${escapeHtml(k.id_kelas)}</td>
                    <td class="p-2.5 font-bold">${escapeHtml(k.nama_kelas)}</td>
                    <td class="p-2.5 text-right space-x-1">
                      <button onclick="editSimpleName('Kelas', 'id_kelas', '${k.id_kelas}', 'nama_kelas', '${escapeHtml(k.nama_kelas)}')" class="px-2.5 py-1 rounded bg-amber-100 text-amber-800 text-xs font-bold">Edit</button>
                      <button onclick="deleteRowCrud('Kelas', 'id_kelas', '${k.id_kelas}')" class="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-bold">Hapus</button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>

          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 class="text-lg font-extrabold mb-3">Data Jurusan / Kompetensi Keahlian</h2>
            <form onsubmit="addJurusan(event)" class="flex gap-2 mb-4">
              <input type="text" id="input-nama-jurusan" required placeholder="Nama Jurusan" class="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm" />
              <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs">+ Tambah</button>
            </form>
            <table class="w-full text-sm">
              <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="p-2.5 text-left">ID</th><th class="p-2.5 text-left">Nama Jurusan</th><th class="p-2.5 text-right">Aksi</th></tr></thead>
              <tbody class="divide-y">
                ${d.jurusan.map(j => `
                  <tr>
                    <td class="p-2.5 font-mono text-xs">${escapeHtml(j.id_jurusan)}</td>
                    <td class="p-2.5 font-bold">${escapeHtml(j.nama_jurusan)}</td>
                    <td class="p-2.5 text-right space-x-1">
                      <button onclick="editSimpleName('Jurusan', 'id_jurusan', '${j.id_jurusan}', 'nama_jurusan', '${escapeHtml(j.nama_jurusan)}')" class="px-2.5 py-1 rounded bg-amber-100 text-amber-800 text-xs font-bold">Edit</button>
                      <button onclick="deleteRowCrud('Jurusan', 'id_jurusan', '${j.id_jurusan}')" class="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-bold">Hapus</button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
      break;

    case "guru_mapel":
      container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 class="text-lg font-extrabold mb-3">Tambah Mata Pelajaran</h2>
            <form onsubmit="addMapel(event)" class="space-y-3">
              <input type="text" id="mapel-kode" required placeholder="Kode Mapel (cth: MTK-01)" class="w-full px-3.5 py-2 rounded-xl border text-sm" />
              <input type="text" id="mapel-nama" required placeholder="Nama Mata Pelajaran" class="w-full px-3.5 py-2 rounded-xl border text-sm" />
              <select id="mapel-guru" class="w-full px-3.5 py-2 rounded-xl border text-sm">
                <option value="">-- Pilih Guru Pengampu (Opsional) --</option>
                ${d.guru.map(g => `<option value="${g.id_guru}">${escapeHtml(g.nama_guru)}</option>`).join("")}
              </select>
              <button type="submit" class="px-4 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs">+ Simpan Mapel</button>
            </form>
          </div>

          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 class="text-lg font-extrabold mb-3">Tambah Akun Guru</h2>
            <form onsubmit="addGuru(event)" class="space-y-3">
              <input type="text" id="guru-nama" required placeholder="Nama Lengkap & Gelar Guru" class="w-full px-3.5 py-2 rounded-xl border text-sm" />
              <input type="text" id="guru-user" required placeholder="Username Login Guru" class="w-full px-3.5 py-2 rounded-xl border text-sm" />
              <input type="password" id="guru-pass" required placeholder="Password Login Guru" class="w-full px-3.5 py-2 rounded-xl border text-sm" />
              <div>
                <label class="block text-xs font-bold text-slate-600 mb-1">Mata Pelajaran Diampu:</label>
                <div class="max-h-28 overflow-y-auto border rounded-xl p-2.5 space-y-1 bg-slate-50">
                  ${d.mapel.map(m => `
                    <label class="flex items-center gap-2 text-xs">
                      <input type="checkbox" name="guru_mapel_chk" value="${m.id_mapel}" />
                      <span>${escapeHtml(m.kode_mapel)} - ${escapeHtml(m.nama_mapel)}</span>
                    </label>
                  `).join("")}
                </div>
              </div>
              <button type="submit" class="px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs">+ Simpan Guru</button>
            </form>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 overflow-x-auto">
            <h3 class="font-extrabold mb-3">Daftar Mata Pelajaran</h3>
            <table class="w-full text-sm">
              <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="p-2 text-left">Kode</th><th class="p-2 text-left">Mapel</th><th class="p-2 text-right">Aksi</th></tr></thead>
              <tbody class="divide-y">
                ${d.mapel.map(m => `
                  <tr>
                    <td class="p-2 font-mono text-xs">${escapeHtml(m.kode_mapel)}</td>
                    <td class="p-2 font-bold">${escapeHtml(m.nama_mapel)}</td>
                    <td class="p-2 text-right">
                      <button onclick="deleteRowCrud('Mata_Pelajaran', 'id_mapel', '${m.id_mapel}')" class="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-bold">Hapus</button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>

          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 overflow-x-auto">
            <h3 class="font-extrabold mb-3">Daftar Guru</h3>
            <table class="w-full text-sm">
              <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="p-2 text-left">Nama</th><th class="p-2 text-left">Username</th><th class="p-2 text-left">Mapel Diampu</th><th class="p-2 text-right">Aksi</th></tr></thead>
              <tbody class="divide-y">
                ${d.guru.map(g => `
                  <tr>
                    <td class="p-2 font-bold">${escapeHtml(g.nama_guru)}</td>
                    <td class="p-2">${escapeHtml(g.username)}</td>
                    <td class="p-2 text-xs">${escapeHtml(g.mata_pelajaran_diampu)}</td>
                    <td class="p-2 text-right">
                      <button onclick="deleteRowCrud('Guru', 'id_guru', '${g.id_guru}')" class="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-bold">Hapus</button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      `;
      break;

    case "tahun_siswa":
      const activeTa = d.tahun_ajaran.find(t => t.status_aktif === "AKTIF") || d.tahun_ajaran[0] || { id_tahun: "" };
      container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 class="text-base font-extrabold mb-3">Tambah Tahun Ajaran</h2>
            <form onsubmit="addTahunAjaran(event)" class="space-y-3">
              <input type="text" id="ta-nama" required placeholder="Contoh: 2026/2027" class="w-full px-3.5 py-2 rounded-xl border text-sm" />
              <select id="ta-status" class="w-full px-3.5 py-2 rounded-xl border text-sm">
                <option value="AKTIF">AKTIF</option>
                <option value="NONAKTIF">NONAKTIF</option>
              </select>
              <button type="submit" class="w-full py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs">+ Simpan Tahun Ajaran</button>
            </form>
            <div class="mt-4 space-y-1.5">
              ${d.tahun_ajaran.map(t => `
                <div class="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border">
                  <span class="font-bold">${escapeHtml(t.nama_tahun)} (${escapeHtml(t.status_aktif)})</span>
                  <button onclick="deleteRowCrud('Tahun_Ajaran', 'id_tahun', '${t.id_tahun}')" class="text-red-600 font-bold">Hapus</button>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h2 class="text-base font-extrabold mb-3">Tambah Peserta Ujian (Siswa)</h2>
            <form onsubmit="addSiswa(event)" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select id="sis-tahun" required class="px-3.5 py-2 rounded-xl border text-sm">
                ${d.tahun_ajaran.map(t => `<option value="${t.id_tahun}" ${t.id_tahun === activeTa.id_tahun ? 'selected' : ''}>Tahun: ${escapeHtml(t.nama_tahun)}</option>`).join("")}
              </select>
              <input type="text" id="sis-nis" required placeholder="NIS Siswa" class="px-3.5 py-2 rounded-xl border text-sm" />
              <input type="text" id="sis-nama" required placeholder="Nama Lengkap Siswa" class="px-3.5 py-2 rounded-xl border text-sm" />
              <select id="sis-kelas" required class="px-3.5 py-2 rounded-xl border text-sm">
                ${d.kelas.map(k => `<option value="${k.id_kelas}">Kelas: ${escapeHtml(k.nama_kelas)}</option>`).join("")}
              </select>
              <select id="sis-jurusan" required class="px-3.5 py-2 rounded-xl border text-sm">
                ${d.jurusan.map(j => `<option value="${j.id_jurusan}">Jurusan: ${escapeHtml(j.nama_jurusan)}</option>`).join("")}
              </select>
              <input type="text" id="sis-user" required placeholder="Username Login" class="px-3.5 py-2 rounded-xl border text-sm" />
              <input type="password" id="sis-pass" required placeholder="Password Login" class="px-3.5 py-2 rounded-xl border text-sm" />
              <button type="submit" class="py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs">+ Simpan Siswa</button>
            </form>
          </div>
        </div>

        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 overflow-x-auto">
          <h3 class="font-extrabold mb-3">Daftar Siswa Terdaftar (${d.siswa.length})</h3>
          <table class="w-full text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th class="p-2.5 text-left">NIS</th><th class="p-2.5 text-left">Nama</th><th class="p-2.5 text-left">Username</th><th class="p-2.5 text-left">Kelas / Jurusan</th><th class="p-2.5 text-right">Aksi</th></tr>
            </thead>
            <tbody class="divide-y">
              ${d.siswa.map(s => {
                const k = d.kelas.find(x => x.id_kelas === s.id_kelas)?.nama_kelas || "-";
                const j = d.jurusan.find(x => x.id_jurusan === s.id_jurusan)?.nama_jurusan || "-";
                return `
                  <tr>
                    <td class="p-2.5 font-mono text-xs">${escapeHtml(s.NIS)}</td>
                    <td class="p-2.5 font-bold">${escapeHtml(s.nama_siswa)}</td>
                    <td class="p-2.5">${escapeHtml(s.username)}</td>
                    <td class="p-2.5 text-xs">${escapeHtml(k)} - ${escapeHtml(j)}</td>
                    <td class="p-2.5 text-right">
                      <button onclick="deleteRowCrud('Siswa', 'id_siswa', '${s.id_siswa}')" class="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-bold">Hapus</button>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `;
      break;

    case "bank_soal":
      container.innerHTML = renderSoalBuilderSection(false);
      break;

    case "jadwal":
      container.innerHTML = `
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <h2 class="text-lg font-extrabold mb-4">Buat Jadwal Ujian Baru</h2>
          <form onsubmit="addJadwalUjian(event)" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select id="jdw-mapel" required class="px-3.5 py-2.5 rounded-xl border text-sm">
              ${d.mapel.map(m => `<option value="${m.id_mapel}" data-kode="${escapeHtml(m.kode_mapel)}" data-nama="${escapeHtml(m.nama_mapel)}">${escapeHtml(m.kode_mapel)} - ${escapeHtml(m.nama_mapel)}</option>`).join("")}
            </select>
            <input type="date" id="jdw-tanggal" required class="px-3.5 py-2.5 rounded-xl border text-sm" />
            <input type="time" id="jdw-mulai" required value="07:30" class="px-3.5 py-2.5 rounded-xl border text-sm" />
            <input type="time" id="jdw-selesai" required value="09:30" class="px-3.5 py-2.5 rounded-xl border text-sm" />
            <input type="number" id="jdw-durasi" required value="60" min="5" placeholder="Durasi (Menit)" class="px-3.5 py-2.5 rounded-xl border text-sm" />
            <select id="jdw-pelanggaran" class="px-3.5 py-2.5 rounded-xl border text-sm">
              <option value="1">Maks 1 Pelanggaran</option>
              <option value="2">Maks 2 Pelanggaran</option>
              <option value="3" selected>Maks 3 Pelanggaran</option>
              <option value="5">Maks 5 Pelanggaran</option>
            </select>
            <select id="jdw-status" class="px-3.5 py-2.5 rounded-xl border text-sm">
              <option value="AKTIF">AKTIF</option>
              <option value="NONAKTIF">NONAKTIF</option>
            </select>
            <button type="submit" class="py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs">
              + Buat Jadwal & Generate Token
            </button>
          </form>
        </div>

        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 overflow-x-auto">
          <h3 class="font-extrabold mb-3">Daftar Jadwal Ujian</h3>
          <table class="w-full text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th class="p-2.5 text-left">Mata Pelajaran</th>
                <th class="p-2.5 text-left">Tanggal & Jam</th>
                <th class="p-2.5 text-left">Durasi</th>
                <th class="p-2.5 text-left">Token</th>
                <th class="p-2.5 text-left">Status</th>
                <th class="p-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y">
              ${d.jadwal.map(j => `
                <tr>
                  <td class="p-2.5 font-bold">${escapeHtml(j.nama_pelajaran)} <span class="text-xs text-slate-400">(${escapeHtml(j.kode_mapel)})</span></td>
                  <td class="p-2.5 text-xs">${escapeHtml(j.tanggal)} | ${escapeHtml(j.jam_mulai)} - ${escapeHtml(j.jam_selesai)}</td>
                  <td class="p-2.5 text-xs">${j.durasi_menit} Menit</td>
                  <td class="p-2.5"><span class="px-3 py-1 rounded-lg bg-slate-900 text-amber-400 font-mono font-extrabold text-sm tracking-widest">${escapeHtml(j.token)}</span></td>
                  <td class="p-2.5">
                    <button onclick="toggleStatusJadwal('${j.id_jadwal}', '${j.status_aktif === 'AKTIF' ? 'NONAKTIF' : 'AKTIF'}')"
                            class="px-2.5 py-1 rounded-full text-xs font-bold ${j.status_aktif === 'AKTIF' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                      ${escapeHtml(j.status_aktif)}
                    </button>
                  </td>
                  <td class="p-2.5 text-right">
                    <button onclick="deleteRowCrud('Jadwal_Ujian', 'id_jadwal', '${j.id_jadwal}')" class="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-bold">Hapus</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
      break;

    case "cetak_pengawas":
      const todayDefault = new Date().toISOString().split("T")[0];
      container.innerHTML = `
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 print-container">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-6 no-print">
            <div class="flex items-center gap-2">
              <label class="text-xs font-bold uppercase text-slate-600">Pilih Tanggal:</label>
              <input type="date" id="filter-tgl-pengawas" value="${todayDefault}" onchange="filterCetakPengawas()" class="px-3 py-2 rounded-xl border text-sm" />
            </div>
            <button onclick="window.print()" class="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs">
              Cetak Jadwal Pengawas
            </button>
          </div>

          <div class="text-center border-b-2 border-slate-900 pb-4 mb-6">
            <h2 class="text-lg font-extrabold uppercase">${escapeHtml(d.config.nama_sekolah)}</h2>
            <p class="text-xs text-slate-600">${escapeHtml(d.config.alamat)}</p>
            <h3 class="text-base font-bold mt-2 uppercase">JADWAL PENGAWAS UJIAN BERBASIS KOMPUTER (CBT)</h3>
          </div>

          <div id="tabel-pengawas-wrapper"></div>
        </div>
      `;
      filterCetakPengawas();
      break;

    case "hasil_sesi":
      container.innerHTML = `
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6 overflow-x-auto">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-base font-extrabold text-slate-900">Monitor Sesi Login Aktif (${d.sesi_aktif.length})</h2>
            <button onclick="renderAdminPanel()" class="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold">Refresh Sesi</button>
          </div>
          <table class="w-full text-sm">
            <thead class="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th class="p-2.5 text-left">ID User</th><th class="p-2.5 text-left">Waktu Login</th><th class="p-2.5 text-left">Perangkat</th><th class="p-2.5 text-right">Aksi</th></tr>
            </thead>
            <tbody class="divide-y">
              ${d.sesi_aktif.map(ses => `
                <tr>
                  <td class="p-2.5 font-mono font-bold text-xs">${escapeHtml(ses.id_siswa)}</td>
                  <td class="p-2.5 text-xs">${escapeHtml(ses.waktu_login)}</td>
                  <td class="p-2.5 text-xs truncate max-w-xs">${escapeHtml(ses.device_info)}</td>
                  <td class="p-2.5 text-right">
                    <button onclick="resetUserSession('${ses.id_siswa}')" class="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-bold">
                      Reset Sesi
                    </button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        ${renderHasilDanDetailSection(true)}
      `;
      break;
  }
}

function renderSoalBuilderSection(isGuruMode) {
  const d = AppState.dashboard;
  const currentUser = AppState.session.user;

  let availableMapels = d.mapel;
  if (isGuruMode) {
    const allowedIds = String(currentUser.mata_pelajaran_diampu || "").split(",").map(x => x.trim());
    availableMapels = d.mapel.filter(m => allowedIds.includes(m.id_mapel) || m.id_guru_pengampu === currentUser.id_guru);
  }

  const filteredSoals = isGuruMode
    ? d.bank_soal.filter(s => String(s.id_guru) === String(currentUser.id_guru))
    : d.bank_soal;

  return `
    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-5">
        <div>
          <h2 class="text-lg font-extrabold text-slate-900">Input & Import Bank Soal</h2>
          <p class="text-xs text-slate-500">Mendukung input manual, gambar soal, dan import massal dari Microsoft Word (.doc/.docx)</p>
        </div>
        <div class="flex gap-2">
          <button type="button" onclick="toggleSoalInputMode('manual')" id="tab-btn-manual"
                  class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs">
            Mode Input Manual
          </button>
          <button type="button" onclick="toggleSoalInputMode('word')" id="tab-btn-word"
                  class="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs">
            Upload File Word (.doc/.docx)
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 bg-slate-50 p-4 rounded-xl border border-slate-200">
        <div>
          <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Tahun Ajaran</label>
          <select id="soal-ctx-tahun" class="w-full px-3 py-2 rounded-xl border bg-white text-sm">
            ${d.tahun_ajaran.map(t => `<option value="${t.id_tahun}">${escapeHtml(t.nama_tahun)}</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Mata Pelajaran</label>
          <select id="soal-ctx-mapel" class="w-full px-3 py-2 rounded-xl border bg-white text-sm">
            ${availableMapels.map(m => `<option value="${m.id_mapel}">${escapeHtml(m.kode_mapel)} - ${escapeHtml(m.nama_mapel)}</option>`).join("")}
          </select>
        </div>
        <div>
          <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Guru Pengampu</label>
          ${isGuruMode ? `
            <input type="text" readonly value="${escapeHtml(currentUser.nama_guru)}" class="w-full px-3 py-2 rounded-xl border bg-slate-100 text-sm font-bold text-slate-700" />
            <input type="hidden" id="soal-ctx-guru" value="${currentUser.id_guru}" />
          ` : `
            <select id="soal-ctx-guru" class="w-full px-3 py-2 rounded-xl border bg-white text-sm">
              ${d.guru.map(g => `<option value="${g.id_guru}">${escapeHtml(g.nama_guru)}</option>`).join("")}
            </select>
          `}
        </div>
      </div>

      <form id="form-soal-manual" onsubmit="saveSingleSoalManual(event, ${isGuruMode})" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Jenis Soal</label>
            <select id="manual-jenis-soal" onchange="togglePgFields(this.value)" class="w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold">
              <option value="Pilihan Ganda">Pilihan Ganda</option>
              <option value="Esai">Esai</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Bobot Nilai</label>
            <input type="number" id="manual-bobot" value="2" min="1" required class="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
          </div>
        </div>

        <div>
          <label class="block text-xs font-bold uppercase text-slate-600 mb-1">Pertanyaan / Uraian Soal</label>
          <textarea id="manual-pertanyaan" rows="3" required placeholder="Tuliskan butir soal di sini..."
                    class="w-full px-3.5 py-2.5 rounded-xl border text-sm"></textarea>
        </div>

        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
          <label class="block text-xs font-bold uppercase text-slate-600 mb-1.5">Gambar Pendukung Soal (Opsional, Maks 2MB)</label>
          <input type="file" accept="image/png,image/jpeg,image/webp" onchange="handleUploadGambarSoal(this, 'manual-gambar-url', 'preview-gambar-manual')"
                 class="block w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 file:font-bold" />
          <input type="hidden" id="manual-gambar-url" value="" />
          <img id="preview-gambar-manual" class="hidden mt-3 max-h-48 rounded-xl border object-contain bg-white p-1" alt="Preview Gambar" />
        </div>

        <div id="pg-options-wrapper" class="space-y-2.5">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input type="text" id="manual-opsi-A" placeholder="Opsi A" class="px-3.5 py-2 rounded-xl border text-sm" />
            <input type="text" id="manual-opsi-B" placeholder="Opsi B" class="px-3.5 py-2 rounded-xl border text-sm" />
            <input type="text" id="manual-opsi-C" placeholder="Opsi C" class="px-3.5 py-2 rounded-xl border text-sm" />
            <input type="text" id="manual-opsi-D" placeholder="Opsi D" class="px-3.5 py-2 rounded-xl border text-sm" />
            <input type="text" id="manual-opsi-E" placeholder="Opsi E (Opsional)" class="px-3.5 py-2 rounded-xl border text-sm" />
            <select id="manual-kunci" class="px-3.5 py-2 rounded-xl border text-sm font-bold bg-emerald-50 text-emerald-900">
              <option value="A">Kunci Jawaban: A</option>
              <option value="B">Kunci Jawaban: B</option>
              <option value="C">Kunci Jawaban: C</option>
              <option value="D">Kunci Jawaban: D</option>
              <option value="E">Kunci Jawaban: E</option>
            </select>
          </div>
        </div>

        <button type="submit" class="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm">
          + Simpan Butir Soal
        </button>
      </form>

      <div id="form-soal-word" class="hidden space-y-5">
        <div class="p-4 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
          <div class="text-xs text-blue-900">
            <strong>Panduan Format Word:</strong> Gunakan tag <code>[PG]</code> untuk Pilihan Ganda (diikuti <code>A.</code> s.d. <code>E.</code>, <code>KUNCI: A</code>, <code>BOBOT: 2</code>) dan <code>[ESAI]</code> untuk soal uraian.
          </div>
          <button type="button" onclick="downloadTemplateWordDoc()"
                  class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shrink-0">
            Download Contoh Format Soal (.doc)
          </button>
        </div>

        <div class="border-2 border-dashed border-slate-300 rounded-2xl p-6 text-center bg-slate-50">
          <p class="text-sm font-bold text-slate-700 mb-2">Pilih File Microsoft Word (.doc / .docx)</p>
          <input type="file" id="input-word-file" accept=".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                 onchange="handleWordFileSelected(this)"
                 class="mx-auto block text-xs text-slate-500 file:mr-3 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:bg-slate-900 file:text-white file:font-bold" />
        </div>

        <div id="word-preview-section" class="hidden space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="font-extrabold text-sm text-slate-900">Tabel Preview Hasil Pembacaan Word</h3>
            <button type="button" onclick="saveParsedWordQuestions(${isGuruMode})"
                    class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow">
              Simpan Semua Soal Valid ke Bank Soal
            </button>
          </div>
          <div id="word-preview-table-wrapper" class="overflow-x-auto"></div>
        </div>
      </div>
    </div>

    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 overflow-x-auto">
      <h3 class="font-extrabold mb-3">Daftar Soal Tersimpan (${filteredSoals.length} Butir)</h3>
      <table class="w-full text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th class="p-2.5 text-left">No</th>
            <th class="p-2.5 text-left">Jenis</th>
            <th class="p-2.5 text-left">Pertanyaan & Gambar</th>
            <th class="p-2.5 text-left">Kunci</th>
            <th class="p-2.5 text-left">Bobot</th>
            <th class="p-2.5 text-right">Aksi</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          ${filteredSoals.map((so, idx) => `
            <tr>
              <td class="p-2.5 font-bold">${idx + 1}</td>
              <td class="p-2.5 text-xs"><span class="px-2 py-1 rounded bg-slate-100 font-bold">${escapeHtml(so.jenis_soal)}</span></td>
              <td class="p-2.5 max-w-md">
                <div class="text-slate-900 font-medium line-clamp-2">${escapeHtml(so.pertanyaan)}</div>
                ${so.gambar_url ? `<img src="${escapeHtml(so.gambar_url)}" class="mt-1.5 h-16 rounded border object-contain" alt="Gambar Soal" />` : ""}
              </td>
              <td class="p-2.5 font-extrabold text-emerald-700">${escapeHtml(so.kunci_jawaban || "-")}</td>
              <td class="p-2.5">${so.bobot}</td>
              <td class="p-2.5 text-right">
                <button onclick="deleteRowCrud('Bank_Soal', 'id_soal', '${so.id_soal}', ${isGuruMode})"
                        class="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-bold">Hapus</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function toggleSoalInputMode(mode) {
  const manualForm = document.getElementById("form-soal-manual");
  const wordForm = document.getElementById("form-soal-word");
  const btnManual = document.getElementById("tab-btn-manual");
  const btnWord = document.getElementById("tab-btn-word");

  if (mode === "manual") {
    manualForm.classList.remove("hidden");
    wordForm.classList.add("hidden");
    btnManual.className = "px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs";
    btnWord.className = "px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs";
  } else {
    manualForm.classList.add("hidden");
    wordForm.classList.remove("hidden");
    btnWord.className = "px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs";
    btnManual.className = "px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs";
  }
}

function togglePgFields(jenis) {
  const wrap = document.getElementById("pg-options-wrapper");
  if (jenis === "Esai") wrap.classList.add("hidden");
  else wrap.classList.remove("hidden");
}

function downloadTemplateWordDoc() {
  const htmlDoc = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word'>
    <head><meta charset='utf-8'><title>Template Soal CBT</title></head>
    <body style="font-family: Arial, sans-serif; line-height: 1.5;">
      <p><strong>FORMAT IMPORT SOAL CBT SEKOLAH</strong></p>
      <p>[PG] Protokol yang digunakan untuk mengamankan lalu lintas web dengan enkripsi TLS/SSL adalah...</p>
      <p>A. HTTP</p>
      <p>B. FTP</p>
      <p>C. HTTPS</p>
      <p>D. Telnet</p>
      <p>E. SNMP</p>
      <p>KUNCI: C</p>
      <p>BOBOT: 2</p>
      <br/>
      <p>[ESAI] Jelaskan langkah-langkah melakukan konfigurasi IP Statis pada sistem operasi Windows atau Linux!</p>
      <p>BOBOT: 10</p>
    </body>
    </html>
  `;
  const blob = new Blob(["\ufeff", htmlDoc], { type: "application/msword" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "Template_Soal_CBT_Sekolah.doc";
  a.click();
  URL.revokeObjectURL(url);
}

async function handleWordFileSelected(input) {
  const file = input.files[0];
  if (!file) return;

  showToast("Mengunggah dan memindai file Word via Google Drive API...", "info");
  const base64 = await fileToBase64(file);

  const res = await apiCall({
    action: "parseWordSoal",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    file_name: file.name,
    mime_type: file.type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    base64_data: base64
  });

  if (!res.success) {
    showToast(res.message, "error");
    return;
  }

  AppState.wordPreviewItems = res.items || [];
  renderWordPreviewTable();
  showToast(`Berhasil membaca ${AppState.wordPreviewItems.length} butir soal dari Word.`, "success");
}

function renderWordPreviewTable() {
  const sec = document.getElementById("word-preview-section");
  const wrap = document.getElementById("word-preview-table-wrapper");
  sec.classList.remove("hidden");

  wrap.innerHTML = `
    <table class="w-full text-xs border border-slate-200">
      <thead class="bg-slate-100 uppercase text-slate-600">
        <tr>
          <th class="p-2 border">No</th>
          <th class="p-2 border">Jenis</th>
          <th class="p-2 border">Pertanyaan & Lampiran Gambar</th>
          <th class="p-2 border">Opsi & Kunci</th>
          <th class="p-2 border">Bobot</th>
          <th class="p-2 border">Status Validasi</th>
        </tr>
      </thead>
      <tbody>
        ${AppState.wordPreviewItems.map((item, idx) => `
          <tr class="${item.is_valid ? 'bg-white' : 'bg-red-50'}">
            <td class="p-2 border font-bold text-center">${idx + 1}</td>
            <td class="p-2 border font-bold">${escapeHtml(item.jenis_soal)}</td>
            <td class="p-2 border">
              <textarea rows="2" onchange="AppState.wordPreviewItems[${idx}].pertanyaan = this.value"
                        class="w-full p-1.5 border rounded text-xs mb-1">${escapeHtml(item.pertanyaan)}</textarea>
              ${item.gambar_tag ? `<div class="text-[11px] text-amber-700 font-semibold mb-1">Tag Gambar Word: ${escapeHtml(item.gambar_tag)}</div>` : ""}
              <input type="file" accept="image/*" onchange="uploadImageForWordPreviewRow(this, ${idx})"
                     class="text-[11px]" />
              ${item.gambar_url ? `<img src="${escapeHtml(item.gambar_url)}" class="mt-1 h-14 rounded border" />` : ""}
            </td>
            <td class="p-2 border">
              ${item.jenis_soal === "Pilihan Ganda" ? `
                <div>A: ${escapeHtml(item.opsi_A)}</div>
                <div>B: ${escapeHtml(item.opsi_B)}</div>
                <div>C: ${escapeHtml(item.opsi_C)}</div>
                <div>D: ${escapeHtml(item.opsi_D)}</div>
                ${item.opsi_E ? `<div>E: ${escapeHtml(item.opsi_E)}</div>` : ""}
                <div class="mt-1 font-extrabold text-emerald-700">Kunci: ${escapeHtml(item.kunci_jawaban || "-")}</div>
              ` : `<span class="text-slate-400 italic">Jawaban Uraian</span>`}
            </td>
            <td class="p-2 border text-center font-bold">${item.bobot}</td>
            <td class="p-2 border font-bold ${item.is_valid ? 'text-emerald-700' : 'text-red-600'}">
              ${escapeHtml(item.status_validasi)}
            </td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

async function uploadImageForWordPreviewRow(input, idx) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    showToast("Ukuran gambar maksimal 2 MB.", "error");
    return;
  }
  showToast("Mengunggah gambar lampiran soal...", "info");
  const base64 = await fileToBase64(file);
  const res = await apiCall({
    action: "uploadAsset",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    file_name: file.name,
    mime_type: file.type,
    base64_data: base64
  });
  if (res.success) {
    AppState.wordPreviewItems[idx].gambar_url = res.url;
    renderWordPreviewTable();
    showToast("Gambar berhasil dilampirkan ke nomor " + (idx + 1), "success");
  }
}

async function saveParsedWordQuestions(isGuruMode) {
  const validItems = AppState.wordPreviewItems.filter(i => i.is_valid);
  if (validItems.length === 0) {
    showToast("Tidak ada soal berstatus Valid untuk disimpan.", "error");
    return;
  }

  const res = await apiCall({
    action: "bulkInsertSoal",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    id_tahun: document.getElementById("soal-ctx-tahun").value,
    id_mapel: document.getElementById("soal-ctx-mapel").value,
    id_guru: document.getElementById("soal-ctx-guru").value,
    items: validItems
  });

  if (res.success) {
    showToast(res.message, "success");
    AppState.wordPreviewItems = [];
    if (isGuruMode) await renderGuruPanel();
    else await renderAdminPanel();
  } else {
    showToast(res.message, "error");
  }
}

async function renderGuruPanel() {
  stopExamGuards();
  const ok = await refreshDashboardData();
  if (!ok) return;

  const root = document.getElementById("app-root");
  root.innerHTML = `
    <div class="min-h-screen bg-slate-100 flex flex-col">
      <header class="bg-emerald-900 text-white px-4 py-3.5 shadow no-print">
        <div class="cbt-container flex items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <img src="${escapeHtml(AppState.config.logo_url)}" class="w-9 h-9 rounded-lg bg-white p-1 object-contain" alt="Logo" />
            <div>
              <div class="font-extrabold text-sm sm:text-base">${escapeHtml(AppState.config.nama_sekolah)}</div>
              <div class="text-xs text-emerald-200">Panel Guru &bull; ${escapeHtml(AppState.session.user.nama_guru)}</div>
            </div>
          </div>
          <button onclick="showHome(true)" class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold">
            Logout
          </button>
        </div>
      </header>

      <nav class="bg-white border-b border-slate-200 overflow-x-auto no-print">
        <div class="cbt-container flex gap-2 py-2.5">
          <button onclick="switchGuruTab('soal')"
                  class="px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap ${AppState.guruTab === 'soal' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}">
            1. Buat Soal & Import Word
          </button>
          <button onclick="switchGuruTab('hasil')"
                  class="px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap ${AppState.guruTab === 'hasil' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}">
            2. Lihat Hasil Ujian & Nilai Esai
          </button>
          <button onclick="switchGuruTab('sesi')"
                  class="px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap ${AppState.guruTab === 'sesi' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}">
            3. Reset Sesi Siswa
          </button>
        </div>
      </nav>

      <main class="flex-1 cbt-container py-6">
        <div id="guru-tab-content"></div>
      </main>
    </div>
  `;

  const container = document.getElementById("guru-tab-content");
  if (AppState.guruTab === "soal") {
    container.innerHTML = renderSoalBuilderSection(true);
  } else if (AppState.guruTab === "hasil") {
    container.innerHTML = renderHasilDanDetailSection(false);
  } else {
    container.innerHTML = renderGuruResetSesiSection();
  }
}

function switchGuruTab(tabId) {
  AppState.guruTab = tabId;
  AppState.selectedHasilId = null;
  renderGuruPanel();
}

function renderGuruResetSesiSection() {
  const sesiAktif = AppState.dashboard.sesi_aktif || [];
  const siswas = AppState.dashboard.siswa || [];

  return `
    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 overflow-x-auto">
      <div class="flex items-center justify-between mb-4">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">Reset Sesi Aktif Siswa (${sesiAktif.length})</h2>
          <p class="text-xs text-slate-500">Gunakan jika siswa mengalami mati lampu, gangguan internet, atau sesi terkunci. Progres jawaban siswa tetap tersimpan dan dilanjutkan.</p>
        </div>
        <button onclick="renderGuruPanel()" class="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold">Refresh</button>
      </div>
      <table class="w-full text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th class="p-2.5 text-left">Nama / ID Siswa</th>
            <th class="p-2.5 text-left">Waktu Login</th>
            <th class="p-2.5 text-left">ID Jadwal</th>
            <th class="p-2.5 text-right">Aksi</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          ${sesiAktif.length === 0 ? `<tr><td colspan="4" class="p-4 text-center text-slate-400">Tidak ada sesi aktif.</td></tr>` :
            sesiAktif.map(ses => {
              const sObj = siswas.find(x => x.id_siswa === ses.id_siswa);
              const labelSiswa = sObj ? `${sObj.nama_siswa} (${sObj.NIS})` : ses.id_siswa;
              return `
                <tr>
                  <td class="p-2.5 font-bold text-xs">${escapeHtml(labelSiswa)}</td>
                  <td class="p-2.5 text-xs">${escapeHtml(ses.waktu_login)}</td>
                  <td class="p-2.5 font-mono text-xs">${escapeHtml(ses.id_jadwal)}</td>
                  <td class="p-2.5 text-right">
                    <button onclick="resetUserSessionGuru('${ses.id_siswa}')" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
                      Reset Sesi
                    </button>
                  </td>
                </tr>
              `;
            }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

async function resetUserSessionGuru(targetUserId) {
  if (!confirm(`Reset sesi aktif untuk ${targetUserId}? Jawaban siswa yang sudah tersimpan tidak akan hilang.`)) return;
  const res = await apiCall({
    action: "resetSesiUser",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    target_user_id: targetUserId
  });
  if (res.success) {
    showToast(res.message, "success");
    await renderGuruPanel();
  } else {
    showToast(res.message, "error");
  }
}

function renderHasilDanDetailSection(isAdmin) {
  const d = AppState.dashboard;

  if (AppState.selectedHasilId) {
    const hasil = d.hasil.find(h => h.id_hasil === AppState.selectedHasilId);
    if (!hasil) {
      AppState.selectedHasilId = null;
      return renderHasilDanDetailSection(isAdmin);
    }
    const siswa = d.siswa.find(s => s.id_siswa === hasil.id_siswa) || { nama_siswa: hasil.id_siswa, NIS: "-" };
    const kelas = d.kelas.find(k => k.id_kelas === siswa.id_kelas)?.nama_kelas || "-";
    const jurusan = d.jurusan.find(j => j.id_jurusan === siswa.id_jurusan)?.nama_jurusan || "-";
    const jadwal = d.jadwal.find(j => j.id_jadwal === hasil.id_jadwal) || { nama_pelajaran: "-" };

    let rincian = [];
    try {
      rincian = JSON.parse(hasil.jawaban_json || "[]");
    } catch (e) {}

    return `
      <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-8 print-container">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-6 no-print">
          <button onclick="closeDetailHasil(${isAdmin})" class="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 text-xs font-bold">
            &larr; Kembali ke Daftar Hasil
          </button>
          <button onclick="window.print()" class="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold shadow">
            Download / Cetak Hasil Siswa
          </button>
        </div>

        <div class="flex items-center gap-4 border-b-2 border-slate-900 pb-4 mb-6">
          <img src="${escapeHtml(d.config.logo_url)}" class="w-16 h-16 object-contain" alt="Logo" />
          <div>
            <h2 class="text-lg font-extrabold uppercase">${escapeHtml(d.config.nama_sekolah)}</h2>
            <p class="text-xs text-slate-500">${escapeHtml(d.config.alamat)}</p>
            <div class="text-sm font-bold text-blue-700 mt-1">LAPORAN HASIL UJIAN BERBASIS KOMPUTER (CBT)</div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border mb-6 text-sm">
          <div>
            <div><span class="text-slate-500">Nama Siswa:</span> <strong>${escapeHtml(siswa.nama_siswa)}</strong> (${escapeHtml(siswa.NIS)})</div>
            <div><span class="text-slate-500">Kelas / Jurusan:</span> <strong>${escapeHtml(kelas)} - ${escapeHtml(jurusan)}</strong></div>
            <div><span class="text-slate-500">Mata Pelajaran:</span> <strong>${escapeHtml(jadwal.nama_pelajaran)}</strong></div>
          </div>
          <div>
            <div><span class="text-slate-500">PG Benar / Salah:</span> <strong>${hasil.jumlah_benar} Benar / ${hasil.jumlah_salah} Salah</strong></div>
            <div><span class="text-slate-500">Nilai PG:</span> <strong>${hasil.nilai_pg}</strong> | <span class="text-slate-500">Nilai Esai:</span> <strong>${hasil.nilai_esai}</strong></div>
            <div><span class="text-slate-500">Nilai Akhir:</span> <strong class="text-lg text-emerald-700">${hasil.nilai_akhir}</strong></div>
          </div>
        </div>

        <div class="p-4 rounded-xl bg-amber-50 border border-amber-200 mb-6 flex flex-wrap items-center justify-between gap-3 no-print">
          <div class="text-xs text-amber-900 font-semibold">
            Input / Perbarui Skor Esai Manual:
          </div>
          <div class="flex items-center gap-2">
            <input type="number" id="input-skor-esai" value="${hasil.nilai_esai}" min="0" max="100" step="0.5"
                   class="w-28 px-3 py-2 rounded-xl border bg-white text-sm font-bold" />
            <button onclick="submitNilaiEsaiGuru('${hasil.id_hasil}', ${isAdmin})"
                    class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
              Simpan Nilai Esai
            </button>
          </div>
        </div>

        <h3 class="font-extrabold text-sm uppercase mb-3">Rekap Jawaban Peserta</h3>
        <div class="space-y-4">
          ${rincian.map((item, idx) => `
            <div class="p-4 rounded-xl border border-slate-200">
              <div class="flex items-center justify-between mb-2">
                <span class="font-extrabold text-xs px-2.5 py-1 rounded bg-slate-100">Soal No. ${idx + 1} (${escapeHtml(item.jenis_soal)})</span>
                ${item.jenis_soal === "Pilihan Ganda" ? `
                  <span class="text-xs font-extrabold px-2.5 py-1 rounded ${item.is_correct ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                    ${item.is_correct ? 'BENAR' : 'SALAH'}
                  </span>
                ` : `
                  <span class="text-xs font-extrabold px-2.5 py-1 rounded bg-amber-100 text-amber-800">
                    Dinilai Oleh Guru
                  </span>
                `}
              </div>

              ${item.gambar_url ? `<img src="${escapeHtml(item.gambar_url)}" class="my-2 max-h-40 rounded border object-contain" alt="Gambar Soal" />` : ""}
              <p class="text-sm text-slate-900 font-medium mb-2">${escapeHtml(item.pertanyaan)}</p>
              <div class="text-xs bg-slate-50 p-2.5 rounded-lg border">
                <div><strong>Jawaban Siswa:</strong> ${escapeHtml(item.jawaban_siswa)}</div>
                ${item.jenis_soal === "Pilihan Ganda" ? `<div class="text-emerald-700 mt-1"><strong>Kunci Jawaban:</strong> ${escapeHtml(item.kunci_jawaban)}</div>` : ""}
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  return `
    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 overflow-x-auto mb-6">
      <h2 class="text-base font-extrabold text-slate-900 mb-3">Rekap Hasil Ujian Siswa (Klik Nama Siswa untuk Detail & Cetak)</h2>
      <table class="w-full text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th class="p-2.5 text-left">Nama Siswa</th>
            <th class="p-2.5 text-left">Mata Pelajaran</th>
            <th class="p-2.5 text-left">PG (B/S)</th>
            <th class="p-2.5 text-left">Nilai PG</th>
            <th class="p-2.5 text-left">Nilai Esai</th>
            <th class="p-2.5 text-left">Nilai Akhir</th>
            <th class="p-2.5 text-left">Status Esai</th>
            ${isAdmin ? `<th class="p-2.5 text-right">Aksi</th>` : ""}
          </tr>
        </thead>
        <tbody class="divide-y">
          ${d.hasil.map(h => {
            const siswa = d.siswa.find(s => s.id_siswa === h.id_siswa) || { nama_siswa: h.id_siswa };
            const jadwal = d.jadwal.find(j => j.id_jadwal === h.id_jadwal) || { nama_pelajaran: h.id_jadwal };
            return `
              <tr class="hover:bg-blue-50/40">
                <td class="p-2.5">
                  <button onclick="openDetailHasil('${h.id_hasil}', ${isAdmin})" class="font-extrabold text-blue-600 hover:underline text-left">
                    ${escapeHtml(siswa.nama_siswa)}
                  </button>
                </td>
                <td class="p-2.5 text-xs font-semibold">${escapeHtml(jadwal.nama_pelajaran)}</td>
                <td class="p-2.5 text-xs">${h.jumlah_benar} / ${h.jumlah_salah}</td>
                <td class="p-2.5 font-bold">${h.nilai_pg}</td>
                <td class="p-2.5 font-bold">${h.nilai_esai}</td>
                <td class="p-2.5 font-extrabold text-emerald-700">${h.nilai_akhir}</td>
                <td class="p-2.5 text-xs">${escapeHtml(h.status_esai)}</td>
                ${isAdmin ? `
                  <td class="p-2.5 text-right">
                    <button onclick="deleteRowCrud('Hasil_Ujian', 'id_hasil', '${h.id_hasil}')" class="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-bold">Reset Ujian</button>
                  </td>
                ` : ""}
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    </div>

    <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 overflow-x-auto">
      <h3 class="text-base font-extrabold text-red-700 mb-3">Log Pelanggaran Anti-Cheating (${d.pelanggaran.length})</h3>
      <table class="w-full text-xs">
        <thead class="bg-red-50 uppercase text-red-800">
          <tr>
            <th class="p-2.5 text-left">Waktu</th>
            <th class="p-2.5 text-left">Siswa</th>
            <th class="p-2.5 text-left">Jenis Pelanggaran</th>
            <th class="p-2.5 text-left">Ke-</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          ${d.pelanggaran.map(p => {
            const siswa = d.siswa.find(s => s.id_siswa === p.id_siswa)?.nama_siswa || p.id_siswa;
            return `
              <tr>
                <td class="p-2.5 font-mono">${escapeHtml(p.waktu)}</td>
                <td class="p-2.5 font-bold">${escapeHtml(siswa)}</td>
                <td class="p-2.5 text-red-700 font-semibold">${escapeHtml(p.jenis_pelanggaran)}</td>
                <td class="p-2.5 font-extrabold">${p.jumlah_pelanggaran}</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function openDetailHasil(idHasil, isAdmin) {
  AppState.selectedHasilId = idHasil;
  if (isAdmin) renderAdminTabContent();
  else document.getElementById("guru-tab-content").innerHTML = renderHasilDanDetailSection(false);
}

function closeDetailHasil(isAdmin) {
  AppState.selectedHasilId = null;
  if (isAdmin) renderAdminTabContent();
  else document.getElementById("guru-tab-content").innerHTML = renderHasilDanDetailSection(false);
}

async function submitNilaiEsaiGuru(idHasil, isAdmin) {
  const val = Number(document.getElementById("input-skor-esai").value || 0);
  const res = await apiCall({
    action: "simpanNilaiEsai",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    id_hasil: idHasil,
    nilai_esai: val
  });
  if (res.success) {
    showToast(res.message, "success");
    await refreshDashboardData();
    openDetailHasil(idHasil, isAdmin);
  } else {
    showToast(res.message, "error");
  }
}

async function handleUploadLogoSekolah(input) {
  const file = input.files[0];
  if (!file) return;
  showToast("Mengunggah logo sekolah ke Google Drive...", "info");
  const base64 = await fileToBase64(file);
  const res = await apiCall({
    action: "uploadAsset",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    file_name: "logo_sekolah_" + Date.now() + "_" + file.name,
    mime_type: file.type,
    base64_data: base64
  });
  if (res.success) {
    document.getElementById("cfg-logo-url").value = res.url;
    document.getElementById("preview-logo-sekolah").src = res.url;
    showToast("Logo berhasil diunggah! Klik Simpan Pengaturan Sekolah.", "success");
  } else {
    showToast(res.message, "error");
  }
}

async function saveConfigSekolah(e) {
  e.preventDefault();
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Config_Sekolah",
    op: "update",
    payload: {
      nama_sekolah: document.getElementById("cfg-nama-sekolah").value.trim(),
      logo_url: document.getElementById("cfg-logo-url").value.trim(),
      alamat: document.getElementById("cfg-alamat-sekolah").value.trim()
    }
  });
  if (res.success) {
    showToast(res.message, "success");
    await renderAdminPanel();
  } else {
    showToast(res.message, "error");
  }
}

async function handleUploadGambarSoal(input, hiddenInputId, previewImgId) {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    showToast("Ukuran gambar maksimal 2 MB.", "error");
    input.value = "";
    return;
  }
  showToast("Mengunggah gambar soal ke Google Drive...", "info");
  const base64 = await fileToBase64(file);
  const res = await apiCall({
    action: "uploadAsset",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    file_name: "soal_img_" + Date.now() + "_" + file.name,
    mime_type: file.type,
    base64_data: base64
  });
  if (res.success) {
    document.getElementById(hiddenInputId).value = res.url;
    const imgEl = document.getElementById(previewImgId);
    imgEl.src = res.url;
    imgEl.classList.remove("hidden");
    showToast("Gambar soal berhasil diunggah.", "success");
  } else {
    showToast(res.message, "error");
  }
}

async function saveSingleSoalManual(e, isGuruMode) {
  e.preventDefault();
  const jenis = document.getElementById("manual-jenis-soal").value;
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Bank_Soal",
    op: "create",
    payload: {
      id_soal: "SOAL-" + Date.now(),
      id_tahun: document.getElementById("soal-ctx-tahun").value,
      id_mapel: document.getElementById("soal-ctx-mapel").value,
      id_guru: document.getElementById("soal-ctx-guru").value,
      jenis_soal: jenis,
      pertanyaan: document.getElementById("manual-pertanyaan").value.trim(),
      gambar_url: document.getElementById("manual-gambar-url").value.trim(),
      opsi_A: jenis === "Pilihan Ganda" ? document.getElementById("manual-opsi-A").value.trim() : "",
      opsi_B: jenis === "Pilihan Ganda" ? document.getElementById("manual-opsi-B").value.trim() : "",
      opsi_C: jenis === "Pilihan Ganda" ? document.getElementById("manual-opsi-C").value.trim() : "",
      opsi_D: jenis === "Pilihan Ganda" ? document.getElementById("manual-opsi-D").value.trim() : "",
      opsi_E: jenis === "Pilihan Ganda" ? document.getElementById("manual-opsi-E").value.trim() : "",
      kunci_jawaban: jenis === "Pilihan Ganda" ? document.getElementById("manual-kunci").value : "",
      bobot: Number(document.getElementById("manual-bobot").value || 2)
    }
  });
  if (res.success) {
    showToast(res.message, "success");
    if (isGuruMode) await renderGuruPanel();
    else await renderAdminPanel();
  } else {
    showToast(res.message, "error");
  }
}

async function updateOwnAdminCreds(e) {
  e.preventDefault();
  const res = await apiCall({
    action: "updateAdminCredentials",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    target_admin_id: AppState.session.userId,
    new_username: document.getElementById("own-admin-username").value.trim(),
    old_password: document.getElementById("own-admin-oldpass").value.trim(),
    new_password: document.getElementById("own-admin-newpass").value.trim(),
    require_old_password: true
  });
  if (res.success) {
    AppState.session.user.username = res.new_username;
    localStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(AppState.session));
    showToast(res.message, "success");
    await renderAdminPanel();
  } else {
    showToast(res.message, "error");
  }
}

async function createNewAdmin(e) {
  e.preventDefault();
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Admin",
    op: "create",
    payload: {
      id_admin: "ADM-" + Date.now().toString().slice(-4),
      nama_admin: document.getElementById("new-adm-nama").value.trim(),
      username: document.getElementById("new-adm-user").value.trim(),
      password: document.getElementById("new-adm-pass").value.trim(),
      status_aktif: document.getElementById("new-adm-status").value
    }
  });
  if (res.success) {
    showToast(res.message, "success");
    await renderAdminPanel();
  } else {
    showToast(res.message, "error");
  }
}

async function promptEditAdmin(idAdmin, currentNama, currentUser, currentStatus) {
  const newNama = prompt("Nama Admin:", currentNama);
  if (newNama === null) return;
  const newUser = prompt("Username Baru:", currentUser);
  if (newUser === null) return;
  const newPass = prompt("Password Baru (kosongkan jika tidak diganti):", "");
  if (newPass === null) return;
  const newStatus = prompt("Status (AKTIF / NONAKTIF):", currentStatus);
  if (newStatus === null) return;

  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Admin",
    op: "update",
    id_field: "id_admin",
    id_value: idAdmin,
    payload: {
      id_admin: idAdmin,
      nama_admin: newNama.trim(),
      username: newUser.trim(),
      password: newPass.trim(),
      status_aktif: newStatus.trim().toUpperCase()
    }
  });
  if (res.success) {
    showToast(res.message, "success");
    await renderAdminPanel();
  } else {
    showToast(res.message, "error");
  }
}

async function addKelas(e) {
  e.preventDefault();
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Kelas",
    op: "create",
    payload: { id_kelas: "KLS-" + Date.now().toString().slice(-4), nama_kelas: document.getElementById("input-nama-kelas").value.trim() }
  });
  if (res.success) { showToast(res.message, "success"); await renderAdminPanel(); }
  else showToast(res.message, "error");
}

async function addJurusan(e) {
  e.preventDefault();
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Jurusan",
    op: "create",
    payload: { id_jurusan: "JUR-" + Date.now().toString().slice(-4), nama_jurusan: document.getElementById("input-nama-jurusan").value.trim() }
  });
  if (res.success) { showToast(res.message, "success"); await renderAdminPanel(); }
  else showToast(res.message, "error");
}

async function editSimpleName(sheet, idField, idVal, nameField, oldVal) {
  const next = prompt("Ubah nama menjadi:", oldVal);
  if (!next || next.trim() === "") return;
  const payload = {};
  payload[idField] = idVal;
  payload[nameField] = next.trim();
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: sheet,
    op: "update",
    id_field: idField,
    id_value: idVal,
    payload: payload
  });
  if (res.success) { showToast(res.message, "success"); await renderAdminPanel(); }
  else showToast(res.message, "error");
}

async function addMapel(e) {
  e.preventDefault();
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Mata_Pelajaran",
    op: "create",
    payload: {
      id_mapel: "MAPEL-" + Date.now().toString().slice(-4),
      kode_mapel: document.getElementById("mapel-kode").value.trim().toUpperCase(),
      nama_mapel: document.getElementById("mapel-nama").value.trim(),
      id_guru_pengampu: document.getElementById("mapel-guru").value
    }
  });
  if (res.success) { showToast(res.message, "success"); await renderAdminPanel(); }
  else showToast(res.message, "error");
}

async function addGuru(e) {
  e.preventDefault();
  const checked = Array.from(document.querySelectorAll('input[name="guru_mapel_chk"]:checked')).map(c => c.value);
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Guru",
    op: "create",
    payload: {
      id_guru: "GRU-" + Date.now().toString().slice(-4),
      nama_guru: document.getElementById("guru-nama").value.trim(),
      username: document.getElementById("guru-user").value.trim(),
      password: document.getElementById("guru-pass").value.trim(),
      mata_pelajaran_diampu: checked.join(",")
    }
  });
  if (res.success) { showToast(res.message, "success"); await renderAdminPanel(); }
  else showToast(res.message, "error");
}

async function addTahunAjaran(e) {
  e.preventDefault();
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Tahun_Ajaran",
    op: "create",
    payload: {
      id_tahun: "TA-" + Date.now().toString().slice(-4),
      nama_tahun: document.getElementById("ta-nama").value.trim(),
      status_aktif: document.getElementById("ta-status").value
    }
  });
  if (res.success) { showToast(res.message, "success"); await renderAdminPanel(); }
  else showToast(res.message, "error");
}

async function addSiswa(e) {
  e.preventDefault();
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Siswa",
    op: "create",
    payload: {
      id_siswa: "SIS-" + Date.now().toString().slice(-4),
      id_tahun: document.getElementById("sis-tahun").value,
      nama_siswa: document.getElementById("sis-nama").value.trim(),
      NIS: document.getElementById("sis-nis").value.trim(),
      username: document.getElementById("sis-user").value.trim(),
      password: document.getElementById("sis-pass").value.trim(),
      id_kelas: document.getElementById("sis-kelas").value,
      id_jurusan: document.getElementById("sis-jurusan").value
    }
  });
  if (res.success) { showToast(res.message, "success"); await renderAdminPanel(); }
  else showToast(res.message, "error");
}

async function addJadwalUjian(e) {
  e.preventDefault();
  const sel = document.getElementById("jdw-mapel");
  const opt = sel.options[sel.selectedIndex];
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let token = "";
  for (let i = 0; i < 3; i++) token += chars.charAt(Math.floor(Math.random() * chars.length));

  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Jadwal_Ujian",
    op: "create",
    payload: {
      id_jadwal: "JDW-" + Date.now().toString().slice(-4),
      nama_pelajaran: opt.getAttribute("data-nama"),
      kode_mapel: opt.getAttribute("data-kode"),
      tanggal: document.getElementById("jdw-tanggal").value,
      jam_mulai: document.getElementById("jdw-mulai").value,
      jam_selesai: document.getElementById("jdw-selesai").value,
      durasi_menit: Number(document.getElementById("jdw-durasi").value || 60),
      token: token,
      max_pelanggaran: Number(document.getElementById("jdw-pelanggaran").value || 3),
      status_aktif: document.getElementById("jdw-status").value
    }
  });
  if (res.success) { showToast(`Jadwal dibuat! Token Ujian: ${token}`, "success"); await renderAdminPanel(); }
  else showToast(res.message, "error");
}

async function toggleStatusJadwal(idJadwal, nextStatus) {
  const j = AppState.dashboard.jadwal.find(x => x.id_jadwal === idJadwal);
  if (!j) return;
  const payload = Object.assign({}, j, { status_aktif: nextStatus });
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: "Jadwal_Ujian",
    op: "update",
    id_field: "id_jadwal",
    id_value: idJadwal,
    payload: payload
  });
  if (res.success) { showToast(`Status jadwal diubah menjadi ${nextStatus}`, "success"); await renderAdminPanel(); }
}

function filterCetakPengawas() {
  const tgl = document.getElementById("filter-tgl-pengawas").value;
  const wrap = document.getElementById("tabel-pengawas-wrapper");
  const filtered = AppState.dashboard.jadwal.filter(j => j.tanggal === tgl);

  wrap.innerHTML = `
    <p class="text-xs font-bold mb-3">Hari / Tanggal Ujian: ${escapeHtml(tgl)}</p>
    <table class="w-full text-xs border border-slate-400">
      <thead class="bg-slate-100 uppercase">
        <tr>
          <th class="p-2.5 border">No</th>
          <th class="p-2.5 border">Waktu</th>
          <th class="p-2.5 border">Kode</th>
          <th class="p-2.5 border">Mata Pelajaran</th>
          <th class="p-2.5 border">Token</th>
          <th class="p-2.5 border">Ruang</th>
          <th class="p-2.5 border">Nama Pengawas</th>
          <th class="p-2.5 border">Tanda Tangan</th>
        </tr>
      </thead>
      <tbody>
        ${filtered.length === 0 ? `<tr><td colspan="8" class="p-4 text-center text-slate-500">Tidak ada jadwal ujian pada tanggal ini.</td></tr>` :
          filtered.map((j, idx) => `
            <tr>
              <td class="p-3 border text-center">${idx + 1}</td>
              <td class="p-3 border">${escapeHtml(j.jam_mulai)} - ${escapeHtml(j.jam_selesai)}</td>
              <td class="p-3 border font-mono">${escapeHtml(j.kode_mapel)}</td>
              <td class="p-3 border font-bold">${escapeHtml(j.nama_pelajaran)}</td>
              <td class="p-3 border font-mono font-bold text-center">${escapeHtml(j.token)}</td>
              <td class="p-3 border">Lab CBT / Ruang ${idx + 1}</td>
              <td class="p-3 border">.................................</td>
              <td class="p-3 border h-12"></td>
            </tr>
          `).join("")}
      </tbody>
    </table>
  `;
}

async function resetUserSession(targetUserId) {
  if (!confirm(`Reset sesi aktif untuk pengguna ${targetUserId}?`)) return;
  const res = await apiCall({
    action: "resetSesiUser",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    target_user_id: targetUserId
  });
  if (res.success) {
    showToast(res.message, "success");
    await renderAdminPanel();
  } else {
    showToast(res.message, "error");
  }
}

async function deleteRowCrud(sheet, idField, idVal, isGuruMode = false) {
  if (!confirm("Yakin ingin menghapus data ini secara permanen?")) return;
  const res = await apiCall({
    action: "crudOperation",
    user_id: AppState.session.userId,
    session_id: AppState.session.session_id,
    sheet: sheet,
    op: "delete",
    id_field: idField,
    id_value: idVal
  });
  if (res.success) {
    showToast(res.message, "success");
    if (isGuruMode) await renderGuruPanel();
    else await renderAdminPanel();
  } else {
    showToast(res.message, "error");
  }
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result || "";
      const base64 = result.split(",")[1] || "";
      resolve(base64);
    };
    reader.onerror = err => reject(err);
    reader.readAsDataURL(file);
  });
}