// ============================================
// BMM ADMIN DASHBOARD — admin.js v3
// ============================================

var allMurid = [], allGuru = [], allKelas = [], allSiswaRR = [], allKelasRR = [], allKelasMenungguRR = [], hanteiMap = {};
var selectedMurid = new Set(), selectedGuru = new Set(), selectedKelas = new Set();
var editingMuridId = null, editingGuruId = null, editingKelasId = null;
var tahunAjaranId = null;
var currentKelasDetailId = null;

// Helper: tampilkan jilid 0 sebagai "TK"
function jilidLabel(j) { return (j === 0 || j === '0') ? 'TK' : j; }
function kelasLevelLabel(k) {
  if (k.jilid !== null && k.jilid !== undefined) {
    return (k.jilid === 0 || k.jilid === '0') ? '幼儿 (TK)' : 'Jilid ' + jilidLabel(k.jilid);
  }
  return k.nama_level || '';
}

// Helper: generate No. Induk berikutnya berdasarkan angka TERTINGGI yang benar-benar ada
// (bukan sekadar hitung jumlah baris — supaya aman walau ada murid yang sudah dihapus)
async function generateNomorInduk(prefix) {
  var rows = (await db.from('siswa').select('nomor_induk').ilike('nomor_induk', prefix+'%')).data || [];
  var maxNum = 0;
  rows.forEach(function(r) {
    var numPart = parseInt(String(r.nomor_induk).slice(prefix.length), 10);
    if (!isNaN(numPart) && numPart > maxNum) maxNum = numPart;
  });
  return prefix + String(maxNum+1).padStart(4,'0');
}

// ============================================
// INIT
// ============================================
(async function() {
  try {
    // Inject modal kelas detail
    if (!document.getElementById('modalKelasDetail')) {
      document.body.insertAdjacentHTML('beforeend',
        '<div class="modal-overlay hidden" id="modalKelasDetail">'
        + '<div class="modal-box" style="max-width:640px">'
        + '<div class="modal-header">'
        + '<span class="modal-title" id="kelasDetailTitle">Detail Kelas</span>'
        + '<button class="modal-close" onclick="closeModal(\'modalKelasDetail\')">✕</button>'
        + '</div>'
        + '<div id="kelasDetailContent"></div>'
        + '</div></div>'
      );
    }

    var s = (await db.auth.getSession()).data.session;
    if (!s) { window.location.replace('../index.html'); return; }

    var p = (await db.from('profiles').select('nama_lengkap,role').eq('id',s.user.id).single()).data;
    if (!p || p.role !== 'admin') { await db.auth.signOut(); window.location.replace('../index.html'); return; }

    document.getElementById('headerName').textContent = p.nama_lengkap;
    document.getElementById('logoutBtn').addEventListener('click', async function() {
      await db.auth.signOut(); window.location.replace('../index.html');
    });
    document.querySelectorAll('.sidebar-item').forEach(function(i) {
      i.addEventListener('click', function() { switchTab(i.dataset.tab); });
    });

    var ta = (await db.from('tahun_ajaran').select('id').eq('is_active',true).maybeSingle()).data;
    tahunAjaranId = ta ? ta.id : null;
    document.getElementById('da_tanggalJoin').value = new Date().toISOString().split('T')[0];

    await populateGuruDropdowns();
    await populateProgramDropdownKelas();
    await initProgramSwitcherAdmin();
    try { await db.rpc('aktifkan_kelas_terjadwal'); } catch(e) {}
    await loadStats();
    updateBadgePlacement(); updateBadgeSemesterBaru();
    updateBadgeKelengkapan();
    await loadKelasHariIni();
    setupStatCardClicks();
    await loadAndApplySysSettings();
  } catch(e) { console.error('Init error:', e); }
})();

// ============================================
// PROGRAM SWITCHER (header)
// ============================================
var PROGRAM_FILTER_KEY = 'bmm_active_program_id';
var activeProgramId = null;

function isMandarinActive() {
  var prog = programListAdmin.find(function(p){ return p.id === activeProgramId; });
  // Default true kalau belum ketauan (misal program list belum kemuat)
  return !prog || prog.kode === 'MANDARIN';
}

function currentProgramPrefix() {
  var prog = programListAdmin.find(function(p){ return p.id === activeProgramId; });
  return (prog && prog.kode !== 'MANDARIN' && prog.prefix_kelas) ? prog.prefix_kelas + '-' : '';
}

async function initProgramSwitcherAdmin() {
  if (!programListAdmin.length) await populateProgramDropdownKelas();
  var progs = programListAdmin;
  if (!progs.length) { document.getElementById('programSwitcherLabel').textContent = 'Tidak ada program'; return; }
  var saved = localStorage.getItem(PROGRAM_FILTER_KEY);
  var found = progs.find(function(p){return p.id===saved;});
  activeProgramId = found ? found.id : progs[0].id;
  localStorage.setItem(PROGRAM_FILTER_KEY, activeProgramId);

  var currentProg = progs.find(function(p){return p.id===activeProgramId;});
  document.getElementById('programSwitcherLabel').textContent = currentProg ? currentProg.nama : '—';
  var brandEl = document.getElementById('headerBrandId');
  if (brandEl) brandEl.textContent = 'BUDHI MAKMUR ' + (currentProg ? currentProg.nama.toUpperCase() : 'MANDARIN');

  document.getElementById('programSwitcherMenu').innerHTML = progs.map(function(p) {
    return '<div onclick="switchActiveProgramAdmin(\''+p.id+'\')" style="padding:10px 16px;cursor:pointer;font-size:13px;font-weight:600;'+(p.id===activeProgramId?'background:#fdf2f4;color:#b01020':'color:#374151')+'" onmouseover="this.style.background=\'#fdf2f4\'" onmouseout="this.style.background=\''+(p.id===activeProgramId?'#fdf2f4':'white')+'\'">'
      +(p.id===activeProgramId?'✓ ':'')+p.nama+'</div>';
  }).join('');

  document.addEventListener('click', function(e) {
    var wrap = document.getElementById('programSwitcherWrap');
    if (wrap && !wrap.contains(e.target)) document.getElementById('programSwitcherMenu').style.display = 'none';
  });
}

function toggleProgramSwitcherMenu() {
  var menu = document.getElementById('programSwitcherMenu');
  menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
}

async function switchActiveProgramAdmin(programId) {
  if (programId === activeProgramId) { document.getElementById('programSwitcherMenu').style.display = 'none'; return; }
  activeProgramId = programId;
  localStorage.setItem(PROGRAM_FILTER_KEY, programId);
  document.getElementById('programSwitcherMenu').style.display = 'none';
  await initProgramSwitcherAdmin();
  await populateGuruDropdowns();
  await loadStats();
  updateBadgePlacement(); updateBadgeSemesterBaru();
  updateBadgeKelengkapan();
  await loadKelasHariIni();
  var activeTab = document.querySelector('.tab-content.active');
  if (!activeTab) return;
  var tabName = activeTab.id.replace('tab-', '');
  if (tabName === 'kelas')    await loadKelas();
  if (tabName === 'murid')   await loadMurid();
  if (tabName === 'guru')    await loadGuruAdmin();
  if (tabName === 'register') await loadPendaftaran();
  if (tabName === 'reregister') { await loadRR(); initDU(); }
  if (tabName === 'kaldik') await loadKaldik();
  if (tabName === 'approval-status') await loadApprovalStatus();
  if (tabName === 'kelengkapan') await loadKelengkapan();
}

// ============================================
// KELENGKAPAN DATA (murid & guru)
// ============================================
function opsKelengkapan() {
  return {
    programId: activeProgramId, isMandarin: isMandarinActive(), badgeId: 'badgeKelengkapan',
    onEditMurid: async function(id) { switchTab('murid'); await loadMurid(); openEditMurid(id); },
    onEditGuru: null,
    catatanGuru: 'Data guru dilengkapi oleh Leader'
  };
}
async function loadKelengkapan() { await Kelengkapan.render('kelengkapanRoot', opsKelengkapan()); }
function updateBadgeKelengkapan() { if (window.Kelengkapan) Kelengkapan.perbaruiBadge(opsKelengkapan()); }


// ============================================
// SYSTEM SETTINGS CHECK
// ============================================
var sysSettings = {};
async function loadAndApplySysSettings() {
  var { data } = await db.from('system_settings').select('key,value');
  sysSettings = {};
  (data || []).forEach(function(r){ sysSettings[r.key] = r.value === 'true'; });
  applyTambahKelasToggle();
  applyTambahMuridToggle();
}

function applyTambahMuridToggle() {
  var on = !!sysSettings['admin_tambah_murid'];
  document.querySelectorAll('[onclick="openModalDaftarAdmin()"],[onclick="openModalTambahMurid()"]').forEach(function(btn){
    btn.style.opacity = on ? '1' : '0.4';
    btn.style.cursor  = on ? 'pointer' : 'not-allowed';
    btn.title = on ? '' : 'Belum diaktifkan oleh Leader';
  });
}

function applyTambahKelasToggle() {
  var btn = document.querySelector('[onclick="openModalTambahKelas()"]');
  if (!btn) return;
  if (sysSettings['admin_tambah_kelas']) {
    btn.disabled = false;
    btn.style.opacity = '1';
    btn.style.cursor  = 'pointer';
    btn.title = '';
  } else {
    btn.disabled = true;
    btn.style.opacity = '0.4';
    btn.style.cursor  = 'not-allowed';
    btn.title = 'Fitur belum diaktifkan oleh Leader';
  }
}

// ============================================
// STAT CARDS CLICKABLE
// ============================================
function setupStatCardClicks() {
  var cards = [
    { id:'statAktif',    tab:'murid',    filterFn: function(){ setTimeout(function(){ document.getElementById('filterStatusMurid').value='true'; filterMurid(); },50); } },
    { id:'statBerhenti', tab:'murid',    filterFn: function(){ setTimeout(function(){ document.getElementById('filterStatusMurid').value='false'; filterMurid(); },50); } },
    { id:'statPending',  tab:'register', filterFn: null },
    { id:'statKelas',    tab:'kelas',    filterFn: null }
  ];
  cards.forEach(function(c) {
    var el = document.getElementById(c.id);
    if (!el) return;
    var card = el.closest('.stat-card');
    if (!card) return;
    card.style.cursor = 'pointer';
    card.style.transition = 'all 0.15s';
    card.addEventListener('mouseenter', function(){ card.style.transform='translateY(-3px)'; card.style.boxShadow='0 6px 20px rgba(194,24,91,0.18)'; card.style.borderLeft='4px solid var(--pink)'; });
    card.addEventListener('mouseleave', function(){ card.style.transform=''; card.style.boxShadow=''; card.style.borderLeft=''; });
    card.addEventListener('click', function() {
      switchTab(c.tab);
      if (c.filterFn) c.filterFn();
    });
  });
}

// ============================================
// TAB
// ============================================
function switchTab(tab) {
  document.querySelectorAll('.tab-content').forEach(function(c){c.classList.remove('active');});
  document.querySelectorAll('.sidebar-item').forEach(function(i){i.classList.remove('active');});
  document.getElementById('tab-'+tab).classList.add('active');
  var _sbTab = (tab==='reregister' || tab==='placement') ? 'register' : tab;   // 3 tab pendaftaran = 1 sidebar
  var _sbEl = document.querySelector('[data-tab="'+_sbTab+'"]'); if (_sbEl) _sbEl.classList.add('active');
  pasangBarInbox(tab);
  if (tab==='checklist') loadChecklist();
  if (tab==='kelasbaru') KelasBaru.muat('kbBox',{badgeId:'badgeKelasBaru'});
  if (tab==='penempatan') loadRR().then(function(){ showRRTab('tinggal'); });
  if (tab==='register')   loadPendaftaran();
  if (tab==='reregister') { tampilkanPaneDU(); loadRR().then(function(){ initDU(); }); }
  if (tab==='kelengkapan') loadKelengkapan();
  if (tab==='placement')  loadPlacement();
  if (tab==='semester-baru') loadSemesterBaru();
  if (tab==='identitas-pdf') loadIdentitasPdf();
  if (tab==='kelas')      loadKelas();
  if (tab==='murid')      loadMurid();
  if (tab==='approval-status') loadApprovalStatus();
  if (tab==='guru')       loadGuruAdmin();
  if (tab==='kaldik')     loadKaldik();
  if (tab==='pengaturan-wa') loadWaGroupLink();
  if (tab==='notulen-todo') loadNotulenTodo();
  if (tab==='ortu-log') loadOrtuLog();
}

// ============================================
// INBOX PENDAFTARAN: 3 tab dalam 1 sidebar
// ============================================
function pasangBarInbox(tab) {
  var bar = document.getElementById('inboxBar');
  if (!bar) return;
  if (['register','reregister','placement'].indexOf(tab) < 0) { bar.style.display = 'none'; return; }
  var pane = document.getElementById('tab-'+tab);
  if (pane && bar.parentNode !== pane) pane.insertBefore(bar, pane.firstChild);
  bar.style.display = 'flex';
  bar.querySelectorAll('button[data-in]').forEach(function(b){ b.classList.toggle('active', b.getAttribute('data-in') === tab); });
}
function updateBadgeInbox() {
  var n = 0;
  ['badgeSemBaru','badgePlacement'].forEach(function(id){ var e=document.getElementById(id); if (e && e.style.display!=='none') n += parseInt(e.textContent,10)||0; });
  var b = document.getElementById('badgeInbox');
  if (b) { b.textContent = n; b.style.display = n ? '' : 'none'; }
}
setInterval(updateBadgeInbox, 2000);

// ============================================
// CHECKLIST SEMESTER BARU
// ============================================
async function setCl(key, val) {
  var r = await db.from('system_settings').upsert({ key: key, value: String(!!val), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (r.error) { alert('Gagal menyimpan: ' + r.error.message); return false; }
  return true;
}
async function toggleClManual(key, el) {
  if (!(await setCl(key, el.checked))) el.checked = !el.checked; else loadChecklist();
}
async function toggleClKenaikan(el) {
  if (!(await setCl('kenaikan_dibuka', el.checked))) el.checked = !el.checked; else loadChecklist();
}
async function toggleClGuruDU(el) {
  var r = await db.from('daftar_ulang_pengaturan').update({ guru_boleh: el.checked, updated_at: new Date().toISOString() }).eq('id', 1);
  if (r.error) { alert('Gagal menyimpan: ' + r.error.message); el.checked = !el.checked; } else loadChecklist();
}
async function mulaiSemesterBaru() {
  try {
    // data segar dari database (bukan dari tampilan)
    var kq = db.from('kelas').select('id,kode_kelas').eq('menunggu_semester', true);
    if (typeof activeProgramId !== 'undefined' && activeProgramId) kq = kq.eq('program_id', activeProgramId);
    var kr = await kq; if (kr.error) throw new Error(kr.error.message);
    var baruK = kr.data || [];
    if (!baruK.length) { alert('Tidak ada kelas semester baru yang menunggu.'); return; }
    var pg2 = (await db.from('daftar_ulang_pengaturan').select('*').eq('id', 1).maybeSingle()).data || {};
    var peringatan = [];
    // murid aktif yang masih di kelas lama
    var sAll = [];
    for (var from = 0; ; from += 1000) {
      var sr = await db.from('siswa').select('id,enrollment(is_active,kelas:kelas_id(program_id,menunggu_semester))').eq('status', true).order('id').range(from, from + 999);
      if (sr.error || !sr.data) break;
      sAll = sAll.concat(sr.data);
      if (sr.data.length < 1000) break;
    }
    var belum = 0;
    sAll.forEach(function(x){
      var ae = (x.enrollment||[]).find(function(e){ return e.is_active && e.kelas && (!activeProgramId || e.kelas.program_id === activeProgramId); });
      if (ae && !ae.kelas.menunggu_semester) belum++;
    });
    if (belum) peringatan.push('• '+belum+' murid aktif masih di kelas lama (belum diarahkan ke kelas baru)');
    if (pg2.tahun) {
      var tg = await db.from('tagihan').select('id', { count: 'exact', head: true }).eq('jenis','daftar_ulang').eq('tahun', pg2.tahun).eq('semester', pg2.semester).eq('status','belum').gt('total', 0);
      if (tg.count) peringatan.push('• '+tg.count+' tagihan pendaftaran ulang belum dikonfirmasi Bendahara');
    }
    var pesan = 'MULAI SEMESTER BARU\n\n'+baruK.length+' kelas akan diaktifkan:\n'+baruK.map(function(k){ return k.kode_kelas; }).join(', ')
      + (peringatan.length ? '\n\n⚠️ PERHATIAN:\n'+peringatan.join('\n') : '\n\nTidak ada peringatan.')
      + '\n\nSetelah ini kelas keluar dari Pendaftaran Ulang. Lanjutkan?';
    if (!confirm(pesan)) return;
    var ketik = prompt('Ketik  MULAI  (huruf besar) untuk memastikan:');
    if (ketik !== 'MULAI') { alert('Dibatalkan. Tidak ada yang diubah.'); return; }
    var up = await db.from('kelas').update({ is_active: true, menunggu_semester: false }).in('id', baruK.map(function(k){ return k.id; })).select('id');
    if (up.error) throw new Error(up.error.message);
    // tutup akses guru untuk pendaftaran ulang & pengaturan kenaikan
    var catatan = [];
    var c1 = await db.from('daftar_ulang_pengaturan').update({ guru_boleh: false, updated_at: new Date().toISOString() }).eq('id', 1);
    if (c1.error) catatan.push('Akses guru Pendaftaran Ulang belum tertutup: '+c1.error.message);
    var c2 = await db.from('system_settings').upsert({ key: 'kenaikan_dibuka', value: 'false', updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (c2.error) catatan.push('Menu Pengaturan Kenaikan belum tertutup: '+c2.error.message);
    alert('✅ Semester baru dimulai. '+(up.data||[]).length+' kelas diaktifkan.' + (catatan.length ? '\n\n⚠️ '+catatan.join('\n') : '\n\nAkses guru untuk Pendaftaran Ulang dan Pengaturan Kenaikan sudah ditutup.'));
    loadChecklist();
    if (typeof loadStats === 'function') loadStats();
  } catch (e) { alert('Gagal memulai semester baru: '+e.message); }
}
async function loadChecklist() {
  var box = document.getElementById('checklistBox');
  if (!box) return;
  box.innerHTML = '<div style="padding:30px;text-align:center;color:#6b7280">⏳ Memeriksa...</div>';
  try {
    var set = {};
    ((await db.from('system_settings').select('key,value')).data || []).forEach(function(x){ set[x.key] = x.value; });
    var pg = (await db.from('daftar_ulang_pengaturan').select('*').eq('id', 1).maybeSingle()).data || {};
    var per = pg.tahun ? ('Sem ' + pg.semester + ' ' + pg.tahun) : 'belum diatur';
    var kelasQ = db.from('kelas').select('id,jilid,nama_level,is_active,menunggu_semester');
    if (activeProgramId) kelasQ = kelasQ.eq('program_id', activeProgramId);
    var kelas = (await kelasQ).data || [];
    var baru = kelas.filter(function(k){ return k.menunggu_semester; });
    var aktifKelas = kelas.filter(function(k){ return k.is_active && !k.menunggu_semester; });
    // biaya daftar ulang: berdasarkan jilid KELAS SEMESTER BARU
    var jilidDipakai = {};
    baru.forEach(function(k){ jilidDipakai[(k.jilid === null || k.jilid === undefined) ? 'L'+(k.nama_level||'') : 'J'+k.jilid] = true; });
    var bj = (await db.from('pengaturan_biaya_daftar_ulang').select('*')).data || [];
    var btk = ((await db.from('pengaturan_biaya_daftar_ulang_tk').select('*').limit(1)).data || [])[0];
    var tot = function(d){ return d ? Number(d.biaya_daftar_ulang||0)+Number(d.iuran_bulanan||0)+Number(d.kas||0)+Number(d.biaya_buku||0) : 0; };
    var kurang = [];
    Object.keys(jilidDipakai).forEach(function(key){
      if (key.charAt(0) !== 'J') return;
      var j = parseInt(key.slice(1), 10);
      var d = j === 0 ? btk : bj.find(function(x){ return x.jilid === j; });
      if (!tot(d)) kurang.push(j === 0 ? 'TK' : 'Jilid ' + j);
    });
    // murid aktif: sudah di kelas baru (diarahkan) vs masih di kelas lama (belum diarahkan)
    var sAll = [];
    for (var from = 0; ; from += 1000) {
      var sr = await db.from('siswa').select('id,periode_daftar_tahun,periode_daftar_semester,enrollment(is_active,kelas:kelas_id(program_id,menunggu_semester,periode_mulai_tahun,periode_mulai_semester))').eq('status', true).order('id').range(from, from + 999);
      if (sr.error || !sr.data) break;
      sAll = sAll.concat(sr.data);
      if (sr.data.length < 1000) break;
    }
    var muridIds = [], belumDiarahkan = 0;
    sAll.forEach(function(s){
      var ae = (s.enrollment||[]).find(function(e){ return e.is_active && e.kelas && (!activeProgramId || e.kelas.program_id === activeProgramId); });
      if (!ae) return;
      if (ae.kelas.menunggu_semester) { if (!badgeNew(s, ae.kelas)) muridIds.push(s.id); } else belumDiarahkan++;   // murid baru tidak ikut daftar ulang
    });
    var duBiaya = 0, tagLapor = 0, tagLunas = 0, tagTot = 0;
    if (pg.tahun) {
      for (var i = 0; i < muridIds.length; i += 100) {
        var du = await db.from('daftar_ulang').select('siswa_id,biaya').eq('tahun', pg.tahun).eq('semester', pg.semester).eq('biaya', true).in('siswa_id', muridIds.slice(i, i + 100));
        duBiaya += (du.data || []).length;
        var tg = await db.from('tagihan').select('siswa_id,status').eq('jenis','daftar_ulang').eq('tahun', pg.tahun).eq('semester', pg.semester).in('siswa_id', muridIds.slice(i, i + 100));
        (tg.data || []).forEach(function(t){ tagTot++; if (t.status === 'lunas') tagLunas++; });
      }
      tagLapor = Math.max(duBiaya - tagLunas, 0);
    }
    var n = muridIds.length;

    function row(no, ok, judul, ket, aksi) {
      var ic = ok === true ? '✅' : ok === false ? '⏳' : '🔘';
      var bg = ok === true ? '#f0fdf4' : '#fff';
      return '<div style="display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border:1px solid #e5e7eb;border-radius:10px;background:'+bg+';margin-bottom:8px">'
        + '<div style="font-size:20px;line-height:1.2">'+ic+'</div>'
        + '<div style="flex:1"><div style="font-weight:700">'+no+'. '+judul+'</div><div style="font-size:13px;color:#6b7280;margin-top:2px">'+ket+'</div></div>'
        + '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">'+(aksi||'')+'</div></div>';
    }
    function manual(key, label) {
      return '<label style="font-size:13px;display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" '+(set[key]==='true'?'checked ':'')+'onchange="toggleClManual(\''+key+'\',this)"> '+label+'</label>';
    }
    function go(tab, label) { return '<button class="btn btn-secondary btn-sm" onclick="switchTab(\''+tab+'\')">'+label+'</button>'; }
    function sec(t) { return '<div style="font-weight:800;margin:18px 0 8px;color:var(--pink-dark,#880E4F)">'+t+'</div>'; }
    var mk = function(k){ return 'cl_'+(pg.tahun||0)+'_'+(pg.semester||0)+'_'+k; };

    var h2 = '';
    h2 += '<div style="padding:12px 16px;background:#fdf2f8;border-radius:10px;font-size:14px">Semester baru yang sedang disiapkan: <b>'+per+'</b> · '+baru.length+' kelas baru · '+n+' murid lama di kelas baru · '+belumDiarahkan+' murid aktif belum diarahkan</div>';
    h2 += sec('A. PERSIAPAN');
    h2 += row(1, set[mk('raport')]==='true', 'Raport, penilaian (termasuk keputusan 升/留), dan gaji semester ini selesai', 'Tandai manual setelah semuanya beres. Penempatan kelas baru mengikuti keputusan di raport.', manual(mk('raport'), 'Sudah selesai'));
    h2 += row(2, baru.length > 0, 'Kelas semester baru sudah dibuat admin', baru.length ? baru.length+' kelas semester baru sudah terdaftar.' : 'Belum ada. Buat lewat Data Kelas → Tambah Kelas (status Semester Baru).', go('kelas','Buka Data Kelas'));
    h2 += sec('B. PENEMPATAN KELAS (selesai dulu, sebelum pendaftaran ulang)');
    h2 += row(3, set['kenaikan_dibuka']==='true', 'Menu PENGATURAN KENAIKAN dibuka untuk guru', 'Guru memindahkan murid naik (升班) dan tinggal (留班) ke kelas semester baru. Nonaktifkan dulu murid yang tidak lanjut.', '<label style="font-size:13px;display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" '+(set['kenaikan_dibuka']==='true'?'checked ':'')+'onchange="toggleClKenaikan(this)"> Buka untuk guru</label>');
    h2 += row(4, belumDiarahkan === 0 && n > 0, 'Semua murid aktif sudah diarahkan ke kelas baru', belumDiarahkan ? '<b>'+belumDiarahkan+' murid aktif</b> masih di kelas lama. Arahkan, atau nonaktifkan kalau tidak lanjut.' : (n ? 'Semua murid aktif sudah berada di kelas semester baru.' : 'Belum ada murid di kelas baru.'), go('penempatan','Buka Penempatan Kelas'));
    h2 += row(5, set['kenaikan_dibuka']!=='true' && belumDiarahkan === 0 && n > 0, 'Menu PENGATURAN KENAIKAN ditutup lagi', set['kenaikan_dibuka']==='true' ? 'Masih terbuka. Tutup setelah semua murid diarahkan.' : 'Sudah ditutup.', '');
    h2 += sec('C. PENDAFTARAN ULANG (pembayaran, buku, raport)');
    h2 += row(6, kurang.length === 0 && Object.keys(jilidDipakai).length > 0, 'Biaya daftar ulang sudah diatur Bendahara', kurang.length ? 'Belum diatur / Rp 0 untuk: <b>'+kurang.join(', ')+'</b>. Minta Bendahara mengisinya di Setting Biaya.' : 'Semua jilid kelas baru sudah punya biaya.', '');
    h2 += row(7, !!pg.tahun, 'Periode pendaftaran ulang sudah diatur', 'Sekarang: <b>'+per+'</b>. Pastikan ini semester BARU yang akan dimulai.', go('reregister','Buka Pendaftaran Ulang'));
    h2 += row(8, pg.guru_boleh === true, 'Akses guru untuk Pendaftaran Ulang dibuka', 'Guru kelas baru mencentang Biaya / Buku / Raport untuk murid kelasnya. Sebaiknya dibuka setelah langkah 4 selesai.', '<label style="font-size:13px;display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" '+(pg.guru_boleh?'checked ':'')+'onchange="toggleClGuruDU(this)"> Buka untuk guru</label>');
    h2 += row(9, n > 0 && duBiaya >= n, 'Biaya dicentang guru untuk semua murid', duBiaya+' dari '+n+' murid lama sudah dicentang Biaya (murid baru otomatis lunas saat daftar).', go('reregister','Pantau'));
    h2 += row(10, tagTot > 0 && tagLunas >= duBiaya && duBiaya > 0, 'Bendahara sudah mengonfirmasi uang per kelas', tagLunas+' murid sudah dikonfirmasi · <b>'+tagLapor+'</b> murid menunggu konfirmasi Bendahara.', '');
    h2 += sec('D. PENUTUPAN');
    h2 += row(11, set[mk('tutup')]==='true', 'Kelas lama yang tidak dipakai sudah dinonaktifkan/diarsipkan', 'Tandai manual setelah semester baru berjalan.', manual(mk('tutup'), 'Sudah beres'));
    h2 += sec('E. MULAI SEMESTER BARU');
    h2 += '<div style="background:#fff;border:2px solid #fca5a5;border-radius:12px;padding:16px 18px;margin-top:6px">'
      + '<div style="font-weight:800;font-size:15px;margin-bottom:4px">🚀 Mulai Semester Baru</div>'
      + '<div style="font-size:13px;color:#4b5563;margin-bottom:12px">Mengaktifkan <b>semua kelas semester baru</b> sekaligus ('+baru.length+' kelas). Kelas langsung tampil di dashboard guru, absensi, dan iuran berjalan. Kelas itu <b>keluar</b> dari Pendaftaran Ulang, jadi lakukan ini setelah daftar ulang dan konfirmasi Bendahara selesai. Akses guru untuk Pendaftaran Ulang dan menu Pengaturan Kenaikan ikut ditutup otomatis.</div>'
      + '<button class="btn btn-primary"'+(baru.length ? '' : ' disabled style="opacity:.5"')+' onclick="mulaiSemesterBaru()">🚀 Mulai Semester Baru</button></div>';
    box.innerHTML = h2;
  } catch (e) { console.error('loadChecklist:', e); box.innerHTML = '<div style="padding:24px;color:#dc2626">Error: ' + e.message + '</div>'; }
}

// ============================================
// STATS
// ============================================
async function getPlacementWaitingIds() {
  try {
    var r = await db.from('placement').select('siswa_id').eq('status','menunggu');
    return (r.data||[]).map(function(x){return x.siswa_id;});
  } catch(e) { return []; }
}

async function loadStats() {
  try {
    var plIds = await getPlacementWaitingIds();
    var notPl = function(q){ return plIds.length ? q.not('id','in','('+plIds.join(',')+')') : q; };
    var qPending = db.from('pendaftaran').select('*',{count:'exact',head:true}).eq('status','pending').or('semester_baru.is.null,semester_baru.eq.false');
    var qKelas = db.from('kelas').select('*',{count:'exact',head:true}).eq('is_active',true);
    if (activeProgramId) { qPending = qPending.eq('program_id', activeProgramId); qKelas = qKelas.eq('program_id', activeProgramId); }

    var cAktif, cBerhenti;
    if (activeProgramId) {
      // per MURID: aktif = status aktif + punya kelas aktif di program ini;
      // berhenti = murid nonaktif yang pernah di program ini (sama dengan tab Data Murid)
      var sAll = [];
      for (var from=0; ; from+=1000) {
        var sr = await db.from('siswa').select('id,status,enrollment(is_active,kelas:kelas_id(program_id))').order('id').range(from, from+999);
        if (sr.error) throw new Error(sr.error.message);
        sAll = sAll.concat(sr.data||[]);
        if (!sr.data || sr.data.length < 1000) break;
      }
      var progId = activeProgramId;
      cAktif = sAll.filter(function(s){ return s.status && (s.enrollment||[]).some(function(e){ return e.is_active && e.kelas && e.kelas.program_id===progId; }); }).length;
      cBerhenti = sAll.filter(function(s){ return !s.status && (s.enrollment||[]).some(function(e){ return e.kelas && e.kelas.program_id===progId; }); }).length;
    }

    var r = await Promise.all([
      activeProgramId ? Promise.resolve({count: cAktif}) : notPl(db.from('siswa').select('*',{count:'exact',head:true}).eq('status',true)),
      activeProgramId ? Promise.resolve({count: cBerhenti}) : notPl(db.from('siswa').select('*',{count:'exact',head:true}).eq('status',false)),
      qPending,
      qKelas
    ]);
    document.getElementById('statAktif').textContent    = r[0].count !== null ? r[0].count : 0;
    document.getElementById('statBerhenti').textContent = r[1].count !== null ? r[1].count : 0;
    document.getElementById('statPending').textContent  = r[2].count !== null ? r[2].count : 0;
    document.getElementById('statKelas').textContent    = r[3].count !== null ? r[3].count : 0;
  } catch(e) { console.error('loadStats:',e); }
}

// ============================================
// KELAS HARI INI + KELAS BERLANGSUNG SEKARANG
// (khusus program Mandarin — program lain nggak
// pakai jadwal jam yang presisi buat fitur ini)
// ============================================
function renderKelasCard(k, st, cnt) {
  var border=st==='ongoing'?'var(--gold)':st==='selesai'?'#E5E7EB':'var(--border)';
  var bg=st==='ongoing'?'var(--gold-light)':st==='selesai'?'#FAFAFA':'var(--white)';
  var op=st==='selesai'?'0.65':'1';
  var jamLbl=k.sesi==='sore'?'16:00–17:45':'18:00–19:45';
  var kodeG=k.guru?k.guru.kode_guru:'?';
  var namaG=k.guru?k.guru.nama_lengkap:'—';
  var badge=st==='ongoing'?'<span style="background:var(--pink);color:white;padding:3px 10px;border-radius:20px;font-size:10px;font-weight:700">🔴 Berlangsung</span>':st==='upcoming'&&k.sesi==='sore'?'<span class="badge badge-yellow" style="font-size:10px">🕓 Nanti Sore</span>':st==='upcoming'&&k.sesi==='malam'?'<span class="badge badge-blue" style="font-size:10px">🌙 Nanti Malam</span>':'<span class="badge badge-gray" style="font-size:10px">✓ Selesai</span>';
  var sesiB=k.sesi==='sore'?'<span class="badge badge-yellow" style="font-size:10px">Sore</span>':'<span class="badge badge-blue" style="font-size:10px">Malam</span>';
  return '<div style="border:1.5px solid '+border+';border-radius:12px;padding:16px;background:'+bg+';opacity:'+op+';cursor:pointer;transition:all 0.2s" '
    +'onclick="viewKelasStudents(\''+k.id+'\',\''+k.kode_kelas+'\')" '
    +'onmouseover="this.style.transform=\'translateY(-2px)\';this.style.boxShadow=\'0 6px 20px rgba(194,24,91,0.15)\'" '
    +'onmouseout="this.style.transform=\'\';this.style.boxShadow=\'\'">'
    +'<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">'
    +'<div style="font-family:monospace;font-size:16px;font-weight:700;color:var(--pink)">'+k.kode_kelas+'</div>'+badge+'</div>'
    +'<div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">'
    +'<div style="width:28px;height:28px;border-radius:50%;background:var(--pink-light);color:var(--pink);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700">'+kodeG+'</div>'
    +'<div><div style="font-size:12px;font-weight:600;color:var(--text)">'+namaG+'</div>'
    +'<div style="font-size:11px;color:var(--text-2)">'+kelasLevelLabel(k)+'</div></div></div>'
    +'<div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border);padding-top:10px">'
    +'<div>'+sesiB+'<span style="margin-left:6px;font-size:12px;color:var(--text-2)">⏰ '+jamLbl+'</span></div>'
    +'<div><span style="font-size:18px;font-weight:700;color:var(--text)">'+cnt+'</span><span style="font-size:11px;color:var(--text-2)"> murid aktif</span></div>'
    +'</div>'
    +'<div style="text-align:center;margin-top:8px;font-size:11px;color:var(--text-2)">👥 Klik untuk lihat murid</div>'
    +'</div>';
}

async function loadKelasHariIni() {
  try {
    var wrapOngoing = document.getElementById('wrapKelasOngoing');
    var wrapHariIni = document.getElementById('wrapKelasHariIni');
    if (!isMandarinActive()) {
      if (wrapOngoing) wrapOngoing.style.display = 'none';
      if (wrapHariIni) wrapHariIni.style.display = 'none';
      return;
    }
    if (wrapOngoing) wrapOngoing.style.display = '';
    if (wrapHariIni) wrapHariIni.style.display = '';

    var now  = new Date();
    var hari = now.getDay();
    var jam  = now.getHours()*60+now.getMinutes();
    var namaHari = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
    var hariLabelEl = document.getElementById('hariIniLabel');
    if (hariLabelEl) hariLabelEl.textContent = namaHari[hari]+', '+now.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});

    var clockEl = document.getElementById('ongoingClock');
    if (clockEl) clockEl.textContent = 'Update terakhir: '+now.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});

    var hb = null;
    if (hari===1||hari===3||hari===5) hb='135';
    else if (hari===2||hari===4||hari===6) hb='246';

    var el = document.getElementById('kelasHariIni');
    var elOngoing = document.getElementById('kelasOngoing');

    if (!hb) {
      if (el) el.innerHTML='<div style="text-align:center;padding:32px;color:var(--text-2)"><div style="font-size:32px">🌙</div><div style="font-weight:600;margin-top:8px">Tidak ada kelas hari Minggu</div></div>';
      if (elOngoing) elOngoing.innerHTML='<div style="text-align:center;padding:24px;color:var(--text-2);width:100%">Tidak ada kelas berlangsung</div>';
      return;
    }

    var kelas = (await db.from('kelas')
      .select('*, guru:guru_id(nama_lengkap,kode_guru), enrollment(id,is_active,siswa:siswa_id(status))')
      .eq('hari_belajar',hb).eq('is_active',true).eq('program_id', activeProgramId).order('sesi')).data || [];

    if (!kelas.length) {
      if (el) el.innerHTML='<div style="text-align:center;padding:32px;color:var(--text-2)">Tidak ada kelas terjadwal hari ini</div>';
      if (elOngoing) elOngoing.innerHTML='<div style="text-align:center;padding:24px;color:var(--text-2);width:100%">Tidak ada kelas berlangsung</div>';
      return;
    }

    function getSt(sesi) {
      if (sesi==='sore')  return (jam>=960&&jam<=1065)?'ongoing':jam<960?'upcoming':'selesai';
      if (sesi==='malam') return (jam>=1080&&jam<=1185)?'ongoing':jam<1080?'upcoming':'selesai';
      return 'upcoming';
    }

    var htmlAll = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px">';
    var htmlOngoing = '';
    var ongoingCount = 0;
    for (var i=0; i<kelas.length; i++) {
      var k=kelas[i];
      var cnt=0; if(k.enrollment){for(var j=0;j<k.enrollment.length;j++){if(k.enrollment[j].is_active&&k.enrollment[j].siswa&&k.enrollment[j].siswa.status)cnt++;}}
      var st=getSt(k.sesi);
      var cardHtml = renderKelasCard(k, st, cnt);
      htmlAll += cardHtml;
      if (st==='ongoing') {
        htmlOngoing += '<div style="min-width:240px;flex:0 0 auto">'+cardHtml+'</div>';
        ongoingCount++;
      }
    }
    htmlAll += '</div>';
    if (el) el.innerHTML = htmlAll;
    if (elOngoing) {
      elOngoing.innerHTML = ongoingCount>0 ? htmlOngoing
        : '<div style="text-align:center;padding:24px;color:var(--text-2);width:100%"><div style="font-size:28px">😴</div>Tidak ada kelas yang sedang berlangsung saat ini</div>';
    }
  } catch(e) { console.error('loadKelasHariIni:',e); }
}

// Auto-refresh kelas berlangsung tiap 1 menit
setInterval(function(){
  if (document.getElementById('tab-dashboard') && document.getElementById('tab-dashboard').classList.contains('active')) {
    loadKelasHariIni();
  }
}, 60000);

// ============================================
// VIEW STUDENTS PER KELAS (dashboard + data kelas)
// ============================================
async function viewKelasStudents(kelasId, kelasKode) {
  currentKelasDetailId = kelasId;
  document.getElementById('kelasDetailTitle').textContent = '👥 Murid Kelas '+kelasKode;
  document.getElementById('kelasDetailContent').innerHTML = '<div style="text-align:center;padding:20px">⏳ Memuat...</div>';
  document.getElementById('modalKelasDetail').classList.remove('hidden');
  try {
    // Ambil semua enrollment (aktif + nonaktif)
    var res = await db.from('enrollment')
      .select('*, siswa:siswa_id(nomor_induk,nama_lengkap,nama_mandarin,telepon,status)')
      .eq('kelas_id', kelasId);
    var all = res.data || [];

    // 'is_active' itu status KEANGGOTAAN di kelas, beda sama 'siswa.status' (status aktif
    // murid itu sendiri). Admin approve "Nonaktifkan" murid cuma update siswa.status —
    // enrollment-nya TIDAK ikut diubah. Jadi harus dicek keduanya, bukan cuma is_active,
    // supaya murid yang udah disetujui nonaktif tidak nyasar kehitung/kelihatan "Aktif".
    var aktif    = all.filter(function(e){ return e.is_active && e.siswa && e.siswa.status !== false; });
    var nonaktifDisetujui = all.filter(function(e){ return e.is_active && e.siswa && e.siswa.status === false; });
    var riwayat  = all.filter(function(e){ return !e.is_active && !e.has_determination; });
    var totalNonaktif = nonaktifDisetujui.length + riwayat.length;

    var html = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">'
      +'<div style="font-size:13px;color:var(--text-2)"><strong>'+(aktif.length + totalNonaktif)+'</strong> murid terdaftar'
      +(totalNonaktif ? ' <span style="color:#9ca3af;font-size:11px">('+aktif.length+' aktif, '+totalNonaktif+' nonaktif/riwayat)</span>' : '')
      +'</div>'
      +'<button class="btn btn-primary btn-sm" onclick="closeModal(\'modalKelasDetail\');openModalDaftarAdmin(\''+kelasId+'\')">➕ Tambah Siswa</button>'
      +'</div>';

    if (!aktif.length && !totalNonaktif) {
      html += '<div style="text-align:center;padding:30px;color:var(--text-2)">Belum ada murid di kelas ini</div>';
    } else {
      html += '<table class="table"><thead><tr><th>No. Induk</th><th>Nama Indonesia</th><th>Nama Mandarin</th><th>HP</th><th>Status</th></tr></thead><tbody>';

      // Murid aktif
      aktif.forEach(function(e) {
        var s = e.siswa; if (!s) return;
        html += '<tr>'
          +'<td style="font-family:monospace">'+(s.nomor_induk||'—')+'</td>'
          +'<td><strong>'+s.nama_lengkap+'</strong></td>'
          +'<td style="color:#6b7280">'+(s.nama_mandarin||'—')+'</td>'
          +'<td>'+(s.telepon||'—')+'</td>'
          +'<td><span class="badge badge-green">Aktif</span></td>'
          +'</tr>';
      });

      // Murid yang sudah disetujui Nonaktif tapi enrollment-nya masih menempel di kelas ini
      nonaktifDisetujui.forEach(function(e) {
        var s = e.siswa; if (!s) return;
        html += '<tr style="opacity:0.5;background:#f9fafb">'
          +'<td style="font-family:monospace;color:#9ca3af">'+(s.nomor_induk||'—')+'</td>'
          +'<td style="color:#9ca3af">'+s.nama_lengkap+'</td>'
          +'<td style="color:#9ca3af">'+(s.nama_mandarin||'—')+'</td>'
          +'<td style="color:#9ca3af">'+(s.telepon||'—')+'</td>'
          +'<td><span class="badge badge-red">Nonaktif</span></td>'
          +'</tr>';
      });

      // Riwayat (pindah tanpa penentuan)
      riwayat.forEach(function(e) {
        var s = e.siswa; if (!s) return;
        var label = s.status
          ? '<span style="font-size:11px;background:#e0e7ff;color:#3730a3;padding:2px 8px;border-radius:10px">↗ Pindah Kelas</span>'
          : '<span class="badge badge-red">Nonaktif</span>';
        html += '<tr style="opacity:0.5;background:#f9fafb">'
          +'<td style="font-family:monospace;color:#9ca3af">'+(s.nomor_induk||'—')+'</td>'
          +'<td style="color:#9ca3af">'+s.nama_lengkap+'</td>'
          +'<td style="color:#9ca3af">'+(s.nama_mandarin||'—')+'</td>'
          +'<td style="color:#9ca3af">'+(s.telepon||'—')+'</td>'
          +'<td>'+label+'</td>'
          +'</tr>';
      });

      html += '</tbody></table>';
    }
    document.getElementById('kelasDetailContent').innerHTML = html;
  } catch(e) {
    document.getElementById('kelasDetailContent').innerHTML = '<div style="color:var(--pink)">Error: '+e.message+'</div>';
  }
}

// ============================================
// PENDAFTARAN
// ============================================
// ============================================
// PENDAFTARAN SEMESTER BARU (gabungan Pendaftaran + Semester Baru)
// ============================================
var daftarGroups = [];
var daftarRowsById = {};

function toggleBayarHTML(on, disabled, id) {
  var tip = disabled ? 'Sudah resmi terdata' : (on ? 'Pembayaran disetujui' : 'Belum disetujui');
  return '<label title="'+tip+'" style="position:relative;display:inline-block;width:44px;height:24px;'+(disabled?'cursor:not-allowed;opacity:.7':'cursor:pointer')+'">'
    +'<input type="checkbox" '+(on?'checked ':'')+(disabled?'disabled ':'')+'onchange="toggleBayarDaftar(\''+id+'\', this)" style="opacity:0;width:0;height:0">'
    +'<span style="position:absolute;inset:0;border-radius:24px;background:'+(on?'#16a34a':'#cbd5e1')+';transition:.2s"></span>'
    +'<span style="position:absolute;top:3px;left:'+(on?'23px':'3px')+';width:18px;height:18px;border-radius:50%;background:#fff;transition:.2s"></span></label>'
    +'<div style="font-size:10px;margin-top:2px;color:'+(on?'#16a34a':'#9ca3af')+'">'+(disabled?'Terdata':(on?'Setuju':'Belum'))+'</div>';
}

async function loadPendaftaran() {
  try {
    try { await db.rpc('aktifkan_kelas_terjadwal'); } catch(e) {}
    var filter = document.getElementById('filterStatusDaftar').value;
    var q = db.from('pendaftaran').select('*, kelas:kelas_dipilih(id,kode_kelas,jilid,nama_level,hari_belajar,sesi,is_active,menunggu_semester,periode_mulai_tahun,periode_mulai_semester)').order('created_at',{ascending:true}).limit(1000);
    if (activeProgramId) q = q.eq('program_id', activeProgramId);
    if (filter) q = q.eq('status', filter); else q = q.neq('status','rejected');
    var res = await q;
    if (res.error) { document.getElementById('tablePendaftaran').innerHTML = '<tr><td colspan="5" style="color:#dc2626;padding:20px">Error: '+res.error.message+'<br>(Sudah menjalankan fitur_semester_baru.sql dan fitur_pendaftaran_gabung.sql?)</td></tr>'; return; }
    var data = res.data || [];
    var showM = isMandarinActive();
    var thM = document.getElementById('thNamaMandarinDaftar');
    if (thM) thM.style.display = showM ? '' : 'none';
    var tbody = document.getElementById('tablePendaftaran');
    var cols = showM ? 5 : 4;
    if (!data.length) { tbody.innerHTML = '<tr><td colspan="'+cols+'" style="text-align:center;padding:40px;color:#6b7280">Tidak ada data pendaftaran</td></tr>'; daftarGroups = []; return; }

    daftarRowsById = {};
    var kunciGanda = {};
    data.forEach(function(d){ var k=(d.nama_lengkap||'').trim().toLowerCase()+'|'+String(d.telepon_ortu||'').replace(/[^0-9]/g,''); d._kg=k; kunciGanda[k]=(kunciGanda[k]||0)+1; });
    var map = {};
    data.forEach(function(d) {
      daftarRowsById[d.id] = d;
      var key = d.kelas ? d.kelas.id : 'PLACEMENT';
      (map[key] = map[key] || { key:key, kelas:d.kelas || null, rows:[] }).rows.push(d);
    });
    daftarGroups = Object.keys(map).map(function(k){ return map[k]; });
    var urut = function(g){ return g.kelas ? ((g.kelas.hari_belajar||'')+'|'+(g.kelas.sesi||'')+'|'+g.kelas.kode_kelas) : '~~PLACEMENT'; };
    daftarGroups.sort(function(a,b){ var x=urut(a), y=urut(b); return x<y?-1:x>y?1:0; });

    var siapTotal = 0;
    var html = '';
    daftarGroups.forEach(function(g) {
      var k = g.kelas;
      var pendingRows = g.rows.filter(function(r){ return r.status==='pending'; });
      var semBaru = pendingRows.some(function(r){ return r.semester_baru; });
      var siap = k && k.is_active && !k.menunggu_semester;
      var okRows = pendingRows.filter(function(r){ return r.semester_baru && r.pembayaran_ok; });
      var belumOk = pendingRows.filter(function(r){ return r.semester_baru && !r.pembayaran_ok; }).length;
      var judul, badge = '', tombol = '';
      if (!k) {
        judul = '<strong>🧭 PLACEMENT</strong> <span style="color:#6b7280;font-size:12px">— menunggu diarahkan ke kelas</span>';
      } else {
        var lvl = (typeof kelasLevelLabel==='function') ? kelasLevelLabel(k) : '';
        judul = '<strong style="font-family:monospace;font-size:14px">'+k.kode_kelas+'</strong>'+(lvl?' <span style="color:#6b7280">— '+lvl+'</span>':'')
          +'<span style="color:#6b7280;font-size:12px"> · '+(k.hari_belajar||'')+' '+(k.sesi||'')+(k.menunggu_semester||semBaru?' · Mulai '+k.periode_mulai_tahun+' Sem '+k.periode_mulai_semester:'')+'</span>';
        if (semBaru) {
          badge = siap ? '<span class="badge badge-green">✅ Kelas sudah aktif</span>' : '<span class="badge badge-yellow">🕒 Menunggu semester dimulai</span>';
          if (siap && okRows.length) { siapTotal += okRows.length; tombol = '<button class="btn btn-success btn-sm" onclick="masukkanGrupDaftar(\''+k.id+'\')">▶ Masukkan '+okRows.length+' murid</button>'; }
          else if (!siap) tombol = '<button class="btn btn-secondary btn-sm" disabled title="Aktif otomatis saat semester dimulai">Belum bisa dimasukkan</button>';
          if (siap && belumOk) badge += ' <span style="font-size:11px;color:#b45309">'+belumOk+' belum disetujui, tidak ikut dimasukkan</span>';
        } else { badge = '<span class="badge badge-green">Kelas aktif</span>'; }
      }
      html += '<tr style="background:#fdf2f8"><td colspan="'+cols+'" style="padding:10px 14px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div>'+judul+'</div>'+badge+'<div style="margin-left:auto">'+tombol+'</div></div></td></tr>';
      g.rows.forEach(function(d) {
        var approved = d.status==='approved', rejected = d.status==='rejected';
        var on = approved || (d.semester_baru && d.pembayaran_ok);
        var bolehBukti = approved || (d.semester_baru && d.pembayaran_ok);
        html += '<tr>'
          +'<td><strong>'+escH(d.nama_lengkap||'')+'</strong>'+(kunciGanda[d._kg]>1?' <span class="badge badge-yellow" title="Ada '+kunciGanda[d._kg]+' pendaftaran dengan nama & nomor HP ortu yang sama">⚠ kemungkinan ganda</span>':'')+(d.placement&&d.level_diinginkan?'<div style="font-size:11px;color:#6b7280">Level: '+escH(d.level_diinginkan)+'</div>':'')+'</td>'
          +(showM ? '<td style="color:#6b7280">'+escH(d.nama_mandarin||'—')+'</td>' : '')
          +'<td>'+(d.created_at?new Date(d.created_at).toLocaleDateString('id-ID'):'—')+'</td>'
          +'<td style="text-align:center">'+(rejected?'<span class="badge badge-red">Ditolak</span>':toggleBayarHTML(on, approved, d.id))+'</td>'
          +'<td style="white-space:nowrap"><button class="btn-icon" title="Detail data" onclick="showDetailDaftar(\''+d.id+'\')">👁</button> '
          +(bolehBukti?'<button class="btn btn-success btn-sm" onclick="kirimBuktiDaftar(\''+d.id+'\')" title="Kirim bukti pendaftaran lewat WhatsApp">🧾 Kirim Bukti</button> ':'')
          +'<button class="btn btn-danger btn-sm" onclick="hapusPendaftaran(\''+d.id+'\',\''+(d.nama_lengkap||'').replace(/['\\]/g,'')+'\')">🗑️</button></td></tr>';
      });
    });
    if (siapTotal) html = '<tr><td colspan="'+cols+'" style="padding:10px 14px"><button class="btn btn-success" onclick="masukkanSemuaDaftar()">⚡ Masukkan SEMUA yang siap ('+siapTotal+' murid)</button></td></tr>' + html;
    tbody.innerHTML = html;
    updateBadgeSemesterBaru();
  } catch(e) { console.error('loadPendaftaran:',e); }
}

async function toggleBayarDaftar(id, cb) {
  var d = daftarRowsById[id];
  if (!d) return;
  var on = cb.checked;
  if (!d.semester_baru) {
    // kelas aktif / placement: setuju = langsung resmi terdata (pilih periode dulu)
    cb.checked = false;
    if (on) proseskan(id, 'approved');
    return;
  }
  var r = await db.from('pendaftaran').update({ pembayaran_ok: on }).eq('id', id);
  if (r.error) { cb.checked = !on; alert('Gagal: '+r.error.message+'\n(Sudah menjalankan fitur_pendaftaran_gabung.sql?)'); return; }
  loadPendaftaran();
}

async function masukkanGrupDaftar(kelasId) {
  var g = daftarGroups.find(function(x){ return x.key === kelasId; });
  if (!g) return;
  var ok = g.rows.filter(function(r){ return r.status==='pending' && r.semester_baru && r.pembayaran_ok; });
  if (!ok.length) { alert('Belum ada pendaftar yang pembayarannya disetujui.'); return; }
  var belum = g.rows.filter(function(r){ return r.status==='pending' && r.semester_baru && !r.pembayaran_ok; }).length;
  var namaOk = ok.slice(0,20).map(function(x){return '• '+x.nama_lengkap;}).join('\n') + (ok.length>20 ? '\n… dan '+(ok.length-20)+' lainnya' : '');
  if (!confirm('Masukkan '+ok.length+' murid ke kelas '+g.kelas.kode_kelas+'?\n\n'+namaOk+'\n\nMereka langsung resmi terdata, tagihan masuk Bendahara, dan tercatat di periode '+g.kelas.periode_mulai_tahun+' Sem '+g.kelas.periode_mulai_semester+'.'+(belum?'\n\n('+belum+' pendaftar yang belum disetujui TIDAK ikut dimasukkan.)':''))) return;
  var msg = await prosesGrupSemesterBaru([{ kelas: g.kelas, list: ok }]);
  alert(msg);
  await loadPendaftaran(); await loadStats(); await updateBadgePlacement();
}

async function masukkanSemuaDaftar() {
  var groups = [], tot = 0;
  daftarGroups.forEach(function(g) {
    if (!g.kelas || !g.kelas.is_active || g.kelas.menunggu_semester) return;
    var ok = g.rows.filter(function(r){ return r.status==='pending' && r.semester_baru && r.pembayaran_ok; });
    if (ok.length) { groups.push({ kelas: g.kelas, list: ok }); tot += ok.length; }
  });
  if (!tot) return;
  if (!confirm('Masukkan SEMUA '+tot+' murid (pembayaran disetujui) dari '+groups.length+' kelas yang sudah aktif?')) return;
  var msg = await prosesGrupSemesterBaru(groups);
  alert(msg);
  await loadPendaftaran(); await loadStats(); await updateBadgePlacement();
}

// ============================================
// BUKTI PENDAFTARAN → WhatsApp (khusus pendaftaran, bukan iuran SPP)
// ============================================
function nomorWA(raw) {
  var n = String(raw || '').replace(/[^0-9]/g, '');
  if (!n) return '';
  if (n.indexOf('62') === 0) return n;
  if (n.indexOf('0') === 0) return '62' + n.slice(1);
  if (n.indexOf('8') === 0) return '62' + n;
  return n;
}

async function kirimBuktiDaftar(id) {
  try {
    var d = (await db.from('pendaftaran').select('*, kelas:kelas_dipilih(id,kode_kelas,jilid,nama_level,hari_belajar,sesi,program_id,periode_mulai_tahun,periode_mulai_semester)').eq('id', id).single()).data;
    if (!d) { alert('Data pendaftaran tidak ditemukan.'); return; }
    var preview = d.status === 'pending' && d.semester_baru && d.pembayaran_ok; // belum resmi masuk kelas: nominal dihitung dari tarif
    var siswa = null, tg = null;
    if (preview) {
      if (!d.kelas) { alert('Kelas pilihan tidak ditemukan.'); return; }
      var tarif = await Tagihan.muatTarif();
      var h = Tagihan.hitung(tarif, 'pendaftaran', { jilid: d.kelas.jilid, nama_level: d.kelas.nama_level });
      if (!h.total) { alert('Tarif pendaftaran kelas ini belum diatur di Setting Biaya (Bendahara), nominal belum bisa dicantumkan.'); return; }
      siswa = { nama_lengkap: d.nama_lengkap, nama_mandarin: d.nama_mandarin, nomor_induk: null, telepon_ortu: d.telepon_ortu, telepon: d.telepon, alamat: d.alamat };
      tg = { status: 'lunas', tahun: d.kelas.periode_mulai_tahun, semester: d.kelas.periode_mulai_semester, total: h.total, rincian: h.rincian, tanggal_bayar: null, kelas_id: d.kelas.id };
    } else {
    // cari murid yang terbentuk dari pendaftaran ini
    if (d.siswa_id) siswa = (await db.from('siswa').select('*').eq('id', d.siswa_id).maybeSingle()).data;
    if (!siswa) {
      var cand = (await db.from('siswa').select('*').ilike('nama_lengkap', d.nama_lengkap).order('created_at', {ascending:false})).data || [];
      var dig = function(v){ return String(v || '').replace(/[^0-9]/g, ''); };
      // hanya cocok jika nomor ortu sama persis (tanpa tebak-tebakan nama kembar)
      siswa = cand.find(function(x){ return dig(x.telepon_ortu) && dig(x.telepon_ortu) === dig(d.telepon_ortu); }) || null;
    }
    if (!siswa) { alert('Murid belum ditemukan di Data Murid. Pastikan pendaftaran sudah disetujui.'); return; }

    tg = (await db.from('tagihan').select('*').eq('siswa_id', siswa.id).eq('jenis', 'pendaftaran').order('created_at', {ascending:false}).limit(1)).data;
    tg = tg && tg[0];
    if (!tg && d.placement) {
      // PLACEMENT: belum ada kelas & tagihan, jadi nominal yang diterima diisi admin
      var inp = prompt('Murid PLACEMENT belum punya tagihan.\nMasukkan NOMINAL pembayaran yang sudah diterima (Rp, angka saja):', '');
      if (inp === null) return;
      var nom = parseInt(String(inp).replace(/[^0-9]/g, ''), 10);
      if (!nom) { alert('Nominal wajib diisi dengan angka.'); return; }
      var pr = (siswa.periode_daftar_tahun && siswa.periode_daftar_semester) ? { tahun: siswa.periode_daftar_tahun, semester: siswa.periode_daftar_semester } : Tagihan.periodeSekarang();
      tg = { status: 'lunas', tahun: pr.tahun, semester: pr.semester, total: nom, rincian: [], tanggal_bayar: null };
    }
    if (!tg) {
      alert('Tagihan pendaftaran murid ini belum ada, jadi nominal belum bisa dicantumkan.\nCek menu Tagihan di akun Bendahara.');
      return;
    }
    }
    var kelas = d.kelas;
    if (!kelas && tg.kelas_id) kelas = (await db.from('kelas').select('id,kode_kelas,jilid,nama_level,hari_belajar,sesi,program_id').eq('id', tg.kelas_id).maybeSingle()).data;

    var tujuan = nomorWA(siswa.telepon_ortu || d.telepon_ortu) || nomorWA(siswa.telepon || d.telepon);
    if (!tujuan) { alert('Nomor HP orang tua maupun murid belum diisi.'); return; }

    var prog = null;
    var pid = (kelas && kelas.program_id) || d.program_id || activeProgramId;
    if (pid) prog = (await db.from('program').select('*').eq('id', pid).maybeSingle()).data;
    var namaProg = (prog && (prog.nama || prog.nama_program)) || 'Mandarin';

    var fmtTgl = function(v){ var x = v ? new Date(v) : new Date(); return String(x.getDate()).padStart(2,'0') + '/' + String(x.getMonth()+1).padStart(2,'0') + '/' + x.getFullYear(); };
    var rp = function(v){ return 'Rp ' + Number(v || 0).toLocaleString('id-ID'); };
    var isi = function(v){ return (v && String(v).trim()) ? String(v).trim() : '-'; };

    var hari = !kelas ? '' : kelas.hari_belajar === '135' ? 'Sen·Rab·Jum' : kelas.hari_belajar === '246' ? 'Sel·Kam·Sab' : (kelas.hari_belajar || '');
    var jamM = kelas && (kelas.kode_kelas || '').match(/(\d{2})\.(\d{2})$/);
    var jadwal = !kelas ? '-' : [hari, kelas.sesi, jamM ? ('pukul ' + jamM[1] + '.' + jamM[2]) : ''].filter(Boolean).join(' · ') || '-';
    var lvl = kelas ? kelasLevelLabel(kelas) : '';
    var lunas = tg.status === 'lunas';

    var rincian = (tg.rincian || []).map(function(x){ return '   • ' + x.label + ': ' + rp(x.jumlah); }).join('\n');
    var pesan =
      '*BUKTI PENDAFTARAN*\n' +
      '*Bimbel ' + namaProg + ' Budhi Makmur*\n' +
      'Tanggal : ' + fmtTgl(d.waktu_proses) + '\n' +
      '━━━━━━━━━━━━━━\n' +
      '*DATA MURID*\n' +
      'Nama Murid : ' + isi(siswa.nama_lengkap) + (siswa.nama_mandarin ? ' (' + siswa.nama_mandarin + ')' : '') + '\n' +
      (siswa.nomor_induk ? 'No. Induk : ' + siswa.nomor_induk + '\n' : '') +
      'No. Telp Ortu : ' + isi(siswa.telepon_ortu || d.telepon_ortu) + '\n' +
      'No. Telp Murid : ' + isi(siswa.telepon || d.telepon) + '\n' +
      'Alamat : ' + isi(siswa.alamat || d.alamat) + '\n' +
      '\n*PENDAFTARAN*\n' +
      (kelas ? 'Kelas : ' + kelas.kode_kelas + (lvl ? ' (' + lvl + ')' : '') + '\n' + 'Jadwal : ' + jadwal + '\n'
        : 'Kelas : PLACEMENT' + (d.level_diinginkan ? ' (level diinginkan: ' + d.level_diinginkan + ')' : '') + '\n') +
      'Periode : ' + tg.tahun + ' Semester ' + tg.semester + '\n' +
      (rincian ? 'Rincian :\n' + rincian + '\n' : '') +
      '*Nominal Pembayaran : ' + rp(tg.total) + '*\n' +
      'Status : *' + (lunas ? 'LUNAS' : 'BELUM LUNAS') + '*' + (lunas && tg.tanggal_bayar ? ' (' + fmtTgl(tg.tanggal_bayar) + ')' : '') + '\n' +
      '━━━━━━━━━━━━━━\n' +
      '*CATATAN*\n' +
      '• Mohon simpan bukti ini sebagai tanda pendaftaran yang sah.\n' +
      (kelas ? '• Jadwal mulai kelas akan diinformasikan nanti melalui grup WhatsApp kelas yang akan dibuat.\n'
        : '• Penempatan kelas akan diinformasikan oleh admin setelah proses placement. Jadwal mulai kelas akan diinformasikan melalui grup WhatsApp kelas yang akan dibuat.\n') +
      '• Mohon periksa kembali data di atas. Jika ada yang kurang tepat, segera hubungi admin.\n' +
      '• Bukti ini diterbitkan oleh sistem administrasi Bimbel, sah tanpa tanda tangan.\n\n' +
      'Terima kasih telah mempercayakan pendidikan putra/putri Anda kepada Bimbel ' + namaProg + ' Budhi Makmur. 🙏';

    var w = window.open('https://wa.me/' + tujuan + '?text=' + encodeURIComponent(pesan), '_blank');
    if (!w) alert('Pop-up diblokir browser. Izinkan pop-up untuk situs ini, lalu klik Kirim Bukti lagi.');
  } catch (e) { console.error('kirimBuktiDaftar:', e); alert('Error: ' + e.message); }
}


// ===== Edit manual data pendaftar =====
async function editDaftar(id) {
  try {
    var d = (await db.from('pendaftaran').select('*').eq('id', id).single()).data;
    if (!d) return;
    var inp = function(label, key, type, val) {
      return '<div class="modal-row"><span class="modal-label">' + label + '</span><span class="modal-value">'
        + '<input id="edd_' + key + '" type="' + (type || 'text') + '" value="' + escH(val == null ? '' : val) + '" style="width:100%;padding:6px 8px;border:1px solid #d1d5db;border-radius:6px"></span></div>';
    };
    document.getElementById('detailDaftarContent').innerHTML =
      inp('Nama Indonesia', 'nama_lengkap', 'text', d.nama_lengkap)
      + (isMandarinActive() ? inp('Nama Mandarin', 'nama_mandarin', 'text', d.nama_mandarin) : '')
      + inp('HP Murid', 'telepon', 'text', d.telepon)
      + inp('HP Orang Tua', 'telepon_ortu', 'text', d.telepon_ortu)
      + inp('Tempat Lahir', 'tempat_lahir', 'text', d.tempat_lahir)
      + inp('Tgl Lahir', 'tanggal_lahir', 'date', d.tanggal_lahir ? String(d.tanggal_lahir).slice(0, 10) : '')
      + '<div class="modal-row"><span class="modal-label">Alamat</span><span class="modal-value"><textarea id="edd_alamat" rows="3" style="width:100%;padding:6px 8px;border:1px solid #d1d5db;border-radius:6px">' + escH(d.alamat || '') + '</textarea></span></div>'
      + (d.siswa_id ? '<div style="font-size:12px;color:#6b7280;margin-top:8px">Murid ini sudah terdata di Data Murid; perubahan juga ikut tersimpan di sana.</div>' : '');
    document.getElementById('detailDaftarAksi').innerHTML =
      '<button class="btn btn-success" onclick="simpanEditDaftar(\'' + d.id + '\')">💾 Simpan</button>'
      + '<button class="btn btn-secondary" onclick="showDetailDaftar(\'' + d.id + '\')">Batal</button>';
  } catch (e) { console.error('editDaftar:', e); alert('Error: ' + e.message); }
}

async function simpanEditDaftar(id) {
  try {
    var g = function(k) { var el = document.getElementById('edd_' + k); return el ? el.value.trim() : undefined; };
    var nama = g('nama_lengkap');
    if (!nama) { alert('Nama Indonesia wajib diisi.'); return; }
    var upd = { nama_lengkap: nama };
    ['nama_mandarin', 'telepon', 'telepon_ortu', 'tempat_lahir', 'alamat'].forEach(function(k) {
      var v = g(k); if (v !== undefined) upd[k] = v || null;
    });
    var tl = g('tanggal_lahir'); if (tl !== undefined) upd.tanggal_lahir = tl || null;

    var r = await db.from('pendaftaran').update(upd).eq('id', id).select('siswa_id').single();
    if (r.error) throw r.error;
    if (r.data && r.data.siswa_id) {
      var r2 = await db.from('siswa').update(upd).eq('id', r.data.siswa_id);
      if (r2.error) throw r2.error;
    }
    alert('Data pendaftar berhasil disimpan.');
    closeModal('modalDetailDaftar');
    if (typeof loadPendaftaran === 'function') loadPendaftaran();
  } catch (e) { console.error('simpanEditDaftar:', e); alert('Gagal menyimpan: ' + e.message); }
}

async function showDetailDaftar(id) {
  try {
    var d=(await db.from('pendaftaran').select('*, kelas:kelas_dipilih(kode_kelas,jilid)').eq('id',id).single()).data;
    if(!d) return;

    // Get signed URL for bukti bayar
    var fileHtml = '<div style="color:#9ca3af;font-size:12px">Tidak ada file</div>';
    if (d.bukti_bayar_url) {
      try {
        var signed = await db.storage.from('bukti-bayar').createSignedUrl(d.bukti_bayar_url, 300);
        if (signed.data && signed.data.signedUrl) {
          fileHtml = '<a href="'+signed.data.signedUrl+'" target="_blank" class="btn btn-secondary btn-sm">👁 Lihat Bukti Bayar</a>';
        }
      } catch(fe) { fileHtml = '<span style="color:#9ca3af">Error load file</span>'; }
    }

    fileHtml += '<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">'
      + '<button class="btn btn-secondary btn-sm" onclick="pilihBuktiTersimpan(\''+d.id+'\')">📎 Pilih dari file tersimpan</button>'
      + '<button class="btn btn-secondary btn-sm" onclick="unggahBuktiBaru(\''+d.id+'\')">⬆️ Unggah bukti baru</button></div>';

    document.getElementById('detailDaftarContent').innerHTML =
      '<div class="modal-row"><span class="modal-label">Nama Indonesia</span><span class="modal-value"><strong>'+(d.nama_lengkap||'')+'</strong></span></div>'
      +(isMandarinActive() ? '<div class="modal-row"><span class="modal-label">Nama Mandarin</span><span class="modal-value">'+(d.nama_mandarin||'—')+'</span></div>' : '')
      +'<div class="modal-row"><span class="modal-label">HP Murid</span><span class="modal-value">'+(d.telepon||'—')+'</span></div>'
      +'<div class="modal-row"><span class="modal-label">HP Orang Tua</span><span class="modal-value">'+(d.telepon_ortu||'')+'</span></div>'
      +'<div class="modal-row"><span class="modal-label">Tempat Lahir</span><span class="modal-value">'+(d.tempat_lahir||'—')+'</span></div>'
      +'<div class="modal-row"><span class="modal-label">Tgl Lahir</span><span class="modal-value">'+(d.tanggal_lahir?new Date(d.tanggal_lahir).toLocaleDateString('id-ID'):'—')+'</span></div>'
      +'<div class="modal-row"><span class="modal-label">Alamat</span><span class="modal-value">'+(d.alamat||'—')+'</span></div>'
      +'<div class="modal-row"><span class="modal-label">Kelas Dipilih</span><span class="modal-value" style="font-family:monospace">'+(d.placement?'🧭 PLACEMENT'+(d.level_diinginkan?' — level diinginkan: '+d.level_diinginkan:''):(d.kelas?d.kelas.kode_kelas:'—'))+'</span></div>'
      +'<div class="modal-row"><span class="modal-label">Metode Pelunasan</span><span class="modal-value">'+(d.metode_bayar==='cash'?'💵 Cash':d.metode_bayar==='transfer'?'🏦 Transfer':'—')+'</span></div>'
      +'<div class="modal-row"><span class="modal-label">Bukti Bayar</span><span class="modal-value">'+fileHtml+'</span></div>';

    document.getElementById('detailDaftarAksi').innerHTML =
      '<button class="btn btn-secondary" onclick="editDaftar(\''+d.id+'\')">✏️ Edit Data</button>'
      + (d.status==='pending'
      ? '<button class="btn btn-success" onclick="proseskan(\''+d.id+'\',\'approved\');closeModal(\'modalDetailDaftar\')">✓ Setujui</button>'
        +'<button class="btn btn-danger" onclick="proseskan(\''+d.id+'\',\'rejected\');closeModal(\'modalDetailDaftar\')">✗ Tolak</button>'
      : (d.status==='approved' ? '<button class="btn btn-danger" onclick="batalkanPersetujuan(\''+d.id+'\')">↩ Batalkan Persetujuan</button>' : ''));
    document.getElementById('modalDetailDaftar').classList.remove('hidden');
  } catch(e) { console.error('showDetailDaftar:',e); }
}

// ============================================
// BUKTI BAYAR: sambungkan file yang sudah ada / unggah baru
// ============================================
async function pilihBuktiTersimpan(id) {
  var ov = document.getElementById('ovBuktiPilih');
  if (!ov) { ov = document.createElement('div'); ov.id = 'ovBuktiPilih'; ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px'; document.body.appendChild(ov); }
  ov.style.display = 'flex';
  ov.innerHTML = '<div style="background:#fff;border-radius:14px;max-width:860px;width:100%;max-height:88vh;overflow:auto;padding:20px"><div style="padding:30px;text-align:center;color:#6b7280">⏳ Memuat file tersimpan...</div></div>';
  try {
    var pd = (await db.from('pendaftaran').select('nama_lengkap').eq('id', id).single()).data;
    var ref = {};
    for (var from = 0; ; from += 1000) {
      var rr = await db.from('pendaftaran').select('bukti_bayar_url').not('bukti_bayar_url', 'is', null).range(from, from + 999);
      (rr.data || []).forEach(function(x){ ref[x.bukti_bayar_url] = true; });
      if (!rr.data || rr.data.length < 1000) break;
    }
    var ls = await db.storage.from('bukti-bayar').list('pendaftaran', { limit: 1000, sortBy: { column: 'created_at', order: 'desc' } });
    if (ls.error) throw new Error(ls.error.message);
    var files = (ls.data || []).filter(function(f){ return f.name && f.name !== '.emptyFolderPlaceholder' && !ref['pendaftaran/' + f.name]; });
    var paths = files.map(function(f){ return 'pendaftaran/' + f.name; });
    var sg = paths.length ? await db.storage.from('bukti-bayar').createSignedUrls(paths, 900) : { data: [] };
    var urlMap = {}; (sg.data || []).forEach(function(x){ if (x.path) urlMap[x.path] = x.signedUrl; });
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><div style="font-weight:800;font-size:16px">📎 File bukti yang belum terhubung</div><button class="btn btn-secondary btn-sm" onclick="document.getElementById(\'ovBuktiPilih\').style.display=\'none\'">Tutup</button></div>'
      + '<div style="font-size:13px;color:#6b7280;margin-bottom:12px">Untuk: <b>' + (pd ? pd.nama_lengkap : '') + '</b>. Klik gambar untuk memperbesar, lalu pilih yang cocok. Tanggal unggah membantu mencocokkan.</div>';
    if (!files.length) h += '<div style="padding:24px;text-align:center;color:#6b7280">Tidak ada file yang belum terhubung.</div>';
    else {
      h += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px">';
      files.forEach(function(f){
        var pth = 'pendaftaran/' + f.name, u = urlMap[pth] || '#', isImg = /\.(jpe?g|png|gif|webp)$/i.test(f.name);
        var tgl = f.created_at ? new Date(f.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '';
        h += '<div style="border:1px solid #e5e7eb;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px">'
          + '<a href="' + u + '" target="_blank" style="display:block;height:140px;background:#f3f4f6;border-radius:8px;overflow:hidden;text-align:center;line-height:140px;color:#6b7280;text-decoration:none">'
          + (isImg ? '<img src="' + u + '" style="width:100%;height:140px;object-fit:cover" loading="lazy">' : '📄 PDF / file') + '</a>'
          + '<div style="font-size:11px;color:#6b7280;word-break:break-all">' + tgl + '<br>' + f.name.replace(/^\d+_/, '').slice(0, 38) + '</div>'
          + '<button class="btn btn-success btn-sm" data-path="' + pth.replace(/"/g, '&quot;') + '" onclick="pakaiBukti(\'' + id + '\', this.getAttribute(\'data-path\'))">Pakai untuk murid ini</button></div>';
      });
      h += '</div>';
    }
    ov.firstChild.innerHTML = h;
  } catch (e) { ov.firstChild.innerHTML = '<div style="padding:24px;color:#dc2626">Gagal memuat: ' + e.message + '<br><button class="btn btn-secondary btn-sm" onclick="document.getElementById(\'ovBuktiPilih\').style.display=\'none\'">Tutup</button></div>'; }
}
async function pakaiBukti(id, path) {
  if (!confirm('Sambungkan file ini sebagai bukti bayar murid tersebut?\n\nPastikan nama/nominal di bukti sesuai.')) return;
  var r = await db.from('pendaftaran').update({ bukti_bayar_url: path }).eq('id', id);
  if (r.error) { alert('Gagal: ' + r.error.message); return; }
  var ov = document.getElementById('ovBuktiPilih'); if (ov) ov.style.display = 'none';
  showDetailDaftar(id);
}
function unggahBuktiBaru(id) {
  var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf';
  inp.onchange = async function() {
    var f = inp.files[0]; if (!f) return;
    if (f.size > 5 * 1024 * 1024) { alert('Ukuran maksimal 5MB.'); return; }
    var path = 'pendaftaran/' + Date.now() + '_' + f.name.replace(/[^\w.\-]+/g, '_');
    var up = await db.storage.from('bukti-bayar').upload(path, f);
    if (up.error) { alert('Gagal unggah: ' + up.error.message); return; }
    var r = await db.from('pendaftaran').update({ bukti_bayar_url: up.data.path }).eq('id', id);
    if (r.error) { alert('File terunggah, tapi gagal disambungkan: ' + r.error.message); return; }
    showDetailDaftar(id);
  };
  inp.click();
}

// Terbitkan tagihan pendaftaran ke Bendahara begitu murid resmi masuk kelas
async function terbitkanTagihanPendaftaran(siswaId, kelasId) {
  try { await db.from('tagihan_diabaikan').delete().eq('siswa_id', siswaId); } catch (e) {}  // diterbitkan manual = batalkan penanda "jangan buat"
  try {
    var k = (await db.from('kelas').select('id,jilid,nama_level,program_id').eq('id', kelasId).single()).data;
    if (!k) return '';
    var r = await Tagihan.terbitkanPendaftaran(siswaId, k);
    if (r.status === 'dilewati') return '\n\nTagihan pendaftaran sudah Lunas, tidak diubah.';
    var tot = 'Rp ' + Number(r.hasil.total).toLocaleString('id-ID');
    return '\n\n🧾 Tagihan pendaftaran masuk ke Bendahara (' + r.periode.tahun + ' Sem ' + r.periode.semester + '): ' + tot + (r.hasil.catatan ? '\n⚠️ ' + r.hasil.catatan : '');
  } catch (e) {
    console.error('tagihan pendaftaran:', e);
    return '\n\n⚠️ Murid tersimpan, tapi tagihan ke Bendahara gagal dibuat: ' + e.message + '\n(Sudah menjalankan fitur_tagihan.sql?)';
  }
}

var setujuiDaftarId = null;
async function proseskan(id, status) {
  if (status === 'approved') {
    // pendaftar mandiri: admin menentukan sendiri periodenya sebelum menyetujui
    var rd = (await db.from('pendaftaran').select('nama_lengkap,placement,kelas:kelas_dipilih(kode_kelas)').eq('id', id).single()).data;
    setujuiDaftarId = id;
    window._setujuiRingkas = rd ? (rd.nama_lengkap + (rd.placement ? ' (PLACEMENT)' : (rd.kelas ? ' → kelas ' + rd.kelas.kode_kelas : ''))) : '';
    var pn = periodeNow();
    document.getElementById('sd_info').innerHTML = 'Pendaftar: <strong>' + (rd ? rd.nama_lengkap : '—') + '</strong>' + (rd && rd.placement ? ' <span style="color:#b45309">(PLACEMENT)</span>' : '');
    document.getElementById('sd_tahun').value = pn.tahun; document.getElementById('sd_sem').value = pn.semester;
    document.getElementById('modalSetujuiDaftar').classList.remove('hidden');
    return;
  }
  return prosesPendaftaran(id, status, null);
}
async function konfirmasiSetujuiDaftar() {
  var t = parseInt(document.getElementById('sd_tahun').value), sm = parseInt(document.getElementById('sd_sem').value);
  if (!t || t < 2000 || t > 2100) { alert('Isi tahun periode dengan benar.'); return; }
  if (!confirm('Setujui pendaftaran ini?\n\n' + (window._setujuiRingkas || '') + '\nPeriode: ' + t + ' Sem ' + sm + '\n\nMurid akan langsung terdata & tagihan terbit. (Bisa dibatalkan lewat tombol ↩ Batalkan Persetujuan di detail.)')) return;
  closeModal('modalSetujuiDaftar');
  await prosesPendaftaran(setujuiDaftarId, 'approved', { tahun: t, semester: sm });
}
async function prosesPendaftaran(id, status, periode) {
  if (status !== 'approved' && !confirm('Yakin menolak pendaftaran ini?')) return;
  try {
    var regData=(await db.from('pendaftaran').select('*').eq('id',id).single()).data;
    var userId=(await db.auth.getUser()).data.user.id;
    await db.from('pendaftaran').update({status,diproses_oleh:userId,waktu_proses:new Date().toISOString()}).eq('id',id);
    if (status==='approved'&&regData) {
      var dup=(await db.from('siswa').select('id,status').ilike('nama_lengkap',regData.nama_lengkap)).data||[];
      var aktif=dup.filter(function(x){return x.status;});
      if (aktif.length>0) {
        if (!confirm('⚠️ Murid "'+regData.nama_lengkap+'" sudah aktif terdaftar!\nApakah ini murid berbeda? OK=lanjutkan, Batal=batalkan')) return;
      }
      var pfx=currentProgramPrefix()+'S';
      var noInduk=await generateNomorInduk(pfx);
      var sr=await db.from('siswa').insert({
        nomor_induk:noInduk,nama_lengkap:regData.nama_lengkap,nama_mandarin:regData.nama_mandarin||null,
        tempat_lahir:regData.tempat_lahir,tanggal_lahir:regData.tanggal_lahir,alamat:regData.alamat,
        telepon:regData.telepon,telepon_ortu:regData.telepon_ortu,
        tanggal_join:new Date().toISOString().split('T')[0],status:true,
        periode_daftar_tahun:periode?periode.tahun:null,periode_daftar_semester:periode?periode.semester:null
      }).select().single();
      if (sr.error) { alert('Gagal menyimpan murid: '+sr.error.message+'\n(Sudah menjalankan fitur_periode_pendaftaran.sql?)'); return; }
      if (sr.data) { try { await db.from('pendaftaran').update({siswa_id:sr.data.id}).eq('id',id); } catch(e) {} }
      if (sr.data&&regData.placement) {
        var plRes=await db.from('placement').insert({siswa_id:sr.data.id,program_id:regData.program_id||activeProgramId||null,level_diinginkan:regData.level_diinginkan||null});
        if (plRes.error) { alert('⚠️ Murid tersimpan tapi gagal masuk PLACEMENT: '+plRes.error.message); }
        else { alert('✅ Murid didaftarkan ke PLACEMENT! No. Induk: '+noInduk+'\nArahkan ke kelas lewat menu PLACEMENT.'); }
      } else {
        var infoTagihan = '';
        if (sr.data&&regData.kelas_dipilih) {
          var enrP = await db.from('enrollment').insert({siswa_id:sr.data.id,kelas_id:regData.kelas_dipilih,tahun_ajaran_id:tahunAjaranId,is_active:true});
          if (!enrP.error) infoTagihan = await terbitkanTagihanPendaftaran(sr.data.id, regData.kelas_dipilih);
        }
        alert('✅ Murid didaftarkan! No. Induk: '+noInduk+infoTagihan);
      }
    }
    await loadPendaftaran(); await loadStats(); await updateBadgePlacement();
  } catch(e) { console.error('proseskan:',e); alert('Error: '+e.message); }
}

async function izinTambahMurid() {
  try {
    var r = await db.from('system_settings').select('value').eq('key', 'admin_tambah_murid').maybeSingle();
    return !!(r.data && r.data.value === 'true');
  } catch (e) { return false; }
}
function pesanTambahMuridTerkunci() { alert('❌ Menambah / mendaftarkan murid manual belum diaktifkan oleh Leader.\n\nPendaftar baru tetap bisa mendaftar lewat formulir pendaftaran.'); }
function openModalDaftarAdmin(presetKelasId) {
  izinTambahMurid().then(function(ok){ if (!ok) { pesanTambahMuridTerkunci(); return; } _openModalDaftarAdmin(presetKelasId); });
}
function _openModalDaftarAdmin(presetKelasId) {
  ['da_namaIndo','da_namaMandarin','da_hpMurid','da_hpOrtu','da_tempatLahir','da_alamat'].forEach(function(id){document.getElementById(id).value='';});
  ['da_tanggalLahir'].forEach(function(id){document.getElementById(id).value='';});
  document.getElementById('da_tanggalJoin').value=new Date().toISOString().split('T')[0];
  var pnd = periodeNow(); document.getElementById('da_pdTahun').value = pnd.tahun; document.getElementById('da_pdSem').value = pnd.semester;
  document.getElementById('da_namaMandarinWrap').style.display = isMandarinActive() ? '' : 'none';
  document.getElementById('da_level').value='';
  document.getElementById('da_levelWrap').style.display='none';
  populateKelasSelect('da_kelas', true).then(function() {
    var sel=document.getElementById('da_kelas');
    var o=document.createElement('option'); o.value='__PLACEMENT__'; o.textContent='🧭 PLACEMENT (level belum ada kelasnya / belum tahu)';
    sel.appendChild(o);
    if (presetKelasId) sel.value=presetKelasId;
  });
  document.getElementById('modalDaftarAdmin').classList.remove('hidden');
}

function onDaKelasChange() {
  document.getElementById('da_levelWrap').style.display = (document.getElementById('da_kelas').value==='__PLACEMENT__') ? '' : 'none';
}

async function simpanDaftarAdmin() {
  var namaIndo=document.getElementById('da_namaIndo').value.trim();
  var hpOrtu=document.getElementById('da_hpOrtu').value.trim();
  var kelasId=document.getElementById('da_kelas').value;
  if (!namaIndo||!hpOrtu||!kelasId) { alert('Lengkapi field wajib!'); return; }
  try {
    var dup=(await db.from('siswa').select('id,status').ilike('nama_lengkap',namaIndo)).data||[];
    var aktif=dup.filter(function(x){return x.status;});
    var nonAktif=dup.filter(function(x){return !x.status;});
    if (aktif.length>0) { alert('⚠️ Murid "'+namaIndo+'" sudah AKTIF terdaftar!\nCek tab Data Murid.'); return; }
    if (nonAktif.length>0) { if(!confirm('⚠️ Ditemukan murid "'+namaIndo+'" yang TIDAK AKTIF.\nApakah ini murid berbeda?\n• OK → Daftar baru\n• Batal → Aktifkan murid lama via toggle')) return; }
    if (kelasId!=='__PLACEMENT__') {
      var kw=(await db.from('kelas').select('menunggu_semester,program_id,kode_kelas,periode_mulai_tahun,periode_mulai_semester').eq('id',kelasId).single()).data;
      if (kw && kw.menunggu_semester) {
        var ipw=await db.from('pendaftaran').insert({
          nama_lengkap:namaIndo,nama_mandarin:document.getElementById('da_namaMandarin').value.trim()||null,
          telepon:document.getElementById('da_hpMurid').value.trim()||null,telepon_ortu:hpOrtu,
          tempat_lahir:document.getElementById('da_tempatLahir').value.trim()||null,
          tanggal_lahir:document.getElementById('da_tanggalLahir').value||null,
          alamat:document.getElementById('da_alamat').value.trim()||null,
          kelas_dipilih:kelasId,placement:false,program_id:kw.program_id||activeProgramId||null,status:'pending'
        });
        if (ipw.error) { alert('Error: '+ipw.error.message+'\n(Sudah menjalankan fitur_semester_baru.sql?)'); return; }
        closeModal('modalDaftarAdmin');
        alert('🕒 '+namaIndo+' dicatat ke tab SEMESTER BARU (kelas '+kw.kode_kelas+', mulai '+kw.periode_mulai_tahun+' Sem '+kw.periode_mulai_semester+').\nBelum resmi terdata; masuk otomatis saat admin klik Masukkan setelah semester dimulai.');
        await updateBadgeSemesterBaru();
        return;
      }
    }
    var pfx=currentProgramPrefix()+'S';
    var noInduk=await generateNomorInduk(pfx);
    var sr=await db.from('siswa').insert({
      nomor_induk:noInduk,nama_lengkap:namaIndo,
      nama_mandarin:document.getElementById('da_namaMandarin').value.trim()||null,
      telepon:document.getElementById('da_hpMurid').value.trim()||null,
      telepon_ortu:hpOrtu,
      tempat_lahir:document.getElementById('da_tempatLahir').value.trim()||null,
      tanggal_lahir:document.getElementById('da_tanggalLahir').value||null,
      alamat:document.getElementById('da_alamat').value.trim()||null,
      tanggal_join:document.getElementById('da_tanggalJoin').value||new Date().toISOString().split('T')[0],
      periode_daftar_tahun:parseInt(document.getElementById('da_pdTahun').value)||periodeNow().tahun,
      periode_daftar_semester:parseInt(document.getElementById('da_pdSem').value)||periodeNow().semester,
      status:true
    }).select().single();
    if (sr.error) { alert('Error: '+sr.error.message); return; }
    var erEnr = null, infoTagihanDA = '';
    var isPlacement = (kelasId==='__PLACEMENT__');
    if (sr.data && isPlacement) {
      var plRes = await db.from('placement').insert({siswa_id:sr.data.id,program_id:activeProgramId||null,level_diinginkan:document.getElementById('da_level').value.trim()||null});
      erEnr = plRes.error;
    } else if (sr.data) {
      var enrRes = await db.from('enrollment').insert({siswa_id:sr.data.id,kelas_id:kelasId,tahun_ajaran_id:tahunAjaranId,is_active:true});
      erEnr = enrRes.error;
      if (!erEnr) infoTagihanDA = await terbitkanTagihanPendaftaran(sr.data.id, kelasId);
    }
    closeModal('modalDaftarAdmin');
    if (erEnr) {
      alert('⚠️ Murid "'+namaIndo+'" tersimpan (No. Induk: '+noInduk+'), TAPI gagal didaftarkan ke '+(isPlacement?'PLACEMENT':'kelas')+'!\nError: '+erEnr.message+'\n\nMurid ini tidak akan muncul di Data Murid sampai didaftarkan ulang ke kelas via tab Pendaftaran Ulang.');
    } else {
      alert('✅ Murid didaftarkan'+(isPlacement?' ke PLACEMENT':'')+'! No. Induk: '+noInduk+infoTagihanDA);
    }
    await loadStats();
    await loadMurid();
    await updateBadgePlacement();
    // Refresh kelas detail if open
    if (currentKelasDetailId===kelasId) viewKelasStudents(kelasId, '');
  } catch(e) { console.error('simpanDaftarAdmin:',e); alert('Error: '+e.message); }
}


// ============================================
// IDENTITAS MURID (PDF A4) — bagian raport
// ============================================
function escH(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

async function loadIdentitasPdf() {
  await populateKelasSelect('idpKelas');
  var info = document.getElementById('idpInfo');
  if (info) info.innerHTML = 'Pilih kelas, lalu klik <b>Simpan PDF</b>. Satu murid = satu halaman A4.';
}

async function idpAmbilMurid(kelasId) {
  var r = await db.from('enrollment')
    .select('siswa:siswa_id(*), kelas:kelas_id(id,kode_kelas,jilid,nama_level,guru:guru_id(nama_lengkap))')
    .eq('kelas_id', kelasId).eq('is_active', true);
  if (r.error) throw new Error(r.error.message);
  var list = (r.data || []).filter(function(x){ return x.siswa && x.siswa.status; });
  list.sort(function(a,b){ return (a.siswa.nama_lengkap||'').localeCompare(b.siswa.nama_lengkap||''); });
  return list;
}

// hasil: { id: {wajib:[...], detail:{...}} } memakai aturan yang sama dengan menu Kelengkapan Data
async function idpCekKelengkapan() {
  var map = {};
  try {
    if (window.Kelengkapan && Kelengkapan._hitung) {
      var st = await Kelengkapan._hitung(activeProgramId, isMandarinActive());
      (st.murid || []).forEach(function(m){ map[m.id] = m; });
    }
  } catch (e) { console.warn('idpCekKelengkapan:', e); }
  return map;
}

async function previewIdentitasPdf() {
  var kelasId = document.getElementById('idpKelas').value;
  var info = document.getElementById('idpInfo');
  if (!kelasId) { info.innerHTML = 'Pilih kelas, lalu klik <b>Simpan PDF</b>. Satu murid = satu halaman A4.'; return; }
  info.innerHTML = '⏳ Memeriksa data murid...';
  try {
    var list = await idpAmbilMurid(kelasId);
    var cek = await idpCekKelengkapan();
    var kurang = list.filter(function(x){ var c = cek[x.siswa.id]; return c && c.wajib.length; });
    var h = '<b>' + list.length + ' murid</b> di kelas ini.';
    if (kurang.length) h += ' <span style="color:#b45309">⚠️ ' + kurang.length + ' murid datanya belum lengkap:</span><ul style="margin:6px 0 0 18px">' +
      kurang.map(function(x){ return '<li>' + escH(x.siswa.nama_lengkap) + ' — <span style="color:#dc2626">' + escH(cek[x.siswa.id].wajib.join(', ')) + '</span></li>'; }).join('') + '</ul>';
    else if (list.length) h += ' <span style="color:#16a34a">✅ Semua data wajib lengkap.</span>';
    info.innerHTML = h;
  } catch (e) { info.innerHTML = '<span style="color:#dc2626">Error: ' + escH(e.message) + '</span>'; }
}

async function simpanIdentitasPdf() {
  var kelasId = document.getElementById('idpKelas').value;
  if (!kelasId) { alert('Pilih kelas dulu.'); return; }
  try {
    var list = await idpAmbilMurid(kelasId);
    if (!list.length) { alert('Kelas ini belum punya murid aktif.'); return; }
    var cek = await idpCekKelengkapan();
    var kurang = list.filter(function(x){ var c = cek[x.siswa.id]; return c && c.wajib.length; });
    if (kurang.length) {
      var pesan = '⚠️ ' + kurang.length + ' murid datanya BELUM LENGKAP:\n\n' +
        kurang.map(function(x){ return '• ' + x.siswa.nama_lengkap + ' — ' + cek[x.siswa.id].wajib.join(', '); }).join('\n') +
        '\n\nOK = tetap simpan PDF (bagian yang kosong dibiarkan kosong untuk diisi manual)\nBatal = lengkapi datanya dulu (menu Kelengkapan Data)';
      if (!confirm(pesan)) return;
    }
    var kelas = list[0].kelas;
        var showM = isMandarinActive();
    var tgl = function(v){ return v ? new Date(v).toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}) : ''; };
    var val = function(v){ return (v && String(v).trim()) ? escH(v) : ''; };
    var cetak = new Date().toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});
    var halaman = list.map(function(x){
      var s = x.siswa;
      var ttl = [s.tempat_lahir, s.tanggal_lahir ? tgl(s.tanggal_lahir) : ''].filter(Boolean).join(', ');
      var per = s.periode_daftar_tahun ? (s.periode_daftar_tahun + ' Semester ' + s.periode_daftar_semester) : '';
      return '<section class="page">'
        + '<div class="hdr"><h1>BIMBEL BUDHI MAKMUR MANDARIN</h1><p>興毅南興山口洋補習所 &nbsp;·&nbsp; Raport Murid</p></div>'
        + '<div class="judul">IDENTITAS MURID<br><span>学生资料</span></div>'
        + '<div class="body"><div class="foto">Pas Foto<br>3 × 4</div><table class="idt">'
        + '<tr><td class="l">学号 No. Induk</td><td class="c">:</td><td class="v">'+val(s.nomor_induk)+'</td></tr>'
        + '<tr><td class="l">姓名 Nama Lengkap</td><td class="c">:</td><td class="v b">'+val(s.nama_lengkap)+'</td></tr>'
        + (showM ? '<tr><td class="l">中文名 Nama Mandarin</td><td class="c">:</td><td class="v zh">'+val(s.nama_mandarin)+'</td></tr>' : '')
        + '<tr><td class="l">出生 Tempat, Tanggal Lahir</td><td class="c">:</td><td class="v">'+val(ttl)+'</td></tr>'
        + '<tr><td class="l">地址 Alamat</td><td class="c">:</td><td class="v">'+val(s.alamat)+'</td></tr>'
        + '<tr><td class="l">No. HP Murid</td><td class="c">:</td><td class="v">'+val(s.telepon)+'</td></tr>'
        + '<tr><td class="l">No. HP Orang Tua / Wali</td><td class="c">:</td><td class="v">'+val(s.telepon_ortu)+'</td></tr>'
        + '<tr><td class="l">入学 Tanggal Bergabung</td><td class="c">:</td><td class="v"></td></tr>'
        + '<tr><td class="l">Periode Pendaftaran</td><td class="c">:</td><td class="v"></td></tr>'
        + '</table></div>'
        + '<div class="ft">Dicetak '+cetak+' · Bimbel Budhi Makmur Mandarin</div>'
        + '</section>';
    }).join('');
    var judul = 'Identitas_' + (kelas.kode_kelas || 'kelas');
    var css = '@page{size:A4 portrait;margin:0}*{box-sizing:border-box;margin:0;padding:0}'
      + 'body{font-family:"Times New Roman","Noto Serif CJK SC","Microsoft YaHei",serif;color:#222;background:#e5e5e5}'
      + '.page{width:210mm;height:296mm;padding:20mm 20mm 14mm;background:#fff;margin:0 auto 8px;position:relative;page-break-after:always;overflow:hidden}'
      + '.hdr{border-bottom:3px double #b01020;padding-bottom:8px;margin-bottom:12px}'
      + '.hdr h1{font-size:18px;color:#b01020}.hdr p{font-size:12px;color:#555;margin-top:2px}'
      + '.judul{text-align:center;font-size:20px;font-weight:bold;letter-spacing:1px;margin:10px 0 0}.judul span{font-size:14px;font-weight:normal;color:#555}'
      + '.body{display:flex;gap:6mm;align-items:flex-start;margin-top:10mm}.idt{flex:1;border-collapse:collapse;font-size:13px}'
      + '.idt td{padding:9px 4px;height:11mm;border-bottom:1px dotted #bbb;vertical-align:top}.l{width:46%;color:#444}.c{width:3%}.v{font-weight:bold}.b{font-size:15px}.zh{color:#b01020;font-size:15px}'
      + '.kosong{font-weight:normal;font-style:italic;color:#b0b0b0}'
      + '.foto{width:30mm;height:40mm;border:1px solid #888;display:flex;align-items:center;justify-content:center;text-align:center;font-size:11px;color:#888;flex-shrink:0}'
      + '.ft{position:absolute;left:20mm;right:20mm;bottom:10mm;text-align:center;font-size:9px;color:#999;border-top:1px solid #ddd;padding-top:5px}'
      + '@media print{body{background:#fff}.page{margin:0}}';
    // dicetak lewat iframe tersembunyi: tidak butuh pop-up, dan kotak konfirmasi tidak ikut terblokir
    var lama = document.getElementById('idpFrame'); if (lama) lama.remove();
    var fr = document.createElement('iframe');
    fr.id = 'idpFrame';
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(fr);
    var fd = fr.contentWindow.document;
    fd.open();
    fd.write('<!doctype html><html><head><meta charset="utf-8"><title>'+escH(judul)+'</title><style>'+css+'</style></head><body>'+halaman+'</body></html>');
    fd.close();
    var titleAsli = document.title;
    document.title = judul; // nama file PDF mengikuti judul ini
    var pulih = function(){ document.title = titleAsli; };
    fr.contentWindow.onafterprint = function(){ pulih(); setTimeout(function(){ fr.remove(); }, 1000); };
    setTimeout(function(){
      try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e2) { pulih(); alert('Gagal membuka dialog cetak: ' + e2.message); }
      setTimeout(pulih, 60000);
    }, 500);
  } catch (e) { console.error('simpanIdentitasPdf:', e); alert('Error: ' + e.message); }
}


// ============================================
// CETAK / SIMPAN PDF KALDIK (A4, keterangan lengkap)
// ============================================
async function cetakKaldikPdf() {
  try {
    var filterEl = document.getElementById('filterSemesterKaldik');
    var sem = filterEl ? filterEl.value : '';
    var q = db.from('kaldik').select('*').order('tanggal_mulai', {ascending:true});
    if (typeof activeProgramId !== 'undefined' && activeProgramId) q = q.eq('program_id', activeProgramId);
    if (sem) q = q.eq('semester', sem);
    var r = await q;
    if (r.error) { alert('❌ Gagal membaca kaldik: ' + r.error.message); return; }
    var data = r.data || [];
    if (!data.length) { alert('Belum ada event kaldik untuk dicetak.'); return; }

    var namaProg = 'Mandarin';
    try {
      if (typeof activeProgramId !== 'undefined' && activeProgramId) {
        var pr = (await db.from('program').select('*').eq('id', activeProgramId).maybeSingle()).data;
        if (pr) namaProg = pr.nama || pr.nama_program || namaProg;
      }
    } catch (e0) {}

    var fmt = function(v){ return v ? new Date(v + (String(v).length <= 10 ? 'T00:00:00' : '')).toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}) : ''; };
    var rentang = function(k){
      var a = fmt(k.tanggal_mulai), b = fmt(k.tanggal_selesai);
      if (!a) return '—';
      return (!b || b === a) ? a : a + ' – ' + b;
    };
    // kelompokkan per semester (urutan sesuai tanggal)
    var grup = [], idx = {};
    data.forEach(function(k){
      var key = k.semester || '-';
      if (idx[key] === undefined) { idx[key] = grup.length; grup.push({ sem: key, items: [] }); }
      grup[idx[key]].items.push(k);
    });
    var baris = grup.map(function(g){
      var no = 0;
      return '<tr class="sem"><td colspan="4">Semester ' + escH(g.sem) + '</td></tr>' + g.items.map(function(k){
        no++;
        return '<tr><td class="n">' + no + '</td><td class="j">' + escH(k.judul) + '</td><td class="t">' + escH(rentang(k)) + '</td><td class="k">' + (k.keterangan ? escH(k.keterangan) : '') + '</td></tr>';
      }).join('');
    }).join('');

    var cetak = new Date().toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});
    var judul = 'Kaldik_' + (sem ? String(sem).replace(/[^A-Za-z0-9]+/g,'_') : 'Semua_Semester');
    var css = '@page{size:A4 portrait;margin:15mm 14mm}*{box-sizing:border-box;margin:0;padding:0}'
      + 'body{font-family:"Times New Roman","Noto Serif CJK SC","Microsoft YaHei",serif;color:#222}'
      + '.hdr{border-bottom:3px double #b01020;padding-bottom:8px;margin-bottom:10px}.hdr h1{font-size:18px;color:#b01020}.hdr p{font-size:12px;color:#555;margin-top:2px}'
      + '.judul{text-align:center;font-size:20px;font-weight:bold;letter-spacing:1px;margin:8px 0 2px}.sub{text-align:center;font-size:13px;color:#555;margin-bottom:12px}'
      + 'table{width:100%;border-collapse:collapse;font-size:12px}th{background:#b01020;color:#fff;padding:7px 6px;text-align:left;border:1px solid #b01020}'
      + 'td{padding:6px;border:1px solid #ccc;vertical-align:top}tr{page-break-inside:avoid}'
      + 'td.n{width:8mm;text-align:center}td.j{width:34%;font-weight:bold}td.t{width:26%;white-space:nowrap}td.k{white-space:pre-wrap;color:#333}'
      + 'tr.sem td{background:#fef3c7;color:#92400e;font-weight:bold;font-size:13px}'
      + '.ft{margin-top:12px;font-size:10px;color:#888;text-align:center}';
    var html = '<div class="hdr"><h1>BIMBEL BUDHI MAKMUR ' + escH(String(namaProg).toUpperCase()) + '</h1><p>興毅南興山口洋補習所</p></div>'
      + '<div class="judul">KALENDER PENDIDIKAN</div><div class="sub">' + (sem ? 'Semester ' + escH(sem) : 'Semua Semester') + '</div>'
      + '<table><thead><tr><th>No</th><th>Kegiatan</th><th>Tanggal</th><th>Keterangan</th></tr></thead><tbody>' + baris + '</tbody></table>'
      + '<div class="ft">Dicetak ' + cetak + ' · Bimbel Budhi Makmur ' + escH(namaProg) + '</div>';

    var lama = document.getElementById('kdFrame'); if (lama) lama.remove();
    var fr = document.createElement('iframe');
    fr.id = 'kdFrame';
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(fr);
    var fd = fr.contentWindow.document;
    fd.open();
    fd.write('<!doctype html><html><head><meta charset="utf-8"><title>' + escH(judul) + '</title><style>' + css + '</style></head><body>' + html + '</body></html>');
    fd.close();
    var titleAsli = document.title;
    document.title = judul;
    var pulih = function(){ document.title = titleAsli; };
    fr.contentWindow.onafterprint = function(){ pulih(); setTimeout(function(){ fr.remove(); }, 1000); };
    setTimeout(function(){
      try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e2) { pulih(); alert('Gagal membuka dialog cetak: ' + e2.message); }
      setTimeout(pulih, 60000);
    }, 500);
  } catch (e) { console.error('cetakKaldikPdf:', e); alert('Error: ' + e.message); }
}

// ============================================
// SEMESTER BARU — pendaftar kelas semester depan (belum resmi terdata)
// ============================================
async function updateBadgeSemesterBaru() {
  try {
    var q = db.from('pendaftaran').select('*',{count:'exact',head:true}).eq('status','pending').or('semester_baru.eq.false,pembayaran_ok.eq.false');
    if (activeProgramId) q = q.eq('program_id', activeProgramId);
    var r = await q; var n = r.count || 0;
    var el = document.getElementById('badgeSemBaru');
    if (el) { el.textContent = n; el.style.display = n ? '' : 'none'; }
  } catch(e) {}
}

var semBaruGroups = [];
async function loadSemesterBaru() {
  var box = document.getElementById('semBaruBox');
  if (!box) return;
  try {
    try { await db.rpc('aktifkan_kelas_terjadwal'); } catch(e) {}
    var q = db.from('pendaftaran').select('*, kelas:kelas_dipilih(id,kode_kelas,jilid,nama_level,hari_belajar,sesi,is_active,menunggu_semester,periode_mulai_tahun,periode_mulai_semester)')
      .eq('status','pending').eq('semester_baru',true).order('created_at');
    if (activeProgramId) q = q.eq('program_id', activeProgramId);
    var res = await q;
    if (res.error) { box.innerHTML = '<div style="padding:24px;color:#dc2626">Error: '+res.error.message+'<br>(Sudah menjalankan fitur_semester_baru.sql?)</div>'; return; }
    var data = res.data || [];
    var map = {};
    data.forEach(function(d){ if(!d.kelas) return; (map[d.kelas.id] = map[d.kelas.id] || {kelas:d.kelas, list:[]}).list.push(d); });
    semBaruGroups = Object.keys(map).map(function(k){return map[k];});
    semBaruGroups.sort(function(a,b){
      var ka=(a.kelas.hari_belajar||'')+'|'+(a.kelas.sesi||'')+'|'+a.kelas.kode_kelas, kb=(b.kelas.hari_belajar||'')+'|'+(b.kelas.sesi||'')+'|'+b.kelas.kode_kelas;
      return ka<kb?-1:ka>kb?1:0;
    });
    var siap = semBaruGroups.filter(function(g){return g.kelas.is_active && !g.kelas.menunggu_semester;});
    var totalSiap = siap.reduce(function(a,g){return a+g.list.length;},0);
    var showM = isMandarinActive();
    var html = '';
    if (totalSiap) html += '<div style="margin-bottom:14px"><button class="btn btn-success" onclick="aktifkanSemuaSemesterBaru()">⚡ Masukkan SEMUA yang siap ('+totalSiap+' murid)</button></div>';
    if (!semBaruGroups.length) html = '<div style="text-align:center;padding:48px;color:#6b7280">Belum ada pendaftar kelas semester baru.</div>';
    semBaruGroups.forEach(function(g){
      var k = g.kelas, ready = k.is_active && !k.menunggu_semester;
      var lvl = (typeof kelasLevelLabel==='function') ? kelasLevelLabel(k) : '';
      html += '<div class="table-wrap" style="margin-bottom:18px"><div style="padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;border-bottom:1px solid #e5e7eb">'
        +'<div style="flex:1;min-width:200px"><strong style="font-family:monospace;font-size:15px">'+k.kode_kelas+'</strong>'+(lvl?' <span style="color:#6b7280">— '+lvl+'</span>':'')
        +'<div style="font-size:12px;color:#6b7280">Jadwal: '+(k.hari_belajar||'')+' '+(k.sesi||'')+' · Mulai '+k.periode_mulai_tahun+' Sem '+k.periode_mulai_semester+'</div></div>'
        +(ready ? '<span class="badge badge-green">✅ Kelas sudah aktif</span>' : '<span class="badge badge-yellow">🕒 Menunggu semester dimulai</span>')
        +(ready ? '<button class="btn btn-success" onclick="aktifkanGrupSemesterBaru(\''+k.id+'\')">▶ Masukkan '+g.list.length+' murid ke kelas</button>' : '<button class="btn btn-secondary" disabled title="Aktif otomatis saat semester dimulai">Belum bisa dimasukkan</button>')
        +'</div><table class="table"><thead><tr><th>Nama</th>'+(showM?'<th>Nama Mandarin</th>':'')+'<th>HP Ortu</th><th>Daftar</th><th></th></tr></thead><tbody>';
      g.list.forEach(function(d){
        html += '<tr><td><strong>'+(d.nama_lengkap||'')+'</strong></td>'+(showM?'<td style="color:#6b7280">'+(d.nama_mandarin||'—')+'</td>':'')
          +'<td>'+(d.telepon_ortu||'—')+'</td><td>'+(d.created_at?new Date(d.created_at).toLocaleDateString('id-ID'):'—')+'</td>'
          +'<td><button class="btn-icon" onclick="showDetailDaftar(\''+d.id+'\')">👁</button> <button class="btn btn-danger btn-sm" onclick="hapusSemBaru(\''+d.id+'\',\''+(d.nama_lengkap||'').replace(/[\'\\]/g,'')+'\')">🗑️</button></td></tr>';
      });
      html += '</tbody></table></div>';
    });
    box.innerHTML = html;
    updateBadgeSemesterBaru();
  } catch(e) { console.error('loadSemesterBaru:',e); box.innerHTML = '<div style="padding:24px;color:#dc2626">Error: '+e.message+'</div>'; }
}

async function hapusSemBaru(id, nama) {
  if (!confirm('Hapus pendaftaran "'+nama+'"?\n\n⚠️ Catatan pendaftaran ini akan hilang dan tidak ada lagi yang menunjuk ke file bukti bayarnya (file masih tersimpan, tapi tidak tersambung ke siapa pun).')) return;
  var r = await db.from('pendaftaran').delete().eq('id', id);
  if (r.error) { alert('Gagal: '+r.error.message); return; }
  loadSemesterBaru();
}

async function aktifkanGrupSemesterBaru(kelasId) {
  var g = semBaruGroups.find(function(x){return x.kelas.id===kelasId;});
  if (!g) return;
  if (!confirm('Masukkan '+g.list.length+' murid ke kelas '+g.kelas.kode_kelas+'?\n\nMereka langsung resmi terdata, tagihan masuk Bendahara, dan tercatat di periode '+g.kelas.periode_mulai_tahun+' Sem '+g.kelas.periode_mulai_semester+'.')) return;
  var msg = await prosesGrupSemesterBaru([g]);
  alert(msg);
  await loadSemesterBaru(); await loadStats(); await updateBadgePlacement();
}
async function aktifkanSemuaSemesterBaru() {
  var siap = semBaruGroups.filter(function(g){return g.kelas.is_active && !g.kelas.menunggu_semester;});
  var tot = siap.reduce(function(a,g){return a+g.list.length;},0);
  if (!tot) return;
  if (!confirm('Masukkan SEMUA '+tot+' murid dari '+siap.length+' kelas yang sudah aktif?')) return;
  var msg = await prosesGrupSemesterBaru(siap);
  alert(msg);
  await loadSemesterBaru(); await loadStats(); await updateBadgePlacement();
}

async function prosesGrupSemesterBaru(groups) {
  var userId = (await db.auth.getUser()).data.user.id;
  var ok = 0, gagal = [], tagGagal = 0, dupLewat = [];
  var semua = [];
  groups.forEach(function(g){ g.list.forEach(function(d){ semua.push({d:d, k:g.kelas}); }); });
  // cek nama kembar yang sudah aktif — tanya sekali
  var kembar = [];
  for (var i=0;i<semua.length;i++) {
    var dup=(await db.from('siswa').select('id').ilike('nama_lengkap',semua[i].d.nama_lengkap).eq('status',true)).data||[];
    if (dup.length) kembar.push(semua[i]);
  }
  var lewati = [];
  if (kembar.length) {
    var lanjutDup = confirm('⚠️ Nama berikut sudah ada sebagai murid AKTIF:\n• '+kembar.map(function(x){return x.d.nama_lengkap;}).join('\n• ')+'\n\nOK = tetap daftarkan (murid berbeda)\nBatal = lewati nama-nama ini');
    if (!lanjutDup) lewati = kembar.map(function(x){return x.d.id;});
  }
  for (var j=0;j<semua.length;j++) {
    var it = semua[j], d = it.d, k = it.k;
    if (lewati.indexOf(d.id)>=0) { dupLewat.push(d.nama_lengkap); continue; }
    try {
      var noInduk = await generateNomorInduk(currentProgramPrefix()+'S');
      var sr = await db.from('siswa').insert({
        nomor_induk:noInduk,nama_lengkap:d.nama_lengkap,nama_mandarin:d.nama_mandarin||null,
        tempat_lahir:d.tempat_lahir,tanggal_lahir:d.tanggal_lahir,alamat:d.alamat,
        telepon:d.telepon,telepon_ortu:d.telepon_ortu,
        tanggal_join:new Date().toISOString().split('T')[0],status:true,
        periode_daftar_tahun:k.periode_mulai_tahun,periode_daftar_semester:k.periode_mulai_semester
      }).select().single();
      if (sr.error) { gagal.push(d.nama_lengkap+' ('+sr.error.message+')'); continue; }
      var en = await db.from('enrollment').insert({siswa_id:sr.data.id,kelas_id:k.id,tahun_ajaran_id:tahunAjaranId,is_active:true});
      if (en.error) { await db.from('siswa').delete().eq('id',sr.data.id); gagal.push(d.nama_lengkap+' ('+en.error.message+')'); continue; }
      var inf = await terbitkanTagihanPendaftaran(sr.data.id, k.id);
      if (inf.indexOf('gagal dibuat')>=0) tagGagal++;
      await db.from('pendaftaran').update({status:'approved',diproses_oleh:userId,waktu_proses:new Date().toISOString(),siswa_id:sr.data.id}).eq('id',d.id);
      ok++;
    } catch(e) { gagal.push(d.nama_lengkap+' ('+e.message+')'); }
  }
  var m = '✅ '+ok+' murid resmi masuk kelas & terdata.\n🧾 Tagihan pendaftaran masuk ke Bendahara.';
  if (tagGagal) m += '\n⚠️ '+tagGagal+' murid tagihannya gagal dibuat (cek Bendahara).';
  if (dupLewat.length) m += '\n⏭ Dilewati (nama kembar): '+dupLewat.join(', ');
  if (gagal.length) m += '\n❌ Gagal:\n• '+gagal.join('\n• ');
  return m;
}

// ============================================
// PLACEMENT — calon murid yang levelnya belum punya kelas
// ============================================
var allPlacement = [], kelasPlacementOpts = [];

async function updateBadgePlacement() {
  try {
    var q = db.from('placement').select('*',{count:'exact',head:true}).eq('status','menunggu');
    if (activeProgramId) q = q.eq('program_id', activeProgramId);
    var r = await q;
    var b = document.getElementById('badgePlacement');
    if (!b) return;
    var n = r.count || 0;
    b.textContent = n; b.style.display = n ? '' : 'none';
  } catch(e) {}
}

async function loadPlacement() {
  try {
    var st = document.getElementById('filterStatusPlacement').value || 'menunggu';
    var q = db.from('placement').select('*, siswa:siswa_id(id,nomor_induk,nama_lengkap,nama_mandarin,status,periode_daftar_tahun,periode_daftar_semester), kelas:kelas_tujuan(kode_kelas)').eq('status', st).order('created_at',{ascending:true});
    if (activeProgramId) q = q.eq('program_id', activeProgramId);
    var res = await q;
    if (res.error) throw new Error(res.error.message);
    allPlacement = res.data || [];

    var kq = db.from('kelas').select('id,kode_kelas,jilid,nama_level,program_id,enrollment(is_active,siswa:siswa_id(status))').eq('is_active',true).order('kode_kelas');
    if (activeProgramId) kq = kq.eq('program_id', activeProgramId);
    kelasPlacementOpts = (await kq).data || [];
    renderPlacement();
    updateBadgePlacement();
  } catch(e) {
    console.error('loadPlacement:', e);
    document.getElementById('tablePlacement').innerHTML = '<tr><td colspan="6" style="text-align:center;padding:30px;color:#b01020">Error: '+e.message+' (sudah jalankan fitur_placement.sql & fitur_periode_pendaftaran.sql?)</td></tr>';
  }
}

// Admin menentukan periode pendaftaran calon murid placement (tersimpan langsung di data murid)
async function simpanPeriodePlacement(plId) {
  var p = allPlacement.find(function(x){return x.id===plId;});
  if (!p) return;
  var t = parseInt(document.getElementById('plPdT_'+plId).value), sm = parseInt(document.getElementById('plPdS_'+plId).value);
  if (!t || t < 2000 || t > 2100) { alert('Tahun tidak valid.'); return; }
  var er = (await db.from('siswa').update({periode_daftar_tahun:t,periode_daftar_semester:sm}).eq('id',p.siswa_id)).error;
  if (er) { alert('Gagal simpan periode: '+er.message+'\n(Sudah menjalankan fitur_periode_pendaftaran.sql?)'); return; }
  p.siswa.periode_daftar_tahun = t; p.siswa.periode_daftar_semester = sm;
}

function renderPlacement() {
  var tbody = document.getElementById('tablePlacement');
  var q = (document.getElementById('searchPlacement').value||'').toLowerCase();
  var st = document.getElementById('filterStatusPlacement').value || 'menunggu';
  var list = allPlacement.filter(function(p){
    return p.siswa && ((p.siswa.nama_lengkap||'').toLowerCase().indexOf(q)>=0 || (p.siswa.nama_mandarin||'').toLowerCase().indexOf(q)>=0);
  });
  if (!list.length) { tbody.innerHTML='<tr><td colspan="6" style="text-align:center;padding:40px;color:#6b7280">'+(st==='menunggu'?'Tidak ada calon murid yang menunggu penempatan':'Belum ada riwayat')+'</td></tr>'; return; }
  var html = '';
  list.forEach(function(p){
    var s = p.siswa;
    var nm = s.nama_mandarin ? ' <span style="color:#9ca3af;font-size:12px">'+s.nama_mandarin+'</span>' : '';
    var tgl = p.created_at ? new Date(p.created_at).toLocaleDateString('id-ID') : '—';
    var aksi;
    if (p.status === 'selesai') {
      aksi = '<span class="badge badge-green">→ '+(p.kelas ? p.kelas.kode_kelas : 'kelas dihapus')+'</span>';
    } else {
      var opts = '<option value="">-- Pilih Kelas --</option>';
      kelasPlacementOpts.forEach(function(k){
        var cnt = (k.enrollment||[]).filter(function(e){return e.is_active && e.siswa && e.siswa.status !== false;}).length;
        var lvl = kelasLevelLabel(k);
        opts += '<option value="'+k.id+'">'+k.kode_kelas+(lvl?' — '+lvl:'')+' ('+cnt+' murid)</option>';
      });
      aksi = '<select id="plKelas_'+p.id+'" style="font-size:12px;padding:4px 8px;border:1px solid #e5e7eb;border-radius:6px;min-width:200px">'+opts+'</select> '
        +'<button class="btn btn-success btn-sm" onclick="arahkanPlacement(\''+p.id+'\')">✓ Arahkan</button>';
    }
    var pnPl = periodeNow();
    var pdT = s.periode_daftar_tahun || pnPl.tahun, pdS = s.periode_daftar_semester || pnPl.semester;
    var periodeCell = (p.status === 'selesai')
      ? '<span style="font-size:12px">'+pdT+' Sem '+pdS+'</span>'
      : '<div style="display:flex;gap:4px;white-space:nowrap"><input type="number" id="plPdT_'+p.id+'" value="'+pdT+'" style="width:72px;font-size:12px;padding:4px 6px;border:1px solid #e5e7eb;border-radius:6px" onchange="simpanPeriodePlacement(\''+p.id+'\')">'
        +'<select id="plPdS_'+p.id+'" style="font-size:12px;padding:4px 6px;border:1px solid #e5e7eb;border-radius:6px" onchange="simpanPeriodePlacement(\''+p.id+'\')"><option value="1"'+(pdS==1?' selected':'')+'>Sem 1</option><option value="2"'+(pdS==2?' selected':'')+'>Sem 2</option></select></div>';
    aksi += ' <button class="btn btn-danger btn-sm" onclick="hapusPlacement(\''+p.id+'\')">🗑️</button>';
    html += '<tr>'
      +'<td style="font-family:monospace">'+s.nomor_induk+'</td>'
      +'<td><strong>'+s.nama_lengkap+'</strong>'+nm+'</td>'
      +'<td>'+(p.level_diinginkan||'<span style="color:#9ca3af">—</span>')+'</td>'
      +'<td>'+tgl+'</td>'
      +'<td>'+periodeCell+'</td>'
      +'<td>'+aksi+'</td></tr>';
  });
  tbody.innerHTML = html;
}

async function hapusPendaftaran(id, nama) {
  if (!confirm('Hapus data pendaftaran "'+nama+'"?\n\nHanya baris pendaftaran (dan file bukti bayarnya) yang dihapus. Kalau sudah disetujui, data murid di Data Murid tidak ikut terhapus.')) return;
  try {
    var d = (await db.from('pendaftaran').select('bukti_bayar_url').eq('id',id).maybeSingle()).data;
    if (d && d.bukti_bayar_url) { try { await db.storage.from('bukti-bayar').remove([d.bukti_bayar_url]); } catch(fe) {} }
    var er = (await db.from('pendaftaran').delete().eq('id',id)).error;
    if (er) { alert('❌ Gagal hapus: '+er.message); return; }
    await loadPendaftaran(); await loadStats(); await updateBadgePlacement();
  } catch(e) { alert('❌ Error: '+e.message); }
}


// Batalkan persetujuan pendaftaran yang salah pencet: murid, enrollment, tagihan & pemasukan yang
// terbentuk dari persetujuan itu dihapus, lalu pendaftaran kembali ke 'pending'.
// DITOLAK otomatis kalau murid sudah punya nilai / absensi / iuran (data nyata) supaya tidak hilang.
async function batalkanPersetujuan(id) {
  try {
    var d = (await db.from('pendaftaran').select('id,nama_lengkap,status,siswa_id').eq('id', id).single()).data;
    if (!d || d.status !== 'approved') { alert('Pendaftaran ini tidak berstatus disetujui.'); return; }
    var sid = d.siswa_id;
    if (sid) {
      var cnt = async function(tbl){ var r = await db.from(tbl).select('id',{count:'exact',head:true}).eq('siswa_id',sid); return r.error ? -1 : (r.count||0); };
      var nNilai = await cnt('nilai_detail'), nAbs = await cnt('absensi'), nIuran = await cnt('iuran');
      if (nNilai < 0 || nAbs < 0 || nIuran < 0) { alert('❌ Gagal memeriksa data murid. Dibatalkan, tidak ada yang berubah.'); return; }
      if (nNilai + nAbs + nIuran > 0) {
        alert('⛔ Tidak bisa dibatalkan otomatis.\n\n'+d.nama_lengkap+' sudah punya data: '+nNilai+' nilai, '+nAbs+' absensi, '+nIuran+' iuran.\nMenghapusnya akan menghilangkan data tersebut.\n\nJika murid memang harus keluar, gunakan menu Data Murid (nonaktifkan).');
        return;
      }
    }
    if (!confirm('↩ BATALKAN persetujuan "'+d.nama_lengkap+'"?\n\n'+(sid ? 'Data murid, kelas, tagihan dan pemasukan pendaftarannya akan DIHAPUS, lalu pendaftaran kembali ke status menunggu.' : 'Pendaftaran kembali ke status menunggu.'))) return;
    if (!confirm('Yakin? Konfirmasi terakhir untuk membatalkan "'+d.nama_lengkap+'".')) return;

    if (sid) {
      var tg = (await db.from('tagihan').select('id,transaksi_id').eq('siswa_id', sid)).data || [];
      var trxIds = tg.map(function(x){return x.transaksi_id;}).filter(Boolean);
      var steps = [
        function(){ return db.from('tagihan').delete().eq('siswa_id', sid); },
        function(){ return trxIds.length ? db.from('transaksi').delete().in('id', trxIds) : {error:null}; },
        function(){ return db.from('placement').delete().eq('siswa_id', sid); },
        function(){ return db.from('enrollment').delete().eq('siswa_id', sid); },
        function(){ return db.from('pendaftaran').update({siswa_id:null}).eq('id', id); },
        function(){ return db.from('siswa').delete().eq('id', sid); }
      ];
      for (var i = 0; i < steps.length; i++) {
        var er = (await steps[i]()).error;
        if (er) { alert('❌ Gagal di langkah '+(i+1)+': '+er.message+'\n\nPeriksa Data Murid / Tagihan lalu coba lagi.'); await loadPendaftaran(); return; }
      }
    }
    var up = (await db.from('pendaftaran').update({status:'pending', diproses_oleh:null, waktu_proses:null}).eq('id', id)).error;
    if (up) { alert('❌ Gagal mengembalikan ke pending: '+up.message); return; }
    closeModal('modalDetailDaftar');
    alert('✅ Persetujuan dibatalkan. Pendaftaran kembali ke status menunggu.');
    await loadPendaftaran(); await loadStats(); await updateBadgePlacement();
  } catch(e) { console.error('batalkanPersetujuan:', e); alert('❌ Error: '+e.message); }
}

async function hapusPlacement(plId) {
  var p = allPlacement.find(function(x){return x.id===plId;});
  if (!p) return;
  var nama = p.siswa ? p.siswa.nama_lengkap : '';
  var hapusSiswa = false;
  if (p.status === 'menunggu') {
    if (!confirm('Hapus "'+nama+'" dari PLACEMENT?\n\nData calon murid ini ikut dihapus permanen (cocok untuk pendaftaran yang batal atau data testing).')) return;
    hapusSiswa = true;
  } else {
    if (!confirm('Hapus riwayat PLACEMENT "'+nama+'"?\n\nMurid tetap ada di kelasnya, hanya catatan riwayat ini yang dihapus.')) return;
  }
  try {
    var er = (await db.from('placement').delete().eq('id',plId)).error;
    if (er) throw new Error(er.message);
    if (hapusSiswa && p.siswa_id) {
      var enr = (await db.from('enrollment').select('id').eq('siswa_id',p.siswa_id).limit(1)).data || [];
      if (!enr.length) {
        await db.from('iuran').delete().eq('siswa_id',p.siswa_id);
        var e2 = (await db.from('siswa').delete().eq('id',p.siswa_id)).error;
        if (e2) throw new Error('Hapus data murid: '+e2.message);
      }
    }
    await loadPlacement(); await loadStats();
  } catch(e) { console.error('hapusPlacement:',e); alert('❌ Error: '+e.message); }
}

async function arahkanPlacement(plId) {
  var p = allPlacement.find(function(x){return x.id===plId;});
  if (!p) return;
  var sel = document.getElementById('plKelas_'+plId);
  var kelasId = sel ? sel.value : '';
  if (!kelasId) { alert('Pilih kelas tujuan dulu!'); return; }
  if (!confirm('Arahkan '+p.siswa.nama_lengkap+' ke kelas '+sel.options[sel.selectedIndex].text+'?')) return;
  try {
    var inT = document.getElementById('plPdT_'+plId), inS = document.getElementById('plPdS_'+plId);
    if (inT && inS && parseInt(inT.value)) {
      var erP = (await db.from('siswa').update({periode_daftar_tahun:parseInt(inT.value),periode_daftar_semester:parseInt(inS.value)}).eq('id',p.siswa_id)).error;
      if (erP) throw new Error('Periode: '+erP.message);
    }
    var ins = await db.from('enrollment').insert({siswa_id:p.siswa_id,kelas_id:kelasId,tahun_ajaran_id:tahunAjaranId,is_active:true});
    if (ins.error) throw new Error('Enrollment: '+ins.error.message);
    var up = await db.from('placement').update({status:'selesai',kelas_tujuan:kelasId,selesai_at:new Date().toISOString()}).eq('id',plId);
    if (up.error) throw new Error('Placement: '+up.error.message);
    var infoTg = await terbitkanTagihanPendaftaran(p.siswa_id, kelasId);
    alert('✅ '+p.siswa.nama_lengkap+' sudah masuk kelas. Murid kini tampil di Data Murid dan dashboard guru.'+infoTg);
    await loadPlacement(); await loadStats();
  } catch(e) { console.error('arahkanPlacement:',e); alert('Error: '+e.message); }
}

// ============================================
// RE-REGISTER — hanya murid AKTIF, fix enrollment
// ============================================
async function loadRR() {
  try {
    // Load semua kelas aktif untuk dropdown penempatan
    var kelasResQ = db.from('kelas')
      .select('id,kode_kelas,jilid,nama_level,hari_belajar,sesi,guru:guru_id(nama_lengkap),is_active,program_id,enrollment(id,siswa_id,is_active,siswa:siswa_id(status))')
      .eq('is_active', true)
      .order('jilid').order('kode_kelas');
    if (typeof activeProgramId !== 'undefined' && activeProgramId) kelasResQ = kelasResQ.eq('program_id', activeProgramId);
    var kelasRes = await kelasResQ;
    allKelasRR = kelasRes.data || [];
    // Kelas semester depan (menunggu) — hanya dipakai sbg tujuan pengarahan murid naik/tinggal
    try {
      var menungguQ = db.from('kelas')
        .select('id,kode_kelas,jilid,nama_level,hari_belajar,sesi,is_active,menunggu_semester,periode_mulai_tahun,periode_mulai_semester,program_id,enrollment(id,siswa_id,is_active,siswa:siswa_id(status))')
        .eq('menunggu_semester', true).order('jilid').order('kode_kelas');
      if (typeof activeProgramId !== 'undefined' && activeProgramId) menungguQ = menungguQ.eq('program_id', activeProgramId);
      var mr = await menungguQ;
      allKelasMenungguRR = mr.error ? [] : (mr.data || []);
    } catch(_e) { allKelasMenungguRR = []; }

    // Load semua siswa aktif beserta enrollment
    var res = await db.from('siswa')
      .select('*, enrollment(is_active,kelas:kelas_id(id,kode_kelas,jilid,program_id,menunggu_semester,guru:guru_id(nama_lengkap)))')
      .eq('status',true).order('nomor_induk');
    var siswaAll = res.data || [];
    if (typeof activeProgramId !== 'undefined' && activeProgramId) {
      siswaAll = siswaAll.filter(function(s){
        var ae=null;
        if(s.enrollment){for(var ei=0;ei<s.enrollment.length;ei++){if(s.enrollment[ei].is_active){ae=s.enrollment[ei];break;}}}
        return ae && ae.kelas && ae.kelas.program_id===activeProgramId;
      });
    }
    allSiswaRR = siswaAll;

    // Load hantei (判定) dari tabel penilaian_perilaku — ambil kolom hantei
    // Kita load semua hantei yang ada, map by siswa_id (ambil yg terbaru)
    var hanteiRes = await db.from('penilaian_perilaku')
      .select('siswa_id, hantei, semester, updated_at')
      .not('hantei', 'is', null)
      .order('updated_at', { ascending: false });
    hanteiMap = {};
    (hanteiRes.data || []).forEach(function(h) {
      if (!hanteiMap[h.siswa_id]) hanteiMap[h.siswa_id] = h.hantei;
    });

    filterRR();

    // Populate filter kelas
    var kelasSet = {};
    allSiswaRR.forEach(function(s) {
      var ae=null;
      if(s.enrollment){for(var ei=0;ei<s.enrollment.length;ei++){if(s.enrollment[ei].is_active){ae=s.enrollment[ei];break;}}}
      if (ae && ae.kelas) kelasSet[ae.kelas.kode_kelas] = true;
    });
    var kelasOpts = '<option value="">Semua Kelas</option>';
    Object.keys(kelasSet).sort().forEach(function(k) {
      kelasOpts += '<option value="'+k+'">'+k+'</option>';
    });
    var fk = document.getElementById('filterKelasRR');
    if (fk) fk.innerHTML = kelasOpts;
  } catch(e) { console.error('loadRR:',e); }
}

function renderRR(list) {
  var tbody=document.getElementById('tableRR');
  var showPenentuan = isMandarinActive();
  var thP = document.getElementById('thPenentuanRR');
  if (thP) thP.style.display = showPenentuan ? '' : 'none';
  if (!list.length) { tbody.innerHTML='<tr><td colspan="'+(showPenentuan?6:5)+'" style="text-align:center;padding:40px;color:#6b7280">Tidak ada murid pada filter ini</td></tr>'; return; }
  var html='';
  for (var i=0;i<list.length;i++) {
    var s=list[i];
    var ae=null;
    if(s.enrollment){for(var ei=0;ei<s.enrollment.length;ei++){if(s.enrollment[ei].is_active){ae=s.enrollment[ei];break;}}}
    var kelas=ae?ae.kelas:null;
    var currentJilid=kelas?kelas.jilid:(s.tingkat_jilid||1);
    var nm=s.nama_mandarin?' <span style="color:#9ca3af;font-size:12px">'+s.nama_mandarin+'</span>':'';

    // Hantei badge dari guru
    var hantei = hanteiMap ? (hanteiMap[s.id] || '') : '';
    var hanteiCell;
    if (hantei === '\u5347\u73ED') {
      hanteiCell = '<span style="display:inline-block;padding:3px 10px;border-radius:12px;background:#dcfce7;color:#16a34a;font-weight:700;font-size:13px">\u5347\u73ED Naik</span>';
    } else if (hantei === '\u7559\u73ED') {
      hanteiCell = '<span style="display:inline-block;padding:3px 10px;border-radius:12px;background:#fee2e2;color:#dc2626;font-weight:700;font-size:13px">\u7559\u73ED Tetap</span>';
    } else {
      hanteiCell = '<span style="color:#9ca3af;font-size:12px">Belum ditentukan</span>';
    }

    // Filter kelas berdasarkan hantei
    var kelasList = (allKelasRR || []).concat(allKelasMenungguRR || []);
    var filteredKelas;
    if (hantei === '\u5347\u73ED') {
      filteredKelas = kelasList.filter(function(k){ return k.jilid === currentJilid+1; });   // murid naik: ke kelas jilid berikutnya yang SUDAH ada
    } else if (hantei === '\u7559\u73ED') {
      filteredKelas = kelasList.slice();   // murid tinggal: boleh ke SEMUA kelas di list (semua jilid)
    } else {
      filteredKelas = kelasList;
    }

    var kelasOpts = '<option value="">-- Pilih Kelas --</option>';
    filteredKelas.forEach(function(k){
      if ((hantei === '\u7559\u73ED' || hantei === '\u5347\u73ED') && kelas && k.id === kelas.id) return;
      var cnt = k.enrollment ? k.enrollment.filter(function(e){return e.is_active && e.siswa && e.siswa.status !== false;}).length : 0;
      kelasOpts += '<option value="'+k.id+'">'+k.kode_kelas+' · Jilid '+jilidLabel(k.jilid)+(k.menunggu_semester ? ' \uD83D\uDD52 Semester Baru '+k.periode_mulai_tahun+' Sem '+k.periode_mulai_semester : '')+' ('+cnt+' murid)</option>';
    });

    var kelasDropdown;
    if (showPenentuan && kelas && (hantei === '\u5347\u73ED' || hantei === '\u7559\u73ED')) {
      var adaTujuan = filteredKelas.some(function(k){ return k.id !== kelas.id; });
      var naik = (hantei === '\u5347\u73ED');
      kelasDropdown = '<div style="display:flex;flex-direction:column;gap:6px;min-width:190px">'
        + (adaTujuan
            ? '<select onchange="assignKelasInline(\'' + s.id + '\',this)" style="font-size:12px;padding:4px 8px;border:1px solid #e5e7eb;border-radius:6px">' + kelasOpts.replace('-- Pilih Kelas --', naik ? '\u27A1\uFE0F Arahkan ke kelas Jilid '+jilidLabel(currentJilid+1)+'...' : '\u27A1\uFE0F Pindah ke kelas...') + '</select>'
            : '<div style="font-size:12px;color:#b45309;background:#fef3c7;border-radius:6px;padding:4px 8px">'+(naik ? 'Belum ada kelas Jilid '+jilidLabel(currentJilid+1)+'. Buat kelas dulu.' : 'Belum ada kelas tujuan. Buat kelas dulu.')+'</div>')
        + '<div style="display:flex;gap:6px;flex-wrap:wrap">'
        + (naik ? '' : '<button class="btn btn-secondary btn-sm" onclick="tetapDiKelasSama(\'' + s.id + '\')">\u2705 Tetap di kelas yang sama</button>')
        + '<button class="btn btn-secondary btn-sm" onclick="openModalTambahKelas()">\u2795 Buat Kelas</button>'
        + '</div></div>';
    } else {
      kelasDropdown = '<select onchange="assignKelasInline(\'' + s.id + '\',this)" style="font-size:12px;padding:4px 8px;border:1px solid #e5e7eb;border-radius:6px;min-width:140px">' + kelasOpts + '</select>';
    }

    html += '<tr>'
      +'<td style="font-family:monospace">'+s.nomor_induk+'</td>'
      +'<td><strong>'+s.nama_lengkap+'</strong>'+nm+'</td>'
      +'<td style="font-family:monospace">'+(kelas?kelas.kode_kelas:'\u2014')+'</td>'
      +'<td><span class="badge badge-green">Aktif</span></td>'
      +(showPenentuan ? '<td>'+hanteiCell+'</td>' : '')
      +'<td>'+kelasDropdown+'</td>'
      +'</tr>';
  }
  tbody.innerHTML=html;
}

async function assignKelasInline(siswaId, selectEl) {
  var kelasId = selectEl.value;
  if (!kelasId) return;
  var _txt = selectEl.options[selectEl.selectedIndex].text;
  var _wait = _txt.indexOf('\uD83D\uDD52') >= 0;
  if (!confirm('Pindahkan murid ke kelas ' + _txt + '?' + (_wait ? '\n\n\uD83D\uDD52 Ini kelas SEMESTER BARU (belum aktif). Murid langsung keluar dari kelas lamanya dan akan muncul di kelas baru saat kelas itu aktif.' : ''))) {
    selectEl.value = ''; return;
  }
  try {
    // Cek apakah murid ini punya penentuan (hantei) sebelum dipindah
    var hasDetermination = false;
    var { data: hanteiCheck } = await db.from('penilaian_perilaku')
      .select('hantei').eq('siswa_id', siswaId).not('hantei','is',null).limit(1);
    if (hanteiCheck && hanteiCheck.length > 0) hasDetermination = true;

    // Nonaktifkan enrollment lama, set flag has_determination
    var upRes = await db.from('enrollment')
      .update({ is_active: false, has_determination: hasDetermination })
      .eq('siswa_id', siswaId).eq('is_active', true);
    if (upRes.error) throw new Error(upRes.error.message);

    // Buat enrollment baru
    var insRes = await db.from('enrollment').insert({
      siswa_id: siswaId, kelas_id: kelasId,
      tahun_ajaran_id: tahunAjaranId, is_active: true
    });
    if (insRes.error) throw new Error(insRes.error.message);

    // Clear hantei — proses penempatan sudah selesai
    await db.from('penilaian_perilaku').update({ hantei: null }).eq('siswa_id', siswaId);
    // Iuran bulan pertama yang sudah dibayar lewat Daftar Ulang ikut pindah ke kelas baru
    try { await db.from('iuran').update({ kelas_id: kelasId }).eq('siswa_id', siswaId).eq('via_daftar_ulang', true); } catch(_e) {}

    alert('✅ Penempatan kelas berhasil! Murid telah dipindahkan.');
    await loadRR();
    await loadStats();
  } catch(e) { alert('Error: '+e.message); selectEl.value=''; }
}

async function tetapDiKelasSama(siswaId) {
  var s = (allSiswaRR || []).find(function(x){ return x.id === siswaId; });
  var ae = s ? getAktifEnrollmentRR(s) : null;
  var kode = ae && ae.kelas ? ae.kelas.kode_kelas : 'kelas saat ini';
  if (!confirm('Murid ' + (s ? s.nama_lengkap : '') + ' TETAP di kelas ' + kode + '?\n\nMurid tidak dipindah. Penentuan naik/tinggal ditandai selesai.')) return;
  try {
    var r = await db.from('penilaian_perilaku').update({ hantei: null }).eq('siswa_id', siswaId);
    if (r.error) throw new Error(r.error.message);
    await loadRR();
  } catch(e) { alert('Error: ' + e.message); }
}

function getAktifEnrollmentRR(s) {
  if (s.enrollment) { for (var ei=0; ei<s.enrollment.length; ei++) { if (s.enrollment[ei].is_active) return s.enrollment[ei]; } }
  return null;
}

function hanteiTipeRR(s) {
  var ae0 = getAktifEnrollmentRR(s);
  if (ae0 && ae0.kelas && ae0.kelas.menunggu_semester) return 'selesai';   // sudah berada di kelas semester baru
  var h = hanteiMap ? (hanteiMap[s.id] || '') : '';
  if (h === '升班') return 'naik';
  if (h === '留班') return 'tinggal';
  return 'belum';
}

function renderRRSummary() {
  var box = document.getElementById('rrSummary');
  if (!box) return;
  if (!isMandarinActive()) { box.innerHTML = ''; return; }
  var c = {naik:0, tinggal:0, belum:0, selesai:0}, kelasNaik = {};
  allSiswaRR.forEach(function(s){
    var t = hanteiTipeRR(s); c[t]++;
    if (t === 'naik') { var ae = getAktifEnrollmentRR(s); if (ae && ae.kelas) kelasNaik[ae.kelas.id] = true; }
  });
  function card(bg, fg, num, label) {
    return '<div style="background:'+bg+';color:'+fg+';border-radius:10px;padding:10px 16px;min-width:150px"><div style="font-size:22px;font-weight:700">'+num+'</div><div style="font-size:12px">'+label+'</div></div>';
  }
  box.innerHTML = card('#dcfce7','#16a34a',c.naik,'Naik 升班 · perlu diarahkan')
    + card('#fee2e2','#dc2626',c.tinggal,'Tinggal 留班 · perlu diarahkan')
    + card('#f3f4f6','#6b7280',c.belum,'Belum ditentukan guru')
    + card('#e0f2fe','#0369a1',c.selesai,'Sudah di kelas semester baru');
}

function filterRR() {
  var q=document.getElementById('searchRR').value.toLowerCase();
  var mode=document.getElementById('filterStatusRR').value || 'tinggal';
  var kl=document.getElementById('filterKelasRR').value;
  var mandarin = isMandarinActive();
  renderRRSummary();

  var wrap = document.getElementById('rrTableWrap'), naikBox = document.getElementById('rrNaikBox');
  var base = allSiswaRR.filter(function(s){
    var mq=s.nama_lengkap.toLowerCase().indexOf(q)>=0||(s.nama_mandarin||'').toLowerCase().indexOf(q)>=0;
    var ae=getAktifEnrollmentRR(s);
    var mk=kl===''||(ae&&ae.kelas&&ae.kelas.kode_kelas===kl);
    return mq&&mk;
  });

  // Program non-Mandarin tidak punya penentuan 升/留 -> tampilkan semua seperti biasa
  if (!mandarin) { wrap.style.display=''; naikBox.style.display='none'; renderRR(base); return; }

  wrap.style.display = ''; naikBox.style.display = 'none';
  renderRR(base.filter(function(s){ return mode==='all' || hanteiTipeRR(s)===mode; }));
}

// Murid naik: diringkas per KELAS (admin cukup edit detail kelas, bukan memindahkan murid satu-satu)
function renderRRNaik(list) {
  var box = document.getElementById('rrNaikBox');
  var per = {};
  list.forEach(function(s){
    var ae = getAktifEnrollmentRR(s);
    if (!ae || !ae.kelas) return;
    var k = ae.kelas;
    if (!per[k.id]) per[k.id] = {kelas:k, naik:0};
    per[k.id].naik++;
  });
  var tinggalDi = {};
  allSiswaRR.forEach(function(s){
    if (hanteiTipeRR(s)==='tinggal') { var ae=getAktifEnrollmentRR(s); if (ae&&ae.kelas) tinggalDi[ae.kelas.id]=(tinggalDi[ae.kelas.id]||0)+1; }
  });
  var ids = Object.keys(per);
  if (!ids.length) { box.innerHTML = '<div style="text-align:center;padding:40px;color:#6b7280">Belum ada murid yang ditandai naik oleh guru</div>'; return; }
  ids.sort(function(a,b){ return per[a].kelas.kode_kelas < per[b].kelas.kode_kelas ? -1 : 1; });
  var html = '<div class="table-wrap"><table class="table"><thead><tr><th>Kelas</th><th>Jilid Sekarang</th><th>Murid Naik</th><th>Murid Tinggal Masih di Kelas</th><th>Aksi</th></tr></thead><tbody>';
  ids.forEach(function(id){
    var p = per[id], t = tinggalDi[id] || 0;
    html += '<tr><td style="font-family:monospace;font-weight:700">'+p.kelas.kode_kelas+'</td>'
      +'<td>'+jilidLabel(p.kelas.jilid)+'</td>'
      +'<td><span class="badge badge-green">'+p.naik+' murid</span></td>'
      +'<td>'+(t ? '<span class="badge badge-red">'+t+' murid — arahkan dulu</span>' : '<span style="color:#9ca3af">—</span>')+'</td>'
      +'<td><button class="btn btn-primary btn-sm" onclick="editKelasDariRR(\''+id+'\')">✏️ Edit Kelas</button></td></tr>';
  });
  html += '</tbody></table></div><div style="font-size:12px;color:#6b7280;margin-top:8px">Urutan: arahkan dulu murid <b>tinggal kelas</b> ke kelas lain, baru ubah detail kelasnya (jilid/nama) supaya murid naik ikut terbawa.</div>';
  box.innerHTML = html;
}

async function editKelasDariRR(kelasId) {
  try {
    if (!allKelas.some(function(k){return k.id===kelasId;})) await loadKelas();
    if (!allKelas.some(function(k){return k.id===kelasId;})) { alert('Kelas tidak ditemukan.'); return; }
    await openEditKelas(kelasId);
  } catch(e) { alert('Error: '+e.message); }
}



// ============================================
// MERGE KELAS (gabung 2+ kelas dengan jilid sama)
// ============================================
var rrMergePilih = {};

async function loadKenaikanGuruToggle() {
  try {
    var r = await db.from('system_settings').select('value').eq('key','kenaikan_dibuka').maybeSingle();
    var el = document.getElementById('kenaikanGuruBoleh');
    if (el) el.checked = !!(r.data && r.data.value === 'true');
  } catch(e) { console.warn('kenaikan toggle:', e.message); }
}
async function toggleKenaikanGuru(val) {
  var el = document.getElementById('kenaikanGuruBoleh');
  var r = await db.from('system_settings').upsert({ key:'kenaikan_dibuka', value:String(!!val), updated_at:new Date().toISOString() }, { onConflict:'key' });
  if (r.error) { alert('Gagal menyimpan: ' + r.error.message); if (el) el.checked = !val; return; }
  alert(val ? 'Menu PENGATURAN KENAIKAN DIBUKA untuk guru.' : 'Menu PENGATURAN KENAIKAN DITUTUP untuk guru.');
}

function showRRTab(name) {
  ['merge','tinggal'].forEach(function(n){
    var pane = document.getElementById('rrPane_'+n), btn = document.getElementById('rrTabBtn_'+n);
    if (pane) pane.style.display = (n === name) ? '' : 'none';
    if (btn) btn.className = 'btn ' + (n === name ? 'btn-primary' : 'btn-secondary');
  });
  if (name === 'merge') { rrMergePilih = {}; renderMergeRR(); }
  if (name === 'tinggal') { filterRR(); loadKenaikanGuruToggle(); }
  if (name === 'du') renderDU();
}
function tampilkanPaneDU() { var p = document.getElementById('rrPane_du'); if (p) p.style.display = ''; }

// ============================================
// PENDAFTARAN ULANG (checklist Biaya / Buku / Raport)
// ============================================
var duPeriode = { tahun: null, semester: null }, duMap = {}, duUserId = null, duSeq = 0;

async function initDU() {
  var note = '';
  try {
    var r = await db.from('daftar_ulang_pengaturan').select('*').eq('id', 1).maybeSingle();
    if (r.error) throw new Error(r.error.message);
    var p = r.data || {};
    var now = new Date(Date.now() + 7*3600*1000);
    duPeriode.tahun = p.tahun || now.getUTCFullYear();
    duPeriode.semester = p.semester || (now.getUTCMonth() + 1 >= 7 ? 2 : 1);
    document.getElementById('duGuruBoleh').checked = !!p.guru_boleh;
  } catch (e) {
    var now2 = new Date(Date.now() + 7*3600*1000);
    duPeriode.tahun = duPeriode.tahun || now2.getUTCFullYear();
    duPeriode.semester = duPeriode.semester || (now2.getUTCMonth() + 1 >= 7 ? 2 : 1);
    console.warn('initDU:', e.message);
  }
  document.getElementById('duTahun').value = duPeriode.tahun;
  document.getElementById('duSemester').value = String(duPeriode.semester);

  // Dropdown jilid dari kelas aktif
  var grup = {};
  (allKelasMenungguRR || []).forEach(function(k){ var key = kunciLevelRR(k); if (!grup[key]) grup[key] = k; });
  renderDUWarnAdmin();
  var keys = Object.keys(grup).sort(function(a, b){
    var ka = grup[a], kb = grup[b];
    return isMandarinActive() ? (ka.jilid - kb.jilid) : (a < b ? -1 : 1);
  });
  var cur = document.getElementById('duJilid').value;
  document.getElementById('duJilid').innerHTML = '<option value="">-- Pilih Jilid --</option>'
    + keys.map(function(k){ return '<option value="'+k+'"'+(k===cur?' selected':'')+'>'+labelLevelRR(grup[k])+'</option>'; }).join('');
  onDuJilidChange(true);
}

function onDuJilidChange(keepKelas) {
  var key = document.getElementById('duJilid').value;
  var sel = document.getElementById('duKelas');
  var cur = keepKelas === true ? sel.value : '';
  if (!key) { sel.innerHTML = '<option value="">-- Pilih Kelas --</option>'; renderDU(); return; }
  var list = (allKelasMenungguRR || []).filter(function(k){ return kunciLevelRR(k) === key; });
  sel.innerHTML = '<option value="">-- Pilih Kelas --</option><option value="__all__"'+(cur==='__all__'?' selected':'')+'>Semua kelas di jilid ini</option>'
    + list.map(function(k){ return '<option value="'+k.id+'"'+(k.id===cur?' selected':'')+'>'+k.kode_kelas+'</option>'; }).join('');
  renderDU();
}

// Terbitkan tagihan pendaftaran ulang untuk periode aktif -> otomatis muncul di Bendahara
async function terbitkanTagihanDU() {
  if (!allSiswaRR || !allSiswaRR.length) { alert('Belum ada murid aktif.'); return; }
  var items = [], c = { naik: 0, tinggal: 0, belum: 0, lain: 0 };
  allSiswaRR.forEach(function(s){
    var ae = getAktifEnrollmentRR(s);
    if (!ae || !ae.kelas) return;
    var k = ae.kelas, jilid = k.jilid, catatan = null;
    if (jilid !== null && jilid !== undefined) {
      var t = hanteiTipeRR(s);
      if (t === 'naik') { jilid = Math.min(12, Number(jilid) + 1); c.naik++; catatan = '升班 → jilid tujuan'; }
      else if (t === 'tinggal') { c.tinggal++; catatan = '留班 → jilid sama'; }
      else { c.belum++; catatan = 'Penentuan 升/留 belum ada, dihitung jilid saat ini'; }
    } else { c.lain++; }
    items.push({ siswa_id: s.id, kelas: { id: k.id, program_id: k.program_id }, level: { jilid: jilid, nama_level: k.nama_level }, catatan: catatan });
  });
  // nama_level tidak ikut di select loadRR untuk murid: ambil dari allKelasRR
  items.forEach(function(it){
    var kk = (allKelasRR || []).find(function(x){ return x.id === it.kelas.id; });
    if (kk) it.level.nama_level = kk.nama_level;
  });
  var p = duPeriode;
  var pesan = 'TERBITKAN TAGIHAN PENDAFTARAN ULANG\nPeriode: ' + p.tahun + ' Semester ' + p.semester + '\n\nMurid: ' + items.length
    + (c.naik + c.tinggal + c.belum ? '\n• Naik (升班): ' + c.naik + ' → tarif jilid +1\n• Tinggal (留班): ' + c.tinggal + ' → tarif jilid sama\n• Belum ditentukan guru: ' + c.belum + ' → tarif jilid saat ini' : '')
    + '\n\nTagihan langsung muncul di akun Bendahara. Tagihan yang sudah Lunas tidak diubah; yang belum lunas dihitung ulang. Lanjutkan?';
  if (!confirm(pesan)) return;
  try {
    var r = await Tagihan.terbitkanDaftarUlang(items, p);
    alert('✅ Tagihan terbit.\n• Baru: ' + r.baru + '\n• Diperbarui: ' + r.diperbarui + '\n• Sudah lunas (dilewati): ' + r.lunas
      + (r.tanpaTarif.length ? '\n\n⚠️ Tarif belum diatur Bendahara untuk: ' + r.tanpaTarif.join(', ') : ''));
  } catch (e) {
    alert('Gagal menerbitkan tagihan: ' + e.message + '\n\n(Sudah menjalankan fitur_tagihan.sql?)');
  }
}


// Susulkan tagihan pendaftaran untuk murid yang sudah terdaftar SEBELUM fitur tagihan ada
async function susulkanTagihanPendaftaran() {
  var def = new Date(Date.now() + 7*3600*1000 - 45*86400000).toISOString().slice(0,10);
  var since = prompt('Susulkan tagihan pendaftaran untuk murid yang DIDAFTARKAN sejak tanggal (YYYY-MM-DD):', def);
  if (!since) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) { alert('Format tanggal harus YYYY-MM-DD.'); return; }
  try {
    var sr = await db.from('siswa').select('id,nomor_induk,nama_lengkap,created_at,tanggal_join,enrollment(is_active,kelas:kelas_id(id,jilid,nama_level,program_id))')
      .eq('status', true).or('created_at.gte.' + since + 'T00:00:00,tanggal_join.gte.' + since).order('created_at');
    if (sr.error) throw new Error(sr.error.message);
    var kandidat = (sr.data || []).filter(function(s){
      var ae = (s.enrollment || []).find(function(e){ return e.is_active; });
      if (!ae || !ae.kelas) return false;
      return !activeProgramId || ae.kelas.program_id === activeProgramId;
    });
    if (!kandidat.length) { alert('Tidak ada murid aktif yang didaftarkan sejak ' + since + '.'); return; }
    var ids = kandidat.map(function(s){ return s.id; }), sudah = {};
    for (var i = 0; i < ids.length; i += 100) {
      var tg = await db.from('tagihan').select('siswa_id').eq('jenis','pendaftaran').in('siswa_id', ids.slice(i, i + 100));
      if (tg.error) throw new Error(tg.error.message);
      (tg.data || []).forEach(function(x){ sudah[x.siswa_id] = true; });
    }
    var baru = kandidat.filter(function(s){ return !sudah[s.id]; });
    if (!baru.length) { alert('Semua ' + kandidat.length + ' murid sejak ' + since + ' sudah punya tagihan pendaftaran.'); return; }
    var perDef = await Tagihan.periodeAktif();
    function perS(s){ return Tagihan.periodeDariTanggal(s.tanggal_join) || perDef; }
    var daftar = baru.slice(0, 15).map(function(s){ var p = perS(s); return '• ' + s.nama_lengkap + ' → ' + p.tahun + ' Sem ' + p.semester; }).join('\n') + (baru.length > 15 ? '\n… dan ' + (baru.length - 15) + ' lainnya' : '');
    if (!confirm('Terbitkan tagihan pendaftaran untuk ' + baru.length + ' murid?\n(Periode mengikuti Tanggal Join murid)\n\n' + daftar)) return;
    var ctx = { tarif: await Tagihan.muatTarif() }, ok = 0, nol = 0;
    for (var j = 0; j < baru.length; j++) {
      var ae = baru[j].enrollment.find(function(e){ return e.is_active; });
      var r = await Tagihan.terbitkanPendaftaran(baru[j].id, ae.kelas, { tarif: ctx.tarif, tanggal_join: baru[j].tanggal_join || null });
      ok++; if (!r.hasil.total) nol++;
    }
    alert('✅ ' + ok + ' tagihan pendaftaran terbit di Bendahara (periode mengikuti Tanggal Join murid).' + (nol ? '\n⚠️ ' + nol + ' bernilai Rp 0 karena tarif belum diatur di Setting Biaya.' : ''));
  } catch (e) {
    alert('Gagal: ' + e.message + '\n\n(Sudah menjalankan fitur_tagihan.sql?)');
  }
}


async function simpanPengaturanDU() {
  var tahun = parseInt(document.getElementById('duTahun').value);
  var sem = parseInt(document.getElementById('duSemester').value);
  if (!tahun || tahun < 2000) { alert('Isi tahun dengan benar.'); return; }
  var boleh = document.getElementById('duGuruBoleh').checked;
  var r = await db.from('daftar_ulang_pengaturan').upsert({ id: 1, tahun: tahun, semester: sem, guru_boleh: boleh, updated_at: new Date().toISOString() });
  if (r.error) { alert('Gagal simpan: ' + r.error.message + '\n\n(Sudah menjalankan fitur_daftar_ulang.sql?)'); return; }
  duPeriode.tahun = tahun; duPeriode.semester = sem;
  alert('✅ Tersimpan. Periode ' + tahun + ' Semester ' + sem + (boleh ? ' — guru BOLEH mengakses.' : ' — guru TIDAK bisa mengakses.'));
  renderDU();
}

// Murid aktif yang masih di kelas LAMA = belum diarahkan ke kelas semester baru
function renderDUWarnAdmin() {
  var el = document.getElementById('duWarn');
  if (!el) return;
  var baruIds = {}; (allKelasMenungguRR || []).forEach(function(k){ baruIds[k.id] = true; });
  var belum = (allSiswaRR || []).filter(function(s){ var ae = getAktifEnrollmentRR(s); return ae && ae.kelas && !baruIds[ae.kelas.id]; });
  if (!belum.length) { el.innerHTML = ''; return; }
  var perKelas = {};
  belum.forEach(function(s){ var kd = getAktifEnrollmentRR(s).kelas.kode_kelas; perKelas[kd] = (perKelas[kd] || 0) + 1; });
  el.innerHTML = '<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:10px 14px;font-size:13px;color:#9a3412;margin-bottom:12px">⚠️ <b>' + belum.length + ' murid aktif belum diarahkan ke kelas semester baru</b>, jadi belum bisa diproses pendaftaran ulangnya. Selesaikan dulu di menu <b>PENEMPATAN KELAS</b> (nonaktifkan murid yang tidak lanjut).'
    + '<details style="margin-top:4px"><summary style="cursor:pointer">Lihat per kelas</summary><div style="margin-top:4px">' + Object.keys(perKelas).sort().map(function(k){ return k + ': ' + perKelas[k] + ' murid'; }).join('<br>') + '</div></details></div>';
}


// Label NEW: murid yang mendaftar untuk semester kelas ini (bukan murid lama yang naik/tinggal)
function badgeNew(siswa, kelas) {
  if (!siswa || !kelas || !siswa.periode_daftar_tahun || !kelas.periode_mulai_tahun) return '';
  var d = siswa.periode_daftar_tahun * 2 + (siswa.periode_daftar_semester || 1);
  var m = kelas.periode_mulai_tahun * 2 + (kelas.periode_mulai_semester || 1);
  return d >= m ? '<span title="Murid baru semester ini" style="display:inline-block;vertical-align:top;position:relative;top:-3px;margin-right:5px;padding:0 4px;font-size:9px;font-weight:800;line-height:14px;letter-spacing:.5px;color:#fff;background:#dc2626;border-radius:3px">NEW</span>' : '';
}

async function renderDU() {
  var tbody = document.getElementById('tableDU');
  if (!tbody) return;
  var key = document.getElementById('duJilid').value;
  var kelasVal = document.getElementById('duKelas').value;
  var q = (document.getElementById('duSearch').value || '').toLowerCase();
  if (!key || !kelasVal) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:40px;color:#6b7280">' + ((allKelasMenungguRR || []).length ? 'Pilih jilid dan kelas semester baru dulu' : 'Belum ada kelas semester baru. Admin perlu membuatnya dulu.') + '</td></tr>';
    document.getElementById('duSummary').innerHTML = '';
    return;
  }
  var kelasIds = {};
  (allKelasMenungguRR || []).forEach(function(k){
    if (kunciLevelRR(k) === key && (kelasVal === '__all__' || k.id === kelasVal)) kelasIds[k.id] = k;
  });
  var list = (allSiswaRR || []).filter(function(s){
    var ae = getAktifEnrollmentRR(s);
    if (!ae || !ae.kelas || !kelasIds[ae.kelas.id]) return false;
    return !q || s.nama_lengkap.toLowerCase().indexOf(q) >= 0 || (s.nama_mandarin || '').toLowerCase().indexOf(q) >= 0;
  });
  list.sort(function(a, b){
    var ka = getAktifEnrollmentRR(a).kelas.kode_kelas, kb = getAktifEnrollmentRR(b).kelas.kode_kelas;
    return ka === kb ? a.nama_lengkap.localeCompare(b.nama_lengkap) : (ka < kb ? -1 : 1);
  });

  list.forEach(function(s){ s._auto = !!badgeNew(s, kelasIds[getAktifEnrollmentRR(s).kelas.id]); });   // murid baru: biaya & raport sudah beres saat daftar
  var seq = ++duSeq;
  tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:30px;color:#6b7280">⏳ Memuat...</td></tr>';
  duMap = {};
  try {
    for (var i = 0; i < list.length; i += 100) {
      var ids = list.slice(i, i + 100).map(function(s){ return s.id; });
      var r = await db.from('daftar_ulang').select('siswa_id,biaya,buku,raport,metode_bayar')
        .eq('tahun', duPeriode.tahun).eq('semester', duPeriode.semester).in('siswa_id', ids);
      if (r.error) throw new Error(r.error.message);
      (r.data || []).forEach(function(x){ duMap[x.siswa_id] = x; });
    }
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:30px;color:#dc2626">Gagal memuat: ' + e.message + '<br><small>Sudah menjalankan fitur_daftar_ulang.sql?</small></td></tr>';
    return;
  }
  if (seq !== duSeq) return;
  if (!list.length) { tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:40px;color:#6b7280">Tidak ada murid</td></tr>'; document.getElementById('duSummary').innerHTML = ''; return; }

  function cb(sid, f) {
    var v = duMap[sid] && duMap[sid][f];
    var mt = (f === 'biaya' && v && duMap[sid].metode_bayar) ? '<div style="font-size:10px;font-weight:700;color:'+(duMap[sid].metode_bayar==='transfer'?'#1d4ed8':'#166534')+'">'+(duMap[sid].metode_bayar==='transfer'?'🏦 TF':'💵 CASH')+'</div>' : '';
    return '<td style="text-align:center"><input type="checkbox" style="width:18px;height:18px;cursor:pointer" '+(v?'checked':'')+' onchange="toggleDU(\''+sid+'\',\''+f+'\',this)">'+mt+'</td>';
  }
  function cbAuto() {
    return '<td style="text-align:center"><input type="checkbox" checked disabled style="width:18px;height:18px"><div style="font-size:9px;color:#16a34a;font-weight:700">lunas saat daftar</div></td>';
  }
  var hmap = await Tagihan.hanteiMap(list.map(function(s){ return s.id; }));
  var html = '';
  list.forEach(function(s){
    var k = getAktifEnrollmentRR(s).kelas;
    html += '<tr><td style="font-family:monospace">'+s.nomor_induk+'</td>'
      + '<td>'+badgeNew(s, kelasIds[k.id])+'<strong>'+s.nama_lengkap+'</strong>'+(s._auto ? '' : Tagihan.chipHantei(hmap[s.id]))+'</td>'
      + '<td style="color:#6b7280">'+(s.nama_mandarin||'—')+'</td>'
      + '<td style="font-family:monospace">'+k.kode_kelas+'</td>'
      + '<td>'+(s.telepon_ortu||s.telepon||'—')+'</td>'
      + (s._auto ? cbAuto() : cb(s.id,'biaya')) + cb(s.id,'buku') + (s._auto ? cbAuto() : cb(s.id,'raport')) + '</tr>';
  });
  tbody.innerHTML = html;
  window._duList = list;
  updateDUSummary();
}

function updateDUSummary() {
  var list = window._duList || [], c = { biaya: 0, buku: 0, raport: 0 };
  list.forEach(function(s){ var x = duMap[s.id]; if (s._auto) { c.biaya++; c.raport++; } if (x) { if (!s._auto && x.biaya) c.biaya++; if (x.buku) c.buku++; if (!s._auto && x.raport) c.raport++; } });
  function card(label, n) {
    var done = list.length && n === list.length;
    return '<div style="background:'+(done?'#dcfce7':'#f3f4f6')+';color:'+(done?'#16a34a':'#374151')+';border-radius:10px;padding:8px 16px;min-width:120px"><div style="font-size:18px;font-weight:700">'+n+' / '+list.length+'</div><div style="font-size:12px">'+label+'</div></div>';
  }
  document.getElementById('duSummary').innerHTML = card('Biaya lunas', c.biaya) + card('Buku diterima', c.buku) + card('Raport dikembalikan', c.raport);
}

async function toggleDU(siswaId, field, el) {
  var val = el.checked;
  try {
    if (!duUserId) { var u = await db.auth.getUser(); duUserId = u.data && u.data.user ? u.data.user.id : null; }
    var row = { siswa_id: siswaId, tahun: duPeriode.tahun, semester: duPeriode.semester, updated_by: duUserId, updated_at: new Date().toISOString() };
    row[field] = val;
    if (field === 'biaya' && val) {
      var _s = (window._duList || []).find(function(x){ return x.id === siswaId; });
      var mt = await Tagihan.pilihMetode(_s ? _s.nama_lengkap : '');
      if (!mt) { el.checked = false; return; }
      row.metode_bayar = mt;
    }
    if (field === 'biaya' && !val) {
      row.metode_bayar = null;
      var hs = await Tagihan.sinkronBiayaDU(siswaId, false, duPeriode);
      if (hs === 'lunas') { el.checked = true; alert('Biaya ini sudah DITERIMA Bendahara, jadi tidak bisa dilepas dari sini. Minta Bendahara melakukan Batal Lunas.'); return; }
    }
    var r = await db.from('daftar_ulang').upsert(row, { onConflict: 'siswa_id,tahun,semester' });
    if (r.error) throw new Error(r.error.message);
    if (field === 'biaya' && val) {
      try { await Tagihan.sinkronBiayaDU(siswaId, true, duPeriode); }
      catch (e2) { await db.from('daftar_ulang').upsert({ siswa_id: siswaId, tahun: duPeriode.tahun, semester: duPeriode.semester, biaya: false, metode_bayar: null }, { onConflict: 'siswa_id,tahun,semester' }); throw new Error('Tagihan tidak terbit: ' + e2.message); }
    }
    duMap[siswaId] = duMap[siswaId] || { biaya: false, buku: false, raport: false };
    duMap[siswaId][field] = val;
    if (field === 'biaya') { duMap[siswaId].metode_bayar = val ? row.metode_bayar : null; renderDU(); return; }
    updateDUSummary();
  } catch (e) {
    el.checked = !val;
    alert('Gagal menyimpan: ' + e.message);
  }
}

function muridAktifKelasRR(k) {
  return (k.enrollment || []).filter(function(e){ return e.is_active && e.siswa && e.siswa.status !== false; });
}

function kunciLevelRR(k) {
  return isMandarinActive() ? 'J' + k.jilid : 'L' + (k.nama_level || '');
}

function labelLevelRR(k) {
  return isMandarinActive() ? ('Jilid ' + jilidLabel(k.jilid)) : (k.nama_level || 'Tanpa level');
}

function renderMergeRR() {
  var box = document.getElementById('rrMergeBox');
  var grup = {};
  (allKelasRR || []).forEach(function(k){
    var key = kunciLevelRR(k);
    (grup[key] = grup[key] || []).push(k);
  });
  var keys = Object.keys(grup).filter(function(k){ return grup[k].length >= 2; }).sort();
  if (!keys.length) {
    box.innerHTML = '<div style="text-align:center;padding:40px;color:#6b7280">Tidak ada dua kelas dengan jilid yang sama, jadi belum ada yang bisa digabung.</div>';
    return;
  }
  var pilihKeys = Object.keys(rrMergePilih);
  var aktifLevel = pilihKeys.length ? kunciLevelRR((allKelasRR || []).find(function(k){ return k.id === pilihKeys[0]; }) || {}) : null;
  var html = '<div style="font-size:13px;color:#374151;margin-bottom:10px">Centang 2 kelas atau lebih <b>dengan jilid yang sama</b>, lalu pilih kelas tujuan. Semua murid aktif ikut pindah ke kelas tujuan beserta nilai, perilaku, dan absensinya.</div>';
  keys.forEach(function(key){
    var list = grup[key];
    html += '<div style="border:1px solid #e5e7eb;border-radius:10px;margin-bottom:12px;overflow:hidden">'
      + '<div style="background:#f9fafb;padding:8px 14px;font-weight:700">' + labelLevelRR(list[0]) + ' <span style="font-weight:400;color:#6b7280">· ' + list.length + ' kelas</span></div>'
      + '<table class="table" style="margin:0"><tbody>';
    list.forEach(function(k){
      var cnt = muridAktifKelasRR(k).length;
      var dis = (aktifLevel && aktifLevel !== key) ? ' disabled' : '';
      var chk = rrMergePilih[k.id] ? ' checked' : '';
      html += '<tr><td style="width:40px"><input type="checkbox" onchange="pilihMergeRR(\'' + k.id + '\',this.checked)"' + chk + dis + '></td>'
        + '<td style="font-family:monospace;font-weight:700">' + k.kode_kelas + '</td>'
        + '<td>' + (k.guru ? k.guru.nama_lengkap : '—') + '</td>'
        + '<td>' + (k.hari_belajar || '') + ' ' + (k.sesi || '') + '</td>'
        + '<td><span class="badge ' + (cnt <= 3 ? 'badge-red' : 'badge-green') + '">' + cnt + ' murid</span></td></tr>';
    });
    html += '</tbody></table></div>';
  });

  if (pilihKeys.length >= 2) {
    var opts = pilihKeys.map(function(id){
      var k = allKelasRR.find(function(x){ return x.id === id; });
      return '<option value="' + id + '">' + k.kode_kelas + ' (' + muridAktifKelasRR(k).length + ' murid)</option>';
    }).join('');
    html += '<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap">'
      + '<b>Kelas tujuan:</b> <select id="mergeTujuanRR" class="filter-select">' + opts + '</select>'
      + '<button class="btn btn-primary" onclick="prosesMergeRR()">🔀 Gabungkan Sekarang</button></div>';
  } else {
    html += '<div style="color:#9ca3af;font-size:13px">Pilih minimal 2 kelas untuk lanjut.</div>';
  }
  box.innerHTML = html;
}

function pilihMergeRR(id, on) {
  if (on) rrMergePilih[id] = true; else delete rrMergePilih[id];
  renderMergeRR();
}

async function prosesMergeRR() {
  var ids = Object.keys(rrMergePilih);
  var tujuanId = document.getElementById('mergeTujuanRR').value;
  var tujuan = allKelasRR.find(function(k){ return k.id === tujuanId; });
  var sumber = ids.filter(function(id){ return id !== tujuanId; }).map(function(id){ return allKelasRR.find(function(k){ return k.id === id; }); });
  if (!tujuan || !sumber.length) { alert('Pilih kelas tujuan.'); return; }

  var total = 0;
  sumber.forEach(function(k){ total += muridAktifKelasRR(k).length; });
  var pesan = 'GABUNG KELAS\n\nKelas tujuan: ' + tujuan.kode_kelas + ' (guru: ' + (tujuan.guru ? tujuan.guru.nama_lengkap : '-') + ')\n'
    + 'Kelas digabung (akan dinonaktifkan): ' + sumber.map(function(k){ return k.kode_kelas; }).join(', ') + '\n'
    + 'Murid yang dipindah: ' + total + '\n\n'
    + 'Catatan: jumlah kelas aktif guru kelas lama berkurang (berpengaruh ke slip gaji berikutnya). Lanjutkan?';
  if (!confirm(pesan)) return;

  try {
    for (var i = 0; i < sumber.length; i++) {
      var src = sumber[i];
      var enr = muridAktifKelasRR(src);
      var sidAll = enr.map(function(e){ return e.siswa_id; });
      if (sidAll.length) {
        // Murid yang sudah aktif di kelas tujuan: cukup nonaktifkan enrollment di kelas lama
        var sudah = muridAktifKelasRR(tujuan).map(function(e){ return e.siswa_id; });
        var dobel = enr.filter(function(e){ return sudah.indexOf(e.siswa_id) >= 0; });
        var pindah = enr.filter(function(e){ return sudah.indexOf(e.siswa_id) < 0; });
        var sid = pindah.map(function(e){ return e.siswa_id; });

        if (sid.length) {
          // 1) data nilai/perilaku/absensi ikut pindah supaya raport kelas tujuan lengkap
          var tabel = ['nilai_detail', 'penilaian_perilaku', 'absensi'];
          for (var t = 0; t < tabel.length; t++) {
            var r = await db.from(tabel[t]).update({ kelas_id: tujuanId }).eq('kelas_id', src.id).in('siswa_id', sid);
            if (r.error) throw new Error('Pindah data ' + tabel[t] + ' dari ' + src.kode_kelas + ' gagal: ' + r.error.message + '\n(Murid belum dipindah. Cek dulu, lalu ulangi.)');
          }
          // 2) pindahkan enrollment
          var ids2 = pindah.map(function(e){ return e.id; });
          var up = await db.from('enrollment').update({ kelas_id: tujuanId }).in('id', ids2);
          if (up.error) throw new Error('Pindah enrollment gagal: ' + up.error.message);
        }
        if (dobel.length) {
          var off = await db.from('enrollment').update({ is_active: false }).in('id', dobel.map(function(e){ return e.id; }));
          if (off.error) throw new Error('Nonaktifkan enrollment ganda gagal: ' + off.error.message);
        }
      }
      // 3) nonaktifkan kelas lama
      var pnM = periodeNow();
      var kk = await db.from('kelas').update({ is_active: false, periode_selesai_tahun: pnM.tahun, periode_selesai_semester: pnM.semester }).eq('id', src.id);
      if (kk.error) throw new Error('Nonaktifkan kelas ' + src.kode_kelas + ' gagal: ' + kk.error.message);
    }
    alert('✅ Kelas berhasil digabung ke ' + tujuan.kode_kelas + '. ' + total + ' murid dipindahkan.');
    rrMergePilih = {};
    await loadRR();
    if (typeof loadKelas === 'function') await loadKelas();
    if (typeof loadStats === 'function') await loadStats();
    renderMergeRR();
  } catch (e) {
    alert('Error: ' + e.message);
    await loadRR();
    renderMergeRR();
  }
}

async function openPenempatan(siswaId, nama, currentJilid, tipe) {
  var targets=[];
  var isCurrentTK = (currentJilid===0||currentJilid==='0');
  var currentLabel = isCurrentTK ? '幼儿 (TK)' : 'Jilid '+jilidLabel(currentJilid);
  if (tipe==='sheng') {
    targets=[currentJilid+1,currentJilid+2].filter(function(j){return j>=1&&j<=12;});
    document.getElementById('penempatanTitle').textContent='升 Naik — Pilih Kelas Baru';
    document.getElementById('penempatanSub').textContent=nama+' ('+currentLabel+') → naik ke jilid '+targets.join(' atau ');
  } else {
    targets=[currentJilid];
    document.getElementById('penempatanTitle').textContent='留 Tetap — Pilih Kelas';
    document.getElementById('penempatanSub').textContent=nama+' ('+currentLabel+') → tetap di '+currentLabel;
  }
  if (!targets.length) { alert('Tidak ada jilid tersedia!'); return; }
  var kelas=(await db.from('kelas')
    .select('*, guru:guru_id(nama_lengkap), enrollment(id,is_active,siswa:siswa_id(status))')
    .in('jilid',targets).eq('is_active',true)).data||[];
  var html='';
  if (kelas.length) {
    for (var i=0;i<kelas.length;i++) {
      var k=kelas[i];
      var hariL=k.hari_belajar==='135'?'Sen·Rab·Jum':'Sel·Kam·Sab';
      var cnt=k.enrollment?k.enrollment.filter(function(e){return e.is_active && e.siswa && e.siswa.status !== false;}).length:0;
      var total=k.enrollment?k.enrollment.length:0;
      html += '<div class="kelas-option" onclick="assignKelas(\''+siswaId+'\',\''+k.id+'\',this)">'
        +'<div><div style="font-family:monospace;font-weight:700;color:var(--pink)">'+k.kode_kelas+'</div>'
        +'<div style="font-size:12px;color:var(--text-2)">'+(k.guru?k.guru.nama_lengkap:'—')+' · '+kelasLevelLabel(k)+' · '+hariL+'</div></div>'
        +'<div style="text-align:right"><div style="font-size:13px;font-weight:600">'+cnt+'/'+total+'</div><div style="font-size:11px;color:var(--text-2)">murid</div></div>'
        +'</div>';
    }
  } else { html='<div style="text-align:center;padding:30px;color:var(--text-2)">Tidak ada kelas tersedia</div>'; }
  document.getElementById('penempatanList').innerHTML=html;
  document.getElementById('modalPenempatan').classList.remove('hidden');
}

async function assignKelas(siswaId, kelasId, el) {
  if (!confirm('Pindahkan murid ke kelas ini?')) return;
  try {
    // Nonaktifkan enrollment lama
    var upRes = await db.from('enrollment').update({is_active:false}).eq('siswa_id',siswaId).eq('is_active',true);
    if (upRes.error) throw new Error('Update enrollment: '+upRes.error.message);
    // Insert enrollment baru
    var insRes = await db.from('enrollment').insert({siswa_id:siswaId,kelas_id:kelasId,tahun_ajaran_id:tahunAjaranId,is_active:true});
    if (insRes.error) throw new Error('Insert enrollment: '+insRes.error.message);
    closeModal('modalPenempatan');
    alert('✅ Penempatan kelas berhasil!');
    await loadRR();
    await loadKelas();
    await loadStats();
  } catch(e) { console.error('assignKelas:',e); alert('Error: '+e.message); }
}

// ============================================
// DATA KELAS — tanpa kolom Status, row klikable
// ============================================
async function loadKelas() {
  try {
    var isMandarin = isMandarinActive();
    var jilidFilterEl = document.getElementById('filterJilidKelas');
    var tingkatFilterEl = document.getElementById('filterTingkatKelas');
    jilidFilterEl.style.display = isMandarin ? '' : 'none';
    tingkatFilterEl.style.display = isMandarin ? 'none' : '';

    var gf=document.getElementById('filterGuruKelas').value;
    var jf=jilidFilterEl.value;
    var tf=tingkatFilterEl.value;
    var q=db.from('kelas').select('*, guru:guru_id(id,nama_lengkap,kode_guru), enrollment(id,is_active,has_determination,siswa:siswa_id(status))').order('kode_kelas');
    if (activeProgramId) q=q.eq('program_id',activeProgramId);
    if (gf) q=q.eq('guru_id',gf);
    if (isMandarin && jf) q=q.eq('jilid',jf);
    if (!isMandarin && tf) q=q.like('nama_level',tf+'%');
    allKelas=(await q).data||[];
    // jumlah pendaftar baru (belum resmi) per kelas semester baru
    try {
      var idsBaru = allKelas.filter(function(k){ return k.menunggu_semester; }).map(function(k){ return k.id; });
      var cntP = {};
      if (idsBaru.length) {
        var pr = await db.from('pendaftaran').select('kelas_dipilih').eq('status','pending').eq('semester_baru',true).in('kelas_dipilih', idsBaru);
        (pr.data||[]).forEach(function(x){ cntP[x.kelas_dipilih] = (cntP[x.kelas_dipilih]||0) + 1; });
      }
      allKelas.forEach(function(k){ k._pendaftar = cntP[k.id] || 0; });
    } catch(e2) {}
    renderKelas(allKelas);
  } catch(e) { console.error('loadKelas:',e); }
}

function periodeNow() {
  var w = new Date(Date.now() + 7*3600*1000);
  return { tahun: w.getUTCFullYear(), semester: (w.getUTCMonth()+1) >= 7 ? 2 : 1 };
}
function labelPeriodeKelas(k) {
  if (k.menunggu_semester) return '<span style="font-size:12px;white-space:nowrap">'+k.periode_mulai_tahun+' Sem '+k.periode_mulai_semester+'</span><br><span class="badge badge-yellow">🕒 Semester Baru</span>';
  if (!k.periode_mulai_tahun) return '<span style="color:#9ca3af">—</span>';
  var m = k.periode_mulai_tahun + ' Sem ' + k.periode_mulai_semester;
  var e = k.periode_selesai_tahun ? (k.periode_selesai_tahun + ' Sem ' + k.periode_selesai_semester) : '<span style="color:#16a34a;font-weight:600">Berjalan</span>';
  return '<span style="font-size:12px;white-space:nowrap">' + m + '<br>s/d ' + e + '</span>' + (k.is_active === false ? '<br><small style="color:#dc2626">nonaktif</small>' : '');
}
function toggleGajiHTML(k) {
  var on = k.hitung_gaji !== false;
  return '<label title="'+(on?'Dihitung ke gaji guru':'TIDAK dihitung ke gaji guru')+'" style="position:relative;display:inline-block;width:44px;height:24px;cursor:pointer">'
    +'<input type="checkbox" '+(on?'checked ':'')+'onchange="toggleHitungGaji(\''+k.id+'\', this)" style="opacity:0;width:0;height:0">'
    +'<span style="position:absolute;inset:0;border-radius:24px;background:'+(on?'#16a34a':'#cbd5e1')+';transition:.2s"></span>'
    +'<span style="position:absolute;top:3px;left:'+(on?'23px':'3px')+';width:18px;height:18px;border-radius:50%;background:#fff;transition:.2s"></span></label>'
    +'<div style="font-size:10px;margin-top:2px;color:'+(on?'#16a34a':'#9ca3af')+'">'+(on?'ON':'OFF')+'</div>';
}
async function toggleHitungGaji(id, cb) {
  var on = cb.checked;
  var kode = ''; for (var i=0;i<allKelas.length;i++){ if(allKelas[i].id===id){ kode=allKelas[i].kode_kelas; break; } }
  if (!confirm((on ? 'Aktifkan kelas '+kode+'?\n\nKelas ini AKAN dihitung ke gaji guru.' : 'Matikan kelas '+kode+'?\n\nKelas ini TIDAK akan dihitung ke gaji guru.'))) { cb.checked = !on; return; }
  var r = await db.from('kelas').update({ hitung_gaji: on }).eq('id', id);
  if (r.error) { alert('❌ Gagal: '+r.error.message+'\n\nPastikan SQL fitur_kelas_hitung_gaji.sql sudah dijalankan.'); cb.checked = !on; return; }
  for (var j=0;j<allKelas.length;j++){ if(allKelas[j].id===id){ allKelas[j].hitung_gaji = on; break; } }
  renderKelas(allKelas);
}
function renderKelas(list) {
  var thJilid = document.getElementById('thJilidKelas');
  if (thJilid) {
    var progNow = programListAdmin.find(function(p){ return p.id === activeProgramId; });
    thJilid.textContent = (progNow && progNow.kode === 'CALISTUNG') ? 'Tingkat' : 'Jilid';
  }

  var tbody=document.getElementById('tableKelas');
  if (!list.length) { tbody.innerHTML='<tr><td colspan="9" style="text-align:center;padding:40px;color:#6b7280">Belum ada kelas</td></tr>'; return; }
  var html='';
  var kelasLama = list.filter(function(k){ return !k.menunggu_semester; })
    .sort(function(a,b){ return (b.is_active!==false) - (a.is_active!==false); });
  var kelasBaru = list.filter(function(k){ return k.menunggu_semester; });
  var urut = kelasLama.concat(kelasBaru);
  var totBaruCalon = 0;
  kelasBaru.forEach(function(k){
    totBaruCalon += (k.enrollment ? k.enrollment.filter(function(e){ return e.is_active && e.siswa && e.siswa.status !== false; }).length : 0) + (k._pendaftar||0);
  });
  var sekat = function(judul, sub, warna, bg){
    return '<tr><td colspan="9" style="padding:0;border:0"><div style="margin:14px 0 6px;padding:10px 16px;background:'+bg+';border-left:5px solid '+warna+';border-radius:8px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">'
      +'<strong style="color:'+warna+';font-size:14px;letter-spacing:.3px">'+judul+'</strong><span style="font-size:12px;color:#6b7280">'+sub+'</span></div></td></tr>';
  };
  var sudahSekatLama = false, sudahSekatBaru = false;
  for (var i=0;i<urut.length;i++) {
    var k=urut[i];
    if (!k.menunggu_semester && !sudahSekatLama) {
      sudahSekatLama = true;
      html += sekat('📚 KELAS LAMA (BERJALAN)', kelasLama.length+' kelas — kelas yang sedang/pernah berjalan semester ini', '#880E4F', '#fdf2f8');
    }
    if (k.menunggu_semester && !sudahSekatBaru) {
      sudahSekatBaru = true;
      html += sekat('🕒 KELAS SEMESTER BARU', kelasBaru.length+' kelas · '+totBaruCalon+' calon murid — belum resmi, aktif otomatis saat semester dimulai', '#b45309', '#fffbeb');
    }
    var hari = (k.hari_belajar==='135') ? 'Sen·Rab·Jum' : (k.hari_belajar==='246') ? 'Sel·Kam·Sab' : (k.hari_belajar || '—');
    var jam = (k.sesi==='sore') ? '16:00–17:45' : (k.sesi==='malam') ? '18:00–19:45' : (k.sesi || '');
    // is_active = keanggotaan di kelas; siswa.status = status aktif murid itu sendiri.
    // Approve "Nonaktifkan" cuma update siswa.status, enrollment tetap is_active=true —
    // jadi cnt (murid AKTIF) harus cek dua-duanya, bukan cuma is_active.
    var cnt   = k.enrollment ? k.enrollment.filter(function(e){ return e.is_active && e.siswa && e.siswa.status !== false; }).length : 0;
    var total = k.enrollment ? k.enrollment.filter(function(e){ return !e.has_determination; }).length : 0;
    var muridCell = '<strong>'+cnt+'</strong>/<span style="color:#9ca3af">'+total+'</span>';
    if (k.menunggu_semester) muridCell = '<strong>'+cnt+'</strong> murid lama<br><small style="color:#b45309">+ '+(k._pendaftar||0)+' pendaftar baru</small>';
    html += '<tr'+(k.menunggu_semester ? ' style="background:#fffdf5"' : '')+'>'
      +'<td><input type="checkbox" class="row-checkbox chk-kelas" value="'+k.id+'" onchange="updateBulkKelas()"></td>'
      +'<td><span class="table-link" onclick="viewKelasStudents(\''+k.id+'\',\''+k.kode_kelas+'\')"><strong style="font-family:monospace">'+k.kode_kelas+'</strong></span></td>'
      +'<td>'+(k.guru?k.guru.nama_lengkap:'—')+'</td>'
      +'<td>'+(k.jilid===null||k.jilid===undefined ? (k.nama_level || '—') : ((k.jilid===0||k.jilid==='0') ? '幼儿 (TK)' : 'Jilid '+jilidLabel(k.jilid)))+'</td>'
      +'<td>'+hari+'<br><small style="color:#6b7280">'+jam+'</small></td>'
      +'<td>'+muridCell+'</td>'
      +'<td>'+labelPeriodeKelas(k)+'</td>'
      +'<td>'+toggleGajiHTML(k)+'</td>'
      +'<td style="display:flex;gap:4px">'
      +'<button class="btn btn-secondary btn-sm" onclick="viewKelasStudents(\''+k.id+'\',\''+k.kode_kelas+'\')">👥</button>'
      +'<button class="btn btn-secondary btn-sm" onclick="openEditKelas(\''+k.id+'\')">✏️</button>'
      +'<button class="btn btn-danger btn-sm" onclick="deleteKelas(\''+k.id+'\',\''+k.kode_kelas+'\')">🗑️</button>'
      +'</td></tr>';
  }
  tbody.innerHTML=html;
}

function openModalTambahKelas() {
  if (!sysSettings['admin_tambah_kelas']) {
    alert('❌ Fitur tambah kelas belum diaktifkan oleh Leader.');
    return;
  }
  editingKelasId=null;
  document.getElementById('modalKelasTitle').textContent='Tambah Kelas Baru';
  document.getElementById('mk_program').value='';
  ['mk_guru','mk_jilid','mk_hari','mk_sesi'].forEach(function(id){document.getElementById(id).value='';});
  document.getElementById('mk_guru').innerHTML='<option value="">-- Pilih Program dulu --</option>';
  document.getElementById('mk_jilid_wrap').style.display='';
  document.getElementById('mk_guru_rekomendasi').style.display='none';
  document.getElementById('mk_kodePreview').textContent='Kode akan muncul otomatis';
  var pn = periodeNow();
  document.getElementById('mk_pm_tahun').value = pn.tahun; document.getElementById('mk_pm_sem').value = pn.semester;
  document.getElementById('mk_ps_tahun').value = ''; document.getElementById('mk_ps_sem').value = 2;
  document.getElementById('modalKelas').classList.remove('hidden');
}

async function openEditKelas(id) {
  editingKelasId=id;
  var k=null; for(var i=0;i<allKelas.length;i++){if(allKelas[i].id===id){k=allKelas[i];break;}}
  if(!k) return;
  document.getElementById('modalKelasTitle').textContent='Edit Kelas';
  document.getElementById('mk_program').value=k.program_id||'';
  await onProgramKelasChange();
  document.getElementById('mk_guru').value=k.guru_id||'';
  document.getElementById('mk_jilid').value = (k.jilid === 0 || k.jilid === '0') ? 'TK' : (k.jilid||'');
  if (k.nama_level) {
    var parts = k.nama_level.split(' '); // "TK A 1" -> ["TK","A","1"]
    document.getElementById('mk_tk_tingkat').value = parts.slice(0,2).join(' '); // "TK A"
    document.getElementById('mk_tk_nomor').value = parts[2] || '';
  }
  var prog = programListAdmin.find(function(p){ return p.id === k.program_id; });
  var isMandarin = prog && prog.kode === 'MANDARIN';
  if (isMandarin) {
    document.getElementById('mk_hari').value=k.hari_belajar;
    document.getElementById('mk_sesi').value=k.sesi;
  } else {
    document.getElementById('mk_sesi_text').value=k.sesi||'';
  }
  updateKodePreview();
  updateGuruRekomendasi();
  var pn2 = periodeNow();
  document.getElementById('mk_pm_tahun').value = k.periode_mulai_tahun || pn2.tahun;
  document.getElementById('mk_pm_sem').value = k.periode_mulai_semester || pn2.semester;
  document.getElementById('mk_ps_tahun').value = k.periode_selesai_tahun || '';
  document.getElementById('mk_ps_sem').value = k.periode_selesai_semester || 2;
  document.getElementById('modalKelas').classList.remove('hidden');
}

var HARI_DEFAULT_NONMANDARIN = 'Senin-Jumat';

async function updateGuruRekomendasi() {
  var box = document.getElementById('mk_guru_rekomendasi');
  var programId = document.getElementById('mk_program').value;
  var prog = programListAdmin.find(function(p){ return p.id === programId; });
  var isMandarin = prog && prog.kode === 'MANDARIN';
  var guruId = document.getElementById('mk_guru').value;

  if (!isMandarin || !guruId) { box.style.display = 'none'; box.innerHTML = ''; return; }

  var gs = document.getElementById('mk_guru');
  var opt = gs.options[gs.selectedIndex];
  var namaGuru = opt ? opt.textContent.replace(/\s*\[.*\]$/, '') : 'Guru ini';

  var { data } = await db.from('kelas').select('id,hari_belajar,sesi').eq('guru_id', guruId).eq('is_active', true);
  var occupied = {};
  (data||[]).forEach(function(k){
    if (editingKelasId && k.id === editingKelasId) return; // kecualikan kelas yang sedang diedit
    occupied[k.hari_belajar+'|'+k.sesi] = true;
  });

  var hariOpts = [{v:'135',l:'Sen·Rab·Jum'},{v:'246',l:'Sel·Kam·Sab'}];
  var sesiOpts = [{v:'sore',l:'Sore 16:00–17:45'},{v:'malam',l:'Malam 18:00–19:45'}];
  var free = [];
  hariOpts.forEach(function(h){
    sesiOpts.forEach(function(s){
      if (!occupied[h.v+'|'+s.v]) free.push(h.l+' — '+s.l);
    });
  });

  box.style.display = 'block';
  if (free.length === 4) {
    box.style.background = '#f0fdf4'; box.style.color = '#166534'; box.style.border = '1px solid #86efac';
    box.innerHTML = '✅ <b>'+namaGuru+'</b> belum mengajar kelas apapun — semua slot jadwal masih kosong.';
  } else if (free.length === 0) {
    box.style.background = '#fef2f2'; box.style.color = '#991b1b'; box.style.border = '1px solid #fca5a5';
    box.innerHTML = '⚠️ <b>'+namaGuru+'</b> sudah mengajar di semua slot yang ada (135 &amp; 246, Sore &amp; Malam). Menambah kelas baru berisiko bentrok jadwal.';
  } else {
    box.style.background = '#eff6ff'; box.style.color = '#1e40af'; box.style.border = '1px solid #93c5fd';
    box.innerHTML = '💡 <b>'+namaGuru+'</b> masih kosong di: '+free.join(', ')+'.';
  }
}

function updateKodePreview() {
  var gs=document.getElementById('mk_guru');
  var opt=gs.options[gs.selectedIndex];
  var kg=opt?opt.dataset.kode||'':'';
  var programId=document.getElementById('mk_program').value;
  var prog=programListAdmin.find(function(p){ return p.id===programId; });
  var isMandarin = prog && prog.kode === 'MANDARIN';
  var isCalistung = prog && prog.kode === 'CALISTUNG';
  var prefix = prog ? (prog.prefix_kelas ? prog.prefix_kelas+'-' : '') : '';
  var jilid=document.getElementById('mk_jilid').value;
  var tkTingkat=document.getElementById('mk_tk_tingkat').value;
  var tkNomor=document.getElementById('mk_tk_nomor').value;
  var hari, sesi, jam;
  if (isMandarin) {
    hari=document.getElementById('mk_hari').value;
    sesi=document.getElementById('mk_sesi').value;
    jam=sesi==='sore'?'16.00':sesi==='malam'?'18.00':'';
  } else {
    sesi=document.getElementById('mk_sesi_text').value.trim();
  }
  var levelReady = isMandarin ? !!jilid : (isCalistung ? (tkTingkat && tkNomor) : true);
  var wajibLengkap = isMandarin ? (programId && kg && hari && sesi && levelReady) : (programId && kg && sesi && levelReady);
  if (!wajibLengkap) { document.getElementById('mk_kodePreview').textContent='Lengkapi semua field'; return; }
  var levelSegment = isMandarin ? jilid : (isCalistung ? (tkTingkat.replace(' ','')+tkNomor) : '');
  var kode;
  if (isMandarin) {
    kode = levelSegment ? (prefix+kg+'-'+levelSegment+'-'+hari+'-'+jam) : (prefix+kg+'-'+hari+'-'+jam);
  } else {
    kode = levelSegment ? (prefix+kg+'-'+levelSegment+'-'+sesi) : (prefix+kg+'-'+sesi);
  }
  document.getElementById('mk_kodePreview').textContent=kode;
}

async function simpanKelas() {
  var programId=document.getElementById('mk_program').value;
  var prog=programListAdmin.find(function(p){ return p.id===programId; });
  var isMandarin = prog && prog.kode === 'MANDARIN';
  var isCalistung = prog && prog.kode === 'CALISTUNG';
  var prefix = prog ? (prog.prefix_kelas ? prog.prefix_kelas+'-' : '') : '';
  var gs=document.getElementById('mk_guru'); var guruId=gs.value;
  var opt=gs.options[gs.selectedIndex]; var kg=opt?opt.dataset.kode||'':'';
  var jilidRaw=document.getElementById('mk_jilid').value;
  var isTK = jilidRaw === 'TK';
  var jilidDB = isMandarin ? (isTK ? 0 : parseInt(jilidRaw)) : null;
  var jilidDisplay = isTK ? 'TK' : jilidRaw;
  var tkTingkat=document.getElementById('mk_tk_tingkat').value;
  var tkNomor=document.getElementById('mk_tk_nomor').value;
  var namaLevel = isCalistung ? (tkTingkat+' '+tkNomor) : null;

  var hari, sesi, jamMulai, jamSelesai;
  if (isMandarin) {
    hari=document.getElementById('mk_hari').value;
    sesi=document.getElementById('mk_sesi').value;
    jamMulai=sesi==='sore'?'16:00:00':'18:00:00'; jamSelesai=sesi==='sore'?'17:45:00':'19:45:00';
  } else {
    hari = HARI_DEFAULT_NONMANDARIN;
    sesi = document.getElementById('mk_sesi_text').value.trim();
    jamMulai = null; jamSelesai = null;
  }

  if (!programId||!guruId||!sesi) { alert('Lengkapi semua field!'); return; }
  if (isMandarin && (!hari||!jilidRaw)) { alert('Lengkapi semua field!'); return; }
  if (isCalistung && (!tkTingkat||!tkNomor)) { alert('Lengkapi semua field!'); return; }

  var levelSegment = isMandarin ? jilidDisplay : (isCalistung ? (tkTingkat.replace(' ','')+tkNomor) : '');
  var kodeKelas;
  if (isMandarin) {
    var jam=sesi==='sore'?'16.00':'18.00';
    kodeKelas = levelSegment ? (prefix+kg+'-'+levelSegment+'-'+hari+'-'+jam) : (prefix+kg+'-'+hari+'-'+jam);
  } else {
    kodeKelas = levelSegment ? (prefix+kg+'-'+levelSegment+'-'+sesi) : (prefix+kg+'-'+sesi);
  }
  var pmT = parseInt(document.getElementById('mk_pm_tahun').value), pmS = parseInt(document.getElementById('mk_pm_sem').value);
  var psTraw = document.getElementById('mk_ps_tahun').value.trim(), psT = psTraw ? parseInt(psTraw) : null, psS = psT ? parseInt(document.getElementById('mk_ps_sem').value) : null;
  if (!pmT || pmT < 2000 || pmT > 2100) { alert('Isi tahun mulai periode kelas dengan benar.'); return; }
  if (psT && (psT < 2000 || psT > 2100)) { alert('Tahun selesai periode tidak valid.'); return; }
  if (psT && (psT * 2 + psS) < (pmT * 2 + pmS)) { alert('Periode selesai tidak boleh sebelum periode mulai.'); return; }
  var pnK = periodeNow();
  var kelasMenunggu = (pmT * 2 + pmS) > (pnK.tahun * 2 + pnK.semester); // mulai di semester depan → status 'Semester Baru'
  var periodeKelas = { periode_mulai_tahun: pmT, periode_mulai_semester: pmS, periode_selesai_tahun: psT, periode_selesai_semester: psS };
  try {
    if (editingKelasId) {
      var oldK = (typeof allKelas!=='undefined' ? allKelas : []).find(function(k){return k.id===editingKelasId;});
      var jilidBerubah = isMandarin && oldK && oldK.jilid !== jilidDB;
      if (jilidBerubah && !confirm('Jilid kelas berubah ('+oldK.jilid+' → '+jilidDB+').\n\nPastikan:\n• Raport tahun ini sudah dicetak/disimpan\n• Murid TINGGAL KELAS sudah diarahkan ke kelas lain\n\nNilai tahun ini tetap tersimpan (dipisah per tahun ajaran), jadi tahun depan mulai dari kosong. Lanjutkan?')) return;
      var er=(await db.from('kelas').update({kode_kelas:kodeKelas,guru_id:guruId,jilid:jilidDB,nama_level:namaLevel,hari_belajar:hari,sesi:sesi,jam_mulai:jamMulai,jam_selesai:jamSelesai,program_id:programId,periode_mulai_tahun:pmT,periode_mulai_semester:pmS,periode_selesai_tahun:psT,periode_selesai_semester:psS}).eq('id',editingKelasId)).error;
      if(!er && oldK){
        if (kelasMenunggu && !oldK.menunggu_semester && oldK.is_active!==false) { var nEn=(oldK.enrollment||[]).filter(function(e){return e.is_active;}).length; if(!nEn || confirm('Kelas ini sudah berisi '+nEn+' murid (pendaftar awal).\n\nOK = jadikan kelas SEMESTER BARU: nonaktif sampai '+pmT+' Sem '+pmS+', tidak dihitung gaji/statistik/absensi dulu, murid tetap tercatat di kelas ini dan ikut aktif otomatis saat semester dimulai.\nBatal = biarkan kelas tetap aktif.')) er=(await db.from('kelas').update({is_active:false,menunggu_semester:true}).eq('id',editingKelasId)).error; }
        else if (kelasMenunggu && oldK.menunggu_semester) { /* tetap menunggu */ }
        else if (!kelasMenunggu && !oldK.menunggu_semester && oldK.is_active===false) {
          if (confirm('Kelas ini berstatus NONAKTIF.\n\nOK = AKTIFKAN kembali kelas ini.\nBatal = biarkan nonaktif (hanya simpan perubahan lain).')) {
            er=(await db.from('kelas').update({is_active:true}).eq('id',editingKelasId)).error;
          }
        }
        else if (!kelasMenunggu && oldK.menunggu_semester) { er=(await db.from('kelas').update({is_active:true,menunggu_semester:false}).eq('id',editingKelasId)).error; }
      }
      if(er){alert('Error: '+er.message);return;}
      if (jilidBerubah) {
        // bersihkan penentuan 升班 murid di kelas ini (sudah naik)
        var en=await db.from('enrollment').select('siswa_id').eq('kelas_id',editingKelasId).eq('is_active',true);
        var ids=(en.data||[]).map(function(x){return x.siswa_id;}).filter(function(id){return hanteiMap && hanteiMap[id]==='\u5347\u73ED';});
        if (ids.length) await db.from('penilaian_perilaku').update({hantei:null}).in('siswa_id',ids);
      }
      alert('✅ Kelas diupdate!');
    } else {
      var er2=(await db.from('kelas').insert({kode_kelas:kodeKelas,guru_id:guruId,jilid:jilidDB,nama_level:namaLevel,hari_belajar:hari,sesi:sesi,jam_mulai:jamMulai,jam_selesai:jamSelesai,tahun_ajaran_id:tahunAjaranId,program_id:programId,periode_mulai_tahun:pmT,periode_mulai_semester:pmS,periode_selesai_tahun:psT,periode_selesai_semester:psS,is_active:!kelasMenunggu,menunggu_semester:kelasMenunggu})).error;
      if(er2){alert('Error: '+er2.message+(kelasMenunggu?'\n(Sudah menjalankan fitur_semester_baru.sql?)':''));return;}
      alert('✅ Kelas '+kodeKelas+' ditambahkan!'+(kelasMenunggu?'\n\n🕒 Status: KELAS SEMESTER BARU. Nonaktif dulu dan aktif otomatis saat '+pmT+' Sem '+pmS+' dimulai. Pendaftar ke kelas ini masuk tab Semester Baru.':''));
    }
    closeModal('modalKelas'); await loadKelas(); await loadStats();
    try { if (typeof loadRR==='function' && document.getElementById('tableRR')) await loadRR(); } catch(_e){}
  } catch(e){console.error('simpanKelas:',e);alert('Error: '+e.message);}
}

async function deleteKelas(id,kode) {
  if(!confirm('Hapus / arsipkan kelas '+kode+'?')) return;
  try {
    // Cek apakah kelas ini masih ada murid aktif
    var enrollRaw=(await db.from('enrollment').select('id,siswa:siswa_id(status)').eq('kelas_id',id).eq('is_active',true)).data||[];
    var enrollAktif=enrollRaw.filter(function(e){ return e.siswa && e.siswa.status; });
    // Enrollment 'nyangkut' milik murid NONAKTIF tidak dihitung: dirapikan otomatis
    var enrollBasi=enrollRaw.filter(function(e){ return !(e.siswa && e.siswa.status); }).map(function(e){ return e.id; });
    if (enrollAktif.length>0) {
      alert('⚠️ Kelas "'+kode+'" tidak bisa dihapus!\nMasih ada '+enrollAktif.length+' murid aktif di kelas ini.\n\nPindahkan murid-murid tersebut terlebih dahulu.');
      return;
    }
    if (enrollBasi.length) {
      var erB=(await db.from('enrollment').update({is_active:false}).in('id',enrollBasi)).error;
      if (erB) { alert('❌ Gagal merapikan enrollment murid nonaktif: '+erB.message); return; }
    }
    // Kelas yang pernah punya murid: ARSIPKAN (nonaktif + tanggal selesai) supaya data historis Leader tetap terbaca
    var riwayat=(await db.from('enrollment').select('id',{count:'exact',head:true}).eq('kelas_id',id)).count||0;
    if (riwayat>0) {
      if (!confirm('Kelas "'+kode+'" pernah memiliki murid ('+riwayat+' riwayat).\n\nKelas akan DIARSIPKAN (nonaktif, periode selesai = sekarang), bukan dihapus, agar data historis & raport tetap aman.\n\nLanjutkan arsipkan?')) return;
      var pnA = periodeNow();
      var erA=(await db.from('kelas').update({is_active:false,periode_selesai_tahun:pnA.tahun,periode_selesai_semester:pnA.semester}).eq('id',id)).error;
      if (erA) { alert('❌ Gagal mengarsipkan: '+erA.message); return; }
      alert('✅ Kelas '+kode+' diarsipkan. Masih terlihat di daftar dengan label nonaktif; atur periodenya lewat Edit bila perlu.');
      await loadKelas(); await loadStats();
      return;
    }
    // Cek riwayat pendaftaran yang mereferensikan kelas ini
    var pendaftaranTerkait=(await db.from('pendaftaran').select('id').eq('kelas_dipilih',id)).data||[];
    if (pendaftaranTerkait.length>0) {
      if (!confirm('⚠️ Kelas "'+kode+'" memiliki '+pendaftaranTerkait.length+' riwayat pendaftaran terkait.\nMenghapus kelas ini akan ikut menghapus riwayat pendaftaran tersebut, TERMASUK sambungan ke bukti bayarnya.\n\nLanjutkan?')) return;
      var erPnd=(await db.from('pendaftaran').delete().eq('kelas_dipilih',id)).error;
      if (erPnd) { alert('❌ Gagal menghapus riwayat pendaftaran: '+erPnd.message); return; }
    }
    // Hapus enrollment non-aktif yang masih nyantol
    var erEnr=(await db.from('enrollment').delete().eq('kelas_id',id)).error;
    if (erEnr) { alert('❌ Gagal menghapus data enrollment: '+erEnr.message); return; }
    var erKelas=(await db.from('kelas').delete().eq('id',id)).error;
    if (erKelas) { alert('❌ Gagal menghapus kelas: '+erKelas.message); return; }
    await loadKelas(); await loadStats();
  } catch(e) { console.error('deleteKelas:',e); alert('Error: '+e.message); }
}

function updateBulkKelas(){
  document.querySelectorAll('.chk-kelas:checked').forEach(function(c){selectedKelas.add(c.value);});
  document.querySelectorAll('.chk-kelas:not(:checked)').forEach(function(c){selectedKelas.delete(c.value);});
  var bar=document.getElementById('bulkBarKelas');
  if(selectedKelas.size>0){bar.classList.add('show');document.getElementById('bulkCountKelas').textContent=selectedKelas.size+' kelas dipilih';}
  else bar.classList.remove('show');
}
function toggleAllKelas(cb){document.querySelectorAll('.chk-kelas').forEach(function(c){c.checked=cb.checked;cb.checked?selectedKelas.add(c.value):selectedKelas.delete(c.value);});updateBulkKelas();}
async function bulkDeleteKelas(){
  if(!confirm('Hapus '+selectedKelas.size+' kelas?\n(Kelas yang pernah punya murid akan diarsipkan, bukan dihapus.)')) return;
  var gagal=[], berhasil=0, arsip=0;
  for(var id of selectedKelas){
    var k=allKelas.find(function(x){return x.id===id;});
    var kode=k?k.kode_kelas:id;
    var enrollAktif=(await db.from('enrollment').select('id').eq('kelas_id',id).eq('is_active',true)).data||[];
    if (enrollAktif.length>0) { gagal.push(kode+' (masih ada murid aktif)'); continue; }
    var riw=(await db.from('enrollment').select('id',{count:'exact',head:true}).eq('kelas_id',id)).count||0;
    if (riw>0) { // punya riwayat murid: arsipkan, bukan hapus
      var pnB=periodeNow();
      var erB=(await db.from('kelas').update({is_active:false,periode_selesai_tahun:pnB.tahun,periode_selesai_semester:pnB.semester}).eq('id',id)).error;
      if (erB) gagal.push(kode+' ('+erB.message+')'); else arsip++;
      continue;
    }
    var pendaftaranTerkait=(await db.from('pendaftaran').select('id').eq('kelas_dipilih',id)).data||[];
    if (pendaftaranTerkait.length>0) await db.from('pendaftaran').delete().eq('kelas_dipilih',id);
    await db.from('enrollment').delete().eq('kelas_id',id);
    var er=(await db.from('kelas').delete().eq('id',id)).error;
    if (er) { gagal.push(kode+' ('+er.message+')'); continue; }
    berhasil++;
  }
  if (arsip||gagal.length) alert('Dihapus: '+berhasil+' kelas. Diarsipkan (punya riwayat murid): '+arsip+' kelas.'+(gagal.length?'\n\nGagal:\n'+gagal.join('\n'):''));
  clearSelectKelas();await loadKelas();await loadStats();
}
function clearSelectKelas(){selectedKelas.clear();document.querySelectorAll('.chk-kelas').forEach(function(c){c.checked=false;});document.getElementById('checkAllKelas').checked=false;document.getElementById('bulkBarKelas').classList.remove('show');}

// ============================================
// DATA MURID — toggle status + fix enrollment
// ============================================
async function loadMurid() {
  try {
    var res=await db.from('siswa').select('*, enrollment(is_active,kelas:kelas_id(kode_kelas,jilid,nama_level,program_id))').order('nomor_induk');
    var plIds=await getPlacementWaitingIds();
    var list=(res.data||[]).filter(function(s){return plIds.indexOf(s.id)<0;});
    if (activeProgramId) {
      // Murid tampil jika punya kelas aktif di program ini, ATAU pernah/masih terdaftar di kelas program ini
      // (murid yang dinonaktifkan tetap muncul supaya bisa diaktifkan lagi), ATAU belum punya kelas sama sekali.
      list = list.filter(function(s){
        var en = s.enrollment || [];
        if (!en.length) return true;
        for (var ei=0; ei<en.length; ei++) {
          if (en[ei].kelas && en[ei].kelas.program_id===activeProgramId) return true;
        }
        return false;
      });
    }
    allMurid=list; filterMurid();
  } catch(e){console.error('loadMurid:',e);}
}

function renderMurid(list) {
  var tbody=document.getElementById('tableMurid');
  var showMandarin = isMandarinActive();
  var thMandarin = document.getElementById('thNamaMandarinMurid');
  if (thMandarin) thMandarin.style.display = showMandarin ? '' : 'none';
  if(!list.length){tbody.innerHTML='<tr><td colspan="'+(showMandarin?8:7)+'" style="text-align:center;padding:40px;color:#6b7280">Belum ada murid</td></tr>';return;}
  var html='';
  for(var i=0;i<list.length;i++){
    var s=list[i];
    var ae=null;
    if(s.enrollment){for(var ei=0;ei<s.enrollment.length;ei++){if(s.enrollment[ei].is_active){ae=s.enrollment[ei];break;}}}
    var kelas=ae?ae.kelas:null;
    var kelasLama=null;
    if(!kelas && s.enrollment && s.enrollment.length){ for(var eq=s.enrollment.length-1;eq>=0;eq--){ if(s.enrollment[eq].kelas){ kelasLama=s.enrollment[eq].kelas; break; } } }
    html += '<tr>'
      +'<td><input type="checkbox" class="row-checkbox chk-murid" value="'+s.id+'" onchange="updateBulkMurid()"></td>'
      +'<td style="color:#6b7280">'+(i+1)+'</td>'
      +'<td>'+s.nomor_induk+'</td>'
      +'<td><span class="table-link" onclick="showDetailMurid(\''+s.id+'\')">'+s.nama_lengkap+'</span></td>'
      +(showMandarin ? '<td style="color:#6b7280">'+(s.nama_mandarin||'—')+'</td>' : '')
      +'<td style="font-family:monospace">'+(kelas?kelas.kode_kelas:(kelasLama?'<span style="color:#9ca3af" title="Kelas sebelumnya (sudah tidak aktif)">'+kelasLama.kode_kelas+' ·lama</span>':'—'))+'</td>'
      +'<td>'
      +'<label class="toggle"><input type="checkbox" '+(s.status?'checked':'')+' onchange="updateStatusMurid(\''+s.id+'\',this.checked)"><span class="toggle-slider"></span></label>'
      +'<span style="margin-left:6px;font-size:11px;color:'+(s.status?'var(--green)':'#9ca3af')+'">'+(s.status?'Aktif':'Nonaktif')+'</span>'
      +'</td>'
      +'<td style="display:flex;gap:4px">'
      +'<button class="btn-icon" onclick="showDetailMurid(\''+s.id+'\')">👁</button>'
      +'<button class="btn btn-secondary btn-sm" onclick="openEditMurid(\''+s.id+'\')">✏️</button>'
      +'<button class="btn btn-danger btn-sm" onclick="deleteMurid(\''+s.id+'\',\''+s.nama_lengkap.replace(/'/g,"'")+'\')">🗑️</button>'
      +'</td></tr>';
  }
  var nAktif=list.filter(function(x){return x.status;}).length;
  html += '<tr style="background:#fdf2f8;font-weight:700"><td colspan="'+(showMandarin?8:7)+'" style="padding:12px 16px">Total: '+list.length+' murid <span style="font-weight:400;color:#6b7280">('+nAktif+' aktif, '+(list.length-nAktif)+' nonaktif)</span></td></tr>';
  tbody.innerHTML=html;
}

async function updateStatusMurid(id, active) {
  try {
    await db.from('siswa').update({status:active}).eq('id',id);
    // Sync enrollment: kalau nonaktif → nonaktifkan semua enrollment aktif
    if (!active) {
      await db.from('enrollment').update({is_active:false}).eq('siswa_id',id).eq('is_active',true);
    } else {
      // Diaktifkan lagi: kembalikan ke kelas terakhirnya jika kelas itu masih aktif
      var er = await db.from('enrollment').select('id,is_active,kelas:kelas_id(kode_kelas,is_active)').eq('siswa_id',id);
      var rows = er.data||[];
      var sudahAktif = rows.some(function(x){return x.is_active;});
      var kandidat = rows.filter(function(x){return !x.is_active && x.kelas && x.kelas.is_active;});
      if (!sudahAktif && kandidat.length) {
        if (confirm('Murid diaktifkan.\n\nKembalikan ke kelas '+kandidat[kandidat.length-1].kelas.kode_kelas+'?\n\nOK = ya, Cancel = tidak (atur kelas nanti lewat Edit Murid).')) {
          await db.from('enrollment').update({is_active:true}).eq('id',kandidat[kandidat.length-1].id);
        }
      } else if (!sudahAktif) {
        alert('Murid sudah aktif, tetapi belum punya kelas aktif. Masukkan ke kelas lewat Edit Murid atau menu Kelas.');
      }
    }
    await loadMurid(); await loadStats();
  }
  catch(e) { alert('Error: '+e.message); }
}

function filterMurid() {
  var isMandarin = isMandarinActive();
  var jilidFilterEl = document.getElementById('filterJilidMurid');
  var tingkatFilterEl = document.getElementById('filterTingkatMurid');
  jilidFilterEl.style.display = isMandarin ? '' : 'none';
  tingkatFilterEl.style.display = isMandarin ? 'none' : '';

  var q=document.getElementById('searchMurid').value.toLowerCase();
  var st=document.getElementById('filterStatusMurid').value;
  var jl=jilidFilterEl.value;
  var tk=tingkatFilterEl.value;
  renderMurid(allMurid.filter(function(s){
    var mq=s.nama_lengkap.toLowerCase().indexOf(q)>=0||s.nomor_induk.toLowerCase().indexOf(q)>=0||(s.nama_mandarin||'').toLowerCase().indexOf(q)>=0;
    var ms=st===''||String(s.status)===st;
    var ae=null; if(s.enrollment){for(var ei=0;ei<s.enrollment.length;ei++){if(s.enrollment[ei].is_active){ae=s.enrollment[ei];break;}}}
    var mj = isMandarin ? (jl===''||String(ae&&ae.kelas?ae.kelas.jilid:'')===jl) : true;
    var mt = (!isMandarin && tk) ? !!(ae && ae.kelas && ae.kelas.nama_level && ae.kelas.nama_level.indexOf(tk)===0) : true;
    return mq&&ms&&mj&&mt;
  }));
}

function showDetailMurid(id) {
  var s=null; for(var i=0;i<allMurid.length;i++){if(allMurid[i].id===id){s=allMurid[i];break;}}
  if(!s) return;
  var ae=null; if(s.enrollment){for(var ei=0;ei<s.enrollment.length;ei++){if(s.enrollment[ei].is_active){ae=s.enrollment[ei];break;}}}
  var kelas=ae?ae.kelas:null;
  document.getElementById('detailMuridContent').innerHTML =
    '<div style="text-align:center;margin-bottom:16px">'
    +'<div class="avatar avatar-lg" style="margin:0 auto">'+s.nama_lengkap[0].toUpperCase()+'</div>'
    +'<div style="font-size:18px;font-weight:700;margin-top:8px">'+s.nama_lengkap+'</div>'
    +(s.nama_mandarin?'<div style="font-size:16px;color:#6b7280">'+s.nama_mandarin+'</div>':'')
    +'<span class="badge '+(s.status?'badge-green':'badge-red')+'" style="margin-top:4px">'+(s.status?'Aktif':'Nonaktif')+'</span></div>'
    +'<div class="modal-row"><span class="modal-label">No. Induk</span><span class="modal-value">'+s.nomor_induk+'</span></div>'
    +'<div class="modal-row"><span class="modal-label">HP Murid</span><span class="modal-value">'+(s.telepon||'—')+'</span></div>'
    +'<div class="modal-row"><span class="modal-label">HP Orang Tua</span><span class="modal-value">'+(s.telepon_ortu||'—')+'</span></div>'
    +'<div class="modal-row"><span class="modal-label">Tempat Lahir</span><span class="modal-value">'+(s.tempat_lahir||'—')+'</span></div>'
    +'<div class="modal-row"><span class="modal-label">Tanggal Lahir</span><span class="modal-value">'+(s.tanggal_lahir?new Date(s.tanggal_lahir).toLocaleDateString('id-ID'):'—')+'</span></div>'
    +'<div class="modal-row"><span class="modal-label">Alamat</span><span class="modal-value">'+(s.alamat||'—')+'</span></div>'
    +'<div class="modal-row"><span class="modal-label">Kelas</span><span class="modal-value" style="font-family:monospace">'+(kelas?kelas.kode_kelas:'—')+'</span></div>'
    +'<div class="modal-row"><span class="modal-label">Tanggal Join</span><span class="modal-value">'+(s.tanggal_join?new Date(s.tanggal_join).toLocaleDateString('id-ID'):'—')+'</span></div>'
    +'<div style="margin-top:16px"><button class="btn btn-secondary btn-sm" onclick="openEditMurid(\''+s.id+'\');closeModal(\'modalDetailMurid\')">✏️ Edit Data</button></div>';
  document.getElementById('modalDetailMurid').classList.remove('hidden');
}

async function populateKelasDropdownMurid(selectedKelasId) {
  var sel = document.getElementById('mm_kelas');
  var q = db.from('kelas').select('id,kode_kelas,jilid,nama_level,hari_belajar,sesi,program_id,menunggu_semester,periode_mulai_tahun,periode_mulai_semester').or('is_active.eq.true,menunggu_semester.eq.true').order('kode_kelas');
  if (typeof activeProgramId !== 'undefined' && activeProgramId) q = q.eq('program_id', activeProgramId);
  var kelasList = (await q).data || [];
  var opts = '<option value="">-- Pilih --</option>';
  for (var i=0; i<kelasList.length; i++) {
    var k = kelasList[i];
    var jamLbl = k.sesi==='sore' ? '16:00–17:45' : k.sesi==='malam' ? '18:00–19:45' : (k.sesi||'');
    var lvl = kelasLevelLabel(k);
    opts += '<option value="'+k.id+'" data-jilid="'+k.jilid+'">'+k.kode_kelas+(lvl?' — '+lvl:'')+' ('+jamLbl+')'+(k.menunggu_semester?' \uD83D\uDD52 Semester Baru '+k.periode_mulai_tahun+' Sem '+k.periode_mulai_semester:'')+'</option>';
  }
  sel.innerHTML = opts;
  sel.value = selectedKelasId || '';
}

function openModalTambahMurid() {
  izinTambahMurid().then(function(ok){ if (!ok) { pesanTambahMuridTerkunci(); return; } _openModalTambahMurid(); });
}
function _openModalTambahMurid() {
  editingMuridId=null;
  document.getElementById('modalMuridTitle').textContent='Tambah Murid';
  document.getElementById('mm_id').value='';
  ['mm_namaIndo','mm_namaMandarin','mm_hpMurid','mm_hpOrtu','mm_tempatLahir','mm_alamat'].forEach(function(id){document.getElementById(id).value='';});
  ['mm_tanggalLahir','mm_tanggalJoin'].forEach(function(id){document.getElementById(id).value='';});
  document.getElementById('mm_namaMandarinWrap').style.display = isMandarinActive() ? '' : 'none';
  populateKelasDropdownMurid('');
  document.getElementById('mm_status').value='true';
  document.getElementById('mm_tanggalJoin').value=new Date().toISOString().split('T')[0];
  var pnt = periodeNow(); document.getElementById('mm_pdTahun').value = pnt.tahun; document.getElementById('mm_pdSem').value = pnt.semester;
  document.getElementById('modalMurid').classList.remove('hidden');
}

async function openEditMurid(id) {
  editingMuridId=id;
  var s=null; for(var i=0;i<allMurid.length;i++){if(allMurid[i].id===id){s=allMurid[i];break;}} if(!s) return;
  document.getElementById('modalMuridTitle').textContent='Edit Data Murid';
  document.getElementById('mm_id').value=s.id;
  document.getElementById('mm_namaIndo').value=s.nama_lengkap||'';
  document.getElementById('mm_namaMandarin').value=s.nama_mandarin||'';
  document.getElementById('mm_namaMandarinWrap').style.display = isMandarinActive() ? '' : 'none';
  document.getElementById('mm_hpMurid').value=s.telepon||'';
  document.getElementById('mm_hpOrtu').value=s.telepon_ortu||'';
  document.getElementById('mm_tempatLahir').value=s.tempat_lahir||'';
  document.getElementById('mm_tanggalLahir').value=s.tanggal_lahir||'';
  document.getElementById('mm_alamat').value=s.alamat||'';
  document.getElementById('mm_tanggalJoin').value=s.tanggal_join||'';
  var pne = periodeNow();
  document.getElementById('mm_pdTahun').value = s.periode_daftar_tahun || pne.tahun; document.getElementById('mm_pdSem').value = s.periode_daftar_semester || pne.semester;
  // Cari kelas aktif murid ini dari enrollment
  var enr = (await db.from('enrollment').select('kelas_id').eq('siswa_id',id).eq('is_active',true).limit(1)).data || [];
  await populateKelasDropdownMurid(enr.length>0 ? enr[0].kelas_id : '');
  document.getElementById('mm_status').value=String(s.status);
  document.getElementById('modalMurid').classList.remove('hidden');
}

async function simpanMurid() {
  var namaIndo=document.getElementById('mm_namaIndo').value.trim();
  var hpOrtu=document.getElementById('mm_hpOrtu').value.trim();
  if(!namaIndo||!hpOrtu){alert('Nama dan HP Orang Tua wajib!');return;}
  try {
    if (!editingMuridId) {
      var dup=(await db.from('siswa').select('id,status').ilike('nama_lengkap',namaIndo)).data||[];
      var aktif=dup.filter(function(x){return x.status;});
      var nonAktif=dup.filter(function(x){return !x.status;});
      if(aktif.length>0){alert('⚠️ Murid "'+namaIndo+'" sudah AKTIF!\nCek tab Data Murid.');return;}
      if(nonAktif.length>0){if(!confirm('⚠️ Ditemukan murid "'+namaIndo+'" yang TIDAK AKTIF.\nApakah ini murid berbeda?\n• OK → Daftar baru\n• Batal → Aktifkan murid lama via toggle'))return;}
    }
    var kelasSel = document.getElementById('mm_kelas');
    var kelasId = kelasSel.value || null;
    var jilidTerpilih = kelasId ? parseInt(kelasSel.options[kelasSel.selectedIndex].getAttribute('data-jilid')) : null;
    var data={
      nama_lengkap:namaIndo,
      nama_mandarin:document.getElementById('mm_namaMandarin').value.trim()||null,
      telepon:document.getElementById('mm_hpMurid').value.trim()||null,
      telepon_ortu:hpOrtu,
      tempat_lahir:document.getElementById('mm_tempatLahir').value.trim()||null,
      tanggal_lahir:document.getElementById('mm_tanggalLahir').value||null,
      alamat:document.getElementById('mm_alamat').value.trim()||null,
      tanggal_join:document.getElementById('mm_tanggalJoin').value||null,
      periode_daftar_tahun:parseInt(document.getElementById('mm_pdTahun').value)||null,
      periode_daftar_semester:parseInt(document.getElementById('mm_pdSem').value)||null,
      tingkat_jilid:jilidTerpilih,
      status:document.getElementById('mm_status').value==='true'
    };
    var siswaId;
    if(editingMuridId){
      var er=(await db.from('siswa').update(data).eq('id',editingMuridId)).error;
      if(er){alert('Error: '+er.message);return;}
      siswaId=editingMuridId;
      // Cek enrollment aktif saat ini
      var enrNow=(await db.from('enrollment').select('id,kelas_id').eq('siswa_id',siswaId).eq('is_active',true)).data||[];
      var kelasLama = enrNow.length>0 ? enrNow[0].kelas_id : null;
      if (kelasId !== kelasLama) {
        // Nonaktifkan enrollment lama
        if (enrNow.length>0) await db.from('enrollment').update({is_active:false}).eq('siswa_id',siswaId).eq('is_active',true);
        // Aktifkan/insert enrollment baru
        if (kelasId) {
          var existing=(await db.from('enrollment').select('id').eq('siswa_id',siswaId).eq('kelas_id',kelasId)).data||[];
          if (existing.length>0) await db.from('enrollment').update({is_active:true}).eq('id',existing[0].id);
          else await db.from('enrollment').insert({siswa_id:siswaId,kelas_id:kelasId,is_active:true});
        }
      }
      alert('✅ Data murid diupdate!');
    } else {
      var pfx=currentProgramPrefix()+'S';
      data.nomor_induk=await generateNomorInduk(pfx);
      var ins=(await db.from('siswa').insert(data).select('id').single());
      if(ins.error){alert('Error: '+ins.error.message);return;}
      siswaId=ins.data.id;
      if (kelasId) {
        var erEnr=(await db.from('enrollment').insert({siswa_id:siswaId,kelas_id:kelasId,is_active:true})).error;
        if (erEnr) { alert('⚠️ Murid tersimpan, tapi gagal mendaftarkan ke kelas: '+erEnr.message); }
      }
      alert('✅ Murid ditambahkan! No. Induk: '+data.nomor_induk);
    }
    closeModal('modalMurid'); await loadMurid(); await loadStats();
  } catch(e){console.error('simpanMurid:',e);alert('Error: '+e.message);}
}

async function deleteMurid(id,nama) {
  if(!confirm('Hapus murid "'+nama+'"?\n\nSemua data terkait (enrollment, iuran, absensi, penilaian) juga akan ikut terhapus permanen.')) return;
  var btn = event?.target;
  if(btn) { btn.disabled=true; btn.textContent='⏳'; }
  try {
    await db.from('absensi').delete().eq('siswa_id',id);
    await db.from('nilai_detail').delete().eq('siswa_id',id);
    await db.from('penilaian').delete().eq('siswa_id',id);
    await db.from('iuran').delete().eq('siswa_id',id);
    await db.from('enrollment').delete().eq('siswa_id',id);
    var {error} = await db.from('siswa').delete().eq('id',id);
    if(error) { alert('❌ Gagal hapus: '+error.message); return; }
    alert('✅ Murid "'+nama+'" berhasil dihapus.');
  } catch(e) { alert('❌ Error: '+e.message); }
  await loadMurid(); await loadStats();
}

function updateBulkMurid(){
  document.querySelectorAll('.chk-murid:checked').forEach(function(c){selectedMurid.add(c.value);});
  document.querySelectorAll('.chk-murid:not(:checked)').forEach(function(c){selectedMurid.delete(c.value);});
  var bar=document.getElementById('bulkBarMurid');
  if(selectedMurid.size>0){bar.classList.add('show');document.getElementById('bulkCountMurid').textContent=selectedMurid.size+' murid dipilih';}
  else bar.classList.remove('show');
}
function toggleAllMurid(cb){document.querySelectorAll('.chk-murid').forEach(function(c){c.checked=cb.checked;cb.checked?selectedMurid.add(c.value):selectedMurid.delete(c.value);});updateBulkMurid();}
async function bulkDeleteMurid(){
  if(!confirm('Hapus '+selectedMurid.size+' murid?\n\nSemua data terkait (enrollment, iuran, absensi, penilaian) juga akan ikut terhapus permanen.')) return;
  var ids = Array.from(selectedMurid);
  for(var id of ids){
    await db.from('absensi').delete().eq('siswa_id',id);
    await db.from('nilai_detail').delete().eq('siswa_id',id);
    await db.from('penilaian').delete().eq('siswa_id',id);
    await db.from('iuran').delete().eq('siswa_id',id);
    await db.from('enrollment').delete().eq('siswa_id',id);
    await db.from('siswa').delete().eq('id',id);
  }
  clearSelectMurid(); await loadMurid(); await loadStats();
}
function clearSelectMurid(){selectedMurid.clear();document.querySelectorAll('.chk-murid').forEach(function(c){c.checked=false;});document.getElementById('checkAllMurid').checked=false;document.getElementById('bulkBarMurid').classList.remove('show');}

// ============================================
// DATA GURU — toggle status
// ============================================
// ============================================
// HELPERS
// ============================================
async function populateGuruDropdowns() {
  try {
    var q = db.from('guru').select('id,nama_lengkap,kode_guru').eq('is_active',true);
    if (typeof activeProgramId !== 'undefined' && activeProgramId) q = q.eq('program_id', activeProgramId);
    var data=(await q).data||[];
    var fOpts='<option value="">Semua Guru</option>';
    for(var i=0;i<data.length;i++){
      fOpts+='<option value="'+data[i].id+'">'+data[i].nama_lengkap+'</option>';
    }
    var fg=document.getElementById('filterGuruKelas'); if(fg) fg.innerHTML=fOpts;
  } catch(e){console.error('populateGuruDropdowns:',e);}
}

var programListAdmin = [];
async function populateProgramDropdownKelas() {
  try {
    var { data } = await db.from('program').select('*').eq('is_active', true).order('urutan');
    programListAdmin = data || [];
    var opts = '<option value="">-- Pilih --</option>';
    for (var i=0;i<programListAdmin.length;i++) opts += '<option value="'+programListAdmin[i].id+'">'+programListAdmin[i].nama+'</option>';
    document.getElementById('mk_program').innerHTML = opts;
  } catch(e){ console.error('populateProgramDropdownKelas:',e); }
}

async function onProgramKelasChange() {
  var programId = document.getElementById('mk_program').value;
  var gsel = document.getElementById('mk_guru');
  var prog = programListAdmin.find(function(p){ return p.id === programId; });
  var isMandarin = prog && prog.kode === 'MANDARIN';
  var isCalistung = prog && prog.kode === 'CALISTUNG';
  document.getElementById('mk_jilid_wrap').style.display = isMandarin ? '' : 'none';
  document.getElementById('mk_tk_tingkat_wrap').style.display = isCalistung ? '' : 'none';
  document.getElementById('mk_tk_nomor_wrap').style.display = isCalistung ? '' : 'none';
  document.getElementById('mk_hari_select_wrap').style.display = isMandarin ? '' : 'none';
  document.getElementById('mk_sesi_select_wrap').style.display = isMandarin ? '' : 'none';
  document.getElementById('mk_sesi_text_wrap').style.display = isMandarin ? 'none' : '';
  document.getElementById('mk_note_manual').style.display = isMandarin ? 'none' : '';
  if (!isMandarin) document.getElementById('mk_jilid').value = '';
  if (!isCalistung) { document.getElementById('mk_tk_tingkat').value=''; document.getElementById('mk_tk_nomor').value=''; }

  if (!programId) { gsel.innerHTML = '<option value="">-- Pilih Program dulu --</option>'; updateKodePreview(); return; }

  var { data } = await db.from('guru')
    .select('id,nama_lengkap,kode_guru,is_active')
    .eq('program_id', programId).eq('is_active', true);
  var opts = '<option value="">-- Pilih --</option>';
  (data||[]).forEach(function(g){
    opts += '<option value="'+g.id+'" data-kode="'+g.kode_guru+'">'+g.nama_lengkap+' ['+g.kode_guru+']</option>';
  });
  gsel.innerHTML = opts;
  updateKodePreview();
  updateGuruRekomendasi();
}

async function populateKelasSelect(elId, includeWaiting) {
  try {
    var q=db.from('kelas').select('id,kode_kelas,jilid,nama_level,menunggu_semester,periode_mulai_tahun,periode_mulai_semester').order('kode_kelas');
    q = includeWaiting ? q.or('is_active.eq.true,menunggu_semester.eq.true') : q.eq('is_active',true);
    if (typeof activeProgramId !== 'undefined' && activeProgramId) q = q.eq('program_id', activeProgramId);
    var data=(await q).data||[];
    var html='<option value="">-- Pilih Kelas --</option>';
    for(var i=0;i<data.length;i++){
      var lvl = kelasLevelLabel(data[i]);
      html+='<option value="'+data[i].id+'">'+data[i].kode_kelas+(lvl?' — '+lvl:'')+(data[i].menunggu_semester?' 🕒 Semester Baru '+data[i].periode_mulai_tahun+' Sem '+data[i].periode_mulai_semester:'')+'</option>';
    }
    document.getElementById(elId).innerHTML=html;
  } catch(e){console.error('populateKelasSelect:',e);}
}

function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

// ============================================
// NOTULEN RAPAT & TO DO LIST
// ============================================
var NT_CAN_EDIT = true; // Admin boleh edit

function switchSubtabNT(sub) {
  document.querySelectorAll('.btn-subtab-nt').forEach(function(b) {
    var active = b.dataset.subtab === sub;
    b.style.borderBottomColor = active ? '#b01020' : 'transparent';
    b.style.color = active ? '#b01020' : '#6b7280';
  });
  document.getElementById('subtab-notulen').style.display = sub === 'notulen' ? 'block' : 'none';
  document.getElementById('subtab-todo').style.display = sub === 'todo' ? 'block' : 'none';
}

async function loadNotulenTodo() {
  document.getElementById('ntNotulenToolbar').innerHTML = NT_CAN_EDIT
    ? '<button class="btn btn-primary" onclick="openModalNotulen()">➕ Tambah Catatan</button>' : '';
  document.getElementById('ntTodoToolbar').innerHTML = NT_CAN_EDIT
    ? '<button class="btn btn-primary" onclick="openModalTodo()">➕ Tambah Tugas</button> <button class="btn btn-secondary" onclick="Notif.openKirim()">🔔 Kirim Notifikasi</button>' : '';
  await loadNotulenList();
  await loadTodoList();
}

async function loadNotulenList() {
  var q = db.from('notulen_rapat').select('*, pembuat:created_by(nama_lengkap)').order('tanggal', { ascending: false });
  if (activeProgramId) q = q.eq('program_id', activeProgramId);
  var { data } = await q;
  var wrap = document.getElementById('listNotulen');
  if (!data || !data.length) { wrap.innerHTML = '<div style="text-align:center;padding:40px;color:#6b7280">Belum ada catatan</div>'; return; }
  wrap.innerHTML = data.map(function(n) {
    return '<div style="background:white;border:1px solid #e5e7eb;border-radius:10px;padding:16px 20px;margin-bottom:12px">'
      + '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">'
      + '<div><div style="font-weight:700;font-size:15px;color:var(--text)">'+n.judul+'</div>'
      + '<div style="font-size:12px;color:#6b7280;margin-top:2px">'+new Date(n.tanggal).toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'})+' · oleh '+(n.pembuat?n.pembuat.nama_lengkap:'-')+'</div></div>'
      + (NT_CAN_EDIT ? '<div style="display:flex;gap:6px;flex-shrink:0">'
        + '<button class="btn btn-secondary btn-sm" onclick=\'openModalNotulen('+JSON.stringify(n).replace(/'/g,"&#39;")+')\'>✏️ Edit</button>'
        + '<button class="btn btn-danger btn-sm" onclick="hapusNotulen(\''+n.id+'\')">🗑️</button></div>' : '')
      + '</div>'
      + '<div style="margin-top:10px;font-size:13px;color:var(--text-2);white-space:pre-wrap">'+n.isi+'</div>'
      + '</div>';
  }).join('');
}

function openModalNotulen(n) {
  document.getElementById('modalNotulenTitle').textContent = n ? 'Edit Catatan' : 'Tambah Catatan';
  document.getElementById('nt_id').value = n ? n.id : '';
  document.getElementById('nt_judul').value = n ? n.judul : '';
  document.getElementById('nt_tanggal').value = n ? n.tanggal : new Date().toISOString().slice(0,10);
  document.getElementById('nt_isi').value = n ? n.isi : '';
  document.getElementById('modalNotulen').classList.remove('hidden');
}

async function simpanNotulen() {
  var id = document.getElementById('nt_id').value;
  var judul = document.getElementById('nt_judul').value.trim();
  var tanggal = document.getElementById('nt_tanggal').value;
  var isi = document.getElementById('nt_isi').value.trim();
  if (!judul || !tanggal || !isi) { alert('Judul, tanggal, dan isi wajib diisi!'); return; }
  var { data: { user } } = await db.auth.getUser();
  if (id) {
    var { error } = await db.from('notulen_rapat').update({ judul: judul, tanggal: tanggal, isi: isi, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) { alert('Error: '+error.message); return; }
  } else {
    var ins = await db.from('notulen_rapat').insert({ judul: judul, tanggal: tanggal, isi: isi, program_id: activeProgramId, created_by: user.id });
    if (ins.error) { alert('Error: '+ins.error.message); return; }
  }
  closeModal('modalNotulen');
  await loadNotulenList();
}

async function hapusNotulen(id) {
  if (!confirm('Hapus catatan ini?')) return;
  var { error } = await db.from('notulen_rapat').delete().eq('id', id);
  if (error) { alert('Error: '+error.message); return; }
  await loadNotulenList();
}

async function loadTodoList() {
  var q = db.from('todo_list').select('*, pembuat:created_by(nama_lengkap)')
    .order('status', { ascending: true }).order('deadline', { ascending: true, nullsFirst: false });
  if (activeProgramId) q = q.eq('program_id', activeProgramId);
  var { data } = await q;
  var tbody = document.getElementById('tableTodo');
  if (!data || !data.length) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:40px;color:#6b7280">Belum ada tugas</td></tr>'; return; }
  tbody.innerHTML = data.map(function(t) {
    var done = t.status === 'selesai';
    var aksi = NT_CAN_EDIT
      ? '<button class="btn btn-secondary btn-sm" onclick="toggleTodoStatus(\''+t.id+'\',\''+(done?'belum':'selesai')+'\')">'+(done?'↩️ Batal':'✓ Selesai')+'</button>'
        + ' <button class="btn btn-secondary btn-sm" onclick=\'openModalTodo('+JSON.stringify(t).replace(/'/g,"&#39;")+')\'>✏️</button>'
        + ' <button class="btn btn-danger btn-sm" onclick="hapusTodo(\''+t.id+'\')">🗑️</button>'
      : '—';
    return '<tr style="'+(done?'opacity:0.55':'')+'">'
      + '<td>'+(done ? '<span class="badge badge-green">Selesai ✓</span>' : '<span class="badge badge-red">Belum</span>')+'</td>'
      + '<td><strong style="'+(done?'text-decoration:line-through':'')+'">'+t.judul+'</strong></td>'
      + '<td style="font-size:12px;color:#6b7280">'+(t.deskripsi||'—')+'</td>'
      + '<td>'+(t.deadline ? new Date(t.deadline).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}) : '—')+'</td>'
      + '<td style="font-size:12px;color:#6b7280">'+(t.pembuat?t.pembuat.nama_lengkap:'-')+'</td>'
      + '<td style="white-space:nowrap">'+aksi+'</td>'
      + '</tr>';
  }).join('');
}

function openModalTodo(t) {
  document.getElementById('modalTodoTitle').textContent = t ? 'Edit Tugas' : 'Tambah Tugas';
  document.getElementById('td_id').value = t ? t.id : '';
  document.getElementById('td_judul').value = t ? t.judul : '';
  document.getElementById('td_deskripsi').value = t ? (t.deskripsi||'') : '';
  document.getElementById('td_deadline').value = t ? (t.deadline||'') : '';
  document.getElementById('modalTodo').classList.remove('hidden');
}

async function simpanTodo() {
  var id = document.getElementById('td_id').value;
  var judul = document.getElementById('td_judul').value.trim();
  var deskripsi = document.getElementById('td_deskripsi').value.trim();
  var deadline = document.getElementById('td_deadline').value || null;
  if (!judul) { alert('Judul tugas wajib diisi!'); return; }
  var { data: { user } } = await db.auth.getUser();
  if (id) {
    var { error } = await db.from('todo_list').update({ judul: judul, deskripsi: deskripsi, deadline: deadline, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) { alert('Error: '+error.message); return; }
  } else {
    var ins = await db.from('todo_list').insert({ judul: judul, deskripsi: deskripsi, deadline: deadline, program_id: activeProgramId, status: 'belum', created_by: user.id });
    if (ins.error) { alert('Error: '+ins.error.message); return; }
  }
  closeModal('modalTodo');
  await loadTodoList();
}

async function toggleTodoStatus(id, newStatus) {
  var { error } = await db.from('todo_list').update({ status: newStatus, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) { alert('Error: '+error.message); return; }
  await loadTodoList();
}

async function hapusTodo(id) {
  if (!confirm('Hapus tugas ini?')) return;
  var { error } = await db.from('todo_list').delete().eq('id', id);
  if (error) { alert('Error: '+error.message); return; }
  await loadTodoList();
}
document.addEventListener('click', function(e) { if(e.target.classList.contains('modal-overlay')) e.target.classList.add('hidden'); });

// ============================================
// DATA GURU (VIEW ONLY — Admin TU)
// ============================================
async function loadGuruAdmin() {
  var tbody = document.getElementById('tableGuruAdmin');
  if (!tbody) return;
  tbody.innerHTML = '<tr class="loading-row"><td colspan="7">⏳ Memuat...</td></tr>';
  var q = db.from('guru').select('*, kelas(id, is_active)').order('nomor_induk');
  if (activeProgramId) q = q.eq('program_id', activeProgramId);
  var { data } = await q;
  if (!data || !data.length) { tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px;color:#6b7280">Belum ada data guru</td></tr>'; return; }
  var nGuruAktif = data.filter(function(g){return g.is_active;}).length;
  tbody.innerHTML = data.map(function(g, gi) {
    var jmlKelas = (g.kelas||[]).filter(function(k){return k.is_active;}).length;
    return '<tr>'
      +'<td style="color:#6b7280">'+(gi+1)+'</td>'
      +'<td>'+(g.nomor_induk||'—')+'</td>'
      +'<td><span style="font-family:monospace;font-weight:700;color:var(--pink)">'+g.kode_guru+'</span></td>'
      +'<td><strong>'+g.nama_lengkap+'</strong></td>'
      +'<td>'+(g.telepon||'—')+'</td>'
      +'<td>'+jmlKelas+' kelas</td>'
      +'<td>'+(g.is_active?'<span class="badge badge-green">Aktif</span>':'<span class="badge badge-red">Nonaktif</span>')+'</td>'
      +'</tr>';
  }).join('') + '<tr style="background:#fdf2f8;font-weight:700"><td colspan="7" style="padding:12px 16px">Total: '+data.length+' guru <span style="font-weight:400;color:#6b7280">('+nGuruAktif+' aktif)</span></td></tr>';
}

// ============================================
// KALDIK SEMESTER
// ============================================
var editingKaldikId = null;

async function loadKaldik() {
  var tbody = document.getElementById('tableKaldik');
  if (!tbody) return;
  loadRiwayatKaldik();
  tbody.innerHTML = '<tr class="loading-row"><td colspan="6">⏳ Memuat...</td></tr>';

  var filterEl = document.getElementById('filterSemesterKaldik');
  var filterVal = filterEl ? filterEl.value : '';

  var q = db.from('kaldik').select('*').order('tanggal_mulai', {ascending: true});
  if (typeof activeProgramId !== 'undefined' && activeProgramId) q = q.eq('program_id', activeProgramId);
  if (filterVal) q = q.eq('semester', filterVal);
  var { data, error } = await q;
  if (error) { tbody.innerHTML = '<tr><td colspan="6" style="color:var(--pink)">Error: '+error.message+'</td></tr>'; return; }

  // Populate semester filter
  if (filterEl) {
    var allSem = (data||[]).map(function(d){return d.semester;});
    var uniq = allSem.filter(function(v,i,a){return a.indexOf(v)===i;}).sort();
    var curVal = filterEl.value;
    filterEl.innerHTML = '<option value="">Semua Semester</option>';
    uniq.forEach(function(s){ filterEl.innerHTML += '<option value="'+s+'"'+(s===curVal?' selected':'')+'>'+s+'</option>'; });
  }

  if (!data || !data.length) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--text-2)">Belum ada event kaldik</td></tr>'; return; }

  var html = '';
  data.forEach(function(k) {
    var tglMulai = k.tanggal_mulai ? new Date(k.tanggal_mulai).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}) : '—';
    var tglSelesai = k.tanggal_selesai ? new Date(k.tanggal_selesai).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}) : '—';
    html += '<tr>'
      +'<td><span style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:12px;font-size:12px;font-weight:600">'+k.semester+'</span></td>'
      +'<td><strong>'+k.judul+'</strong></td>'
      +'<td>'+tglMulai+'</td>'
      +'<td>'+tglSelesai+'</td>'
      +'<td style="color:var(--text-2);font-size:12px">'+kaldikKet(k.keterangan)+'</td>'
      +'<td style="display:flex;gap:4px">'
      +'<button class="btn btn-secondary btn-sm" onclick="openEditKaldik(\''+k.id+'\')">✏️</button>'
      +'<button class="btn btn-danger btn-sm" onclick="deleteKaldik(\''+k.id+'\',\''+k.judul.replace(/'/g,'\\\'')+'\')" >🗑️</button>'
      +'</td></tr>';
  });
  tbody.innerHTML = html;
}

function openModalTambahKaldik() {
  editingKaldikId = null;
  document.getElementById('modalKaldikTitle').textContent = 'Tambah Event Kaldik';
  ['kd_semester','kd_judul','kd_tglMulai','kd_tglSelesai','kd_keterangan'].forEach(function(id){ document.getElementById(id).value=''; });
  document.getElementById('modalKaldik').classList.remove('hidden');
}

async function openEditKaldik(id) {
  var { data: k } = await db.from('kaldik').select('*').eq('id', id).single();
  if (!k) return;
  editingKaldikId = id;
  document.getElementById('modalKaldikTitle').textContent = 'Edit Event Kaldik';
  document.getElementById('kd_semester').value    = k.semester || '';
  document.getElementById('kd_judul').value       = k.judul || '';
  document.getElementById('kd_tglMulai').value    = k.tanggal_mulai || '';
  document.getElementById('kd_tglSelesai').value  = k.tanggal_selesai || '';
  document.getElementById('kd_keterangan').value  = k.keterangan || '';
  document.getElementById('modalKaldik').classList.remove('hidden');
}

async function simpanKaldik() {
  var semester   = document.getElementById('kd_semester').value.trim();
  var judul      = document.getElementById('kd_judul').value.trim();
  var tglMulai   = document.getElementById('kd_tglMulai').value;
  var tglSelesai = document.getElementById('kd_tglSelesai').value || null;
  var keterangan = document.getElementById('kd_keterangan').value.trim() || null;
  if (!semester || !judul || !tglMulai) { alert('Semester, Judul, dan Tanggal Mulai wajib diisi!'); return; }
  var payload = { semester, judul, tanggal_mulai: tglMulai, tanggal_selesai: tglSelesai, keterangan, program_id: activeProgramId };
  var error;
  if (editingKaldikId) {
    ({ error } = await db.from('kaldik').update(payload).eq('id', editingKaldikId));
  } else {
    ({ error } = await db.from('kaldik').insert(payload));
  }
  if (error) { alert('❌ Gagal: '+error.message); return; }
  alert('✅ Event kaldik berhasil disimpan!');
  closeModal('modalKaldik');
  await loadKaldik();
}

async function deleteKaldik(id, judul) {
  if (!confirm('Hapus event "'+judul+'"?')) return;
  var { error } = await db.from('kaldik').delete().eq('id', id);
  if (error) { alert('❌ Gagal hapus: '+error.message); return; }
  await loadKaldik();
}

// ============================================
// RIWAYAT KALDIK — simpan ke web sebagai referensi semester berikutnya
// ============================================
async function simpanRiwayatKaldik() {
  try {
    var filterEl = document.getElementById('filterSemesterKaldik');
    var sem = filterEl ? filterEl.value : '';
    var q = db.from('kaldik').select('semester,judul,tanggal_mulai,tanggal_selesai,keterangan').order('tanggal_mulai', {ascending:true});
    if (typeof activeProgramId !== 'undefined' && activeProgramId) q = q.eq('program_id', activeProgramId);
    if (sem) q = q.eq('semester', sem);
    var r = await q;
    if (r.error) { alert('❌ Gagal membaca kaldik: ' + r.error.message); return; }
    var data = r.data || [];
    if (!data.length) { alert('Belum ada event kaldik untuk disimpan.'); return; }
    var nama = prompt('Simpan ' + data.length + ' event ke RIWAYAT.\n\nBeri nama riwayat ini:', sem ? ('Kaldik ' + sem) : ('Kaldik ' + new Date().toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'})));
    if (nama === null) return;
    nama = nama.trim();
    if (!nama) { alert('Nama riwayat wajib diisi.'); return; }
    var uid = (await db.auth.getUser()).data.user.id;
    var ins = await db.from('kaldik_riwayat').insert({ nama: nama, program_id: (typeof activeProgramId !== 'undefined' && activeProgramId) ? activeProgramId : null, jumlah_event: data.length, data: data, dibuat_oleh: uid });
    if (ins.error) { alert('❌ Gagal menyimpan: ' + ins.error.message + '\n(Sudah menjalankan fitur_kaldik_riwayat.sql?)'); return; }
    alert('✅ Tersimpan ke Riwayat Kaldik: "' + nama + '" (' + data.length + ' event).');
    loadRiwayatKaldik();
  } catch (e) { console.error('simpanRiwayatKaldik:', e); alert('Error: ' + e.message); }
}

async function loadRiwayatKaldik() {
  var box = document.getElementById('kaldikRiwayatBox');
  if (!box) return;
  try {
    var q = db.from('kaldik_riwayat').select('*').order('created_at', {ascending:false});
    if (typeof activeProgramId !== 'undefined' && activeProgramId) q = q.eq('program_id', activeProgramId);
    var r = await q;
    if (r.error) { box.innerHTML = '<div style="color:#9ca3af;font-size:12px">Riwayat belum aktif (jalankan fitur_kaldik_riwayat.sql).</div>'; return; }
    var list = r.data || [];
    if (!list.length) { box.innerHTML = '<div style="color:#9ca3af;font-size:13px;padding:8px 0">Belum ada riwayat. Klik "Simpan ke Riwayat" untuk menyimpan kaldik semester ini.</div>'; return; }
    var fmt = function(v){ return v ? new Date(v).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}) : '—'; };
    box.innerHTML = list.map(function(h) {
      var rows = (h.data || []).map(function(k) {
        return '<tr><td>' + escH(k.semester || '') + '</td><td><strong>' + escH(k.judul || '') + '</strong></td><td>' + fmt(k.tanggal_mulai) + '</td><td>' + fmt(k.tanggal_selesai) + '</td><td style="font-size:12px;color:#6b7280">' + kaldikKet(k.keterangan) + '</td></tr>';
      }).join('');
      return '<details style="border:1px solid #e5e7eb;border-radius:8px;margin-bottom:8px;background:#fff">'
        + '<summary style="cursor:pointer;padding:10px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><strong>📚 ' + escH(h.nama) + '</strong>'
        + '<span style="color:#6b7280;font-size:12px">' + h.jumlah_event + ' event · disimpan ' + fmt(h.created_at) + '</span>'
        + '<button class="btn btn-danger btn-sm" style="margin-left:auto" onclick="event.preventDefault();hapusRiwayatKaldik(\'' + h.id + '\')">🗑️ Hapus</button></summary>'
        + '<div class="table-wrap" style="margin:0"><table class="table"><thead><tr><th>Semester</th><th>Judul Event</th><th>Mulai</th><th>Selesai</th><th>Keterangan</th></tr></thead><tbody>' + rows + '</tbody></table></div></details>';
    }).join('');
  } catch (e) { console.error('loadRiwayatKaldik:', e); }
}

async function hapusRiwayatKaldik(id) {
  if (!confirm('Hapus riwayat kaldik ini? Event kaldik yang sedang aktif tidak ikut terhapus.')) return;
  var r = await db.from('kaldik_riwayat').delete().eq('id', id);
  if (r.error) { alert('❌ Gagal hapus: ' + r.error.message); return; }
  loadRiwayatKaldik();
}

// ============================================
// APPROVAL STATUS MURID
// ============================================
async function loadApprovalStatus() {
  var tbody = document.getElementById('tableApprovalStatus');
  if (!tbody) return;
  tbody.innerHTML = '<tr class="loading-row"><td colspan="9">⏳ Memuat...</td></tr>';

  var filterVal = document.getElementById('filterStatusReq').value;
  var q = db.from('request_status_murid')
    .select('*, siswa:siswa_id(nomor_induk,nama_lengkap,enrollment(is_active,kelas:kelas_id(program_id)))')
    .order('created_at', { ascending: false });
  if (filterVal) q = q.eq('status_request', filterVal);

  var { data, error } = await q;
  if (error) { tbody.innerHTML = '<tr><td colspan="9" style="color:var(--red)">Error: '+error.message+'</td></tr>'; return; }
  if (activeProgramId) {
    data = (data||[]).filter(function(r){
      var ae = null;
      if (r.siswa && r.siswa.enrollment) { for (var i=0;i<r.siswa.enrollment.length;i++){ if (r.siswa.enrollment[i].is_active){ ae = r.siswa.enrollment[i]; break; } } }
      return ae && ae.kelas && ae.kelas.program_id === activeProgramId;
    });
  }
  if (!data || !data.length) { tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:32px;color:#9ca3af">Tidak ada data</td></tr>'; return; }

  // Load nama requester dari profiles
  var requesterIds = [...new Set(data.map(function(r){ return r.requested_by; }).filter(Boolean))];
  var requesterMap = {};
  if (requesterIds.length) {
    var { data: profiles } = await db.from('profiles').select('id, nama_lengkap').in('id', requesterIds);
    (profiles||[]).forEach(function(p){ requesterMap[p.id] = p.nama_lengkap; });
  }

  tbody.innerHTML = data.map(function(r) {
    var statusDiminta = r.status_diminta
      ? '<span class="badge badge-green">Aktif</span>'
      : '<span class="badge badge-red">Nonaktif</span>';
    var statusBadge =
      r.status_request === 'pending'  ? '<span class="badge" style="background:#fef3c7;color:#92400e">⏳ Menunggu</span>' :
      r.status_request === 'approved' ? '<span class="badge badge-green">✅ Disetujui</span>' :
      '<span class="badge badge-red">❌ Ditolak</span>';
    var tgl = r.created_at ? new Date(r.created_at).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}) : '—';
    var aksi = r.status_request === 'pending'
      ? '<button class="btn btn-primary btn-sm" onclick="approveStatusRequest(\''+r.id+'\')" style="margin-right:4px">✅ Setuju</button>'
        + '<button class="btn btn-danger btn-sm" onclick="rejectStatusRequest(\''+r.id+'\')">❌ Tolak</button>'
      : '<span style="color:#9ca3af;font-size:12px">—</span>';

    var detailId = 'detail_' + r.id;
    var detailRow = '<tr id="'+detailId+'" style="display:none;background:#f9fafb">'
      + '<td colspan="5" style="padding:12px 20px">'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;font-size:12px">'
      + '<div><span style="color:#6b7280">Diminta Oleh:</span><br><strong>'+(requesterMap[r.requested_by]||'—')+'</strong></div>'
      + '<div><span style="color:#6b7280">Status Saat Ini:</span><br>'+(r.status_saat_ini?'<span class="badge badge-green">Aktif</span>':'<span class="badge badge-red">Nonaktif</span>')+'</div>'
      + '<div><span style="color:#6b7280">Alasan:</span><br><strong>'+(r.alasan||'—')+'</strong></div>'
      + '<div><span style="color:#6b7280">Tanggal:</span><br><strong>'+tgl+'</strong></div>'
      + '</div></td></tr>';

    return '<tr style="cursor:pointer" onclick="toggleDetailRow(\''+detailId+'\')">'
      + '<td style="font-family:monospace">'+(r.siswa?.nomor_induk||'—')+'</td>'
      + '<td><strong>'+(r.siswa?.nama_lengkap||'—')+'</strong></td>'
      + '<td>'+statusDiminta+'</td>'
      + '<td>'+statusBadge+'</td>'
      + '<td onclick="event.stopPropagation()">'+aksi+'</td>'
      + '</tr>' + detailRow;
  }).join('');
}

async function approveStatusRequest(id) {
  if (!confirm('Setujui perubahan status murid ini?')) return;
  try {
    var { data: req, error: errFetch } = await db.from('request_status_murid').select('*').eq('id', id).single();
    if (errFetch || !req) { alert('❌ Data request tidak ditemukan'); return; }

    var { error: errUpdateSiswa } = await db.from('siswa').update({ status: req.status_diminta }).eq('id', req.siswa_id);
    if (errUpdateSiswa) { alert('❌ Gagal update status murid: '+errUpdateSiswa.message); return; }

    var { error: errUpdateReq } = await db.from('request_status_murid')
      .update({ status_request: 'approved', approved_at: new Date().toISOString() }).eq('id', id);
    if (errUpdateReq) { alert('❌ Gagal update request: '+errUpdateReq.message); return; }

    alert('✅ Status murid berhasil diperbarui!');
    await loadApprovalStatus();
    await loadStats();
  } catch(e) { alert('Error: '+e.message); }
}

async function rejectStatusRequest(id) {
  if (!confirm('Tolak permintaan perubahan status ini?')) return;
  var { error } = await db.from('request_status_murid')
    .update({ status_request: 'rejected', approved_at: new Date().toISOString() }).eq('id', id);
  if (error) { alert('❌ Gagal: '+error.message); return; }
  alert('Permintaan ditolak.');
  await loadApprovalStatus();
}

function toggleDetailRow(id) {
  var row = document.getElementById(id);
  if (!row) return;
  row.style.display = row.style.display === 'none' ? 'table-row' : 'none';
}

// ============================================
// PENGATURAN LINK GRUP WA (per program)
// ============================================
async function loadWaGroupLink() {
  var { data } = await db.from('program').select('*').order('urutan');
  var progs = data || [];
  var wrap = document.getElementById('waGroupLinkList');
  if (!progs.length) { wrap.innerHTML = '<div style="color:#9ca3af;font-size:13px">Belum ada program terdaftar</div>'; return; }
  wrap.innerHTML = progs.map(function(p) {
    return '<div class="form-section">'
      + '<div class="form-group">'
      + '<label>Link Grup WhatsApp — ' + p.nama + '</label>'
      + '<input type="text" id="waGroupLink_' + p.id + '" placeholder="https://chat.whatsapp.com/xxxxxxxxxx" value="' + (p.wa_group_link || '') + '">'
      + '</div>'
      + '<button class="btn btn-primary btn-sm" onclick="simpanWaGroupLink(\'' + p.id + '\')">💾 Simpan</button>'
      + '<div id="waSaveMsg_' + p.id + '" style="margin-top:8px;font-size:13px"></div>'
      + '</div>';
  }).join('');
}

async function simpanWaGroupLink(programId) {
  var link = document.getElementById('waGroupLink_' + programId).value.trim();
  var msgEl = document.getElementById('waSaveMsg_' + programId);
  if (link && !link.startsWith('https://chat.whatsapp.com/')) {
    msgEl.style.color = '#dc2626';
    msgEl.textContent = '⚠️ Link harus diawali dengan https://chat.whatsapp.com/';
    return;
  }
  var { error } = await db.from('program').update({ wa_group_link: link || null }).eq('id', programId);
  if (error) { msgEl.style.color='#dc2626'; msgEl.textContent = '❌ Gagal menyimpan: '+error.message; return; }
  msgEl.style.color = '#16a34a';
  msgEl.textContent = '✅ Link berhasil disimpan!';
}
