/**
 * BACKEND SISTEM CBT SEKOLAH
 * Database: Google Sheets | Engine: Google Apps Script
 * Layanan Lanjutan Wajib: Drive API
 */

const TIMEZONE = "Asia/Jakarta";
const DRIVE_FOLDER_NAME = "CBT_SEKOLAH_ASSETS";

const SHEETS_SCHEMA = {
  Config_Sekolah: ["nama_sekolah", "logo_url", "alamat"],
  Admin: ["id_admin", "nama_admin", "username", "password", "status_aktif"],
  Kelas: ["id_kelas", "nama_kelas"],
  Jurusan: ["id_jurusan", "nama_jurusan"],
  Mata_Pelajaran: ["id_mapel", "kode_mapel", "nama_mapel", "id_guru_pengampu"],
  Guru: ["id_guru", "nama_guru", "username", "password", "mata_pelajaran_diampu"],
  Tahun_Ajaran: ["id_tahun", "nama_tahun", "status_aktif"],
  Siswa: ["id_siswa", "id_tahun", "nama_siswa", "NIS", "username", "password", "id_kelas", "id_jurusan"],
  Bank_Soal: ["id_soal", "id_tahun", "id_mapel", "id_guru", "jenis_soal", "pertanyaan", "gambar_url", "opsi_A", "opsi_B", "opsi_C", "opsi_D", "opsi_E", "kunci_jawaban", "bobot"],
  Jadwal_Ujian: ["id_jadwal", "nama_pelajaran", "kode_mapel", "tanggal", "jam_mulai", "jam_selesai", "durasi_menit", "token", "max_pelanggaran", "status_aktif"],
  Hasil_Ujian: ["id_hasil", "id_siswa", "id_jadwal", "submission_id", "jawaban_json", "jumlah_benar", "jumlah_salah", "nilai_pg", "nilai_esai", "nilai_akhir", "status_esai", "waktu_mulai", "waktu_selesai"],
  Log_Pelanggaran: ["id_log", "id_siswa", "id_jadwal", "waktu", "jenis_pelanggaran", "jumlah_pelanggaran"],
  Sesi_Aktif: ["id_sesi", "id_siswa", "session_id", "waktu_login", "device_info", "status_aktif", "id_jadwal"],
  Antrian_Ujian: ["id_antrian", "id_siswa", "id_jadwal", "jenis_antrian", "submission_id", "status_antrian", "waktu_masuk", "waktu_selesai"],
  Draf_Ujian: ["id_draf", "id_siswa", "id_jadwal", "draf_json", "ragu_json", "server_end_epoch", "waktu_mulai_str", "diperbarui_pada"]
};

function doGet(e) {
  return handleRequest(e, "GET");
}

function doPost(e) {
  return handleRequest(e, "POST");
}

function handleRequest(e, method) {
  try {
    let params = {};
    if (method === "GET") {
      params = e.parameter || {};
    } else if (e.postData && e.postData.contents) {
      params = JSON.parse(e.postData.contents);
    }

    const action = params.action || "";
    initDatabaseIfNeeded();

    switch (action) {
      case "getPublicConfig":
        return jsonResponse({ success: true, data: getPublicConfig() });
      case "login":
        return jsonResponse(handleLogin(params));
      case "logout":
        return jsonResponse(handleLogout(params));
      case "validateSession":
        return jsonResponse(validateSession(params));
      case "requestMulaiUjian":
        return jsonResponse(requestMulaiUjian(params));
      case "cekStatusAntrian":
        return jsonResponse(cekStatusAntrian(params));
      case "simpanDrafUjian":
        return jsonResponse(handleSimpanDrafUjian(params));
      case "submitJawaban":
        return jsonResponse(submitJawaban(params));
      case "cekHasilSiswa":
        return jsonResponse(cekHasilSiswa(params));
      case "catatPelanggaran":
        return jsonResponse(catatPelanggaran(params));
      case "uploadAsset":
        return jsonResponse(handleUploadAsset(params));
      case "parseWordSoal":
        return jsonResponse(handleParseWordSoal(params));
      case "bulkInsertSoal":
        return jsonResponse(handleBulkInsertSoal(params));
      case "getDashboardData":
        return jsonResponse(handleGetDashboardData(params));
      case "crudOperation":
        return jsonResponse(handleCrudOperation(params));
      case "updateAdminCredentials":
        return jsonResponse(handleUpdateAdminCredentials(params));
      case "resetSesiUser":
        return jsonResponse(handleResetSesiUser(params));
      case "simpanNilaiEsai":
        return jsonResponse(handleSimpanNilaiEsai(params));
      default:
        return jsonResponse({ success: false, message: "Action tidak dikenali: " + action });
    }
  } catch (err) {
    return jsonResponse({ success: false, message: "Server Error: " + err.toString() });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function initDatabaseIfNeeded() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const existingSheets = ss.getSheets().map(s => s.getName());

  for (const [sheetName, headers] of Object.entries(SHEETS_SCHEMA)) {
    if (!existingSheets.includes(sheetName)) {
      const sheet = ss.insertSheet(sheetName);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold").setBackground("#e2e8f0");
      sheet.setFrozenRows(1);
    }
  }

  const configSheet = ss.getSheetByName("Config_Sekolah");
  if (configSheet.getLastRow() < 2) {
    configSheet.appendRow([
      "SMK NEGERI TEKNOLOGI NUSANTARA",
      "https://cdn-icons-png.flaticon.com/512/2997/2997322.png",
      "Jl. Pendidikan Raya No. 45, Kota Nusantara"
    ]);
  }

  if (ss.getSheetByName("Admin").getLastRow() < 2) {
    ss.getSheetByName("Admin").appendRow(["ADM-001", "Administrator Utama", "admin", "admin123", "AKTIF"]);
  }

  if (ss.getSheetByName("Tahun_Ajaran").getLastRow() < 2) {
    ss.getSheetByName("Tahun_Ajaran").appendRow(["TA-2026", "2026/2027", "AKTIF"]);
  }

  if (ss.getSheetByName("Kelas").getLastRow() < 2) {
    ss.getSheetByName("Kelas").appendRow(["KLS-01", "X"]);
    ss.getSheetByName("Kelas").appendRow(["KLS-02", "XI"]);
    ss.getSheetByName("Kelas").appendRow(["KLS-03", "XII"]);
  }

  if (ss.getSheetByName("Jurusan").getLastRow() < 2) {
    ss.getSheetByName("Jurusan").appendRow(["JUR-01", "Teknik Jaringan Komputer & Telekomunikasi"]);
    ss.getSheetByName("Jurusan").appendRow(["JUR-02", "Rekayasa Perangkat Lunak"]);
  }

  if (ss.getSheetByName("Guru").getLastRow() < 2) {
    ss.getSheetByName("Guru").appendRow(["GRU-001", "Budi Santoso, S.Kom.", "guru1", "guru123", "MAPEL-01"]);
  }

  if (ss.getSheetByName("Mata_Pelajaran").getLastRow() < 2) {
    ss.getSheetByName("Mata_Pelajaran").appendRow(["MAPEL-01", "TKJ-01", "Administrasi Infrastruktur Jaringan", "GRU-001"]);
  }

  if (ss.getSheetByName("Siswa").getLastRow() < 2) {
    ss.getSheetByName("Siswa").appendRow(["SIS-001", "TA-2026", "Ahmad Fauzi", "20261001", "siswa1", "siswa123", "KLS-01", "JUR-01"]);
  }

  if (ss.getSheetByName("Bank_Soal").getLastRow() < 2) {
    ss.getSheetByName("Bank_Soal").appendRow([
      "SOAL-001", "TA-2026", "MAPEL-01", "GRU-001", "Pilihan Ganda",
      "Perangkat jaringan yang berfungsi menghubungkan dua atau lebih segmen jaringan yang berbeda protokol/subnet adalah...",
      "", "Switch Unmanaged", "Hub", "Router", "Repeater", "Access Point", "C", 25
    ]);
    ss.getSheetByName("Bank_Soal").appendRow([
      "SOAL-002", "TA-2026", "MAPEL-01", "GRU-001", "Pilihan Ganda",
      "Berapa jumlah bit pada alamat IPv4?",
      "", "16 bit", "32 bit", "64 bit", "128 bit", "256 bit", "B", 25
    ]);
    ss.getSheetByName("Bank_Soal").appendRow([
      "SOAL-003", "TA-2026", "MAPEL-01", "GRU-001", "Pilihan Ganda",
      "Urutan warna kabel UTP standar EIA/TIA 568B pada pin nomor 1 dan 2 adalah...",
      "", "Putih Hijau - Hijau", "Putih Biru - Biru", "Putih Coklat - Coklat", "Putih Oranye - Oranye", "Oranye - Putih Oranye", "D", 25
    ]);
    ss.getSheetByName("Bank_Soal").appendRow([
      "SOAL-004", "TA-2026", "MAPEL-01", "GRU-001", "Esai",
      "Jelaskan perbedaan mendasar antara alamat IP Statis dan DHCP dalam manajemen jaringan lokal!",
      "", "", "", "", "", "", "", 25
    ]);
  }

  if (ss.getSheetByName("Jadwal_Ujian").getLastRow() < 2) {
    const todayStr = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd");
    ss.getSheetByName("Jadwal_Ujian").appendRow([
      "JDW-001", "Administrasi Infrastruktur Jaringan", "TKJ-01",
      todayStr, "00:00", "23:59", 60, "KJP", 3, "AKTIF"
    ]);
  }
}

function getSheetObjects(sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const obj = { _rowIndex: i + 1 };
    for (let j = 0; j < headers.length; j++) {
      let val = data[i][j];
      if (val instanceof Date) {
        if (headers[j] === "tanggal") {
          val = Utilities.formatDate(val, TIMEZONE, "yyyy-MM-dd");
        } else if (headers[j] === "jam_mulai" || headers[j] === "jam_selesai") {
          val = Utilities.formatDate(val, TIMEZONE, "HH:mm");
        } else {
          val = Utilities.formatDate(val, TIMEZONE, "yyyy-MM-dd HH:mm:ss");
        }
      }
      obj[headers[j]] = val;
    }
    rows.push(obj);
  }
  return rows;
}

function nowFormatted() {
  return Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd HH:mm:ss");
}

function randomJedaServer() {
  const ms = Math.floor(Math.random() * 2000) + 1000;
  Utilities.sleep(ms);
}

function generateUniqueId(prefix) {
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return prefix + "-" + Date.now() + "-" + rand;
}

function getPublicConfig() {
  const configs = getSheetObjects("Config_Sekolah");
  if (configs.length === 0) {
    return { nama_sekolah: "CBT SEKOLAH", logo_url: "", alamat: "" };
  }
  return configs[0];
}

function validateJadwalStrict(jadwal) {
  if (!jadwal) {
    return { valid: false, message: "Token ujian tidak valid atau jadwal tidak ditemukan." };
  }
  if (String(jadwal.status_aktif).toUpperCase() !== "AKTIF") {
    return { valid: false, message: "Jadwal ujian ini sedang dinonaktifkan oleh Admin." };
  }

  const now = new Date();
  const todayStr = Utilities.formatDate(now, TIMEZONE, "yyyy-MM-dd");
  const currentTimeStr = Utilities.formatDate(now, TIMEZONE, "HH:mm");

  const jadwalDate = String(jadwal.tanggal).trim();
  const jamMulai = String(jadwal.jam_mulai).trim().padStart(5, "0");
  const jamSelesai = String(jadwal.jam_selesai).trim().padStart(5, "0");

  if (jadwalDate !== todayStr) {
    return {
      valid: false,
      message: `Akses ditolak. Ujian dijadwalkan pada tanggal ${jadwalDate} (Hari ini: ${todayStr}).`
    };
  }

  if (currentTimeStr < jamMulai) {
    return {
      valid: false,
      message: `Ujian belum dimulai. Jadwal dibuka pukul ${jamMulai} WIB (Sekarang: ${currentTimeStr} WIB).`
    };
  }

  if (currentTimeStr > jamSelesai) {
    return {
      valid: false,
      message: `Waktu jadwal ujian telah berakhir pada pukul ${jamSelesai} WIB.`
    };
  }

  const endParts = jamSelesai.split(":");
  const endDateObj = new Date(now.getTime());
  endDateObj.setHours(parseInt(endParts[0], 10), parseInt(endParts[1], 10), 59, 0);
  const sisaDetikJadwal = Math.max(0, Math.floor((endDateObj.getTime() - now.getTime()) / 1000));

  return {
    valid: true,
    sisaDetikJadwal: sisaDetikJadwal,
    serverTime: Utilities.formatDate(now, TIMEZONE, "yyyy-MM-dd HH:mm:ss")
  };
}

function handleLogin(params) {
  const role = String(params.role || "").toLowerCase();
  const username = String(params.username || "").trim();
  const password = String(params.password || "").trim();
  const token = String(params.token || "").trim().toUpperCase();
  const deviceInfo = String(params.device_info || "Browser");

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { success: false, message: "Server sedang sibuk. Silakan coba beberapa saat lagi." };
  }

  try {
    let userRecord = null;
    let userId = "";
    let jadwalRecord = null;
    let scheduleValidation = null;

    if (role === "admin") {
      const admins = getSheetObjects("Admin");
      userRecord = admins.find(a =>
        String(a.username).trim() === username &&
        String(a.password).trim() === password &&
        String(a.status_aktif).toUpperCase() === "AKTIF"
      );
      if (!userRecord) {
        return { success: false, message: "Username/password Admin salah atau akun tidak aktif." };
      }
      userId = userRecord.id_admin;
    } else if (role === "guru") {
      const gurus = getSheetObjects("Guru");
      userRecord = gurus.find(g =>
        String(g.username).trim() === username &&
        String(g.password).trim() === password
      );
      if (!userRecord) {
        return { success: false, message: "Username atau password Guru salah." };
      }
      userId = userRecord.id_guru;
    } else if (role === "siswa") {
      const siswas = getSheetObjects("Siswa");
      userRecord = siswas.find(s =>
        String(s.username).trim() === username &&
        String(s.password).trim() === password
      );
      if (!userRecord) {
        return { success: false, message: "Username atau password Siswa salah." };
      }
      userId = userRecord.id_siswa;

      const jadwals = getSheetObjects("Jadwal_Ujian");
      jadwalRecord = jadwals.find(j => String(j.token).trim().toUpperCase() === token);
      scheduleValidation = validateJadwalStrict(jadwalRecord);
      if (!scheduleValidation.valid) {
        return { success: false, message: scheduleValidation.message };
      }

      const hasils = getSheetObjects("Hasil_Ujian");
      const sudahSelesai = hasils.find(h =>
        String(h.id_siswa) === String(userId) &&
        String(h.id_jadwal) === String(jadwalRecord.id_jadwal)
      );
      if (sudahSelesai) {
        return {
          success: false,
          message: "Anda sudah menyelesaikan ujian ini. Hubungi Admin/Guru jika memerlukan reset ujian."
        };
      }
    } else {
      return { success: false, message: "Peran login tidak valid." };
    }

    const sesiList = getSheetObjects("Sesi_Aktif");
    const activeSession = sesiList.find(s =>
      String(s.id_siswa) === String(userId) &&
      String(s.status_aktif).toUpperCase() === "AKTIF"
    );

    if (activeSession) {
      return {
        success: false,
        message: "Akun ini sedang aktif di perangkat lain. Silahkan logout dulu dari perangkat sebelumnya atau hubungi guru pengawas."
      };
    }

    if (role === "siswa") {
      randomJedaServer();
    }

    const sessionId = userId + "_" + Date.now() + "_" + Math.random().toString(36).substring(2, 10);
    const idSesi = generateUniqueId("SES");
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sesiSheet = ss.getSheetByName("Sesi_Aktif");

    sesiSheet.appendRow([
      idSesi,
      userId,
      sessionId,
      nowFormatted(),
      deviceInfo,
      "AKTIF",
      jadwalRecord ? jadwalRecord.id_jadwal : "-"
    ]);

    let extraData = {};
    if (role === "siswa") {
      const kelasObj = getSheetObjects("Kelas").find(k => k.id_kelas === userRecord.id_kelas);
      const jurObj = getSheetObjects("Jurusan").find(j => j.id_jurusan === userRecord.id_jurusan);
      const mapelObj = getSheetObjects("Mata_Pelajaran").find(m => m.kode_mapel === jadwalRecord.kode_mapel);
      const soals = getSheetObjects("Bank_Soal").filter(so =>
        String(so.id_tahun) === String(userRecord.id_tahun) &&
        (mapelObj ? String(so.id_mapel) === String(mapelObj.id_mapel) : true)
      );

      extraData = {
        nama_kelas: kelasObj ? kelasObj.nama_kelas : "-",
        nama_jurusan: jurObj ? jurObj.nama_jurusan : "-",
        jadwal: jadwalRecord,
        jumlah_soal: soals.length,
        sisa_detik_jadwal: scheduleValidation.sisaDetikJadwal
      };
    }

    const safeUser = Object.assign({}, userRecord);
    delete safeUser.password;

    return {
      success: true,
      role: role,
      userId: userId,
      session_id: sessionId,
      user: safeUser,
      extra: extraData
    };
  } finally {
    lock.releaseLock();
  }
}

function handleLogout(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");

  const lock = LockService.getScriptLock();
  lock.tryLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sesiSheet = ss.getSheetByName("Sesi_Aktif");
    const sesiList = getSheetObjects("Sesi_Aktif");

    for (let i = sesiList.length - 1; i >= 0; i--) {
      const s = sesiList[i];
      if ((userId && String(s.id_siswa) === userId) || (sessionId && String(s.session_id) === sessionId)) {
        sesiSheet.deleteRow(s._rowIndex);
      }
    }
    return { success: true, message: "Logout berhasil." };
  } finally {
    lock.releaseLock();
  }
}

function verifyActiveSession(userId, sessionId) {
  const sesiList = getSheetObjects("Sesi_Aktif");
  const found = sesiList.find(s =>
    String(s.id_siswa) === String(userId) &&
    String(s.session_id) === String(sessionId) &&
    String(s.status_aktif).toUpperCase() === "AKTIF"
  );
  return !!found;
}

function validateSession(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  const idJadwal = String(params.id_jadwal || "");

  if (!verifyActiveSession(userId, sessionId)) {
    return {
      success: false,
      invalidSession: true,
      message: "Akun sedang digunakan di perangkat lain."
    };
  }

  if (idJadwal && idJadwal !== "-") {
    const jadwal = getSheetObjects("Jadwal_Ujian").find(j => String(j.id_jadwal) === idJadwal);
    const schedVal = validateJadwalStrict(jadwal);
    if (!schedVal.valid) {
      return {
        success: false,
        scheduleExpired: true,
        message: schedVal.message
      };
    }
    return { success: true, sisaDetikJadwal: schedVal.sisaDetikJadwal };
  }

  return { success: true };
}

function handleSimpanDrafUjian(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  const idJadwal = String(params.id_jadwal || "");
  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Akun sedang digunakan di perangkat lain." };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return { success: false, message: "Server sibuk menyimpan draf." };
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const drafSheet = ss.getSheetByName("Draf_Ujian");
    const drafts = getSheetObjects("Draf_Ujian");
    const existing = drafts.find(d => String(d.id_siswa) === userId && String(d.id_jadwal) === idJadwal);
    const drafJson = JSON.stringify(params.answers || {});
    const raguJson = JSON.stringify(params.ragu || {});
    const nowStr = nowFormatted();

    if (existing) {
      drafSheet.getRange(existing._rowIndex, 4).setValue(drafJson);
      drafSheet.getRange(existing._rowIndex, 5).setValue(raguJson);
      drafSheet.getRange(existing._rowIndex, 8).setValue(nowStr);
    } else {
      drafSheet.appendRow([
        generateUniqueId("DRF"),
        userId,
        idJadwal,
        drafJson,
        raguJson,
        Number(params.server_end_epoch || 0),
        String(params.waktu_mulai_str || nowStr),
        nowStr
      ]);
    }

    return { success: true, diperbarui_pada: nowStr };
  } finally {
    lock.releaseLock();
  }
}

function requestMulaiUjian(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  const idJadwal = String(params.id_jadwal || "");

  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Akun sedang digunakan di perangkat lain." };
  }

  const jadwal = getSheetObjects("Jadwal_Ujian").find(j => String(j.id_jadwal) === idJadwal);
  const schedVal = validateJadwalStrict(jadwal);
  if (!schedVal.valid) {
    return { success: false, scheduleExpired: true, message: schedVal.message };
  }

  const existingHasil = getSheetObjects("Hasil_Ujian").find(h =>
    String(h.id_siswa) === userId && String(h.id_jadwal) === idJadwal
  );
  if (existingHasil) {
    return { success: false, alreadyFinished: true, message: "Ujian ini sudah dikerjakan sebelumnya." };
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(30000);
  const idAntrian = generateUniqueId("ANT");
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const antrianSheet = ss.getSheetByName("Antrian_Ujian");

  if (!gotLock) {
    antrianSheet.appendRow([idAntrian, userId, idJadwal, "MULAI", "-", "MENUNGGU", nowFormatted(), ""]);
    return { success: true, status: "MENUNGGU", id_antrian: idAntrian };
  }

  try {
    antrianSheet.appendRow([idAntrian, userId, idJadwal, "MULAI", "-", "DIPROSES", nowFormatted(), ""]);
    randomJedaServer();

    const soalPayload = buildRandomizedExamPayload(userId, jadwal, schedVal.sisaDetikJadwal);
    const lastRow = antrianSheet.getLastRow();
    antrianSheet.getRange(lastRow, 6).setValue("SELESAI");
    antrianSheet.getRange(lastRow, 8).setValue(nowFormatted());

    return {
      success: true,
      status: "SELESAI",
      id_antrian: idAntrian,
      examData: soalPayload
    };
  } finally {
    lock.releaseLock();
  }
}

function buildRandomizedExamPayload(userId, jadwal, sisaDetikJadwal) {
  const siswa = getSheetObjects("Siswa").find(s => String(s.id_siswa) === userId);
  const mapel = getSheetObjects("Mata_Pelajaran").find(m => String(m.kode_mapel) === String(jadwal.kode_mapel));
  let soals = getSheetObjects("Bank_Soal").filter(so =>
    String(so.id_tahun) === String(siswa.id_tahun) &&
    (mapel ? String(so.id_mapel) === String(mapel.id_mapel) : true)
  );

  for (let i = soals.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [soals[i], soals[j]] = [soals[j], soals[i]];
  }

  const sanitizedSoals = soals.map((s, idx) => {
    const item = {
      nomor: idx + 1,
      id_soal: s.id_soal,
      jenis_soal: s.jenis_soal,
      pertanyaan: s.pertanyaan,
      gambar_url: s.gambar_url || ""
    };

    if (String(s.jenis_soal).toLowerCase() === "pilihan ganda") {
      const rawOptions = [
        { origKey: "A", text: s.opsi_A },
        { origKey: "B", text: s.opsi_B },
        { origKey: "C", text: s.opsi_C },
        { origKey: "D", text: s.opsi_D },
        { origKey: "E", text: s.opsi_E }
      ].filter(o => String(o.text).trim() !== "");

      for (let i = rawOptions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rawOptions[i], rawOptions[j]] = [rawOptions[j], rawOptions[i]];
      }

      const letters = ["A", "B", "C", "D", "E"];
      item.opsi_acak = rawOptions.map((opt, oIdx) => ({
        displayKey: letters[oIdx],
        origKey: opt.origKey,
        text: opt.text
      }));
    }
    return item;
  });

  const logs = getSheetObjects("Log_Pelanggaran").filter(l =>
    String(l.id_siswa) === userId && String(l.id_jadwal) === String(jadwal.id_jadwal)
  );
  const currentViolations = logs.reduce((max, l) => Math.max(max, Number(l.jumlah_pelanggaran || 0)), 0);

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const drafSheet = ss.getSheetByName("Draf_Ujian");
  const existingDraft = drafSheet ? getSheetObjects("Draf_Ujian").find(d =>
    String(d.id_siswa) === userId && String(d.id_jadwal) === String(jadwal.id_jadwal)
  ) : null;

  const durasiJadwalDetik = parseInt(jadwal.durasi_menit, 10) * 60;
  const maxAllowedEndEpoch = Date.now() + (Math.min(durasiJadwalDetik, sisaDetikJadwal) * 1000);

  let serverEndEpoch = maxAllowedEndEpoch;
  let waktuMulaiStr = nowFormatted();
  let savedAnswers = {};
  let savedRagu = {};
  let resumed = false;

  if (existingDraft && Number(existingDraft.server_end_epoch || 0) > Date.now()) {
    serverEndEpoch = Math.min(Number(existingDraft.server_end_epoch), maxAllowedEndEpoch);
    waktuMulaiStr = existingDraft.waktu_mulai_str || waktuMulaiStr;
    try { savedAnswers = JSON.parse(existingDraft.draf_json || "{}"); } catch (e) {}
    try { savedRagu = JSON.parse(existingDraft.ragu_json || "{}"); } catch (e) {}
    resumed = true;
  } else if (drafSheet) {
    drafSheet.appendRow([
      generateUniqueId("DRF"),
      userId,
      jadwal.id_jadwal,
      "{}",
      "{}",
      serverEndEpoch,
      waktuMulaiStr,
      nowFormatted()
    ]);
  }

  return {
    soals: sanitizedSoals,
    serverEndEpoch: serverEndEpoch,
    waktuMulaiStr: waktuMulaiStr,
    maxPelanggaran: Number(jadwal.max_pelanggaran || 3),
    currentViolations: currentViolations,
    savedAnswers: savedAnswers,
    savedRagu: savedRagu,
    resumed: resumed
  };
}

function submitJawaban(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  const idJadwal = String(params.id_jadwal || "");
  const submissionId = String(params.submission_id || "");
  const answers = params.answers || {};
  const waktuMulai = String(params.waktu_mulai || nowFormatted());
  const forceSubmit = !!params.force_submit;

  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Akun sedang digunakan di perangkat lain." };
  }

  const jadwal = getSheetObjects("Jadwal_Ujian").find(j => String(j.id_jadwal) === idJadwal);
  if (!jadwal) {
    return { success: false, message: "Jadwal ujian tidak ditemukan." };
  }

  if (!forceSubmit) {
    const schedVal = validateJadwalStrict(jadwal);
    if (!schedVal.valid) {
      const now = new Date();
      const endParts = String(jadwal.jam_selesai).trim().split(":");
      const endDateObj = new Date(now.getTime());
      endDateObj.setHours(parseInt(endParts[0], 10), parseInt(endParts[1], 10), 59, 0);
      const diffSec = (now.getTime() - endDateObj.getTime()) / 1000;
      if (diffSec > 120 || String(jadwal.status_aktif).toUpperCase() !== "AKTIF") {
        return { success: false, scheduleExpired: true, message: schedVal.message };
      }
    }
  }

  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(30000);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const antrianSheet = ss.getSheetByName("Antrian_Ujian");
  const hasilSheet = ss.getSheetByName("Hasil_Ujian");
  const idAntrian = generateUniqueId("ANT");

  if (!gotLock) {
    antrianSheet.appendRow([idAntrian, userId, idJadwal, "SIMPAN", submissionId, "MENUNGGU", nowFormatted(), ""]);
    return { success: true, status: "MENUNGGU", id_antrian: idAntrian };
  }

  try {
    const existingHasils = getSheetObjects("Hasil_Ujian");
    const dupHasil = existingHasils.find(h =>
      String(h.submission_id) === submissionId ||
      (String(h.id_siswa) === userId && String(h.id_jadwal) === idJadwal)
    );

    if (dupHasil) {
      return {
        success: true,
        status: "SELESAI",
        duplicatePrevented: true,
        hasil: dupHasil
      };
    }

    antrianSheet.appendRow([idAntrian, userId, idJadwal, "SIMPAN", submissionId, "DIPROSES", nowFormatted(), ""]);
    randomJedaServer();

    const allSoals = getSheetObjects("Bank_Soal");
    const soalMap = {};
    allSoals.forEach(s => { soalMap[s.id_soal] = s; });

    let jumlahBenar = 0;
    let jumlahSalah = 0;
    let totalBobotPG = 0;
    let skorPGDiperoleh = 0;
    let adaEsai = false;

    const detailedAnswers = [];

    for (const [idSoal, ansObj] of Object.entries(answers)) {
      const soalDb = soalMap[idSoal];
      if (!soalDb) continue;

      const jenis = String(soalDb.jenis_soal);
      const bobot = Number(soalDb.bobot || 0);

      if (jenis.toLowerCase() === "pilihan ganda") {
        totalBobotPG += bobot;
        const kunci = String(soalDb.kunci_jawaban || "").trim().toUpperCase();
        const jawabSiswa = String(ansObj.origKey || "").trim().toUpperCase();
        const isCorrect = (jawabSiswa !== "" && jawabSiswa === kunci);

        if (isCorrect) {
          jumlahBenar++;
          skorPGDiperoleh += bobot;
        } else {
          jumlahSalah++;
        }

        detailedAnswers.push({
          id_soal: idSoal,
          jenis_soal: jenis,
          pertanyaan: soalDb.pertanyaan,
          gambar_url: soalDb.gambar_url || "",
          jawaban_siswa: jawabSiswa ? `${ansObj.displayKey || jawabSiswa}. ${ansObj.text || ""}` : "(Tidak dijawab)",
          orig_key_siswa: jawabSiswa,
          kunci_jawaban: `${kunci}. ${soalDb["opsi_" + kunci] || ""}`,
          is_correct: isCorrect,
          bobot: bobot
        });
      } else {
        adaEsai = true;
        detailedAnswers.push({
          id_soal: idSoal,
          jenis_soal: "Esai",
          pertanyaan: soalDb.pertanyaan,
          gambar_url: soalDb.gambar_url || "",
          jawaban_siswa: String(ansObj.text || "").trim() || "(Tidak dijawab)",
          bobot: bobot
        });
      }
    }

    const nilaiPG = totalBobotPG > 0 ? Math.round((skorPGDiperoleh / totalBobotPG) * 100 * 100) / 100 : 0;
    const nilaiEsai = 0;
    const nilaiAkhir = nilaiPG;
    const statusEsai = adaEsai ? "BELUM_DINILAI" : "TIDAK_ADA_ESAI";
    const idHasil = generateUniqueId("HSL");
    const waktuSelesai = nowFormatted();

    hasilSheet.appendRow([
      idHasil,
      userId,
      idJadwal,
      submissionId,
      JSON.stringify(detailedAnswers),
      jumlahBenar,
      jumlahSalah,
      nilaiPG,
      nilaiEsai,
      nilaiAkhir,
      statusEsai,
      waktuMulai,
      waktuSelesai
    ]);

    const lastRow = antrianSheet.getLastRow();
    antrianSheet.getRange(lastRow, 6).setValue("SELESAI");
    antrianSheet.getRange(lastRow, 8).setValue(waktuSelesai);

    return {
      success: true,
      status: "SELESAI",
      hasil: {
        id_hasil: idHasil,
        jumlah_benar: jumlahBenar,
        jumlah_salah: jumlahSalah,
        nilai_pg: nilaiPG,
        nilai_esai: nilaiEsai,
        nilai_akhir: nilaiAkhir,
        status_esai: statusEsai,
        waktu_selesai: waktuSelesai
      }
    };
  } finally {
    lock.releaseLock();
  }
}

function cekStatusAntrian(params) {
  const idAntrian = String(params.id_antrian || "");
  const antrian = getSheetObjects("Antrian_Ujian").find(a => String(a.id_antrian) === idAntrian);
  if (!antrian) {
    return { success: false, message: "Antrian tidak ditemukan." };
  }

  if (String(antrian.status_antrian).toUpperCase() === "SELESAI") {
    if (antrian.jenis_antrian === "SIMPAN") {
      const hasil = getSheetObjects("Hasil_Ujian").find(h => String(h.submission_id) === String(antrian.submission_id));
      return { success: true, status: "SELESAI", hasil: hasil };
    }
    return { success: true, status: "SELESAI" };
  }

  return { success: true, status: antrian.status_antrian };
}

function cekHasilSiswa(params) {
  const userId = String(params.user_id || "");
  const idJadwal = String(params.id_jadwal || "");
  const hasil = getSheetObjects("Hasil_Ujian").find(h =>
    String(h.id_siswa) === userId && String(h.id_jadwal) === idJadwal
  );
  return { success: true, exists: !!hasil, hasil: hasil || null };
}

function catatPelanggaran(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  const idJadwal = String(params.id_jadwal || "");
  const jenis = String(params.jenis_pelanggaran || "Pelanggaran Layar/Tab");

  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Sesi tidak valid." };
  }

  const lock = LockService.getScriptLock();
  lock.tryLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const logSheet = ss.getSheetByName("Log_Pelanggaran");
    const logs = getSheetObjects("Log_Pelanggaran").filter(l =>
      String(l.id_siswa) === userId && String(l.id_jadwal) === idJadwal
    );
    const nextCount = logs.length + 1;
    const idLog = generateUniqueId("LOG");

    logSheet.appendRow([
      idLog,
      userId,
      idJadwal,
      nowFormatted(),
      jenis,
      nextCount
    ]);

    const jadwal = getSheetObjects("Jadwal_Ujian").find(j => String(j.id_jadwal) === idJadwal);
    const maxPelanggaran = jadwal ? Number(jadwal.max_pelanggaran || 3) : 3;

    return {
      success: true,
      jumlah_pelanggaran: nextCount,
      max_pelanggaran: maxPelanggaran,
      exceeded: nextCount > maxPelanggaran
    };
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateAssetsFolder() {
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  const folder = DriveApp.createFolder(DRIVE_FOLDER_NAME);
  folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return folder;
}

function handleUploadAsset(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Sesi tidak valid." };
  }

  const base64Data = params.base64_data || "";
  const mimeType = params.mime_type || "image/png";
  const fileName = params.file_name || ("asset_" + Date.now() + ".png");

  if (!base64Data) {
    return { success: false, message: "Data gambar kosong." };
  }

  const decoded = Utilities.base64Decode(base64Data);
  const blob = Utilities.newBlob(decoded, mimeType, fileName);
  const folder = getOrCreateAssetsFolder();
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const fileId = file.getId();
  const directUrl = "https://lh3.googleusercontent.com/d/" + fileId;

  return {
    success: true,
    fileId: fileId,
    url: directUrl,
    fileName: fileName
  };
}

function handleParseWordSoal(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Sesi tidak valid." };
  }

  const base64Data = params.base64_data || "";
  const fileName = params.file_name || "upload_soal.docx";
  const mimeType = params.mime_type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  if (!base64Data) {
    return { success: false, message: "File Word kosong." };
  }

  let tempDocId = null;
  try {
    const decoded = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(decoded, mimeType, fileName);

    const resource = {
      title: "TEMP_CBT_IMPORT_" + Date.now(),
      name: "TEMP_CBT_IMPORT_" + Date.now(),
      mimeType: "application/vnd.google-apps.document"
    };

    let convertedFile;
    if (typeof Drive.Files.insert === "function") {
      convertedFile = Drive.Files.insert(resource, blob, { convert: true });
    } else {
      convertedFile = Drive.Files.create(resource, blob);
    }

    tempDocId = convertedFile.id;
    const doc = DocumentApp.openById(tempDocId);
    const rawText = doc.getBody().getText();

    const parsedItems = parseSoalTextStructured(rawText);

    return {
      success: true,
      rawText: rawText,
      items: parsedItems
    };
  } catch (err) {
    return {
      success: false,
      message: "Gagal mengonversi file Word. Pastikan Advanced Drive Service sudah diaktifkan di Apps Script. Detail: " + err.toString()
    };
  } finally {
    if (tempDocId) {
      try {
        DriveApp.getFileById(tempDocId).setTrashed(true);
      } catch (e) {}
    }
  }
}

function parseSoalTextStructured(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l !== "");
  const soalList = [];
  let current = null;

  const pushCurrent = () => {
    if (!current) return;
    const errors = [];
    if (!current.pertanyaan) errors.push("Pertanyaan kosong");
    if (current.jenis_soal === "Pilihan Ganda") {
      if (!current.opsi_A || !current.opsi_B || !current.opsi_C || !current.opsi_D) {
        errors.push("Opsi Tidak Lengkap (min A-D)");
      }
      if (!["A", "B", "C", "D", "E"].includes(current.kunci_jawaban)) {
        errors.push("Kunci Kosong / Tidak Valid");
      }
    }
    current.status_validasi = errors.length === 0 ? "Valid" : errors.join(", ");
    current.is_valid = errors.length === 0;
    soalList.push(current);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const pgTagMatch = line.match(/^\[PG\]\s*(.*)/i);
    const esaiTagMatch = line.match(/^\[ESAI\]\s*(.*)/i);
    const numMatch = line.match(/^(\d+)[\.\)]\s+(.*)/);

    if (pgTagMatch || esaiTagMatch || numMatch) {
      pushCurrent();
      let jenis = "Pilihan Ganda";
      let qText = "";
      if (esaiTagMatch) {
        jenis = "Esai";
        qText = esaiTagMatch[1];
      } else if (pgTagMatch) {
        jenis = "Pilihan Ganda";
        qText = pgTagMatch[1];
      } else if (numMatch) {
        qText = numMatch[2];
        if (/^\[ESAI\]/i.test(qText)) {
          jenis = "Esai";
          qText = qText.replace(/^\[ESAI\]\s*/i, "");
        } else {
          qText = qText.replace(/^\[PG\]\s*/i, "");
        }
      }

      current = {
        jenis_soal: jenis,
        pertanyaan: qText,
        gambar_tag: "",
        gambar_url: "",
        opsi_A: "",
        opsi_B: "",
        opsi_C: "",
        opsi_D: "",
        opsi_E: "",
        kunci_jawaban: "",
        bobot: jenis === "Esai" ? 10 : 2
      };
      continue;
    }

    if (!current) continue;

    const imgMatch = line.match(/^\[GAMBAR:\s*(.+?)\]/i);
    if (imgMatch) {
      current.gambar_tag = imgMatch[1].trim();
      continue;
    }

    const optMatch = line.match(/^([A-E])[\.\)]\s*(.*)/i);
    if (optMatch && current.jenis_soal === "Pilihan Ganda") {
      const key = optMatch[1].toUpperCase();
      current["opsi_" + key] = optMatch[2].trim();
      continue;
    }

    const kunciMatch = line.match(/^KUNCI\s*:\s*([A-E])/i);
    if (kunciMatch) {
      current.kunci_jawaban = kunciMatch[1].toUpperCase();
      continue;
    }

    const bobotMatch = line.match(/^BOBOT\s*:\s*(\d+)/i);
    if (bobotMatch) {
      current.bobot = Number(bobotMatch[1]);
      continue;
    }

    if (!current.opsi_A && !current.kunci_jawaban) {
      current.pertanyaan += (current.pertanyaan ? "\n" : "") + line;
    }
  }

  pushCurrent();
  return soalList;
}

function handleBulkInsertSoal(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Sesi tidak valid." };
  }

  const items = params.items || [];
  const idTahun = String(params.id_tahun || "");
  const idMapel = String(params.id_mapel || "");
  const idGuru = String(params.id_guru || "");

  if (!items.length) {
    return { success: false, message: "Tidak ada soal valid untuk disimpan." };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { success: false, message: "Server sibuk. Gagal mengunci database." };
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName("Bank_Soal");
    const rowsToInsert = items.map((item, idx) => [
      "SOAL-" + Date.now() + "-" + (idx + 1),
      idTahun,
      idMapel,
      idGuru,
      item.jenis_soal,
      item.pertanyaan,
      item.gambar_url || "",
      item.opsi_A || "",
      item.opsi_B || "",
      item.opsi_C || "",
      item.opsi_D || "",
      item.opsi_E || "",
      item.kunci_jawaban || "",
      Number(item.bobot || 2)
    ]);

    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToInsert.length, 14).setValues(rowsToInsert);

    return {
      success: true,
      insertedCount: rowsToInsert.length,
      message: `Berhasil menyimpan ${rowsToInsert.length} soal ke Bank Soal.`
    };
  } finally {
    lock.releaseLock();
  }
}

function handleGetDashboardData(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  const role = String(params.role || "").toLowerCase();

  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Akun sedang digunakan di perangkat lain." };
  }

  const data = {
    config: getPublicConfig(),
    kelas: getSheetObjects("Kelas"),
    jurusan: getSheetObjects("Jurusan"),
    mapel: getSheetObjects("Mata_Pelajaran"),
    guru: getSheetObjects("Guru").map(g => { const c = Object.assign({}, g); delete c.password; return c; }),
    tahun_ajaran: getSheetObjects("Tahun_Ajaran"),
    siswa: getSheetObjects("Siswa").map(s => { const c = Object.assign({}, s); delete c.password; return c; }),
    bank_soal: getSheetObjects("Bank_Soal"),
    jadwal: getSheetObjects("Jadwal_Ujian"),
    hasil: getSheetObjects("Hasil_Ujian"),
    pelanggaran: getSheetObjects("Log_Pelanggaran"),
    sesi_aktif: getSheetObjects("Sesi_Aktif")
  };

  if (role === "admin") {
    data.admins = getSheetObjects("Admin").map(a => {
      const c = Object.assign({}, a);
      delete c.password;
      return c;
    });
  }

  return { success: true, data: data };
}

function handleCrudOperation(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Akun sedang digunakan di perangkat lain." };
  }

  const sheetName = String(params.sheet || "");
  const op = String(params.op || "");
  const payload = params.payload || {};
  const idField = String(params.id_field || "");
  const idValue = String(params.id_value || "");

  if (!SHEETS_SCHEMA[sheetName]) {
    return { success: false, message: "Nama sheet tidak valid." };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { success: false, message: "Server sibuk, coba lagi." };
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(sheetName);
    const headers = SHEETS_SCHEMA[sheetName];

    if (sheetName === "Admin" && (op === "delete" || (op === "update" && String(payload.status_aktif).toUpperCase() !== "AKTIF"))) {
      const admins = getSheetObjects("Admin");
      const activeAdmins = admins.filter(a => String(a.status_aktif).toUpperCase() === "AKTIF");
      const target = admins.find(a => String(a[idField]) === idValue);
      if (target && String(target.status_aktif).toUpperCase() === "AKTIF" && activeAdmins.length <= 1) {
        return {
          success: false,
          message: "Ditolak: Minimal harus ada 1 akun Admin yang berstatus AKTIF agar sistem tidak terkunci."
        };
      }
    }

    if ((sheetName === "Admin" || sheetName === "Guru" || sheetName === "Siswa") && (op === "create" || op === "update") && payload.username) {
      const existingRows = getSheetObjects(sheetName);
      const duplicateUser = existingRows.find(r =>
        String(r.username).trim().toLowerCase() === String(payload.username).trim().toLowerCase() &&
        String(r[idField]) !== idValue
      );
      if (duplicateUser) {
        return { success: false, message: `Username "${payload.username}" sudah digunakan.` };
      }
    }

    if (sheetName === "Config_Sekolah") {
      if (sheet.getLastRow() < 2) {
        sheet.appendRow([payload.nama_sekolah || "", payload.logo_url || "", payload.alamat || ""]);
      } else {
        sheet.getRange(2, 1, 1, 3).setValues([[
          payload.nama_sekolah || "",
          payload.logo_url || "",
          payload.alamat || ""
        ]]);
      }
      return { success: true, message: "Pengaturan sekolah berhasil disimpan." };
    }

    if (op === "create") {
      const newRow = headers.map(h => payload[h] !== undefined ? payload[h] : "");
      sheet.appendRow(newRow);
      return { success: true, message: "Data berhasil ditambahkan." };
    }

    const rows = getSheetObjects(sheetName);
    const targetRow = rows.find(r => String(r[idField]) === idValue);
    if (!targetRow) {
      return { success: false, message: "Data tidak ditemukan." };
    }

    if (op === "update") {
      const updatedValues = headers.map(h => {
        if (h === "password" && (!payload.password || String(payload.password).trim() === "")) {
          return targetRow.password;
        }
        return payload[h] !== undefined ? payload[h] : targetRow[h];
      });
      sheet.getRange(targetRow._rowIndex, 1, 1, headers.length).setValues([updatedValues]);
      return { success: true, message: "Data berhasil diperbarui." };
    }

    if (op === "delete") {
      sheet.deleteRow(targetRow._rowIndex);
      return { success: true, message: "Data berhasil dihapus." };
    }

    return { success: false, message: "Operasi tidak valid." };
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateAdminCredentials(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Sesi tidak valid." };
  }

  const targetAdminId = String(params.target_admin_id || "");
  const newUsername = String(params.new_username || "").trim();
  const oldPassword = String(params.old_password || "").trim();
  const newPassword = String(params.new_password || "").trim();
  const requireOldPassword = !!params.require_old_password;

  if (!newUsername) {
    return { success: false, message: "Username baru tidak boleh kosong." };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { success: false, message: "Server sibuk." };
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName("Admin");
    const admins = getSheetObjects("Admin");
    const target = admins.find(a => String(a.id_admin) === targetAdminId);

    if (!target) {
      return { success: false, message: "Akun admin tidak ditemukan." };
    }

    if (requireOldPassword && String(target.password).trim() !== oldPassword) {
      return { success: false, message: "Password lama tidak sesuai." };
    }

    const dup = admins.find(a =>
      String(a.username).trim().toLowerCase() === newUsername.toLowerCase() &&
      String(a.id_admin) !== targetAdminId
    );
    if (dup) {
      return { success: false, message: "Username sudah dipakai oleh admin lain." };
    }

    const finalPass = newPassword !== "" ? newPassword : target.password;
    sheet.getRange(target._rowIndex, 3).setValue(newUsername);
    sheet.getRange(target._rowIndex, 4).setValue(finalPass);

    return { success: true, message: "Username dan password admin berhasil diperbarui.", new_username: newUsername };
  } finally {
    lock.releaseLock();
  }
}

function handleResetSesiUser(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Sesi tidak valid." };
  }

  const targetUserId = String(params.target_user_id || "");
  const lock = LockService.getScriptLock();
  lock.tryLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sesiSheet = ss.getSheetByName("Sesi_Aktif");
    const sesiList = getSheetObjects("Sesi_Aktif");

    for (let i = sesiList.length - 1; i >= 0; i--) {
      if (String(sesiList[i].id_siswa) === targetUserId) {
        sesiSheet.deleteRow(sesiList[i]._rowIndex);
      }
    }
    return { success: true, message: `Sesi pengguna ${targetUserId} berhasil di-reset.` };
  } finally {
    lock.releaseLock();
  }
}

function handleSimpanNilaiEsai(params) {
  const userId = String(params.user_id || "");
  const sessionId = String(params.session_id || "");
  if (!verifyActiveSession(userId, sessionId)) {
    return { success: false, invalidSession: true, message: "Sesi tidak valid." };
  }

  const idHasil = String(params.id_hasil || "");
  const nilaiEsai = Number(params.nilai_esai || 0);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { success: false, message: "Server sibuk." };
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName("Hasil_Ujian");
    const hasils = getSheetObjects("Hasil_Ujian");
    const target = hasils.find(h => String(h.id_hasil) === idHasil);
    if (!target) {
      return { success: false, message: "Data hasil ujian tidak ditemukan." };
    }

    const nilaiPG = Number(target.nilai_pg || 0);
    const nilaiAkhir = Math.min(100, Math.round((nilaiPG + nilaiEsai) * 100) / 100);

    sheet.getRange(target._rowIndex, 9).setValue(nilaiEsai);
    sheet.getRange(target._rowIndex, 10).setValue(nilaiAkhir);
    sheet.getRange(target._rowIndex, 11).setValue("SUDAH_DINILAI");

    return {
      success: true,
      message: "Nilai esai berhasil disimpan.",
      nilai_akhir: nilaiAkhir
    };
  } finally {
    lock.releaseLock();
  }
}