/**
 * ================================================================
 * JAYA ABADI — FINANCIAL REPORT SYSTEM
 * script.js — v2.0
 * ================================================================
 * Fitur:
 *  - CRUD transaksi (Create, Read, Update, Delete)
 *  - LocalStorage persistence
 *  - Search, filter, sort, pagination
 *  - Export Excel (.xlsx) dan CSV
 *  - Chart.js (Bar + Line)
 *  - Dark mode
 *  - Notifikasi toast
 *  - Validasi input + sanitasi
 * ================================================================
 */

'use strict';

/* ================================================================
   1. KONSTANTA & KONFIGURASI
================================================================ */

const STORAGE_KEY      = 'jayaAbadi_transactions';
const SETTINGS_KEY     = 'jayaAbadi_settings';
const ROWS_PER_PAGE_DEFAULT = 10;

/** Kategori berdasarkan jenis transaksi */
const CATEGORIES = {
  Pemasukan:   ['Penjualan', 'Investasi', 'Pendapatan Lain'],
  Pengeluaran: ['Operasional', 'Gaji', 'Transportasi', 'Pembelian', 'Listrik', 'Internet', 'Lainnya'],
};

/* ================================================================
   2. STATE APLIKASI
================================================================ */

let transactions   = [];   // array data transaksi
let filteredData   = [];   // setelah filter/sort
let currentPage    = 1;
let rowsPerPage    = ROWS_PER_PAGE_DEFAULT;
let deleteTargetId = null; // ID transaksi yang akan dihapus
let editMode       = false;

let barChartInst  = null;
let lineChartInst = null;

/* ================================================================
   3. UTILITY
================================================================ */

/** Bersihkan string dari karakter berbahaya (XSS prevention) */
function sanitize(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Format angka ke Rupiah */
function formatRupiah(num) {
  if (isNaN(num)) return 'Rp 0';
  return 'Rp ' + Math.abs(num).toLocaleString('id-ID');
}

/** Parse input Rupiah ke number */
function parseRupiah(str) {
  return parseInt(str.replace(/[^0-9]/g, ''), 10) || 0;
}

/** Format tanggal ke lokal ID (DD/MM/YYYY) */
function formatDate(dateStr) {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

/** Ambil bulan dari string tanggal "YYYY-MM-DD" → "MM" */
function getMonth(dateStr) {
  return dateStr ? dateStr.substring(5, 7) : '';
}

/** Generate unique ID */
function genId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

/** Tampilkan tanggal hari ini di header */
function setCurrentDate() {
  const el = document.getElementById('currentDate');
  if (!el) return;
  const now  = new Date();
  const opts = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  el.textContent = now.toLocaleDateString('id-ID', opts);
}

/* ================================================================
   4. LOCAL STORAGE
================================================================ */

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    transactions = raw ? JSON.parse(raw) : [];
  } catch (_) {
    transactions = [];
  }
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (e) {
    showToast('Gagal menyimpan data ke storage.', 'error');
  }
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function saveSettings(obj) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(obj));
  } catch (_) {}
}

/* ================================================================
   5. TOAST NOTIFICATION
================================================================ */

let toastTimer = null;

/**
 * @param {string} msg - Pesan yang ditampilkan
 * @param {'success'|'error'|'info'} type
 */
function showToast(msg, type = 'success') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = '';

  // Icon
  const icons = {
    success: '✓',
    error:   '✕',
    info:    'ℹ',
  };
  el.textContent = (icons[type] || '') + ' ' + msg;
  el.className   = `toast ${type} show`;

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, 3200);
}

/* ================================================================
   6. NAVIGASI SEKSI
================================================================ */

function navigateTo(section) {
  // Sembunyikan semua section
  document.querySelectorAll('.content-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  const target = document.getElementById(`sec-${section}`);
  if (target) target.classList.add('active');

  const navItem = document.querySelector(`.nav-item[data-section="${section}"]`);
  if (navItem) navItem.classList.add('active');

  // Update judul topbar
  const titles = {
    dashboard: 'Dashboard',
    input:     'Input Data',
    laporan:   'Laporan Keuangan',
    export:    'Export Excel',
    settings:  'Settings',
  };
  const titleEl = document.getElementById('pageTitle');
  if (titleEl) titleEl.textContent = titles[section] || '';

  // Tutup sidebar di mobile
  closeSidebar();

  // Aksi khusus per section
  if (section === 'dashboard')  renderDashboard();
  if (section === 'laporan')    renderTable();
  if (section === 'export')     renderExportPreview();
  if (section === 'settings')   renderSettingsInfo();
}

/* ================================================================
   7. SIDEBAR MOBILE
================================================================ */

function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebarOverlay').classList.add('show');
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('show');
}

/* ================================================================
   8. DARK MODE
================================================================ */

function applyTheme(dark) {
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');

  // Sinkronkan semua toggle
  const toggleSettings = document.getElementById('darkToggleSettings');
  if (toggleSettings) toggleSettings.checked = dark;

  // Rebuild chart dengan tema baru
  renderCharts();

  // Simpan ke settings
  const s = loadSettings();
  s.darkMode = dark;
  saveSettings(s);
}

/* ================================================================
   9. KATEGORI DINAMIS
================================================================ */

function populateCategories(type, selectedValue = '') {
  const catEl = document.getElementById('fCategory');
  if (!catEl) return;

  catEl.innerHTML = '<option value="">-- Pilih Kategori --</option>';

  const cats = CATEGORIES[type] || [];
  cats.forEach(cat => {
    const opt      = document.createElement('option');
    opt.value      = cat;
    opt.textContent = cat;
    if (cat === selectedValue) opt.selected = true;
    catEl.appendChild(opt);
  });
}

/** Populate filter kategori (gabungan semua) */
function populateFilterCategories() {
  const el = document.getElementById('filterCat');
  if (!el) return;

  const allCats = [...CATEGORIES.Pemasukan, ...CATEGORIES.Pengeluaran];
  const unique  = [...new Set(allCats)];

  el.innerHTML = '<option value="">Semua Kategori</option>';
  unique.forEach(cat => {
    const opt      = document.createElement('option');
    opt.value      = cat;
    opt.textContent = cat;
    el.appendChild(opt);
  });
}

/* ================================================================
   10. FORM INPUT
================================================================ */

function resetForm() {
  const form = document.getElementById('financeForm');
  if (form) form.reset();

  document.getElementById('editId').value = '';
  document.getElementById('fNominal').value = '';
  document.getElementById('fCategory').innerHTML = '<option value="">-- Pilih Kategori --</option>';

  // Tanggal default = hari ini
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('fDate').value = today;

  editMode = false;
  const btn = document.getElementById('submitBtn');
  if (btn) {
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
        <polyline points="17 21 17 13 7 13 7 21"/>
        <polyline points="7 3 7 8 15 8"/>
      </svg>
      Simpan Data`;
  }

  // Hapus error styling
  document.querySelectorAll('.form-control.error').forEach(el => el.classList.remove('error'));
}

/** Format input nominal saat user mengetik */
function handleNominalInput(e) {
  const raw    = e.target.value.replace(/[^0-9]/g, '');
  const number = parseInt(raw, 10);
  e.target.value = raw === '' ? '' : 'Rp ' + (isNaN(number) ? 0 : number).toLocaleString('id-ID');
}

/** Validasi form — kembalikan true jika valid */
function validateForm() {
  const fields = ['fDate', 'fType', 'fCategory', 'fNominal', 'fUser', 'fDesc'];
  let valid = true;

  fields.forEach(id => {
    const el  = document.getElementById(id);
    const val = el ? el.value.trim() : '';
    if (!val) {
      if (el) el.classList.add('error');
      valid = false;
    } else {
      if (el) el.classList.remove('error');
    }
  });

  if (!valid) {
    showToast('Semua field wajib diisi!', 'error');
    return false;
  }

  const nominal = parseRupiah(document.getElementById('fNominal').value);
  if (nominal <= 0) {
    document.getElementById('fNominal').classList.add('error');
    showToast('Nominal harus lebih dari 0.', 'error');
    return false;
  }

  return true;
}

/** Handle submit form — Simpan atau update transaksi */
function handleFormSubmit(e) {
  e.preventDefault();

  if (!validateForm()) return;

  // Prevent double submit
  const btn = document.getElementById('submitBtn');
  if (btn) btn.disabled = true;

  const id    = document.getElementById('editId').value;
  const entry = {
    id:       id || genId(),
    date:     sanitize(document.getElementById('fDate').value),
    type:     sanitize(document.getElementById('fType').value),
    category: sanitize(document.getElementById('fCategory').value),
    desc:     sanitize(document.getElementById('fDesc').value.trim()),
    nominal:  parseRupiah(document.getElementById('fNominal').value),
    user:     sanitize(document.getElementById('fUser').value.trim()),
    createdAt: id ? (transactions.find(t => t.id === id)?.createdAt || Date.now()) : Date.now(),
  };

  if (editMode && id) {
    // Update transaksi yang ada
    const idx = transactions.findIndex(t => t.id === id);
    if (idx !== -1) transactions[idx] = entry;
    showToast('Data berhasil diperbarui!', 'success');
  } else {
    // Tambah baru
    transactions.unshift(entry);
    showToast('Data berhasil disimpan!', 'success');
  }

  saveData();
  resetForm();
  renderDashboard();

  // Re-enable button
  setTimeout(() => { if (btn) btn.disabled = false; }, 800);
}

/** Isi form untuk edit */
function editTransaction(id) {
  const tx = transactions.find(t => t.id === id);
  if (!tx) return;

  editMode = true;
  document.getElementById('editId').value       = tx.id;
  document.getElementById('fDate').value        = tx.date;
  document.getElementById('fType').value        = tx.type;
  populateCategories(tx.type, tx.category);
  document.getElementById('fNominal').value     = 'Rp ' + tx.nominal.toLocaleString('id-ID');
  document.getElementById('fUser').value        = tx.user;
  document.getElementById('fDesc').value        = tx.desc;

  const btn = document.getElementById('submitBtn');
  if (btn) {
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
      </svg>
      Update Data`;
  }

  navigateTo('input');
}

/* ================================================================
   11. DELETE TRANSAKSI
================================================================ */

function requestDelete(id) {
  deleteTargetId = id;
  document.getElementById('deleteModal').style.display = 'flex';
}

function confirmDelete() {
  if (!deleteTargetId) return;
  transactions = transactions.filter(t => t.id !== deleteTargetId);
  saveData();
  deleteTargetId = null;
  document.getElementById('deleteModal').style.display = 'none';
  showToast('Transaksi berhasil dihapus.', 'info');
  renderTable();
  renderDashboard();
}

/* ================================================================
   12. DASHBOARD — KARTU SUMMARY
================================================================ */

function renderDashboard() {
  const totalIncome  = transactions.filter(t => t.type === 'Pemasukan').reduce((s, t) => s + t.nominal, 0);
  const totalExpense = transactions.filter(t => t.type === 'Pengeluaran').reduce((s, t) => s + t.nominal, 0);
  const netBalance   = totalIncome - totalExpense;

  document.getElementById('totalIncome').textContent  = formatRupiah(totalIncome);
  document.getElementById('totalExpense').textContent = formatRupiah(totalExpense);
  document.getElementById('netBalance').textContent   = formatRupiah(netBalance);
  document.getElementById('totalTx').textContent      = transactions.length;

  // Warna net balance
  const balEl = document.getElementById('netBalance');
  if (balEl) {
    balEl.style.color = netBalance >= 0 ? 'var(--income-color)' : 'var(--expense-color)';
  }

  renderCharts();
}

/* ================================================================
   13. CHARTS
================================================================ */

function getChartColors() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    gridColor:  dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)',
    textColor:  dark ? '#8da0be' : '#6b7a99',
  };
}

function renderCharts() {
  renderBarChart();
  renderLineChart();
}

/** Bar chart: Pemasukan vs Pengeluaran (per kategori jenis) */
function renderBarChart() {
  const ctx = document.getElementById('barChart');
  if (!ctx) return;

  const incomeTotal  = transactions.filter(t => t.type === 'Pemasukan').reduce((s, t) => s + t.nominal, 0);
  const expenseTotal = transactions.filter(t => t.type === 'Pengeluaran').reduce((s, t) => s + t.nominal, 0);

  const { gridColor, textColor } = getChartColors();

  if (barChartInst) barChartInst.destroy();

  barChartInst = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Pemasukan', 'Pengeluaran'],
      datasets: [{
        label: 'Jumlah (Rp)',
        data:  [incomeTotal, expenseTotal],
        backgroundColor: ['rgba(13,156,106,0.75)', 'rgba(224,67,58,0.75)'],
        borderColor:     ['#0d9c6a', '#e0433a'],
        borderWidth:     2,
        borderRadius:    8,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ' ' + formatRupiah(ctx.raw),
          },
        },
      },
      scales: {
        x: { grid: { color: gridColor }, ticks: { color: textColor } },
        y: {
          grid: { color: gridColor },
          ticks: {
            color: textColor,
            callback: v => 'Rp ' + (v / 1e6).toFixed(1) + 'Jt',
          },
        },
      },
    },
  });
}

/** Line chart: Cash Flow per bulan */
function renderLineChart() {
  const ctx = document.getElementById('lineChart');
  if (!ctx) return;

  // Kumpulkan data per bulan
  const months      = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  const incomeArr   = Array(12).fill(0);
  const expenseArr  = Array(12).fill(0);

  transactions.forEach(tx => {
    const m = parseInt(tx.date.substring(5, 7), 10) - 1;
    if (m >= 0 && m < 12) {
      if (tx.type === 'Pemasukan')   incomeArr[m]  += tx.nominal;
      if (tx.type === 'Pengeluaran') expenseArr[m] += tx.nominal;
    }
  });

  const { gridColor, textColor } = getChartColors();

  if (lineChartInst) lineChartInst.destroy();

  lineChartInst = new Chart(ctx, {
    type: 'line',
    data: {
      labels: months,
      datasets: [
        {
          label: 'Pemasukan',
          data:  incomeArr,
          borderColor: '#0d9c6a',
          backgroundColor: 'rgba(13,156,106,0.1)',
          tension: 0.4,
          fill: true,
          pointBackgroundColor: '#0d9c6a',
          pointRadius: 4,
        },
        {
          label: 'Pengeluaran',
          data:  expenseArr,
          borderColor: '#e0433a',
          backgroundColor: 'rgba(224,67,58,0.07)',
          tension: 0.4,
          fill: true,
          pointBackgroundColor: '#e0433a',
          pointRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: textColor, font: { family: 'Plus Jakarta Sans', size: 12 } },
        },
        tooltip: {
          callbacks: { label: ctx => ' ' + formatRupiah(ctx.raw) },
        },
      },
      scales: {
        x: { grid: { color: gridColor }, ticks: { color: textColor } },
        y: {
          grid: { color: gridColor },
          ticks: {
            color: textColor,
            callback: v => 'Rp ' + (v / 1e6).toFixed(1) + 'Jt',
          },
        },
      },
    },
  });
}

/* ================================================================
   14. TABEL LAPORAN
================================================================ */

function getFilteredSortedData() {
  const search  = (document.getElementById('searchInput')?.value  || '').toLowerCase();
  const fType   = document.getElementById('filterType')?.value   || '';
  const fMonth  = document.getElementById('filterMonth')?.value  || '';
  const fCat    = document.getElementById('filterCat')?.value    || '';
  const sortVal = document.getElementById('sortBy')?.value       || 'date-desc';

  let data = transactions.filter(tx => {
    const matchSearch = !search ||
      tx.desc.toLowerCase().includes(search)     ||
      tx.category.toLowerCase().includes(search) ||
      tx.user.toLowerCase().includes(search)     ||
      tx.type.toLowerCase().includes(search);
    const matchType  = !fType  || tx.type === fType;
    const matchMonth = !fMonth || getMonth(tx.date) === fMonth;
    const matchCat   = !fCat   || tx.category === fCat;
    return matchSearch && matchType && matchMonth && matchCat;
  });

  // Sort
  data.sort((a, b) => {
    switch (sortVal) {
      case 'date-desc':    return b.date.localeCompare(a.date);
      case 'date-asc':     return a.date.localeCompare(b.date);
      case 'nominal-desc': return b.nominal - a.nominal;
      case 'nominal-asc':  return a.nominal - b.nominal;
      case 'type-asc':     return a.type.localeCompare(b.type);
      default:             return 0;
    }
  });

  return data;
}

function renderTable() {
  filteredData = getFilteredSortedData();

  const tbody     = document.getElementById('tableBody');
  const emptyState = document.getElementById('emptyState');
  const paginWrap  = document.getElementById('paginationWrap');

  if (!tbody) return;
  tbody.innerHTML = '';

  if (filteredData.length === 0) {
    if (emptyState)  emptyState.style.display = 'flex';
    if (paginWrap)   paginWrap.style.display  = 'none';
    return;
  }

  if (emptyState)  emptyState.style.display = 'none';
  if (paginWrap)   paginWrap.style.display  = 'flex';

  // Pagination slice
  const totalPages = Math.ceil(filteredData.length / rowsPerPage);
  if (currentPage > totalPages) currentPage = totalPages;

  const start  = (currentPage - 1) * rowsPerPage;
  const end    = start + rowsPerPage;
  const paged  = filteredData.slice(start, end);

  paged.forEach((tx, idx) => {
    const tr  = document.createElement('tr');
    const no  = start + idx + 1;
    const isIncome = tx.type === 'Pemasukan';

    tr.innerHTML = `
      <td>${no}</td>
      <td>${formatDate(tx.date)}</td>
      <td><span class="badge ${isIncome ? 'badge-income' : 'badge-expense'}">${sanitize(tx.type)}</span></td>
      <td>${sanitize(tx.category)}</td>
      <td title="${sanitize(tx.desc)}">${sanitize(tx.desc.length > 40 ? tx.desc.substring(0, 40) + '…' : tx.desc)}</td>
      <td class="${isIncome ? 'nominal-income' : 'nominal-expense'}">${isIncome ? '+' : '-'} ${formatRupiah(tx.nominal)}</td>
      <td>${sanitize(tx.user)}</td>
      <td>
        <div class="action-btns">
          <button class="btn-icon edit-btn" data-id="${tx.id}" title="Edit">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          <button class="btn-icon delete delete-btn" data-id="${tx.id}" title="Hapus">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6l-1 14H6L5 6"/>
              <path d="M10 11v6M14 11v6"/>
              <path d="M9 6V4h6v2"/>
            </svg>
          </button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  renderPagination(totalPages);
}

/** Render tombol pagination */
function renderPagination(totalPages) {
  const info  = document.getElementById('pageInfo');
  const btns  = document.getElementById('pageBtns');
  if (!info || !btns) return;

  const start = (currentPage - 1) * rowsPerPage + 1;
  const end   = Math.min(currentPage * rowsPerPage, filteredData.length);
  info.textContent = `Menampilkan ${start}–${end} dari ${filteredData.length} data`;

  btns.innerHTML = '';

  // Prev
  const prev      = document.createElement('button');
  prev.className  = 'page-btn';
  prev.textContent = '‹';
  prev.disabled   = currentPage === 1;
  prev.addEventListener('click', () => { currentPage--; renderTable(); });
  btns.appendChild(prev);

  // Pages
  const range = getPageRange(currentPage, totalPages);
  range.forEach(p => {
    if (p === '…') {
      const dot = document.createElement('span');
      dot.textContent = '…';
      dot.style.padding = '0 6px';
      dot.style.color = 'var(--text-muted)';
      btns.appendChild(dot);
      return;
    }
    const btn      = document.createElement('button');
    btn.className  = `page-btn${p === currentPage ? ' active' : ''}`;
    btn.textContent = p;
    btn.addEventListener('click', () => { currentPage = p; renderTable(); });
    btns.appendChild(btn);
  });

  // Next
  const next      = document.createElement('button');
  next.className  = 'page-btn';
  next.textContent = '›';
  next.disabled   = currentPage === totalPages;
  next.addEventListener('click', () => { currentPage++; renderTable(); });
  btns.appendChild(next);
}

/** Hitung range halaman yang ditampilkan */
function getPageRange(curr, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (curr <= 4)  return [1, 2, 3, 4, 5, '…', total];
  if (curr >= total - 3) return [1, '…', total - 4, total - 3, total - 2, total - 1, total];
  return [1, '…', curr - 1, curr, curr + 1, '…', total];
}

/* ================================================================
   15. EXPORT
================================================================ */

/** Data mentah untuk export (tanpa HTML) */
function buildExportRows() {
  const header = ['No', 'Tanggal', 'Jenis', 'Kategori', 'Deskripsi', 'Nominal', 'Penginput'];
  const rows   = transactions.map((tx, i) => [
    i + 1,
    formatDate(tx.date),
    tx.type,
    tx.category,
    tx.desc,
    tx.nominal,
    tx.user,
  ]);
  return [header, ...rows];
}

/** Nama file export */
function exportFileName(ext) {
  const today = new Date().toISOString().split('T')[0];
  return `Jaya_Abadi_Laporan_Keuangan_${today}.${ext}`;
}

/** Export ke .xlsx menggunakan SheetJS */
function exportXlsx() {
  if (transactions.length === 0) {
    showToast('Tidak ada data untuk di-export.', 'error');
    return;
  }

  showLoading(true);

  setTimeout(() => {
    try {
      const rows = buildExportRows();
      const ws   = XLSX.utils.aoa_to_sheet(rows);

      // Style header (lebar kolom)
      ws['!cols'] = [
        { wch: 5 }, { wch: 14 }, { wch: 13 }, { wch: 18 },
        { wch: 40 }, { wch: 18 }, { wch: 22 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Laporan Keuangan');

      // Sheet Ringkasan
      const totalIncome  = transactions.filter(t => t.type === 'Pemasukan').reduce((s, t) => s + t.nominal, 0);
      const totalExpense = transactions.filter(t => t.type === 'Pengeluaran').reduce((s, t) => s + t.nominal, 0);
      const summaryRows  = [
        ['Jaya Abadi — Ringkasan Laporan Keuangan'],
        [],
        ['Total Pemasukan', totalIncome],
        ['Total Pengeluaran', totalExpense],
        ['Saldo / Laba Bersih', totalIncome - totalExpense],
        ['Jumlah Transaksi', transactions.length],
        [],
        ['Dicetak pada', new Date().toLocaleString('id-ID')],
      ];
      const ws2 = XLSX.utils.aoa_to_sheet(summaryRows);
      ws2['!cols'] = [{ wch: 25 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(wb, ws2, 'Ringkasan');

      XLSX.writeFile(wb, exportFileName('xlsx'));
      showToast('Export Excel berhasil diunduh!', 'success');
    } catch (err) {
      showToast('Gagal export Excel.', 'error');
    } finally {
      showLoading(false);
    }
  }, 600);
}

/** Export ke .csv */
function exportCsv() {
  if (transactions.length === 0) {
    showToast('Tidak ada data untuk di-export.', 'error');
    return;
  }

  showLoading(true);

  setTimeout(() => {
    try {
      const rows = buildExportRows();
      const csv  = rows.map(r =>
        r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      ).join('\n');

      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = exportFileName('csv');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast('Export CSV berhasil diunduh!', 'success');
    } catch (err) {
      showToast('Gagal export CSV.', 'error');
    } finally {
      showLoading(false);
    }
  }, 600);
}

/** Tampilkan preview export */
function renderExportPreview() {
  const el = document.getElementById('exportPreviewText');
  if (!el) return;

  if (transactions.length === 0) {
    el.textContent = 'Belum ada data. Silakan input transaksi terlebih dahulu.';
    return;
  }

  const totalIncome  = transactions.filter(t => t.type === 'Pemasukan').reduce((s, t) => s + t.nominal, 0);
  const totalExpense = transactions.filter(t => t.type === 'Pengeluaran').reduce((s, t) => s + t.nominal, 0);

  el.innerHTML = `
    Siap untuk di-export: <strong>${transactions.length} transaksi</strong> &bull;
    Total Pemasukan: <strong>${formatRupiah(totalIncome)}</strong> &bull;
    Total Pengeluaran: <strong>${formatRupiah(totalExpense)}</strong> &bull;
    Saldo: <strong>${formatRupiah(totalIncome - totalExpense)}</strong>
  `;
}

/* ================================================================
   16. SETTINGS
================================================================ */

function renderSettingsInfo() {
  const el = document.getElementById('storedCount');
  if (el) el.textContent = transactions.length + ' transaksi';
}

/* ================================================================
   17. LOADING OVERLAY
================================================================ */

function showLoading(show) {
  const el = document.getElementById('loadingOverlay');
  if (el) el.style.display = show ? 'flex' : 'none';
}

/* ================================================================
   18. EVENT LISTENERS
================================================================ */

function initEventListeners() {

  /* --- Navigasi sidebar --- */
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', e => {
      e.preventDefault();
      navigateTo(item.dataset.section);
    });
  });

  /* --- Hamburger (mobile) --- */
  document.getElementById('hamburger')?.addEventListener('click', openSidebar);
  document.getElementById('sidebarOverlay')?.addEventListener('click', closeSidebar);

  /* --- Form submit --- */
  document.getElementById('financeForm')?.addEventListener('submit', handleFormSubmit);

  /* --- Reset form --- */
  document.getElementById('resetBtn')?.addEventListener('click', () => {
    resetForm();
    showToast('Form berhasil direset.', 'info');
  });

  /* --- Jenis transaksi → populate kategori --- */
  document.getElementById('fType')?.addEventListener('change', e => {
    populateCategories(e.target.value);
    document.getElementById('fType').classList.remove('error');
  });

  /* --- Format nominal input --- */
  document.getElementById('fNominal')?.addEventListener('input', handleNominalInput);

  /* --- Remove error class on input --- */
  document.querySelectorAll('.form-control').forEach(el => {
    el.addEventListener('input', () => el.classList.remove('error'));
    el.addEventListener('change', () => el.classList.remove('error'));
  });

  /* --- Tabel: delegasi event untuk Edit & Delete --- */
  document.getElementById('tableBody')?.addEventListener('click', e => {
    const editBtn = e.target.closest('.edit-btn');
    const delBtn  = e.target.closest('.delete-btn');
    if (editBtn) editTransaction(editBtn.dataset.id);
    if (delBtn)  requestDelete(delBtn.dataset.id);
  });

  /* --- Filter & search → re-render tabel --- */
  ['searchInput', 'filterType', 'filterMonth', 'filterCat', 'sortBy'].forEach(id => {
    document.getElementById(id)?.addEventListener('input',  () => { currentPage = 1; renderTable(); });
    document.getElementById(id)?.addEventListener('change', () => { currentPage = 1; renderTable(); });
  });

  /* --- Export buttons --- */
  document.getElementById('exportXlsx')?.addEventListener('click', exportXlsx);
  document.getElementById('exportCsv')?.addEventListener('click',  exportCsv);

  /* --- Delete modal --- */
  document.getElementById('confirmDelete')?.addEventListener('click', confirmDelete);
  document.getElementById('cancelDelete')?.addEventListener('click', () => {
    document.getElementById('deleteModal').style.display = 'none';
    deleteTargetId = null;
  });

  /* --- Dark mode toggle (sidebar) --- */
  document.getElementById('themeToggle')?.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    applyTheme(!isDark);
  });

  /* --- Dark mode toggle (settings) --- */
  document.getElementById('darkToggleSettings')?.addEventListener('change', e => {
    applyTheme(e.target.checked);
  });

  /* --- Rows per page setting --- */
  document.getElementById('rowsPerPageSetting')?.addEventListener('change', e => {
    rowsPerPage = parseInt(e.target.value, 10);
    currentPage = 1;
    const s = loadSettings();
    s.rowsPerPage = rowsPerPage;
    saveSettings(s);
    renderTable();
  });

  /* --- Clear all data --- */
  document.getElementById('clearAllData')?.addEventListener('click', () => {
    if (transactions.length === 0) {
      showToast('Tidak ada data untuk dihapus.', 'info');
      return;
    }
    if (confirm(`Yakin ingin menghapus semua ${transactions.length} transaksi? Tindakan ini tidak dapat dibatalkan.`)) {
      transactions = [];
      saveData();
      showToast('Semua data berhasil dihapus.', 'info');
      renderDashboard();
      renderSettingsInfo();
    }
  });

  /* --- Tutup modal jika klik overlay --- */
  document.getElementById('deleteModal')?.addEventListener('click', e => {
    if (e.target === document.getElementById('deleteModal')) {
      document.getElementById('deleteModal').style.display = 'none';
      deleteTargetId = null;
    }
  });
}

/* ================================================================
   19. INIT SIDEBAR OVERLAY (mobile)
================================================================ */

function createSidebarOverlay() {
  if (!document.getElementById('sidebarOverlay')) {
    const div = document.createElement('div');
    div.id    = 'sidebarOverlay';
    div.className = 'sidebar-overlay';
    document.body.appendChild(div);
    div.addEventListener('click', closeSidebar);
  }
}

/* ================================================================
   20. INIT APLIKASI
================================================================ */

function init() {
  // Load data & settings
  loadData();
  const settings = loadSettings();

  // Terapkan theme tersimpan
  if (settings.darkMode) applyTheme(true);

  // Rows per page tersimpan
  if (settings.rowsPerPage) {
    rowsPerPage = settings.rowsPerPage;
    const rps = document.getElementById('rowsPerPageSetting');
    if (rps) rps.value = rowsPerPage;
  }

  // Sidebar overlay mobile
  createSidebarOverlay();

  // Set tanggal default form = hari ini
  const today = new Date().toISOString().split('T')[0];
  const fDate = document.getElementById('fDate');
  if (fDate) fDate.value = today;

  // Tampilkan tanggal di header
  setCurrentDate();

  // Populate filter kategori
  populateFilterCategories();

  // Init event listeners
  initEventListeners();

  // Render halaman awal
  renderDashboard();

  // Sync dark mode settings toggle
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const toggleSettings = document.getElementById('darkToggleSettings');
  if (toggleSettings) toggleSettings.checked = isDark;

  console.log('[Jaya Abadi] Aplikasi berhasil diinisialisasi.');
}

/* ================================================================
   21. ENTRY POINT
================================================================ */

document.addEventListener('DOMContentLoaded', init);
