/**
 * AZZKA FOTOCOPY — Indonesian Voice-to-Text Engine & Smart Bulk Product Parser
 * Mendukung Web Speech API (Chrome Desktop/HP/Tablet) & Native AndroidBridge
 */

(function (global) {
  'use strict';

  const SpeechRec = global.SpeechRecognition || global.webkitSpeechRecognition || null;

  const VoiceEngine = {
    recognition: null,
    isListening: false,
    onResultCb: null,
    onEndCb: null,

    isSupported() {
      return !!(SpeechRec || (global.AndroidBridge && typeof global.AndroidBridge.startVoiceInput === 'function'));
    },

    start({ onInterim, onFinal, onError, onEnd, continuous = false } = {}) {
      if (this.isListening) {
        this.stop();
      }

      const pill = document.getElementById('voice-pill');
      const pillText = document.getElementById('voice-pill-text');

      // 1. Jika berjalan di Android APK WebView Bridge
      if (global.AndroidBridge && typeof global.AndroidBridge.startVoiceInput === 'function') {
        this.isListening = true;
        if (pill) pill.classList.add('active');
        if (pillText) pillText.textContent = 'Mendengarkan (Mic Android)...';

        global.onAndroidVoiceResult = (transcript) => {
          this.isListening = false;
          if (pill) pill.classList.remove('active');
          if (onFinal) onFinal(transcript || '');
          if (onEnd) onEnd();
        };
        global.onAndroidVoiceError = (msg) => {
          this.isListening = false;
          if (pill) pill.classList.remove('active');
          if (onError) onError(msg || 'Gagal mengenali suara');
          if (onEnd) onEnd();
        };

        try {
          global.AndroidBridge.startVoiceInput('id-ID');
        } catch (err) {
          this.isListening = false;
          if (pill) pill.classList.remove('active');
          if (onError) onError(err.message);
        }
        return;
      }

      // 2. Web Speech API (Chrome / Edge / Android Chrome PWA)
      if (!SpeechRec) {
        const msg = 'Browser ini belum mendukung pengenalan suara otomatis. Gunakan Google Chrome atau APK Android AZZKA FOTOCOPY.';
        if (onError) onError(msg);
        return;
      }

      try {
        const rec = new SpeechRec();
        rec.lang = 'id-ID';
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        rec.continuous = continuous;

        let accumulatedFinal = '';

        rec.onstart = () => {
          this.isListening = true;
          if (pill) pill.classList.add('active');
          if (pillText) pillText.textContent = 'Silakan bicara (Bahasa Indonesia)...';
        };

        rec.onresult = (event) => {
          let interim = '';
          let freshFinal = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const txt = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              freshFinal += (freshFinal ? ' ' : '') + txt;
            } else {
              interim += txt;
            }
          }
          if (freshFinal) {
            accumulatedFinal = (accumulatedFinal ? accumulatedFinal + ' ' : '') + freshFinal;
            if (onFinal) onFinal(accumulatedFinal.trim(), freshFinal.trim());
          }
          const display = (accumulatedFinal + ' ' + interim).trim();
          if (pillText && display) {
            pillText.textContent = display.length > 55 ? '...' + display.slice(-55) : display;
          }
          if (onInterim) onInterim(display);
        };

        rec.onerror = (event) => {
          let msg = 'Gagal akses mikrofon: ' + event.error;
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            msg = 'Izin mikrofon ditolak. Aktifkan izin mikrofon di browser/HP Anda.';
          } else if (event.error === 'no-speech') {
            msg = 'Tidak ada suara terdeteksi. Coba ucapkan lebih jelas.';
          } else if (event.error === 'network') {
            msg = 'Pengenalan suara Chrome membutuhkan koneksi internet.';
          }
          if (onError) onError(msg);
        };

        rec.onend = () => {
          this.isListening = false;
          this.recognition = null;
          if (pill) pill.classList.remove('active');
          if (onEnd) onEnd(accumulatedFinal.trim());
        };

        this.recognition = rec;
        this.onEndCb = onEnd;
        rec.start();
      } catch (err) {
        this.isListening = false;
        if (pill) pill.classList.remove('active');
        if (onError) onError(err.message);
      }
    },

    stop() {
      this.isListening = false;
      const pill = document.getElementById('voice-pill');
      if (pill) pill.classList.remove('active');
      if (this.recognition) {
        try {
          this.recognition.stop();
        } catch (_) {}
      }
    }
  };

  /**
   * Konversi angka ucapan Bahasa Indonesia & singkatan (15rb, 20k, lima belas ribu) -> Number
   */
  function parseSpokenIndonesianNumbers(text) {
    let s = ' ' + text.toLowerCase() + ' ';
    // Ganti koma/titik pemisah ribuan pada angka: 15.000 -> 15000
    s = s.replace(/(\d)\.(\d{3})\b/g, '$1$2');
    s = s.replace(/rp\.?\s*/gi, '');

    const units = {
      nol: 0, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5,
      enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10,
      sebelas: 11, seratus: 100, seribu: 1000
    };

    // Normalisasi angka kata sederhana sebelum ribu/ratus/puluh
    s = s.replace(/\b(\d+(?:[.,]\d+)?)\s*(rb|ribu)\b/gi, (_, n) => String(Math.round(parseFloat(n.replace(',', '.')) * 1000)));
    s = s.replace(/\b(\d+(?:[.,]\d+)?)\s*(k)\b/gi, (_, n) => String(Math.round(parseFloat(n.replace(',', '.')) * 1000)));
    s = s.replace(/\b(\d+(?:[.,]\d+)?)\s*(jt|juta)\b/gi, (_, n) => String(Math.round(parseFloat(n.replace(',', '.')) * 1000000)));
    s = s.replace(/\b(\d+)\s*ratus\b/gi, (_, n) => String(parseInt(n, 10) * 100));

    // Handle frasa kata seperti "lima belas ribu", "dua puluh lima ribu", "seribu", "lima ratus"
    const wordNumRegex = /\b((?:se|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas)(?:\s+(?:belas|puluh|ratus|ribu|juta))*(?:\s+(?:satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan))?(?:\s+(?:ratus|ribu|juta))*|seribu|seratus)\b/gi;
    s = s.replace(wordNumRegex, (match) => {
      const tokens = match.trim().split(/\s+/);
      let total = 0;
      let current = 0;
      let matched = false;
      for (const tok of tokens) {
        if (tok === 'seribu') { current += 1000; matched = true; }
        else if (tok === 'seratus') { current += 100; matched = true; }
        else if (units[tok] !== undefined) { current += units[tok]; matched = true; }
        else if (tok === 'belas') { current += 10; matched = true; }
        else if (tok === 'puluh') { current = (current || 1) * 10; matched = true; }
        else if (tok === 'ratus') { current = (current || 1) * 100; matched = true; }
        else if (tok === 'ribu') { total += (current || 1) * 1000; current = 0; matched = true; }
        else if (tok === 'juta') { total += (current || 1) * 1000000; current = 0; matched = true; }
      }
      if (!matched) return match;
      return String(total + current);
    });

    // Gabungkan contoh "2 ribu 500" -> "2500" atau "12000 500"
    s = s.replace(/\b(\d{1,3}000)\s+(\d{1,3})\b/g, (_, a, b) => String(parseInt(a, 10) + parseInt(b, 10)));

    return s.trim();
  }

  function guessCategoryFromName(name, categories = []) {
    const n = name.toLowerCase();
    const rules = [
      { keys: ['fotocopy', 'foto copy', 'print', 'cetak', 'scan', 'pas foto'], match: 'Jasa Fotocopy' },
      { keys: ['jilid', 'spiral', 'laminating', 'softcover', 'hardcover'], match: 'Jilid & Laminating' },
      { keys: ['kertas', 'hvs', 'folio', 'rim', 'karton', 'buffalo', 'glossy'], match: 'Kertas & Rim' },
      { keys: ['pulpen', 'pena', 'bolpoin', 'spidol', 'pensil', 'stabilo', 'tipe-x', 'tipex', 'correction'], match: 'Pulpen & Spidol' },
      { keys: ['buku', 'nota', 'kwitansi', 'sticky', 'notes'], match: 'Buku & Notes' },
      { keys: ['map', 'amplop', 'snelhecter', 'clear holder'], match: 'Map & Amplop' },
      { keys: ['stapler', 'staples', 'klip', 'clip', 'penggaris', 'penghapus', 'rautan'], match: 'Perlengkapan Kantor' },
      { keys: ['lakban', 'isolasi', 'selotip', 'double tape', 'lem', 'gunting', 'cutter'], match: 'Lakban, Lem & Gunting' },
      { keys: ['materai', 'tinta', 'epson', 'flashdisk', 'lanyard', 'baterai'], match: 'Materai & Aksesoris' }
    ];

    for (const r of rules) {
      if (r.keys.some((k) => n.includes(k))) {
        const found = categories.find((c) => c.name.toLowerCase().includes(r.match.toLowerCase()));
        if (found) return found.id;
      }
    }
    return categories[0]?.id || 7;
  }

  function toTitleCase(str) {
    return str
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }

  const VoiceProductParser = {
    parseCommand(rawTranscript, categories = []) {
      if (!rawTranscript || !rawTranscript.trim()) return [];

      // Pecah multi-barang jika ada pemisah "selanjutnya", "baris baru", "ganti barang", "tambah lagi", atau ";"
      const segments = rawTranscript
        .split(/(?:\b(?:selanjutnya|baris baru|barang berikutnya|ganti barang|tambah lagi)\b|[;\n]+)/i)
        .map((s) => s.trim())
        .filter(Boolean);

      return segments.map((seg) => this.parseSingleSegment(seg, categories)).filter((item) => item.name);
    },

    parseSingleSegment(seg, categories = []) {
      const normalized = parseSpokenIndonesianNumbers(seg);

      const extractNum = (regex) => {
        const m = normalized.match(regex);
        return m ? parseFloat(m[1]) : null;
      };

      const hargaBeli = extractNum(/(?:harga\s*beli|modal|kulak|hpp)\s*[:=]?\s*(\d+)/i);
      const hargaEcer = extractNum(/(?:harga\s*ecer(?:an)?|harga\s*jual|ecer(?:an)?|jual)\s*[:=]?\s*(\d+)/i);
      const hargaGrosir = extractNum(/(?:harga\s*grosir|grosir|partai)\s*[:=]?\s*(\d+)/i);
      const minGrosir = extractNum(/(?:minimal\s*grosir|min\s*grosir|minimal|min)\s*[:=]?\s*(\d+)/i);
      const stock = extractNum(/(?:stok|stock|jumlah|qty|isi)\s*[:=]?\s*(\d+)/i);

      // Deteksi satuan
      let unit = 'pcs';
      const unitMap = [
        { pat: /\blembar|lbr\b/i, val: 'lembar' },
        { pat: /\brim\b/i, val: 'rim' },
        { pat: /\bpack|pak\b/i, val: 'pack' },
        { pat: /\blusin\b/i, val: 'lusin' },
        { pat: /\bbox|kotak|dus\b/i, val: 'box' },
        { pat: /\broll|rol\b/i, val: 'roll' },
        { pat: /\bbuku\b/i, val: 'buku' },
        { pat: /\bset\b/i, val: 'set' },
        { pat: /\bjasa\b/i, val: 'jasa' },
        { pat: /\bbuah\b/i, val: 'buah' },
        { pat: /\bpcs|biji\b/i, val: 'pcs' }
      ];
      for (const u of unitMap) {
        if (u.pat.test(normalized)) {
          unit = u.val;
          break;
        }
      }

      // Bersihkan kata-kata kunci angka agar sisa menjadi nama barang yang bersih
      let cleanName = normalized
        .replace(/(?:harga\s*beli|modal|kulak|hpp)\s*[:=]?\s*\d+/gi, '')
        .replace(/(?:harga\s*ecer(?:an)?|harga\s*jual|ecer(?:an)?|jual)\s*[:=]?\s*\d+/gi, '')
        .replace(/(?:harga\s*grosir|grosir|partai)\s*[:=]?\s*\d+/gi, '')
        .replace(/(?:minimal\s*grosir|min\s*grosir|minimal|min)\s*[:=]?\s*\d+/gi, '')
        .replace(/(?:stok|stock|jumlah|qty)\s*[:=]?\s*\d+/gi, '')
        .replace(/\b(?:satuan)\s+\w+/gi, '')
        .replace(/\b(?:pcs|lembar|lbr|rim|pack|pak|lusin|box|kotak|roll|set|buah|biji)\b/gi, (m, offset, full) => {
          // Pertahankan kata "buku" jika bagian dari nama barang seperti "Buku Tulis"
          return offset < 4 ? m : '';
        })
        .replace(/[,]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleanName) {
        cleanName = toTitleCase(seg.split(/\b(?:modal|beli|ecer|grosir|stok)\b/i)[0] || seg);
      } else {
        cleanName = toTitleCase(cleanName);
      }

      const categoryId = guessCategoryFromName(cleanName, categories);
      const isJasa = /\b(fotocopy|print|jilid|laminating|scan|cetak)\b/i.test(cleanName);

      return {
        name: cleanName,
        category_id: categoryId,
        product_type: isJasa ? 'jasa' : 'barang',
        unit,
        harga_beli: hargaBeli ?? 0,
        harga_ecer: hargaEcer ?? (hargaBeli ? Math.ceil((hargaBeli * 1.3) / 500) * 500 : 0),
        harga_grosir: hargaGrosir ?? (hargaEcer ?? 0),
        min_qty_grosir: minGrosir ?? 5,
        stock: stock ?? (isJasa ? 9999 : 20),
        min_stock: isJasa ? 0 : 5
      };
    },

    parseDelimitedPaste(rawText, categories = []) {
      const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const rows = [];
      for (let i = 0; i < lines.length; i++) {
        const delim = lines[i].includes('\t') ? '\t' : (lines[i].includes(';') ? ';' : ',');
        const cols = lines[i].split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));
        if (!cols[0]) continue;
        // Skip header row if detected
        if (i === 0 && /nama/i.test(cols[0]) && cols.length >= 3) continue;

        const name = cols[0];
        const catGuess = cols[1]
          ? (categories.find((c) => c.name.toLowerCase().includes(cols[1].toLowerCase()))?.id || guessCategoryFromName(name, categories))
          : guessCategoryFromName(name, categories);

        const hargaBeli = parseFloat((cols[3] || '0').replace(/[^\d.]/g, '')) || 0;
        const hargaEcer = parseFloat((cols[4] || '0').replace(/[^\d.]/g, '')) || 0;
        const hargaGrosir = parseFloat((cols[5] || '0').replace(/[^\d.]/g, '')) || hargaEcer;
        const minGrosir = parseInt((cols[6] || '5').replace(/[^\d]/g, ''), 10) || 5;
        const stock = parseFloat((cols[7] || '0').replace(/[^\d.]/g, '')) || 0;

        rows.push({
          name,
          category_id: catGuess,
          product_type: /jasa/i.test(cols[2] || '') ? 'jasa' : 'barang',
          unit: cols[2] && !/jasa|barang/i.test(cols[2]) ? cols[2] : 'pcs',
          harga_beli: hargaBeli,
          harga_ecer: hargaEcer,
          harga_grosir: hargaGrosir,
          min_qty_grosir: minGrosir,
          stock,
          min_stock: 5
        });
      }
      return rows;
    }
  };

  global.VoiceEngine = VoiceEngine;
  global.VoiceProductParser = VoiceProductParser;
})(window);
