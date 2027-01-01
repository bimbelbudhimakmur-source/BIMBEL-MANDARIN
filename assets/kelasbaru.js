// ============================================================
// KELAS SEMESTER BARU — ringkasan calon murid (BELUM resmi terdata)
// Dipakai Admin, Leader, Bendahara. Memakai global `db` dan `activeProgramId`.
// KelasBaru.muat('idBox', { badgeId: 'idBadge', auto: true })
// ============================================================
(function () {
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var NEWB = '<span title="Murid baru semester ini" style="display:inline-block;vertical-align:top;position:relative;top:-3px;margin-right:5px;padding:0 4px;font-size:9px;font-weight:800;line-height:14px;letter-spacing:.5px;color:#fff;background:#dc2626;border-radius:3px">NEW</span>';
  function isNew(sw, k) { if (!sw || !sw.periode_daftar_tahun) return false; return sw.periode_daftar_tahun * 2 + (sw.periode_daftar_semester || 1) >= (k.periode_mulai_tahun || 0) * 2 + (k.periode_mulai_semester || 1); }
  var CHIP_N = '<span title="Keputusan raport semester lalu: naik" style="display:inline-block;margin-left:6px;padding:0 5px;font-size:10px;font-weight:700;line-height:15px;border-radius:3px;background:#dcfce7;color:#166534">升 Naik</span>';
  var CHIP_T = '<span title="Keputusan raport semester lalu: tinggal" style="display:inline-block;margin-left:6px;padding:0 5px;font-size:10px;font-weight:700;line-height:15px;border-radius:3px;background:#fee2e2;color:#991b1b">留 Tinggal</span>';
  function chipH(m, id) { var h = m[id]; return h === '升班' ? CHIP_N : h === '留班' ? CHIP_T : ''; }
  async function hanteiMap(ids) {
    var m = {};
    try {
      for (var i = 0; i < ids.length; i += 200) {
        var r = await db.rpc('hantei_terakhir', { p_ids: ids.slice(i, i + 200) });
        if (r.error) break;
        (r.data || []).forEach(function (x) { m[x.siswa_id] = x.hantei; });
      }
    } catch (e) {}
    return m;
  }
  var busy = {};

  async function muat(boxId, opt) {
    opt = opt || {};
    var box = document.getElementById(boxId);
    if (!box || busy[boxId]) return;
    busy[boxId] = true;
    try {
      var kq = db.from('kelas')
        .select('id,kode_kelas,jilid,nama_level,hari_belajar,sesi,periode_mulai_tahun,periode_mulai_semester,program_id,guru:guru_id(nama_lengkap),enrollment(is_active,siswa:siswa_id(id,nomor_induk,nama_lengkap,nama_mandarin,telepon,telepon_ortu,status,periode_daftar_tahun,periode_daftar_semester))')
        .eq('menunggu_semester', true).order('jilid', { nullsFirst: true }).order('kode_kelas');
      if (typeof activeProgramId !== 'undefined' && activeProgramId) kq = kq.eq('program_id', activeProgramId);
      var kr = await kq;
      if (kr.error) throw new Error(kr.error.message);
      var kelas = kr.data || [], ids = kelas.map(function (k) { return k.id; }), pend = [];
      if (ids.length) {
        var pr = await db.from('pendaftaran')
          .select('id,kelas_dipilih,nama_lengkap,nama_mandarin,telepon,telepon_ortu,tempat_lahir,tanggal_lahir,alamat,metode_bayar,pembayaran_ok,created_at')
          .eq('status', 'pending').eq('semester_baru', true).in('kelas_dipilih', ids).order('created_at');
        if (pr.error) throw new Error('Data pendaftar: ' + pr.error.message);
        pend = pr.data || [];
      }
      var hm = await hanteiMap([].concat.apply([], kelas.map(function (k) { return (k.enrollment || []).filter(function (e) { return e.is_active && e.siswa; }).map(function (e) { return e.siswa.id; }); })));
      var total = 0, totLama = 0, totBaru = 0, totOk = 0, html = '';
      var blokKelas = '';
      kelas.forEach(function (k) {
        var lvl = (k.jilid !== null && k.jilid !== undefined) ? ('Jilid ' + (k.jilid === 0 ? 'TK' : k.jilid)) : (k.nama_level || '');
        var lama = (k.enrollment || []).filter(function (e) { return e.is_active && e.siswa && e.siswa.status !== false; })
          .map(function (e) { return e.siswa; }).sort(function (a, b) { return a.nama_lengkap.localeCompare(b.nama_lengkap); });
        var baru = pend.filter(function (x) { return x.kelas_dipilih === k.id; });
        var ok = baru.filter(function (x) { return x.pembayaran_ok; }).length;
        var jml = lama.length + baru.length;
        total += jml; totLama += lama.length; totBaru += baru.length; totOk += ok;
        blokKelas += '<div style="border:1px solid #e5e7eb;border-radius:12px;margin-bottom:16px;overflow:hidden;background:#fff">'
          + '<div style="background:#fdf2f8;padding:12px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center">'
          + '<div style="font-family:monospace;font-weight:800;font-size:15px">' + esc(k.kode_kelas) + '</div>'
          + '<div style="color:#6b7280;font-size:13px">' + esc(lvl) + ' · ' + esc(k.hari_belajar || '') + ' ' + esc(k.sesi || '') + ' · Mulai ' + (k.periode_mulai_tahun || '—') + ' Sem ' + (k.periode_mulai_semester || '—')
          + ' · Guru: <b>' + esc(k.guru ? k.guru.nama_lengkap : 'belum ditugaskan') + '</b></div>'
          + '<div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap">'
          + '<span class="badge badge-green">' + jml + ' calon murid</span>'
          + '<span class="badge badge-yellow">' + lama.length + ' dari kenaikan/tinggal</span>'
          + '<span class="badge badge-yellow">' + baru.length + ' pendaftar baru (' + ok + ' pembayaran disetujui)</span></div></div>'
          + '<div style="overflow-x:auto"><table class="table" style="margin:0"><thead><tr><th style="width:36px">No.</th><th>Nama</th><th>Nama Mandarin</th><th>HP Murid</th><th>HP Ortu</th><th>Info</th><th>Status</th></tr></thead><tbody>';
        var no = 0;
        lama.forEach(function (s) {
          no++;
          blokKelas += '<tr><td>' + no + '</td><td>' + (isNew(s, k) ? NEWB : '') + '<strong>' + esc(s.nama_lengkap) + '</strong>' + (isNew(s, k) ? '' : chipH(hm, s.id)) + '</td><td>' + esc(s.nama_mandarin || '—') + '</td><td>' + esc(s.telepon || '—') + '</td><td>' + esc(s.telepon_ortu || '—') + '</td>'
            + '<td style="font-size:12px;color:#6b7280">No. Induk ' + esc(s.nomor_induk || '—') + '</td><td><span class="badge badge-green">Murid lama (kenaikan/tinggal)</span></td></tr>';
        });
        baru.forEach(function (d) {
          no++;
          var ttl = [d.tempat_lahir, d.tanggal_lahir ? new Date(d.tanggal_lahir).toLocaleDateString('id-ID') : ''].filter(function (x) { return x && x !== '.'; }).join(', ');
          var metode = d.metode_bayar === 'cash' ? '💵 Cash' : d.metode_bayar === 'transfer' ? '🏦 Transfer' : '';
          var info = [ttl && ('TTL: ' + ttl), (d.alamat && d.alamat !== '.') ? ('Alamat: ' + d.alamat) : '', 'Daftar ' + new Date(d.created_at).toLocaleDateString('id-ID'), metode].filter(Boolean).map(esc).join('<br>');
          blokKelas += '<tr><td>' + no + '</td><td>' + NEWB + '<strong>' + esc(d.nama_lengkap) + '</strong></td><td>' + esc(d.nama_mandarin || '—') + '</td><td>' + esc(d.telepon || '—') + '</td><td>' + esc(d.telepon_ortu || '—') + '</td>'
            + '<td style="font-size:12px;color:#6b7280">' + info + '</td><td>'
            + (d.pembayaran_ok ? '<span class="badge badge-green">✅ Pembayaran disetujui</span>' : '<span class="badge badge-yellow">⏳ Menunggu pembayaran</span>')
            + '<div style="font-size:11px;color:#b45309;margin-top:2px">Belum resmi terdata</div></td></tr>';
        });
        if (!no) blokKelas += '<tr><td colspan="7" style="text-align:center;padding:20px;color:#6b7280">Belum ada calon murid</td></tr>';
        blokKelas += '<tr style="background:#f9fafb"><td colspan="7" style="font-weight:700">Total: ' + jml + ' calon murid (' + lama.length + ' murid lama + ' + baru.length + ' pendaftar baru)</td></tr></tbody></table></div></div>';
      });
      if (!kelas.length) html = '<div style="text-align:center;padding:40px;color:#6b7280">Belum ada kelas semester baru.</div>';
      else html = '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px;padding:12px 16px;background:#fdf2f8;border-radius:10px;font-size:14px">'
        + '<span><b>' + kelas.length + '</b> kelas semester baru</span><span>·</span><span><b>' + total + '</b> calon murid</span><span>·</span>'
        + '<span>' + totLama + ' murid lama</span><span>·</span><span>' + totBaru + ' pendaftar baru (' + totOk + ' pembayaran disetujui)</span>'
        + '<span style="margin-left:auto;font-size:12px;color:#6b7280">Diperbarui ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' · otomatis tiap 30 detik</span></div>' + blokKelas;
      box.innerHTML = html;
      if (opt.badgeId) { var bd = document.getElementById(opt.badgeId); if (bd) { bd.textContent = total; bd.style.display = total ? '' : 'none'; } }
    } catch (e) {
      console.error('KelasBaru:', e);
      if (!opt.silent) box.innerHTML = '<div style="padding:24px;color:#dc2626">Gagal memuat: ' + esc(e.message) + '</div>';
    } finally { busy[boxId] = false; }
  }

  // refresh otomatis hanya saat tab-nya sedang terbuka
  function auto(boxId, opt) {
    setInterval(function () {
      if (document.hidden) return;
      var box = document.getElementById(boxId);
      var pane = box && box.closest('.tab-content');
      if (pane && pane.classList.contains('active')) muat(boxId, Object.assign({ silent: true }, opt || {}));
    }, 30000);
  }

  window.KelasBaru = { muat: muat, auto: auto };
})();
