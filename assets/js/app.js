/**
 * AZZKA FOTOCOPY — Core POS Application, Bulk Input, & Voice Integration
 */

(function (global) {
  'use strict';

  const App = {
    state: {
      currentView: 'pos',
      settings: {},
      categories: [],
      products: [],
      customers: [],
      suppliers: [],
      users: [],
      currentUser: { id: 1, name: 'Azzka FotoCopy', username: 'owner', role: 'owner' },
      activeShift: null,
      holdCount: 0,
      lowStockProducts: [],
      lanIps: [],
      dashboardToday: {},
      serverError: null,

      // POS state
      posSearch: '',
      posCategory: 'all',
      cart: [],
      cartPriceTier: 'auto', // auto | ecer | grosir
      cartCustomerId: 1,
      cartDiscount: 0,
      cartNotes: '',
      resumeHoldId: 0,
      mobileCartOpen: false,

      // Inventory filter
      invSearch: '',
      invCategory: 'all',
      invLowOnly: false,

      // Bulk input rows
      bulkRows: [],
      voiceTranscript: '',
      deferredInstallPrompt: null
    },

    async init() {
      const splashStart = Date.now();
      this.renderStaticIcons();
      this.applySavedTheme();
      this.restoreSavedUser();
      this.restoreCartDraft();
      this.restoreBulkDraft();
      this.updateBrandUI();
      this.registerPWA();

      await this.refreshAll(true);
      const hashView = (location.hash || '').replace('#', '');
      this.navigate(hashView || this.state.currentView || 'pos');

      const elapsed = Date.now() - splashStart;
      const waitMs = Math.max(0, 950 - elapsed);
      setTimeout(() => {
        const splash = document.getElementById('aa-splash-screen');
        if (splash) {
          splash.classList.add('hide');
          setTimeout(() => splash.remove(), 500);
        }
      }, waitMs);
    },

    /* ========================================================================
       API & HELPERS
       ======================================================================== */
    async api(url, options = {}) {
      const cfg = {
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        ...options
      };
      if (cfg.body && typeof cfg.body !== 'string') {
        cfg.body = JSON.stringify(cfg.body);
      }
      const res = await fetch(url, cfg);
      const raw = await res.text();
      let data;
      try {
        data = JSON.parse(raw);
        sessionStorage.removeItem('azzka_aes_reload');
      } catch (_) {
        const looksLikeHostChallenge = raw.includes('/aes.js') || raw.includes('__test');
        if (looksLikeHostChallenge) {
          const tries = Number(sessionStorage.getItem('azzka_aes_reload') || '0');
          if (tries < 2) {
            sessionStorage.setItem('azzka_aes_reload', String(tries + 1));
            global.location.reload();
          }
        }
        throw new Error('Server mengembalikan respons non-JSON (coba refresh halaman)');
      }
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || 'Terjadi kesalahan server');
      }
      return data;
    },

    async refreshAll(silent = false) {
      try {
        const data = await this.api('api/bootstrap.php');
        this.state.serverError = null;
        this.state.settings = data.settings || {};
        this.state.categories = data.categories || [];
        this.state.products = data.products || [];
        this.state.customers = data.customers || [];
        this.state.suppliers = data.suppliers || [];
        this.state.users = data.users || [];
        const matchedUser = this.state.users.find((u) => Number(u.id) === Number(this.state.currentUser?.id));
        if (matchedUser) {
          this.state.currentUser = matchedUser;
          localStorage.setItem('azzka_user', JSON.stringify(matchedUser));
        }
        this.state.activeShift = data.active_shift || null;
        this.state.holdCount = data.hold_count || 0;
        this.state.lowStockProducts = data.low_stock_products || [];
        this.state.lanIps = data.lan_ips || [];
        this.state.dashboardToday = data.dashboard_today || {};

        this.updateBrandUI();
        this.renderCurrentView();
        if (!silent) this.toast('Data terbaru dimuat', '🔄');
      } catch (err) {
        this.state.serverError = err.message || 'Gagal terhubung ke server';
        this.renderCurrentView();
        this.toast(this.state.serverError, '⚠️');
      }
    },

    rupiah(val) {
      const n = Math.round(Number(val) || 0);
      return 'Rp ' + n.toLocaleString('id-ID');
    },

    num(val) {
      const n = Number(val) || 0;
      return Number.isInteger(n) ? n.toLocaleString('id-ID') : n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
    },

    esc(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    },

    renderStaticIcons() {
      if (typeof global.Icon !== 'function') return;
      document.querySelectorAll('[data-icon]').forEach((el) => {
        const size = el.classList.contains('tab-ico') ? 20 : 17;
        el.innerHTML = global.Icon(el.dataset.icon, size);
      });
    },

    toast(message, iconName = 'check') {
      const el = document.getElementById('dynamic-toast');
      const ico = document.getElementById('toast-icon');
      const txt = document.getElementById('toast-text');
      if (!el) return;
      const map = { '✅': 'check', '⚠️': 'alert', '🔄': 'refresh', '📲': 'smartphone', '👤': 'users', '🏷️': 'tag', '📦': 'box', '🎙️': 'mic', '📷': 'camera', '⏸️': 'pause', '🖨️': 'printer', '🗑️': 'trash', '🎉': 'check', '💡': 'star', '✨': 'star', '📋': 'copy', 'ℹ️': 'alert', '🔍': 'search' };
      const resolved = map[iconName] || iconName || 'check';
      ico.innerHTML = typeof global.Icon === 'function' ? global.Icon(resolved, 16) : '';
      txt.textContent = message;
      el.classList.add('show');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
    },

    /* ========================================================================
       THEME, PWA, DRAWER & NAVIGATION
       ======================================================================== */
    applySavedTheme() {
      const saved = localStorage.getItem('azzka_theme') || 'light';
      document.documentElement.setAttribute('data-theme', saved);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute('content', saved === 'dark' ? '#000000' : '#111111');
      const btn = document.getElementById('theme-toggle-btn');
      if (btn && typeof global.Icon === 'function') btn.innerHTML = global.Icon(saved === 'dark' ? 'sun' : 'moon', 17);
    },

    toggleTheme() {
      const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('azzka_theme', next);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute('content', next === 'dark' ? '#000000' : '#111111');
      const btn = document.getElementById('theme-toggle-btn');
      if (btn && typeof global.Icon === 'function') btn.innerHTML = global.Icon(next === 'dark' ? 'sun' : 'moon', 17);
    },

    registerPWA() {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
      }
      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        this.state.deferredInstallPrompt = e;
        const btn = document.getElementById('pwa-install-btn');
        if (btn) btn.style.display = 'inline-flex';
      });
    },

    async installPWA() {
      const prompt = this.state.deferredInstallPrompt;
      if (!prompt) {
        this.navigate('settings');
        return;
      }
      prompt.prompt();
      const res = await prompt.userChoice;
      if (res.outcome === 'accepted') {
        this.toast('Aplikasi AZZKA FOTOCOPY terpasang di perangkat!', '📲');
      }
      this.state.deferredInstallPrompt = null;
      const btn = document.getElementById('pwa-install-btn');
      if (btn) btn.style.display = 'none';
    },

    toggleDrawer(force) {
      const sidebar = document.getElementById('ios-sidebar');
      const backdrop = document.getElementById('drawer-backdrop');
      const open = typeof force === 'boolean' ? force : !sidebar.classList.contains('drawer-open');
      sidebar.classList.toggle('drawer-open', open);
      backdrop.style.display = open ? 'block' : 'none';
    },

    getLogoUrl() {
      const raw = (this.state.settings && this.state.settings.logo_path) ? String(this.state.settings.logo_path).trim() : '';
      if (!raw || raw.includes('logo-aa') || raw.startsWith('assets/img/logo-azzka.png') || raw.startsWith('assets/img/logo-brand.png')) {
        return global.AZZKA_LOGO_FALLBACK || 'assets/img/logo-brand.png?v=3.0.5';
      }
      return raw;
    },

    updateBrandUI() {
      const s = this.state.settings;
      const name = s.store_name || 'AZZKA FOTOCOPY';
      const addr = s.store_address || 'Pusat Fotocopy, Percetakan & ATK';
      const logo = this.getLogoUrl();

      ['sidebar-store-name', 'mobile-store-name'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = name;
      });
      ['sidebar-store-addr', 'mobile-store-addr'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = addr;
      });
      ['sidebar-logo-img', 'mobile-logo-img'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.src = logo;
      });

      const badge = document.getElementById('nav-hold-badge');
      if (badge) {
        badge.textContent = this.state.holdCount;
        badge.style.display = this.state.holdCount > 0 ? 'inline-block' : 'none';
      }

      const u = this.state.currentUser;
      const avatarEl = document.getElementById('active-user-avatar');
      const nameEl = document.getElementById('active-user-name');
      const shiftEl = document.getElementById('active-shift-pill');
      if (avatarEl) {
        avatarEl.textContent = (u.name || 'AZ').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
      }
      if (nameEl) nameEl.textContent = u.name || 'Kasir';
      if (shiftEl) {
        if (this.state.activeShift) {
          shiftEl.style.color = 'var(--ios-green)';
          shiftEl.textContent = '● Shift Aktif (' + this.rupiah(this.state.activeShift.expected_cash_live) + ')';
        } else {
          shiftEl.style.color = 'var(--ios-amber)';
          shiftEl.textContent = '○ Shift Belum Dibuka';
        }
      }
    },

    navigate(view) {
      this.state.currentView = view;
      if (location.hash !== '#' + view) {
        history.replaceState(null, '', '#' + view);
      }
      this.toggleDrawer(false);

      document.querySelectorAll('.nav-item, .tabbar-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.view === view);
      });

      const titles = {
        pos: ['Kasir (POS)', 'Transaksi cepat harga Ecer & Grosir'],
        dashboard: ['Beranda Toko', 'Ringkasan performa harian AZZKA FOTOCOPY'],
        transactions: ['Riwayat & Antrean', 'Daftar nota penjualan, antrean hold & void'],
        inventory: ['Daftar Barang & Jasa', 'Kelola harga beli, ecer, grosir & stok'],
        bulk_input: ['Input Banyak Barang + Voice', 'Tambah puluhan barang sekaligus atau pakai suara'],
        stock_purchase: ['Kulakan & Stock Opname', 'Pembelian supplier & penyesuaian stok fisik'],
        debts: ['Pelanggan & Piutang', 'Database pelanggan & catatan kasbon/tempo'],
        shifts_expenses: ['Shift Kasir & Biaya', 'Kelola laci kasir & pengeluaran operasional'],
        reports: ['Laporan Lengkap', 'Omzet, Laba Rugi, Ecer vs Grosir & Aset'],
        settings: ['Pengaturan & Android', 'Profil toko, printer thermal & aplikasi Android']
      };

      const [t, sub] = titles[view] || ['AZZKA FOTOCOPY', 'Pusat Fotocopy, Percetakan & ATK'];
      const titleEl = document.getElementById('page-title');
      const subEl = document.getElementById('page-subtitle');
      if (titleEl) titleEl.textContent = t;
      if (subEl) subEl.textContent = sub;

      const vp = document.getElementById('view-viewport');
      vp.classList.toggle('pos-mode', view === 'pos');

      this.renderCurrentView();
    },

    renderCurrentView() {
      const vp = document.getElementById('view-viewport');
      const v = this.state.currentView;
      if (v === 'pos') this.renderPOSView(vp);
      else if (v === 'dashboard') this.renderDashboardView(vp);
      else if (v === 'inventory') this.renderInventoryView(vp);
      else if (v === 'bulk_input') this.renderBulkInputView(vp);
      else if (this.extraViews && typeof this.extraViews[v] === 'function') {
        this.extraViews[v](vp);
      }
    },

    /* ========================================================================
       MODAL HELPERS
       ======================================================================== */
    openModal(title, bodyHtml, footHtml = '', wide = false) {
      document.getElementById('ios-modal-title').textContent = title;
      document.getElementById('ios-modal-body').innerHTML = bodyHtml;
      document.getElementById('ios-modal-foot').innerHTML = footHtml;
      document.getElementById('ios-modal-card').classList.toggle('wide', !!wide);
      document.getElementById('ios-modal-backdrop').classList.add('open');
    },

    closeModal() {
      document.getElementById('ios-modal-backdrop').classList.remove('open');
    },

    /* ========================================================================
       CASHIER PIN SWITCH
       ======================================================================== */
    restoreSavedUser() {
      try {
        const raw = localStorage.getItem('azzka_user');
        if (raw) this.state.currentUser = JSON.parse(raw);
      } catch (_) {}
    },

    openCashierSwitchModal() {
      const usersHtml = this.state.users.map((u) => `
        <option value="${u.id}" ${u.id == this.state.currentUser.id ? 'selected' : ''}>
          ${this.esc(u.name)} (${u.role.toUpperCase()})
        </option>
      `).join('');

      this.openModal(
        'Ganti Kasir / Operator',
        `
          <div class="field-group">
            <label class="field-label">Pilih Akun Kasir</label>
            <select id="switch-user-id" class="ios-select">${usersHtml}</select>
          </div>
          <div class="field-group">
            <label class="field-label">Masukkan PIN (Default Owner: 123456, Kasir1: 111111)</label>
            <input id="switch-pin" type="password" inputmode="numeric" maxlength="10" class="ios-input" placeholder="6 digit PIN">
          </div>
        `,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button>
          <button class="ios-btn ios-btn-primary" onclick="App.submitSwitchUser()">Masuk Kasir</button>
        `
      );
    },

    async submitSwitchUser() {
      try {
        const userId = document.getElementById('switch-user-id').value;
        const pin = document.getElementById('switch-pin').value.trim();
        const res = await this.api('api/auth.php', {
          method: 'POST',
          body: { action: 'login_pin', user_id: userId, pin_code: pin }
        });
        this.state.currentUser = res.user;
        localStorage.setItem('azzka_user', JSON.stringify(res.user));
        this.updateBrandUI();
        this.closeModal();
        this.toast('Aktif sebagai ' + res.user.name, '👤');
      } catch (err) {
        this.toast(err.message, '⚠️');
      }
    },

    /* ========================================================================
       1. VIEW: KASIR (POS) — ECER & GROSIR + VOICE SEARCH + HOLD + CHECKOUT
       ======================================================================== */
    restoreCartDraft() {
      try {
        const raw = localStorage.getItem('azzka_cart_draft');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed.cart)) this.state.cart = parsed.cart;
          if (parsed.tier) this.state.cartPriceTier = parsed.tier;
        }
      } catch (_) {}
    },

    saveCartDraft() {
      localStorage.setItem('azzka_cart_draft', JSON.stringify({
        cart: this.state.cart,
        tier: this.state.cartPriceTier
      }));
    },

    resolveItemPrice(item) {
      const globalTier = this.state.cartPriceTier;
      const mode = item.price_mode || globalTier;
      if (mode === 'custom' && item.custom_price !== undefined) {
        return { unitPrice: Number(item.custom_price) || 0, appliedMode: 'custom' };
      }
      if (mode === 'grosir') {
        return { unitPrice: Number(item.harga_grosir) || Number(item.harga_ecer), appliedMode: 'grosir' };
      }
      if (mode === 'ecer') {
        return { unitPrice: Number(item.harga_ecer), appliedMode: 'ecer' };
      }
      // Auto: jika globalTier === 'grosir' atau qty >= min_qty_grosir
      if (globalTier === 'grosir' || (globalTier === 'auto' && item.qty >= item.min_qty_grosir && item.harga_grosir > 0)) {
        return { unitPrice: Number(item.harga_grosir), appliedMode: 'grosir' };
      }
      return { unitPrice: Number(item.harga_ecer), appliedMode: 'ecer' };
    },

    getCartTotals() {
      let subtotal = 0;
      let totalQty = 0;
      const lines = this.state.cart.map((item) => {
        const { unitPrice, appliedMode } = this.resolveItemPrice(item);
        const lineSub = Math.max(0, (unitPrice * item.qty) - (Number(item.discount_item) || 0));
        subtotal += lineSub;
        totalQty += item.qty;
        return { ...item, unitPrice, appliedMode, lineSub };
      });
      const discount = Math.min(subtotal, Math.max(0, Number(this.state.cartDiscount) || 0));
      const taxPct = Number(this.state.settings.tax_percent) || 0;
      const tax = Math.round((subtotal - discount) * (taxPct / 100));
      const total = Math.max(0, subtotal - discount + tax);
      return { lines, totalQty, subtotal, discount, tax, total };
    },

    addToCart(productId, addQty = 1) {
      const prod = this.state.products.find((p) => Number(p.id) === Number(productId));
      if (!prod) return;

      const existing = this.state.cart.find((c) => Number(c.product_id) === Number(productId));
      if (existing) {
        existing.qty = Number(existing.qty) + addQty;
      } else {
        this.state.cart.push({
          product_id: Number(prod.id),
          sku: prod.sku,
          name: prod.name,
          unit: prod.unit,
          product_type: prod.product_type,
          qty: addQty,
          harga_beli: Number(prod.harga_beli),
          harga_ecer: Number(prod.harga_ecer),
          harga_grosir: Number(prod.harga_grosir),
          min_qty_grosir: Number(prod.min_qty_grosir) || 5,
          price_mode: null, // follow cartPriceTier
          custom_price: Number(prod.harga_ecer),
          discount_item: 0
        });
      }
      this.saveCartDraft();
      this.renderPOSView(document.getElementById('view-viewport'));
    },

    updateCartQty(index, nextQty) {
      const q = parseFloat(nextQty);
      if (isNaN(q) || q <= 0) {
        this.state.cart.splice(index, 1);
      } else {
        this.state.cart[index].qty = q;
      }
      this.saveCartDraft();
      this.renderPOSView(document.getElementById('view-viewport'));
    },

    setGlobalPriceTier(tier) {
      this.state.cartPriceTier = tier;
      this.state.cart.forEach((c) => {
        if (c.price_mode !== 'custom') c.price_mode = null;
      });
      this.saveCartDraft();
      this.renderPOSView(document.getElementById('view-viewport'));
      const lbl = tier === 'grosir' ? 'Semua Harga Grosir' : tier === 'ecer' ? 'Semua Harga Ecer' : 'Otomatis sesuai Qty Grosir';
      this.toast('Mode harga: ' + lbl, '🏷️');
    },

    clearCart() {
      this.state.cart = [];
      this.state.cartDiscount = 0;
      this.state.cartNotes = '';
      this.state.resumeHoldId = 0;
      this.state.mobileCartOpen = false;
      this.saveCartDraft();
      this.renderPOSView(document.getElementById('view-viewport'));
    },

    openCartItemEditor(index) {
      const item = this.state.cart[index];
      if (!item) return;
      const { unitPrice, appliedMode } = this.resolveItemPrice(item);

      this.openModal(
        item.name,
        `
          <div class="field-group">
            <label class="field-label">Jumlah (${this.esc(item.unit)}) — Ketik langsung atau tap cepat</label>
            <input id="edit-ci-qty" type="number" step="any" min="0.1" class="ios-input tnum" value="${item.qty}">
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
              ${[1, 5, 10, 25, 50, 100, 250].map((n) => `
                <button type="button" class="ios-btn ios-btn-sm ios-btn-secondary" onclick="document.getElementById('edit-ci-qty').value=${n}">${n}</button>
              `).join('')}
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">Mode Harga Item Ini</label>
            <select id="edit-ci-mode" class="ios-select" onchange="document.getElementById('edit-ci-custom-wrap').style.display=this.value==='custom'?'flex':'none'">
              <option value="" ${!item.price_mode ? 'selected' : ''}>Ikuti Pengaturan Keranjang (Aktif: ${appliedMode.toUpperCase()})</option>
              <option value="ecer" ${item.price_mode==='ecer'?'selected':''}>Paksa Harga Ecer (${this.rupiah(item.harga_ecer)})</option>
              <option value="grosir" ${item.price_mode==='grosir'?'selected':''}>Paksa Harga Grosir (${this.rupiah(item.harga_grosir)})</option>
              <option value="custom" ${item.price_mode==='custom'?'selected':''}>Harga Custom / Nego</option>
            </select>
          </div>

          <div id="edit-ci-custom-wrap" class="field-group" style="display:${item.price_mode==='custom'?'flex':'none'};">
            <label class="field-label">Harga Satuan Custom (Rp)</label>
            <input id="edit-ci-custom" type="number" class="ios-input tnum" value="${item.custom_price ?? unitPrice}">
          </div>

          <div class="field-group">
            <label class="field-label">Diskon Khusus Item (Rp)</label>
            <input id="edit-ci-disc" type="number" min="0" class="ios-input tnum" value="${item.discount_item || 0}">
          </div>
        `,
        `
          <button class="ios-btn ios-btn-red" onclick="App.updateCartQty(${index}, 0);App.closeModal()">Hapus Item</button>
          <button class="ios-btn ios-btn-primary" onclick="App.saveCartItemEditor(${index})">Simpan</button>
        `
      );
    },

    saveCartItemEditor(index) {
      const item = this.state.cart[index];
      if (!item) return;
      const qty = parseFloat(document.getElementById('edit-ci-qty').value) || 1;
      const mode = document.getElementById('edit-ci-mode').value || null;
      const customPrice = parseFloat(document.getElementById('edit-ci-custom').value) || 0;
      const disc = Math.max(0, parseFloat(document.getElementById('edit-ci-disc').value) || 0);

      item.qty = qty;
      item.price_mode = mode;
      item.custom_price = customPrice;
      item.discount_item = disc;
      this.saveCartDraft();
      this.closeModal();
      this.renderPOSView(document.getElementById('view-viewport'));
    },

    openQuickCustomItemModal() {
      this.openModal(
        'Tambah Item / Jasa Custom Cepat',
        `
          <div class="field-group">
            <label class="field-label">Nama Jasa / Barang Custom</label>
            <div class="input-with-mic">
              <input id="qci-name" class="ios-input" placeholder="Misal: Edit Dokumen / Cetak Undangan">
              <button type="button" class="mic-inline-btn" onclick="App.voiceFillInput('qci-name')">🎙️</button>
            </div>
          </div>
          <div class="grid-2" style="grid-template-columns:1fr 1fr;gap:10px;">
            <div class="field-group">
              <label class="field-label">Harga Satuan (Rp)</label>
              <input id="qci-price" type="number" class="ios-input tnum" placeholder="5000">
            </div>
            <div class="field-group">
              <label class="field-label">Jumlah</label>
              <input id="qci-qty" type="number" step="any" class="ios-input tnum" value="1">
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">Satuan</label>
            <input id="qci-unit" class="ios-input" value="jasa">
          </div>
        `,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button>
          <button class="ios-btn ios-btn-primary" onclick="App.submitQuickCustomItem()">Masuk Keranjang</button>
        `
      );
    },

    submitQuickCustomItem() {
      const name = document.getElementById('qci-name').value.trim();
      const price = parseFloat(document.getElementById('qci-price').value) || 0;
      const qty = parseFloat(document.getElementById('qci-qty').value) || 1;
      const unit = document.getElementById('qci-unit').value.trim() || 'jasa';
      if (!name || price <= 0) {
        this.toast('Nama & harga harus diisi', '⚠️');
        return;
      }
      this.state.cart.push({
        product_id: null,
        sku: 'CUSTOM',
        name,
        unit,
        product_type: 'jasa',
        qty,
        harga_beli: 0,
        harga_ecer: price,
        harga_grosir: price,
        min_qty_grosir: 1,
        price_mode: 'custom',
        custom_price: price,
        discount_item: 0
      });
      this.saveCartDraft();
      this.closeModal();
      this.renderPOSView(document.getElementById('view-viewport'));
    },

    renderPOSView(container) {
      const q = this.state.posSearch.toLowerCase().trim();
      const cat = this.state.posCategory;

      const filtered = this.state.products.filter((p) => {
        if (cat === 'fav' && !Number(p.is_favorite)) return false;
        if (cat !== 'all' && cat !== 'fav' && String(p.category_id) !== String(cat)) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
        );
      });

      const totals = this.getCartTotals();

      const catPills = `
        <button class="cat-pill ${cat === 'all' ? 'active' : ''}" onclick="App.setPosCat('all')">${Icon('grid', 14)} Semua (${this.state.products.length})</button>
        <button class="cat-pill ${cat === 'fav' ? 'active' : ''}" onclick="App.setPosCat('fav')">${Icon('star', 14)} Favorit</button>
        ${this.state.categories.map((c) => `
          <button class="cat-pill ${String(cat) === String(c.id) ? 'active' : ''}" onclick="App.setPosCat('${c.id}')">
            ${Icon(CategoryIconName(c.name), 14)}
            <span>${this.esc(c.name)}</span>
          </button>
        `).join('')}
      `;

      const productCards = filtered.length ? filtered.map((p) => {
        const inCart = this.state.cart.find((c) => Number(c.product_id) === Number(p.id));
        const stockText = p.product_type === 'jasa'
          ? 'Jasa'
          : `Stok: ${this.num(p.stock)} ${this.esc(p.unit)}`;
        const lowBadge = p.product_type === 'barang' && Number(p.stock) <= Number(p.min_stock)
          ? 'style="color:var(--ios-red);font-weight:700;"' : '';

        return `
          <button type="button" class="prod-card ${inCart ? 'in-cart' : ''}" onclick="App.addToCart(${p.id}, 1)">
            <div class="prod-top">
              <div class="prod-ico-badge" style="color:var(--aa-orange);">${Icon(CategoryIconName(p.category_name), 17)}</div>
              ${inCart ? `<span class="prod-qty-pill tnum">${this.num(inCart.qty)}</span>` : `<span style="font-size:10.5px;color:var(--label-tertiary);font-weight:600;">${this.esc(p.sku)}</span>`}
            </div>
            <div class="prod-name">${this.esc(p.name)}</div>
            <div class="prod-prices">
              <div class="price-ecer tnum">${this.rupiah(p.harga_ecer)} <span style="font-size:10.5px;font-weight:600;color:var(--label-tertiary);">/${this.esc(p.unit)}</span></div>
              <div class="price-grosir tnum">Grosir ≥${p.min_qty_grosir}: ${this.rupiah(p.harga_grosir)}</div>
            </div>
            <div class="prod-foot">
              <span ${lowBadge}>${stockText}</span>
              <span style="color:var(--aa-orange);font-weight:700;">+ Tambah</span>
            </div>
          </button>
        `;
      }).join('') : (this.state.serverError && !this.state.products.length ? `
        <div class="ios-card" style="grid-column:1/-1;text-align:center;padding:34px 16px;">
          <div style="color:var(--label-tertiary);margin-bottom:8px;">${Icon('alert', 32)}</div>
          <div style="font-weight:800;margin-bottom:4px;">Gagal Terhubung ke Server</div>
          <div style="color:var(--label-secondary);font-size:13px;margin-bottom:14px;">${this.esc(this.state.serverError)}</div>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
            <button class="ios-btn ios-btn-primary" onclick="App.refreshAll()">${Icon('refresh', 15)} Coba Hubungkan Lagi</button>
            ${global.AndroidBridge && typeof global.AndroidBridge.configureServer === 'function' ? `<button class="ios-btn ios-btn-secondary" onclick="window.AndroidBridge.configureServer()">${Icon('settings', 15)} Ubah Server</button>` : ''}
          </div>
        </div>
      ` : `
        <div class="ios-card" style="grid-column:1/-1;text-align:center;padding:34px 16px;">
          <div style="color:var(--label-tertiary);margin-bottom:8px;">${Icon('search', 32)}</div>
          <div style="font-weight:700;margin-bottom:4px;">Barang tidak ditemukan</div>
          <div style="color:var(--label-secondary);font-size:13px;margin-bottom:14px;">Coba ubah kata kunci atau tambahkan barang baru sekaligus.</div>
          <button class="ios-btn ios-btn-primary" onclick="App.navigate('bulk_input')">${Icon('plus', 15)} Input Barang Baru</button>
        </div>
      `);

      const cartLinesHtml = totals.lines.length ? totals.lines.map((line, idx) => `
        <div class="cart-item-row">
          <div class="cart-item-top">
            <div style="min-width:0;flex:1;cursor:pointer;" onclick="App.openCartItemEditor(${idx})">
              <div style="font-size:13.5px;font-weight:700;line-height:1.25;">${this.esc(line.name)}</div>
              <div style="display:flex;align-items:center;gap:6px;margin-top:3px;flex-wrap:wrap;">
                <span class="badge ${line.appliedMode === 'grosir' ? 'badge-blue' : line.appliedMode === 'custom' ? 'badge-amber' : 'badge-orange'}">
                  ${line.appliedMode.toUpperCase()}
                </span>
                <span class="tnum" style="font-size:11.5px;color:var(--label-secondary);">
                  ${this.rupiah(line.unitPrice)} / ${this.esc(line.unit)}
                </span>
              </div>
            </div>
            <div class="tnum" style="font-weight:800;font-size:14px;text-align:right;">
              ${this.rupiah(line.lineSub)}
            </div>
          </div>
          <div class="cart-item-controls">
            <div class="qty-stepper">
              <button type="button" onclick="App.updateCartQty(${idx}, ${line.qty - 1})">−</button>
              <input type="number" step="any" class="tnum" value="${line.qty}" onchange="App.updateCartQty(${idx}, this.value)">
              <button type="button" onclick="App.updateCartQty(${idx}, ${line.qty + 1})">+</button>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.openCartItemEditor(${idx})" style="min-height:30px;padding:0 9px;font-size:11.5px;">${Icon('edit', 13)} Ubah</button>
              <button type="button" class="ios-btn ios-btn-sm ios-btn-red" onclick="App.updateCartQty(${idx}, 0)" style="min-height:30px;padding:0 9px;font-size:11.5px;">${Icon('trash', 13)}</button>
            </div>
          </div>
        </div>
      `).join('') : `
        <div style="text-align:center;padding:42px 18px;color:var(--label-tertiary);">
          <div style="margin-bottom:10px;opacity:0.55;">${Icon('receipt', 36)}</div>
          <div style="font-weight:700;color:var(--label-secondary);margin-bottom:4px;">Keranjang Masih Kosong</div>
          <div style="font-size:12.5px;">Ketuk produk/jasa fotocopy di sebelah kiri atau pakai perintah suara untuk mulai transaksi.</div>
        </div>
      `;

      const customerOpts = this.state.customers.map((c) => `
        <option value="${c.id}" ${Number(c.id) === Number(this.state.cartCustomerId) ? 'selected' : ''}>
          ${this.esc(c.name)} ${c.customer_type !== 'umum' ? '(' + c.customer_type.toUpperCase() + ')' : ''}
        </option>
      `).join('');

      container.innerHTML = `
        <div class="pos-layout">
          <section class="pos-catalog">
            <div class="pos-toolbar">
              <div class="pos-search-row">
                <div class="search-box-ios">
                  <span class="search-ico">${Icon('search', 16)}</span>
                  <input id="pos-search-input" type="text" placeholder="Cari barang, jasa fotocopy, atau scan barcode..." value="${this.esc(this.state.posSearch)}"
                    oninput="App.onPosSearch(this.value)" onkeydown="if(event.key==='Enter') App.onPosBarcodeEnter()">
                  <button type="button" class="search-clear-btn ${this.state.posSearch ? 'visible' : ''}" onclick="App.onPosSearch('')">✕</button>
                </div>
                <button type="button" id="pos-voice-btn" class="mic-inline-btn" title="Cari Barang Pakai Suara" onclick="App.voiceSearchPOS()">${Icon('mic', 17)}</button>
                <button type="button" class="ios-icon-btn" title="Scan Barcode Kamera" onclick="App.openBarcodeScannerModal()">${Icon('camera', 17)}</button>
                <button type="button" class="ios-btn ios-btn-sm ios-btn-soft" onclick="App.openQuickCustomItemModal()">${Icon('plus', 14)} Jasa Custom</button>
              </div>
              <div class="cat-strip">${catPills}</div>
            </div>
            <div class="product-grid-scroll">
              <div class="product-grid">${productCards}</div>
            </div>
          </section>

          <aside id="pos-cart-panel" class="pos-cart-panel ${this.state.mobileCartOpen ? 'sheet-open' : ''}">
            <div class="cart-header">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong style="font-size:16px;">Keranjang</strong>
                  <span class="badge badge-orange tnum">${this.num(totals.totalQty)} item</span>
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  ${this.state.cart.length ? `<button type="button" class="ios-btn ios-btn-sm ios-btn-red" onclick="App.clearCart()">Kosongkan</button>` : ''}
                  <button type="button" class="ios-icon-btn" id="close-mobile-cart-btn" style="display:none;width:32px;height:32px;" onclick="App.toggleMobileCart(false)">✕</button>
                </div>
              </div>

              <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
                <div class="ios-segmented" style="flex:1;">
                  <button type="button" class="ios-seg-btn ${this.state.cartPriceTier === 'auto' ? 'active' : ''}" style="flex:1;" onclick="App.setGlobalPriceTier('auto')">Otomatis</button>
                  <button type="button" class="ios-seg-btn ${this.state.cartPriceTier === 'ecer' ? 'active' : ''}" style="flex:1;" onclick="App.setGlobalPriceTier('ecer')">Ecer</button>
                  <button type="button" class="ios-seg-btn ${this.state.cartPriceTier === 'grosir' ? 'active' : ''}" style="flex:1;" onclick="App.setGlobalPriceTier('grosir')">Grosir</button>
                </div>
              </div>

              <select class="ios-select" style="min-height:36px;padding:6px 10px;font-size:13px;" onchange="App.onSelectCartCustomer(this.value)">
                ${customerOpts}
              </select>
            </div>

            <div class="cart-items-scroll">${cartLinesHtml}</div>

            <div class="cart-footer">
              <div class="summary-row">
                <span>Subtotal</span>
                <span class="tnum" style="font-weight:700;color:var(--label-primary);">${this.rupiah(totals.subtotal)}</span>
              </div>
              <div class="summary-row">
                <span>Diskon Nota</span>
                <button type="button" class="tnum" style="color:var(--aa-orange);font-weight:700;" onclick="App.openCartDiscountModal()">
                  ${totals.discount > 0 ? '− ' + this.rupiah(totals.discount) : '+ Tambah Diskon'}
                </button>
              </div>
              ${totals.tax > 0 ? `<div class="summary-row"><span>Pajak</span><span class="tnum">${this.rupiah(totals.tax)}</span></div>` : ''}
              <div class="summary-total">
                <span>Total</span>
                <span class="tnum" style="color:var(--aa-orange);">${this.rupiah(totals.total)}</span>
              </div>

              <div style="display:grid;grid-template-columns:1fr 2fr;gap:8px;margin-top:2px;">
                <button type="button" class="ios-btn ios-btn-secondary" ${!this.state.cart.length ? 'disabled style="opacity:0.5"' : ''} onclick="App.submitHoldOrder()">
                  ${Icon('pause', 15)} Antre
                </button>
                <button type="button" class="ios-btn ios-btn-primary" ${!this.state.cart.length ? 'disabled style="opacity:0.5"' : ''} onclick="App.openCheckoutModal()">
                  ${Icon('card', 16)} Bayar
                </button>
              </div>
            </div>
          </aside>
        </div>

        <!-- Mobile Floating Cart Pill -->
        <button type="button" class="mobile-cart-pill ${this.state.cart.length ? 'has-items' : ''}" onclick="App.toggleMobileCart(true)">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="background:var(--nav-active-ico-bg);padding:5px 10px;border-radius:10px;font-weight:800;" class="tnum">${this.num(totals.totalQty)}</span>
            <div style="text-align:left;">
              <div style="font-size:11.5px;opacity:0.9;">Keranjang Belanja</div>
              <div style="font-size:15px;font-weight:800;" class="tnum">${this.rupiah(totals.total)}</div>
            </div>
          </div>
          <span style="font-weight:700;font-size:13.5px;">Lihat &amp; Bayar ↑</span>
        </button>
        <style>
          @media (max-width: 1023px) { #close-mobile-cart-btn { display: inline-flex !important; } }
        </style>
      `;
    },

    setPosCat(cat) {
      this.state.posCategory = cat;
      this.renderPOSView(document.getElementById('view-viewport'));
    },

    onPosSearch(val) {
      this.state.posSearch = val;
      const vp = document.getElementById('view-viewport');
      const cursorPos = document.getElementById('pos-search-input')?.selectionStart || val.length;
      this.renderPOSView(vp);
      const inp = document.getElementById('pos-search-input');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(cursorPos, cursorPos);
      }
    },

    onPosBarcodeEnter() {
      const q = this.state.posSearch.trim().toLowerCase();
      if (!q) return;
      const exact = this.state.products.find((p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q);
      if (exact) {
        this.addToCart(exact.id, 1);
        this.state.posSearch = '';
        this.renderPOSView(document.getElementById('view-viewport'));
        this.toast('Ditambahkan: ' + exact.name, '📦');
      }
    },

    onSelectCartCustomer(custId) {
      this.state.cartCustomerId = Number(custId) || 1;
      const c = this.state.customers.find((x) => Number(x.id) === this.state.cartCustomerId);
      if (c && (c.customer_type === 'grosir' || c.customer_type === 'instansi')) {
        this.setGlobalPriceTier('grosir');
      }
    },

    toggleMobileCart(open) {
      this.state.mobileCartOpen = open;
      const panel = document.getElementById('pos-cart-panel');
      if (panel) panel.classList.toggle('sheet-open', open);
    },

    voiceSearchPOS() {
      const btn = document.getElementById('pos-voice-btn');
      if (btn) btn.classList.add('listening');
      global.VoiceEngine.start({
        onInterim: (txt) => {
          const inp = document.getElementById('pos-search-input');
          if (inp) inp.value = txt;
        },
        onFinal: (txt) => {
          this.state.posSearch = txt;
          this.renderPOSView(document.getElementById('view-viewport'));
          // Jika cocok persis 1 produk langsung tawarkan / info
          const matches = this.state.products.filter((p) => p.name.toLowerCase().includes(txt.toLowerCase()));
          if (matches.length === 1) {
            this.addToCart(matches[0].id, 1);
            this.state.posSearch = '';
            this.renderPOSView(document.getElementById('view-viewport'));
            this.toast('Suara: +1 ' + matches[0].name, '🎙️');
          }
        },
        onError: (msg) => this.toast(msg, '⚠️'),
        onEnd: () => {
          if (btn) btn.classList.remove('listening');
        }
      });
    },

    openBarcodeScannerModal(mode = 'pos', onDetected = null) {
      this._barcodeMode = mode;
      this._barcodeCallback = onDetected;
      this.openModal(
        mode === 'input' ? 'Scan Barcode untuk Input Barang' : 'Scan Barcode Barang',
        `
          <div style="text-align:center;">
            <video id="barcode-video" autoplay playsinline style="width:100%;max-height:240px;border-radius:14px;background:#000;object-fit:cover;"></video>
            <p id="barcode-status" style="font-size:12.5px;color:var(--label-secondary);margin-top:8px;">
              Arahkan kamera ke barcode kemasan, atau ketik / scan dengan alat scanner USB di bawah.
            </p>
            <div style="display:flex;gap:8px;margin-top:10px;">
              <input id="manual-barcode-inp" class="ios-input" placeholder="Ketik / tempel kode barcode..." onkeydown="if(event.key==='Enter') App.handleBarcodeScanned(this.value)">
              <button class="ios-btn ios-btn-primary" onclick="App.handleBarcodeScanned(document.getElementById('manual-barcode-inp').value)">Cari</button>
            </div>
          </div>
        `,
        `<button class="ios-btn ios-btn-secondary" onclick="App.stopBarcodeCamera();App.closeModal()">Tutup</button>`
      );

      this.startBarcodeCamera();
    },

    async handleBarcodeScanned(code) {
      const clean = (code || '').trim();
      if (!clean) return;
      if (this._barcodeMode === 'input' && typeof this._barcodeCallback === 'function') {
        const st = document.getElementById('barcode-status');
        if (st) st.textContent = '🔍 Mencari nama barang untuk ' + clean + ' di internet...';
        try {
          const res = await this.api('api/barcode_lookup.php?code=' + encodeURIComponent(clean));
          this.stopBarcodeCamera();
          this.closeModal();
          this._barcodeCallback(res);
        } catch (err) {
          this.toast(err.message, '⚠️');
        }
      } else {
        this.lookupBarcodeAndAdd(clean);
      }
    },

    async startBarcodeCamera() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        this._camStream = stream;
        const video = document.getElementById('barcode-video');
        if (video) {
          video.srcObject = stream;
          if ('BarcodeDetector' in window) {
            const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'qr_code'] });
            const loop = async () => {
              if (!this._camStream || !document.getElementById('barcode-video')) return;
              try {
                const codes = await detector.detect(video);
                if (codes && codes.length > 0) {
                  this.stopBarcodeCamera();
                  this.handleBarcodeScanned(codes[0].rawValue);
                  return;
                }
              } catch (_) {}
              requestAnimationFrame(loop);
            };
            requestAnimationFrame(loop);
          } else {
            const st = document.getElementById('barcode-status');
            if (st) st.textContent = 'Kamera aktif (browser belum support BarcodeDetector otomatis, gunakan input barcode manual atau scanner USB).';
          }
        }
      } catch (err) {
        const st = document.getElementById('barcode-status');
        if (st) st.textContent = 'Kamera tidak tersedia / ditolak. Gunakan input barcode manual atau scanner USB.';
      }
    },

    stopBarcodeCamera() {
      if (this._camStream) {
        this._camStream.getTracks().forEach((t) => t.stop());
        this._camStream = null;
      }
    },

    lookupBarcodeAndAdd(code) {
      const q = (code || '').trim().toLowerCase();
      if (!q) return;
      const found = this.state.products.find((p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q);
      if (found) {
        this.addToCart(found.id, 1);
        this.toast('Scan berhasil: ' + found.name, '📷');
      } else {
        this.toast('Barcode "' + code + '" tidak terdaftar', '⚠️');
      }
    },

    openCartDiscountModal() {
      this.openModal(
        'Diskon Nota Keseluruhan',
        `
          <div class="field-group">
            <label class="field-label">Potongan Harga Total (Rp)</label>
            <input id="cart-disc-input" type="number" min="0" class="ios-input tnum" value="${this.state.cartDiscount || 0}">
          </div>
          <div class="field-group">
            <label class="field-label">Catatan Nota (Opsional)</label>
            <input id="cart-notes-input" class="ios-input" value="${this.esc(this.state.cartNotes)}" placeholder="Misal: Fotocopy berkas Pak Budi">
          </div>
        `,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button>
          <button class="ios-btn ios-btn-primary" onclick="App.state.cartDiscount=Number(document.getElementById('cart-disc-input').value)||0;App.state.cartNotes=document.getElementById('cart-notes-input').value;App.closeModal();App.renderPOSView(document.getElementById('view-viewport'))">Terapkan</button>
        `
      );
    },

    async submitHoldOrder() {
      if (!this.state.cart.length) return;
      const cust = this.state.customers.find((c) => Number(c.id) === Number(this.state.cartCustomerId));
      try {
        await this.api('api/transactions.php', {
          method: 'POST',
          body: {
            action: 'create',
            is_hold: true,
            resume_id: this.state.resumeHoldId,
            user_id: this.state.currentUser.id,
            customer_id: this.state.cartCustomerId,
            customer_name: cust ? cust.name : 'Pelanggan Umum',
            price_tier: this.state.cartPriceTier,
            discount_amount: this.state.cartDiscount,
            notes: this.state.cartNotes || 'Antrean Kasir',
            items: this.state.cart
          }
        });
        this.clearCart();
        await this.refreshAll(true);
        this.toast('Pesanan disimpan ke Antrean (Hold)', '⏸️');
      } catch (err) {
        this.toast(err.message, '⚠️');
      }
    },

    openCheckoutModal() {
      const totals = this.getCartTotals();
      const cust = this.state.customers.find((c) => Number(c.id) === Number(this.state.cartCustomerId));
      const defaultDue = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

      this.openModal(
        'Pembayaran Transaksi',
        `
          <div style="background:var(--aa-orange-soft);border-radius:16px;padding:14px;display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:12px;color:var(--label-secondary);font-weight:600;">Total Tagihan (${this.esc(cust?.name || 'Umum')})</div>
              <div class="tnum" style="font-size:26px;font-weight:800;color:var(--aa-orange);">${this.rupiah(totals.total)}</div>
            </div>
            <span class="badge badge-orange tnum">${this.num(totals.totalQty)} item</span>
          </div>

          <div class="field-group">
            <label class="field-label">Metode Pembayaran</label>
            <div class="ios-segmented" style="width:100%;">
              ${[
                ['tunai', '💵 Tunai'],
                ['qris', '📱 QRIS'],
                ['transfer', '🏦 Transfer'],
                ['tempo', '📝 Tempo']
              ].map(([m, lbl], i) => `
                <button type="button" class="ios-seg-btn ${i === 0 ? 'active' : ''}" data-pay-method="${m}" style="flex:1;" onclick="App.selectCheckoutMethod('${m}', ${totals.total})">${lbl}</button>
              `).join('')}
            </div>
            <input type="hidden" id="chk-method" value="tunai">
          </div>

          <div id="chk-paid-group" class="field-group">
            <label class="field-label" id="chk-paid-label">Uang Diterima (Rp)</label>
            <input id="chk-paid" type="number" class="ios-input tnum" style="font-size:18px;font-weight:800;" value="${totals.total}" oninput="App.updateCheckoutChange(${totals.total})">
            <div id="chk-quick-cash" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
              <button type="button" class="ios-btn ios-btn-sm ios-btn-soft" onclick="App.setPaidAmount(${totals.total}, ${totals.total})">Uang Pas</button>
              ${[5000, 10000, 20000, 50000, 100000].map((v) => `
                <button type="button" class="ios-btn ios-btn-sm ios-btn-secondary tnum" onclick="App.setPaidAmount(${v}, ${totals.total})">${this.rupiah(v)}</button>
              `).join('')}
              <button type="button" class="ios-btn ios-btn-sm ios-btn-blue" onclick="App.focusManualPaidInput(${totals.total})">✏️ Input Manual</button>
            </div>
          </div>

          <div id="chk-due-group" class="field-group" style="display:none;">
            <label class="field-label">Tanggal Jatuh Tempo Piutang</label>
            <input id="chk-due-date" type="date" class="ios-input" value="${defaultDue}">
          </div>

          <div class="field-group">
            <label class="field-label">Catatan Nota (Opsional)</label>
            <input id="chk-notes" class="ios-input" value="${this.esc(this.state.cartNotes)}" placeholder="Contoh: Fotocopy bolak-balik + jilid">
          </div>

          <div id="chk-change-box" style="padding:12px 14px;border-radius:14px;background:var(--ios-green-soft);display:flex;justify-content:space-between;align-items:center;">
            <span id="chk-change-label" style="font-weight:700;color:var(--ios-green);">Kembalian</span>
            <span id="chk-change-val" class="tnum" style="font-size:18px;font-weight:800;color:var(--ios-green);">Rp 0</span>
          </div>
        `,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button>
          <button class="ios-btn ios-btn-primary" onclick="App.confirmCheckout()">✅ Selesaikan &amp; Struk</button>
        `
      );
      this.updateCheckoutChange(totals.total);
    },

    selectCheckoutMethod(method, total) {
      document.getElementById('chk-method').value = method;
      document.querySelectorAll('[data-pay-method]').forEach((b) => {
        b.classList.toggle('active', b.dataset.payMethod === method);
      });
      const dueGrp = document.getElementById('chk-due-group');
      const paidInp = document.getElementById('chk-paid');
      const paidLbl = document.getElementById('chk-paid-label');
      const quickCash = document.getElementById('chk-quick-cash');

      if (method === 'tempo') {
        dueGrp.style.display = 'flex';
        paidLbl.textContent = 'Uang Muka / DP Awal (Isi 0 jika belum bayar)';
        paidInp.value = 0;
        quickCash.style.display = 'none';
      } else {
        dueGrp.style.display = 'none';
        paidLbl.textContent = method === 'tunai' ? 'Uang Diterima (Rp)' : 'Nominal Terbayar (Rp)';
        paidInp.value = total;
        quickCash.style.display = method === 'tunai' ? 'flex' : 'none';
      }
      this.updateCheckoutChange(total);
    },

    setPaidAmount(val, total) {
      const inp = document.getElementById('chk-paid');
      if (inp) inp.value = val;
      this.updateCheckoutChange(total);
    },

    focusManualPaidInput(total) {
      const inp = document.getElementById('chk-paid');
      if (inp) {
        inp.value = '';
        inp.placeholder = 'Ketik nominal uang diterima (misal: 150000)';
        inp.focus();
      }
      this.updateCheckoutChange(total);
    },

    updateCheckoutChange(total) {
      const method = document.getElementById('chk-method')?.value || 'tunai';
      const paid = parseFloat(document.getElementById('chk-paid')?.value) || 0;
      const box = document.getElementById('chk-change-box');
      const lbl = document.getElementById('chk-change-label');
      const valEl = document.getElementById('chk-change-val');
      if (!box) return;

      if (method === 'tempo') {
        const debt = Math.max(0, total - paid);
        box.style.background = 'var(--ios-amber-soft)';
        lbl.style.color = 'var(--ios-amber)';
        valEl.style.color = 'var(--ios-amber)';
        lbl.textContent = 'Sisa Dicatat Sebagai Piutang';
        valEl.textContent = this.rupiah(debt);
      } else {
        const diff = paid - total;
        if (diff < 0) {
          box.style.background = 'var(--ios-red-soft)';
          lbl.style.color = 'var(--ios-red)';
          valEl.style.color = 'var(--ios-red)';
          lbl.textContent = 'Uang Kurang';
          valEl.textContent = this.rupiah(Math.abs(diff));
        } else {
          box.style.background = 'var(--ios-green-soft)';
          lbl.style.color = 'var(--ios-green)';
          valEl.style.color = 'var(--ios-green)';
          lbl.textContent = 'Kembalian';
          valEl.textContent = this.rupiah(diff);
        }
      }
    },

    async confirmCheckout() {
      const totals = this.getCartTotals();
      const method = document.getElementById('chk-method').value;
      const paid = parseFloat(document.getElementById('chk-paid').value) || 0;
      const dueDate = document.getElementById('chk-due-date').value;
      const notes = document.getElementById('chk-notes').value.trim();

      if (method !== 'tempo' && paid < totals.total) {
        this.toast('Nominal uang diterima masih kurang!', '⚠️');
        return;
      }

      const cust = this.state.customers.find((c) => Number(c.id) === Number(this.state.cartCustomerId));
      try {
        const res = await this.api('api/transactions.php', {
          method: 'POST',
          body: {
            action: 'create',
            is_hold: false,
            resume_id: this.state.resumeHoldId,
            user_id: this.state.currentUser.id,
            customer_id: this.state.cartCustomerId,
            customer_name: cust ? cust.name : 'Pelanggan Umum',
            price_tier: this.state.cartPriceTier,
            discount_amount: this.state.cartDiscount,
            payment_method: method,
            paid_amount: paid,
            due_date: method === 'tempo' ? dueDate : null,
            notes,
            items: this.state.cart
          }
        });

        this.clearCart();
        this.closeModal();
        await this.refreshAll(true);
        this.toast('Transaksi ' + res.transaction.invoice_number + ' berhasil!', '✅');
        this.openReceiptModal(res.transaction);
        if (Number(this.state.settings.auto_print)) {
          setTimeout(() => this.printThermalReceipt(res.transaction), 350);
        }
      } catch (err) {
        this.toast(err.message, '⚠️');
      }
    },

    /* ========================================================================
       RECEIPT PREVIEW, THERMAL PRINT, WHATSAPP SHARE & BLUETOOTH ESC/POS
       ======================================================================== */
    buildReceiptHtml(tx) {
      const s = this.state.settings;
      const is80 = s.paper_size === '80mm';
      const showLogo = Number(s.show_logo) !== 0;

      const itemsHtml = (tx.items || []).map((it) => `
        <div style="margin-bottom:5px;">
          <div style="font-weight:700;">${this.esc(it.product_name)}</div>
          <div style="display:flex;justify-content:space-between;">
            <span>${this.num(it.qty)} ${this.esc(it.unit)} x ${this.rupiah(it.unit_price).replace('Rp ', '')}${it.price_mode === 'grosir' ? ' [G]' : ''}</span>
            <span>${this.rupiah(it.subtotal).replace('Rp ', '')}</span>
          </div>
        </div>
      `).join('');

      return `
        <div class="receipt-paper ${is80 ? 'w80' : ''}">
          <div class="receipt-center">
            ${showLogo ? `<img src="${this.esc(this.getLogoUrl())}" onerror="this.onerror=null;if(window.AZZKA_LOGO_FALLBACK)this.src=window.AZZKA_LOGO_FALLBACK;" alt="Logo" style="width:52px;height:52px;border-radius:10px;object-fit:contain;background:#fff;margin-bottom:4px;">` : ''}
            <div style="font-size:15px;font-weight:800;letter-spacing:0.5px;">${this.esc(s.store_name || 'AZZKA FOTOCOPY')}</div>
            <div style="font-size:11px;font-weight:700;">${this.esc(s.store_address || 'Pusat Fotocopy, Percetakan & ATK')}</div>
            ${s.store_phone ? `<div style="font-size:11px;">Telp/WA: ${this.esc(s.store_phone)}</div>` : ''}
          </div>
          <div class="receipt-divider"></div>
          <div style="font-size:11px;">
            <div>No    : ${this.esc(tx.invoice_number)}</div>
            <div>Tgl   : ${this.esc(tx.created_at)}</div>
            <div>Kasir : ${this.esc(tx.cashier_name || this.state.currentUser?.name || 'Kasir')}</div>
            <div>Plg   : ${this.esc(tx.customer_name || 'Umum')}</div>
          </div>
          <div class="receipt-divider"></div>
          ${itemsHtml}
          <div class="receipt-divider"></div>
          <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><span>${this.rupiah(tx.subtotal)}</span></div>
          ${Number(tx.discount_amount) > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Diskon</span><span>-${this.rupiah(tx.discount_amount)}</span></div>` : ''}
          ${Number(tx.tax_amount) > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Pajak</span><span>${this.rupiah(tx.tax_amount)}</span></div>` : ''}
          <div style="display:flex;justify-content:space-between;font-weight:800;font-size:14px;margin-top:3px;"><span>TOTAL</span><span>${this.rupiah(tx.total_amount)}</span></div>
          <div style="display:flex;justify-content:space-between;"><span>Bayar (${this.esc(String(tx.payment_method).toUpperCase())})</span><span>${this.rupiah(tx.paid_amount)}</span></div>
          ${Number(tx.change_amount) > 0 ? `<div style="display:flex;justify-content:space-between;font-weight:700;"><span>Kembali</span><span>${this.rupiah(tx.change_amount)}</span></div>` : ''}
          ${Number(tx.debt_amount) > 0 ? `<div style="display:flex;justify-content:space-between;font-weight:800;"><span>SISA PIUTANG</span><span>${this.rupiah(tx.debt_amount)}</span></div>` : ''}
          <div class="receipt-divider"></div>
          <div class="receipt-center" style="font-size:11px;white-space:pre-line;">
            ${this.esc(s.receipt_footer || 'Terima kasih telah berbelanja!')}
          </div>
        </div>
      `;
    },

    openReceiptModal(tx) {
      this._lastReceiptTx = tx;
      const html = this.buildReceiptHtml(tx);
      this.openModal(
        'Struk Transaksi • ' + tx.invoice_number,
        `<div>${html}</div>`,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.shareReceiptWhatsApp()">${Icon('share', 15)} Kirim WA</button>
          <button class="ios-btn ios-btn-blue" onclick="App.printBluetoothThermal()">${Icon('bluetooth', 15)} Bluetooth</button>
          <button class="ios-btn ios-btn-primary" onclick="App.printThermalReceipt()">${Icon('printer', 15)} Cetak Struk</button>
        `
      );
    },

    printThermalReceipt(txOverride) {
      const tx = txOverride || this._lastReceiptTx;
      if (!tx) return;
      const area = document.getElementById('receipt-print-area');
      area.innerHTML = this.buildReceiptHtml(tx);
      if (global.AndroidBridge && typeof global.AndroidBridge.printPage === 'function') {
        global.AndroidBridge.printPage();
      } else {
        window.print();
      }
    },

    shareReceiptWhatsApp() {
      const tx = this._lastReceiptTx;
      if (!tx) return;
      const s = this.state.settings;
      const lines = [
        `*${s.store_name || 'AZZKA FOTOCOPY'}*`,
        `${s.store_address || 'Pusat Fotocopy, Percetakan & ATK'}`,
        `----------------------------`,
        `No: ${tx.invoice_number}`,
        `Tgl: ${tx.created_at}`,
        `Pelanggan: ${tx.customer_name}`,
        `----------------------------`,
        ...(tx.items || []).map((i) => `• ${i.product_name} (${this.num(i.qty)} ${i.unit}) = ${this.rupiah(i.subtotal)}`),
        `----------------------------`,
        `*Total: ${this.rupiah(tx.total_amount)}*`,
        `Bayar (${String(tx.payment_method).toUpperCase()}): ${this.rupiah(tx.paid_amount)}`,
        Number(tx.change_amount) > 0 ? `Kembali: ${this.rupiah(tx.change_amount)}` : '',
        Number(tx.debt_amount) > 0 ? `Sisa Piutang: ${this.rupiah(tx.debt_amount)}` : '',
        `Terima kasih telah berbelanja di ${s.store_name || 'AZZKA FOTOCOPY'}!`
      ].filter(Boolean).join('\n');

      if (navigator.share) {
        navigator.share({ title: 'Struk ' + tx.invoice_number, text: lines }).catch(() => {
          window.open('https://wa.me/?text=' + encodeURIComponent(lines), '_blank');
        });
      } else {
        window.open('https://wa.me/?text=' + encodeURIComponent(lines), '_blank');
      }
    },

    async printBluetoothThermal() {
      const tx = this._lastReceiptTx;
      if (!tx) return;

      const s = this.state.settings;
      const escPosText = [
        '\x1B\x40\x1B\x61\x01',
        (s.store_name || 'AZZKA FOTOCOPY') + '\n',
        (s.store_address || 'Pusat Fotocopy, Percetakan & ATK') + '\n',
        '--------------------------------\n\x1B\x61\x00',
        `No: ${tx.invoice_number}\n`,
        `Tgl: ${tx.created_at}\n`,
        `Plg: ${tx.customer_name || 'Umum'}\n`,
        '--------------------------------\n',
        ...(tx.items || []).map((i) => `${i.product_name}\n  ${this.num(i.qty)}x${i.unit_price} = ${i.subtotal}\n`),
        '--------------------------------\n',
        `TOTAL   : ${this.rupiah(tx.total_amount)}\n`,
        `BAYAR   : ${this.rupiah(tx.paid_amount)}\n`,
        `KEMBALI : ${this.rupiah(tx.change_amount)}\n\n\n`
      ].join('');
      const bytes = new TextEncoder().encode(escPosText);

      // 0. Native Android Bluetooth Classic SPP Bridge (di APK Android)
      if (global.AndroidBridge && typeof global.AndroidBridge.listBluetoothPrinters === 'function') {
        let printers = [];
        try {
          printers = JSON.parse(global.AndroidBridge.listBluetoothPrinters() || '[]');
        } catch (_) {}

        if (!printers.length) {
          this.toast('Tidak ada printer Bluetooth terpasang. Pastikan Bluetooth aktif & printer sudah di-pair di Setelan HP.', 'alert');
          return;
        }

        const savedAddr = localStorage.getItem('azzka_bt_printer_addr') || '';
        const sendToPrinter = (addr) => {
          localStorage.setItem('azzka_bt_printer_addr', addr);
          this.toast('Mengirim struk ke printer Bluetooth...', 'printer');
          global.onBluetoothPrintResult = (ok, msg) => {
            this.toast(msg || (ok ? 'Struk tercetak' : 'Gagal cetak Bluetooth'), ok ? 'check' : 'alert');
          };
          global.AndroidBridge.printEscPos(addr, escPosText);
        };

        if (printers.length === 1) {
          sendToPrinter(printers[0].address);
          return;
        }

        const listHtml = printers.map((p) => `
          <button type="button" class="ios-btn ${p.address === savedAddr ? 'ios-btn-primary' : 'ios-btn-secondary'}" style="width:100%;justify-content:space-between;"
            onclick="App.closeModal();(${sendToPrinter.toString().replace(/\s+/g, ' ')})('${this.esc(p.address)}')">
            <span>${Icon('printer', 15)} ${this.esc(p.name)}</span>
            <span style="font-size:11.5px;opacity:0.8;">${this.esc(p.address)}</span>
          </button>
        `).join('');

        this.openModal(
          'Pilih Printer Thermal Bluetooth',
          `<div style="display:flex;flex-direction:column;gap:8px;">${listHtml}</div>`,
          `<button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Tutup</button>`
        );
        return;
      }

      // 1. Coba Web Bluetooth (BLE Thermal Printers)
      if (navigator.bluetooth) {
        try {
          const bleServices = [
            '000018f0-0000-1000-8000-00805f9b34fb',
            '0000ff00-0000-1000-8000-00805f9b34fb',
            '49535343-fe7d-4ae5-8fa9-9fafd205e455',
            'e7810a71-73ae-499d-8c15-faa9aef0c3f2'
          ];
          const device = await navigator.bluetooth.requestDevice({
            acceptAllDevices: true,
            optionalServices: bleServices
          });
          const server = await device.gatt.connect();
          const services = await server.getPrimaryServices();
          let writeChar = null;
          for (const svc of services) {
            const chars = await svc.getCharacteristics();
            writeChar = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
            if (writeChar) break;
          }
          if (!writeChar) throw new Error('Printer tidak memiliki karakteristik cetak BLE');
          for (let i = 0; i < bytes.length; i += 100) {
            await writeChar.writeValue(bytes.slice(i, i + 100));
          }
          this.toast('Struk terkirim ke printer Bluetooth!', '🖨️');
          return;
        } catch (err) {
          if (err && err.name === 'NotFoundError') {
            this.toast('Printer BLE tidak ditemukan. Jika printer Bluetooth Classic (SPP), gunakan tombol Cetak Struk / RawBT.', 'ℹ️');
            return;
          }
        }
      }

      // 2. Fallback Web Serial (Bluetooth Classic COM Port di Laptop/PC Chrome)
      if (navigator.serial) {
        try {
          const port = await navigator.serial.requestPort();
          await port.open({ baudRate: 9600 });
          const writer = port.writable.getWriter();
          await writer.write(bytes);
          writer.releaseLock();
          await port.close();
          this.toast('Struk terkirim via Serial/Bluetooth COM!', '🖨️');
          return;
        } catch (_) {}
      }

      // 3. Fallback terakhir: Cetak Sistem (mendukung driver printer & RawBT Android)
      this.toast('Membuka dialog cetak sistem (pilih printer Bluetooth / RawBT)...', '🖨️');
      this.printThermalReceipt(tx);
    },

    /* ========================================================================
       2. VIEW: DASHBOARD BERANDA TOKO
       ======================================================================== */
    renderDashboardView(vp) {
      const d = this.state.dashboardToday;
      const lowList = this.state.lowStockProducts || [];

      vp.innerHTML = `
        <div class="ios-card hero-brand-card">
          <div style="display:flex;align-items:center;gap:14px;">
            <img src="${this.esc(this.getLogoUrl())}" onerror="this.onerror=null;if(window.AZZKA_LOGO_FALLBACK)this.src=window.AZZKA_LOGO_FALLBACK;" alt="AZZKA" class="hero-brand-logo">
            <div>
              <div style="font-size:21px;font-weight:800;letter-spacing:-0.02em;">${this.esc(this.state.settings.store_name || 'AZZKA FOTOCOPY')}</div>
              <div style="font-size:12.5px;font-weight:600;opacity:0.9;">📍 ${this.esc(this.state.settings.store_address || 'Pusat Fotocopy, Percetakan & ATK')}</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="ios-btn hero-btn-primary" onclick="App.navigate('pos')">${Icon('receipt', 16)} Buka Kasir</button>
            <button class="ios-btn hero-btn-secondary" onclick="App.navigate('bulk_input')">${Icon('mic', 16)} Input Banyak + Voice</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-head"><span>Omzet Hari Ini</span><span style="color:var(--aa-orange);">${Icon('wallet', 16)}</span></div>
            <div class="kpi-val tnum" style="color:var(--aa-orange);">${this.rupiah(d.revenue)}</div>
            <div class="kpi-sub">${d.tx_count || 0} transaksi tercatat</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-head"><span>Laba Kotor Hari Ini</span><span style="color:var(--ios-green);">${Icon('chart', 16)}</span></div>
            <div class="kpi-val tnum" style="color:var(--ios-green);">${this.rupiah(d.gross_profit)}</div>
            <div class="kpi-sub">Sebelum biaya operasional</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-head"><span>Biaya Operasional</span><span style="color:var(--ios-red);">${Icon('receipt', 16)}</span></div>
            <div class="kpi-val tnum" style="color:var(--ios-red);">${this.rupiah(d.expenses)}</div>
            <div class="kpi-sub">Laba bersih: ${this.rupiah(d.net_profit)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-head"><span>Total Piutang Aktif</span><span style="color:var(--ios-blue);">${Icon('users', 16)}</span></div>
            <div class="kpi-val tnum" style="color:var(--ios-blue);">${this.rupiah(d.total_receivable)}</div>
            <div class="kpi-sub"><a href="javascript:App.navigate('debts')" style="color:var(--ios-blue);font-weight:700;text-decoration:none;">Kelola Kasbon →</a></div>
          </div>
        </div>

        <div class="grid-2">
          <div class="ios-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
              <h3 style="margin:0;font-size:16px;display:flex;align-items:center;gap:6px;">${Icon('alert', 17)} Peringatan Stok Menipis (${lowList.length})</h3>
              <button class="ios-btn ios-btn-sm ios-btn-soft" onclick="App.navigate('stock_purchase')">Kulakan / Restok</button>
            </div>
            ${lowList.length ? `
              <div style="display:flex;flex-direction:column;gap:8px;max-height:280px;overflow-y:auto;">
                ${lowList.map((p) => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-radius:12px;background:var(--bg-grouped);">
                    <div>
                      <div style="font-weight:600;font-size:13.5px;">${this.esc(p.name)}</div>
                      <div style="font-size:11.5px;color:var(--label-tertiary);">SKU: ${this.esc(p.sku)} • Min: ${this.num(p.min_stock)} ${this.esc(p.unit)}</div>
                    </div>
                    <span class="badge badge-red tnum">Sisa ${this.num(p.stock)} ${this.esc(p.unit)}</span>
                  </div>
                `).join('')}
              </div>
            ` : `<div style="color:var(--label-secondary);padding:18px 0;">Semua stok barang dalam kondisi aman.</div>`}
          </div>

          <div class="ios-card">
            <h3 style="margin:0 0 12px;font-size:16px;">Akses Cepat</h3>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;">
              <button class="ios-btn ios-btn-secondary" style="justify-content:flex-start;" onclick="App.navigate('bulk_input')">${Icon('mic', 15)} Input Banyak + Voice</button>
              <button class="ios-btn ios-btn-secondary" style="justify-content:flex-start;" onclick="App.navigate('inventory')">${Icon('box', 15)} Katalog ${this.state.products.length} Item</button>
              <button class="ios-btn ios-btn-secondary" style="justify-content:flex-start;" onclick="App.navigate('transactions')">${Icon('pause', 15)} Antrean (${this.state.holdCount})</button>
              <button class="ios-btn ios-btn-secondary" style="justify-content:flex-start;" onclick="App.navigate('shifts_expenses')">${Icon('wallet', 15)} Shift &amp; Laci Kas</button>
              <button class="ios-btn ios-btn-secondary" style="justify-content:flex-start;" onclick="App.navigate('reports')">${Icon('chart', 15)} Laba Rugi &amp; Grafik</button>
              <button class="ios-btn ios-btn-secondary" style="justify-content:flex-start;" onclick="App.navigate('settings')">${Icon('settings', 15)} Pengaturan</button>
            </div>
          </div>
        </div>
      `;
    },

    /* ========================================================================
       3. VIEW: INVENTORY / DAFTAR BARANG & JASA (SINGLE CRUD + FILTER)
       ======================================================================== */
    renderInventoryView(vp) {
      const q = this.state.invSearch.toLowerCase().trim();
      const cat = this.state.invCategory;
      const lowOnly = this.state.invLowOnly;

      const list = this.state.products.filter((p) => {
        if (cat !== 'all' && String(p.category_id) !== String(cat)) return false;
        if (lowOnly && !(p.product_type === 'barang' && Number(p.stock) <= Number(p.min_stock))) return false;
        if (!q) return true;
        return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || (p.barcode && p.barcode.toLowerCase().includes(q));
      });

      vp.innerHTML = `
        <div class="ios-card" style="margin-bottom:14px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;">
          <div style="display:flex;gap:8px;flex:1;min-width:250px;align-items:center;">
            <input id="inv-search-inp" class="ios-input" placeholder="Cari nama barang, SKU, atau barcode..." value="${this.esc(this.state.invSearch)}" oninput="App.onInvSearch(this.value)">
            <button type="button" class="mic-inline-btn" onclick="App.voiceFillInput('inv-search-inp', () => { App.state.invSearch=document.getElementById('inv-search-inp').value; App.renderInventoryView(document.getElementById('view-viewport')); })" title="Cari Suara">${Icon('mic', 16)}</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select class="ios-select" style="width:auto;" onchange="App.state.invCategory=this.value;App.renderInventoryView(document.getElementById('view-viewport'))">
              <option value="all">Semua Kategori</option>
              ${this.state.categories.map((c) => `<option value="${c.id}" ${String(cat) === String(c.id) ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('')}
            </select>
            <button class="ios-btn ios-btn-sm ${lowOnly ? 'ios-btn-primary' : 'ios-btn-secondary'}" onclick="App.state.invLowOnly=!App.state.invLowOnly;App.renderInventoryView(document.getElementById('view-viewport'))">
              ${Icon('alert', 14)} Stok Tipis
            </button>
            <button class="ios-btn ios-btn-sm ios-btn-soft" onclick="App.navigate('bulk_input')">${Icon('mic', 14)} Input Banyak</button>
            <button class="ios-btn ios-btn-sm ios-btn-primary" onclick="App.openProductModal()">${Icon('plus', 14)} Tambah Barang</button>
          </div>
        </div>

        <div class="ios-table-wrap">
          <table class="ios-table">
            <thead>
              <tr>
                <th>Kode / SKU</th>
                <th>Nama Barang / Jasa</th>
                <th>Kategori</th>
                <th>Modal</th>
                <th>Harga Ecer</th>
                <th>Harga Grosir</th>
                <th>Stok</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((p) => {
                const isLow = p.product_type === 'barang' && Number(p.stock) <= Number(p.min_stock);
                return `
                  <tr>
                    <td class="tnum"><span style="font-weight:700;">${this.esc(p.sku)}</span><br><span style="font-size:11px;color:var(--label-tertiary);">${this.esc(p.barcode || '-')}</span></td>
                    <td>
                      <div style="font-weight:700;">${this.esc(p.name)}</div>
                      <div style="font-size:11.5px;color:var(--label-tertiary);">${p.product_type === 'jasa' ? 'Jasa / Layanan' : 'Barang Fisik'} • ${this.esc(p.rack_location || '-')}</div>
                    </td>
                    <td><span class="badge badge-orange">${Icon(CategoryIconName(p.category_name), 12)} ${this.esc(p.category_name || '-')}</span></td>
                    <td class="tnum">${this.rupiah(p.harga_beli)}</td>
                    <td class="tnum" style="font-weight:700;color:var(--aa-orange);">${this.rupiah(p.harga_ecer)}</td>
                    <td class="tnum" style="font-weight:700;color:var(--ios-blue);">${this.rupiah(p.harga_grosir)} <span style="font-size:10.5px;font-weight:500;color:var(--label-tertiary);">(≥${p.min_qty_grosir})</span></td>
                    <td class="tnum">
                      ${p.product_type === 'jasa'
                        ? '<span class="badge badge-green">Jasa ∞</span>'
                        : `<span class="badge ${isLow ? 'badge-red' : 'badge-green'}">${this.num(p.stock)} ${this.esc(p.unit)}</span>`}
                    </td>
                    <td>
                      <div style="display:flex;gap:6px;">
                        <button class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.openProductModal(${p.id})">${Icon('edit', 14)}</button>
                        <button class="ios-btn ios-btn-sm ios-btn-red" onclick="App.deleteProduct(${p.id}, '${this.esc(p.name)}')">${Icon('trash', 14)}</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      const inp = document.getElementById('inv-search-inp');
      if (inp && document.activeElement?.id !== 'inv-search-inp' && this.state.invSearch) {
        // Keep seamless typing
      }
    },

    onInvSearch(val) {
      const prevInp = document.getElementById('inv-search-inp');
      const cursorPos = prevInp?.selectionStart ?? val.length;
      this.state.invSearch = val;
      this.renderInventoryView(document.getElementById('view-viewport'));
      const nextInp = document.getElementById('inv-search-inp');
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(cursorPos, cursorPos);
      }
    },

    openProductModal(productId = null) {
      const p = productId ? this.state.products.find((x) => Number(x.id) === Number(productId)) : null;
      const catOpts = this.state.categories.map((c) => `
        <option value="${c.id}" ${p && Number(p.category_id) === Number(c.id) ? 'selected' : ''}>${this.esc(c.icon)} ${this.esc(c.name)}</option>
      `).join('');

      this.openModal(
        p ? 'Edit Barang / Jasa' : 'Tambah Barang / Jasa Baru',
        `
          <div class="field-group">
            <label class="field-label">Nama Barang / Jasa (Ketuk 🎙️ untuk dikte nama atau perintah ubah harga/stok)</label>
            <div class="input-with-mic">
              <input id="pm-name" class="ios-input" value="${this.esc(p?.name || '')}" placeholder="Contoh: Kertas HVS A4 80gr">
              <button type="button" class="mic-inline-btn" onclick="App.voiceFillProductModal()">🎙️</button>
            </div>
          </div>

          <div class="grid-2" style="grid-template-columns:1fr 1fr;gap:10px;">
            <div class="field-group">
              <label class="field-label">Kategori</label>
              <select id="pm-cat" class="ios-select">${catOpts}</select>
            </div>
            <div class="field-group">
              <label class="field-label">Tipe &amp; Satuan</label>
              <div style="display:flex;gap:6px;">
                <select id="pm-type" class="ios-select" style="flex:1;">
                  <option value="barang" ${p?.product_type !== 'jasa' ? 'selected' : ''}>Barang</option>
                  <option value="jasa" ${p?.product_type === 'jasa' ? 'selected' : ''}>Jasa</option>
                </select>
                <input id="pm-unit" class="ios-input" style="width:90px;" value="${this.esc(p?.unit || 'pcs')}" placeholder="pcs/rim">
              </div>
            </div>
          </div>

          <div class="grid-2" style="grid-template-columns:1fr 1fr;gap:10px;">
            <div class="field-group">
              <label class="field-label">SKU / Kode Barang (Kosong = Auto)</label>
              <input id="pm-sku" class="ios-input" value="${this.esc(p?.sku || '')}">
            </div>
            <div class="field-group">
              <label class="field-label">Barcode (Scan / Cari Nama Otomatis dari Internet)</label>
              <div style="display:flex;gap:6px;">
                <input id="pm-barcode" class="ios-input" value="${this.esc(p?.barcode || '')}" placeholder="Scan atau ketik barcode">
                <button type="button" class="ios-icon-btn" title="Scan Kamera" onclick="App.scanBarcodeIntoProductModal()">📷</button>
                <button type="button" class="ios-icon-btn" title="Cari Nama di Internet" onclick="App.lookupBarcodeIntoProductModal()">🔍</button>
              </div>
            </div>
          </div>

          <div class="grid-2" style="grid-template-columns:1fr 1fr 1fr;gap:8px;">
            <div class="field-group">
              <label class="field-label">Harga Beli/Modal</label>
              <input id="pm-beli" type="number" class="ios-input tnum" value="${p?.harga_beli ?? 0}">
            </div>
            <div class="field-group">
              <label class="field-label">Harga Ecer</label>
              <input id="pm-ecer" type="number" class="ios-input tnum" value="${p?.harga_ecer ?? 0}">
            </div>
            <div class="field-group">
              <label class="field-label">Harga Grosir</label>
              <input id="pm-grosir" type="number" class="ios-input tnum" value="${p?.harga_grosir ?? 0}">
            </div>
          </div>

          <div class="grid-2" style="grid-template-columns:1fr 1fr 1fr;gap:8px;">
            <div class="field-group">
              <label class="field-label">Min Qty Grosir</label>
              <input id="pm-mingrosir" type="number" class="ios-input tnum" value="${p?.min_qty_grosir ?? 5}">
            </div>
            <div class="field-group">
              <label class="field-label">Stok Saat Ini</label>
              <input id="pm-stock" type="number" step="any" class="ios-input tnum" value="${p?.stock ?? 20}">
            </div>
            <div class="field-group">
              <label class="field-label">Stok Minimal Alert</label>
              <input id="pm-minstock" type="number" step="any" class="ios-input tnum" value="${p?.min_stock ?? 5}">
            </div>
          </div>

          <div class="field-group">
            <label class="field-label">Lokasi Rak / Catatan</label>
            <input id="pm-rack" class="ios-input" value="${this.esc(p?.rack_location || '')}" placeholder="Misal: Rak Alat Tulis 1">
          </div>
        `,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button>
          <button class="ios-btn ios-btn-primary" onclick="App.saveProductModal(${p ? p.id : 'null'})">💾 Simpan Barang</button>
        `,
        true
      );
    },

    async saveProductModal(id) {
      try {
        await this.api('api/products.php', {
          method: 'POST',
          body: {
            action: id ? 'update' : 'create',
            id,
            user_id: this.state.currentUser.id,
            name: document.getElementById('pm-name').value.trim(),
            category_id: document.getElementById('pm-cat').value,
            product_type: document.getElementById('pm-type').value,
            unit: document.getElementById('pm-unit').value.trim() || 'pcs',
            sku: document.getElementById('pm-sku').value.trim(),
            barcode: document.getElementById('pm-barcode').value.trim(),
            harga_beli: document.getElementById('pm-beli').value,
            harga_ecer: document.getElementById('pm-ecer').value,
            harga_grosir: document.getElementById('pm-grosir').value,
            min_qty_grosir: document.getElementById('pm-mingrosir').value,
            stock: document.getElementById('pm-stock').value,
            min_stock: document.getElementById('pm-minstock').value,
            rack_location: document.getElementById('pm-rack').value.trim()
          }
        });
        this.closeModal();
        await this.refreshAll(true);
        this.toast(id ? 'Barang diperbarui' : 'Barang baru tersimpan', '✅');
      } catch (err) {
        this.toast(err.message, '⚠️');
      }
    },

    async deleteProduct(id, name) {
      if (!confirm('Hapus barang "' + name + '" dari katalog aktif?')) return;
      try {
        await this.api('api/products.php', { method: 'POST', body: { action: 'delete', id } });
        await this.refreshAll(true);
        this.toast('Barang dihapus dari katalog', '🗑️');
      } catch (err) {
        this.toast(err.message, '⚠️');
      }
    },

    /* ========================================================================
       4. VIEW: INPUT BANYAK BARANG SEKALIGUS + VOICE COMMAND (FITUR UTAMA!)
       ======================================================================== */
    createEmptyBulkRow() {
      return {
        name: '',
        category_id: this.state.categories[0]?.id || 3,
        product_type: 'barang',
        unit: 'pcs',
        harga_beli: '',
        harga_ecer: '',
        harga_grosir: '',
        min_qty_grosir: 5,
        stock: 20,
        min_stock: 5,
        barcode: ''
      };
    },

    initBulkRows(count = 5) {
      this.state.bulkRows = Array.from({ length: count }, () => this.createEmptyBulkRow());
      this.saveBulkDraft();
    },

    saveBulkDraft() {
      try {
        localStorage.setItem('azzka_bulk_draft', JSON.stringify({
          rows: this.state.bulkRows,
          transcript: this.state.voiceTranscript || '',
          savedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        }));
      } catch (_) {}
    },

    restoreBulkDraft() {
      try {
        const raw = localStorage.getItem('azzka_bulk_draft');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed.rows) && parsed.rows.length > 0) {
            this.state.bulkRows = parsed.rows;
            this.state.voiceTranscript = parsed.transcript || '';
            return;
          }
        }
      } catch (_) {}
      this.initBulkRows(5);
    },

    renderBulkInputView(vp) {
      const catOpts = (selId) => this.state.categories.map((c) => `
        <option value="${c.id}" ${Number(c.id) === Number(selId) ? 'selected' : ''}>${this.esc(c.icon)} ${this.esc(c.name)}</option>
      `).join('');

      const unitOpts = (sel) => ['pcs', 'lembar', 'rim', 'pack', 'lusin', 'box', 'buku', 'roll', 'set', 'buah', 'jasa']
        .map((u) => `<option value="${u}" ${u === sel ? 'selected' : ''}>${u}</option>`).join('');

      const filledCount = this.state.bulkRows.filter((r) => r.name.trim() !== '').length;

      vp.innerHTML = `
        <div class="voice-command-banner">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div>
              <div style="font-size:15.5px;font-weight:800;color:var(--aa-orange);display:flex;align-items:center;gap:7px;">${Icon('mic', 17)} Input Barang Dengan Perintah Suara</div>
              <div style="font-size:12.5px;color:var(--label-secondary);margin-top:2px;">
                Sebutkan nama, modal, ecer, grosir &amp; stok (pisahkan multi-barang dengan kata <strong>"selanjutnya"</strong>).
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="bulk-voice-btn" class="ios-btn ios-btn-primary" onclick="App.startBulkVoiceCommand()">
                ${Icon('mic', 15)} Mulai Bicara
              </button>
              <button type="button" class="ios-btn ios-btn-secondary" onclick="App.fillDemoVoiceSample()">
                ${Icon('star', 15)} Contoh
              </button>
            </div>
          </div>

          <textarea id="voice-transcript-box" class="ios-textarea" rows="2" placeholder="Hasil suara akan muncul di sini..."
            oninput="App.state.voiceTranscript=this.value">${this.esc(this.state.voiceTranscript)}</textarea>

          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.state.voiceTranscript='';document.getElementById('voice-transcript-box').value=''">Bersihkan</button>
            <button type="button" class="ios-btn ios-btn-sm ios-btn-green" onclick="App.parseTranscriptToBulkRows()">${Icon('check', 14)} Masukkan ke Tabel</button>
          </div>
        </div>

        <div class="ios-card" style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="ios-btn ios-btn-sm ios-btn-primary" onclick="App.scanBarcodeToBulkRow()">${Icon('camera', 14)} Scan Barcode</button>
            <button type="button" class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.addBulkRows(1)">+ 1 Baris</button>
            <button type="button" class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.addBulkRows(5)">+ 5 Baris</button>
            <button type="button" class="ios-btn ios-btn-sm ios-btn-soft" onclick="App.openPasteExcelModal()">${Icon('copy', 14)} Paste Excel / CSV</button>
            <button type="button" class="ios-btn ios-btn-sm ios-btn-red" onclick="App.initBulkRows(5);App.renderBulkInputView(document.getElementById('view-viewport'))">${Icon('trash', 14)} Reset</button>
          </div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <span style="font-size:11.5px;color:var(--ios-green);font-weight:600;">Auto-save aktif</span>
            <span class="badge badge-orange tnum">${filledCount} siap simpan</span>
            <button type="button" class="ios-btn ios-btn-primary" onclick="App.submitBulkProducts()">${Icon('check', 15)} Simpan Semua (${filledCount})</button>
          </div>
        </div>

        <div class="bulk-table-wrap">
          <table class="bulk-table">
            <thead>
              <tr>
                <th style="width:34px;">#</th>
                <th style="min-width:190px;">Nama Barang / Jasa *</th>
                <th style="min-width:145px;">Kategori</th>
                <th style="width:92px;">Tipe</th>
                <th style="width:88px;">Satuan</th>
                <th style="width:92px;">Modal</th>
                <th style="width:92px;">Ecer *</th>
                <th style="width:92px;">Grosir</th>
                <th style="width:68px;">Min Grs</th>
                <th style="width:68px;">Stok</th>
                <th style="width:84px;">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${this.state.bulkRows.map((row, i) => `
                <tr>
                  <td class="tnum" style="text-align:center;color:var(--label-tertiary);font-weight:700;">${i + 1}</td>
                  <td>
                    <div style="display:flex;gap:4px;align-items:center;">
                      <input id="bulk-name-${i}" class="bulk-cell-input" placeholder="Ketik / bicara nama barang..." value="${this.esc(row.name)}"
                        oninput="App.updateBulkCell(${i}, 'name', this.value)">
                      <button type="button" class="mic-inline-btn" style="width:32px;height:32px;font-size:13px;" title="Dikte Nama Baris Ini"
                        onclick="App.voiceFillBulkRow(${i})">🎙️</button>
                    </div>
                  </td>
                  <td>
                    <select class="bulk-cell-input" onchange="App.updateBulkCell(${i}, 'category_id', this.value)">
                      ${catOpts(row.category_id)}
                    </select>
                  </td>
                  <td>
                    <select class="bulk-cell-input" onchange="App.updateBulkCell(${i}, 'product_type', this.value)">
                      <option value="barang" ${row.product_type === 'barang' ? 'selected' : ''}>Barang</option>
                      <option value="jasa" ${row.product_type === 'jasa' ? 'selected' : ''}>Jasa</option>
                    </select>
                  </td>
                  <td>
                    <select class="bulk-cell-input" onchange="App.updateBulkCell(${i}, 'unit', this.value)">
                      ${unitOpts(row.unit)}
                    </select>
                  </td>
                  <td><input type="number" class="bulk-cell-input tnum" placeholder="0" value="${row.harga_beli}" oninput="App.updateBulkCell(${i}, 'harga_beli', this.value)"></td>
                  <td><input type="number" class="bulk-cell-input tnum" placeholder="0" value="${row.harga_ecer}" oninput="App.updateBulkCell(${i}, 'harga_ecer', this.value)"></td>
                  <td><input type="number" class="bulk-cell-input tnum" placeholder="0" value="${row.harga_grosir}" oninput="App.updateBulkCell(${i}, 'harga_grosir', this.value)"></td>
                  <td><input type="number" class="bulk-cell-input tnum" value="${row.min_qty_grosir}" oninput="App.updateBulkCell(${i}, 'min_qty_grosir', this.value)"></td>
                  <td><input type="number" step="any" class="bulk-cell-input tnum" value="${row.stock}" oninput="App.updateBulkCell(${i}, 'stock', this.value)"></td>
                  <td>
                    <div style="display:flex;gap:4px;">
                      <button type="button" class="ios-btn ios-btn-sm ios-btn-secondary" style="min-height:30px;padding:0 8px;" title="Duplikat Baris" onclick="App.duplicateBulkRow(${i})">📄</button>
                      <button type="button" class="ios-btn ios-btn-sm ios-btn-red" style="min-height:30px;padding:0 8px;" title="Hapus Baris" onclick="App.removeBulkRow(${i})">✕</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    },

    updateBulkCell(index, field, value) {
      if (!this.state.bulkRows[index]) return;
      this.state.bulkRows[index][field] = value;
      this.saveBulkDraft();
      // Update counter badge without losing focus
      if (field === 'name') {
        const filled = this.state.bulkRows.filter((r) => r.name.trim() !== '').length;
        const badge = document.querySelector('.ios-card .badge-orange');
        const saveBtn = document.querySelector('.ios-card .ios-btn-primary');
        if (badge) badge.textContent = filled + ' barang siap disimpan';
        if (saveBtn) saveBtn.textContent = '💾 Simpan Semua (' + filled + ')';
      }
    },

    addBulkRows(n) {
      for (let i = 0; i < n; i++) this.state.bulkRows.push(this.createEmptyBulkRow());
      this.saveBulkDraft();
      this.renderBulkInputView(document.getElementById('view-viewport'));
    },

    duplicateBulkRow(index) {
      const clone = { ...this.state.bulkRows[index] };
      this.state.bulkRows.splice(index + 1, 0, clone);
      this.saveBulkDraft();
      this.renderBulkInputView(document.getElementById('view-viewport'));
    },

    removeBulkRow(index) {
      if (this.state.bulkRows.length <= 1) {
        this.state.bulkRows[0] = this.createEmptyBulkRow();
      } else {
        this.state.bulkRows.splice(index, 1);
      }
      this.saveBulkDraft();
      this.renderBulkInputView(document.getElementById('view-viewport'));
    },

    scanBarcodeToBulkRow() {
      this.openBarcodeScannerModal('input', (res) => {
        let targetIdx = this.state.bulkRows.findIndex((r) => !r.name || r.name.trim() === '');
        if (targetIdx === -1) {
          this.state.bulkRows.push(this.createEmptyBulkRow());
          targetIdx = this.state.bulkRows.length - 1;
        }
        const row = this.state.bulkRows[targetIdx];
        row.barcode = res.barcode;
        if (res.found && res.name) {
          row.name = res.name;
          this.toast('Ditemukan (' + res.source + '): ' + res.name, '📷');
        } else {
          this.toast(res.message || ('Barcode ' + res.barcode + ' masuk ke baris ' + (targetIdx + 1)), '⚠️');
        }
        this.saveBulkDraft();
        this.renderBulkInputView(document.getElementById('view-viewport'));
      });
    },

    async lookupBarcodeIntoProductModal() {
      const code = document.getElementById('pm-barcode')?.value.trim();
      if (!code) {
        this.toast('Masukkan kode barcode terlebih dahulu', '⚠️');
        return;
      }
      try {
        this.toast('Mencari nama barang di internet...', '🔍');
        const res = await this.api('api/barcode_lookup.php?code=' + encodeURIComponent(code));
        if (res.found && res.name) {
          document.getElementById('pm-name').value = res.name;
          this.toast('Ditemukan (' + res.source + '): ' + res.name, '✅');
        } else {
          this.toast(res.message || 'Nama barang tidak ditemukan di database publik', '⚠️');
        }
      } catch (err) {
        this.toast(err.message, '⚠️');
      }
    },

    scanBarcodeIntoProductModal() {
      const prevName = document.getElementById('pm-name')?.value || '';
      this.openBarcodeScannerModal('input', (res) => {
        this.openProductModal();
        document.getElementById('pm-barcode').value = res.barcode || '';
        document.getElementById('pm-name').value = (res.found && res.name) ? res.name : prevName;
        this.toast(res.found ? ('Ditemukan: ' + res.name) : ('Barcode ' + res.barcode + ' tidak ditemukan di internet'), res.found ? '✅' : '⚠️');
      });
    },

    voiceFillProductModal() {
      const nameEl = document.getElementById('pm-name');
      const prevName = nameEl ? nameEl.value : '';
      global.VoiceEngine.start({
        onFinal: (txt) => {
          const clean = (txt || '').trim();
          if (!clean) return;
          const isCommand = /\b(ubah|ganti|set|menjadi|jadi|ke|harga\s*ecer|ecer|harga\s*grosir|grosir|harga\s*beli|modal|stok|stock|minimal|min)\b/i.test(clean);
          if (!isCommand) {
            if (nameEl) nameEl.value = clean;
            return;
          }

          // Hapus kata pengantar perintah seperti "ubah", "ganti", "menjadi", "jadi", "ke"
          const normalizedCmd = clean
            .replace(/\b(ubah|ganti|set|tolong)\b/gi, ' ')
            .replace(/\b(menjadi|jadi|ke)\b/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();

          const parsed = global.VoiceProductParser.parseSingleSegment(normalizedCmd, this.state.categories);
          const updatedFields = [];

          if (/\b(harga\s*beli|modal|kulak|hpp)\b/i.test(clean) && parsed.harga_beli > 0) {
            document.getElementById('pm-beli').value = parsed.harga_beli;
            updatedFields.push('Modal: ' + this.rupiah(parsed.harga_beli));
          }
          if (/\b(harga\s*ecer|eceran|ecer|jual)\b/i.test(clean) && parsed.harga_ecer > 0) {
            document.getElementById('pm-ecer').value = parsed.harga_ecer;
            updatedFields.push('Ecer: ' + this.rupiah(parsed.harga_ecer));
          }
          if (/\b(harga\s*grosir|grosir|partai)\b/i.test(clean) && parsed.harga_grosir > 0) {
            document.getElementById('pm-grosir').value = parsed.harga_grosir;
            updatedFields.push('Grosir: ' + this.rupiah(parsed.harga_grosir));
          }
          if (/\b(minimal|min)\b/i.test(clean) && parsed.min_qty_grosir > 0) {
            document.getElementById('pm-mingrosir').value = parsed.min_qty_grosir;
            updatedFields.push('Min Grosir: ' + parsed.min_qty_grosir);
          }
          if (/\b(stok|stock|jumlah)\b/i.test(clean)) {
            document.getElementById('pm-stock').value = parsed.stock;
            updatedFields.push('Stok: ' + parsed.stock);
          }

          if (updatedFields.length > 0) {
            if (nameEl) nameEl.value = prevName;
            this.toast('Diubah → ' + updatedFields.join(', '), '🎙️');
          } else if (nameEl) {
            nameEl.value = clean;
          }
        },
        onError: (msg) => this.toast(msg, '⚠️')
      });
    },

    voiceFillInput(inputId, callback) {
      global.VoiceEngine.start({
        onInterim: (txt) => {
          const el = document.getElementById(inputId);
          if (el) el.value = txt;
        },
        onFinal: (txt) => {
          const el = document.getElementById(inputId);
          if (el) el.value = txt;
          if (callback) callback(txt);
        },
        onError: (msg) => this.toast(msg, '⚠️')
      });
    },

    voiceFillBulkRow(rowIndex) {
      global.VoiceEngine.start({
        onInterim: (txt) => {
          const el = document.getElementById('bulk-name-' + rowIndex);
          if (el) el.value = txt;
        },
        onFinal: (txt) => {
          const parsed = global.VoiceProductParser.parseCommand(txt, this.state.categories);
          if (parsed.length > 0 && (/\b(modal|beli|ecer|grosir|stok|ribu|rb)\b/i.test(txt))) {
            this.state.bulkRows[rowIndex] = { ...this.state.bulkRows[rowIndex], ...parsed[0] };
            this.renderBulkInputView(document.getElementById('view-viewport'));
            this.toast('Baris ' + (rowIndex + 1) + ' terisi otomatis dari suara!', '🎙️');
          } else {
            this.state.bulkRows[rowIndex].name = txt;
            const el = document.getElementById('bulk-name-' + rowIndex);
            if (el) el.value = txt;
          }
        },
        onError: (msg) => this.toast(msg, '⚠️')
      });
    },

    startBulkVoiceCommand() {
      const btn = document.getElementById('bulk-voice-btn');
      if (btn) btn.classList.add('listening');
      global.VoiceEngine.start({
        continuous: true,
        onInterim: (txt) => {
          this.state.voiceTranscript = txt;
          const box = document.getElementById('voice-transcript-box');
          if (box) box.value = txt;
        },
        onFinal: (txt) => {
          this.state.voiceTranscript = txt;
          const box = document.getElementById('voice-transcript-box');
          if (box) box.value = txt;
        },
        onError: (msg) => this.toast(msg, '⚠️'),
        onEnd: () => {
          if (btn) btn.classList.remove('listening');
          if (this.state.voiceTranscript.trim()) {
            this.parseTranscriptToBulkRows();
          }
        }
      });
    },

    fillDemoVoiceSample() {
      const sample = 'Spidol Boardmarker Merah modal 5500 ecer 8500 grosir 7000 minimal 6 stok 30 pcs, selanjutnya Kertas Foto Matte A4 modal 15000 ecer 24000 grosir 20000 minimal 5 stok 25 pack, selanjutnya Map Bening Snelhecter Hijau modal 2000 ecer 4000 grosir 3000 minimal 10 stok 60 pcs';
      this.state.voiceTranscript = sample;
      const box = document.getElementById('voice-transcript-box');
      if (box) box.value = sample;
      this.toast('Contoh perintah suara diisi — ketuk "Masukkan ke Tabel Barang"!', '💡');
    },

    parseTranscriptToBulkRows() {
      const txt = (document.getElementById('voice-transcript-box')?.value || this.state.voiceTranscript || '').trim();
      if (!txt) {
        this.toast('Teks perintah suara masih kosong', '⚠️');
        return;
      }
      const parsed = global.VoiceProductParser.parseCommand(txt, this.state.categories);
      if (!parsed.length) {
        this.toast('Tidak ada barang yang berhasil dikenali dari teks', '⚠️');
        return;
      }

      // Hapus baris kosong yang belum terisi sebelum menaruh hasil parsing
      const existingNonEmpty = this.state.bulkRows.filter((r) => r.name.trim() !== '');
      this.state.bulkRows = [...existingNonEmpty, ...parsed, this.createEmptyBulkRow()];
      this.saveBulkDraft();
      this.renderBulkInputView(document.getElementById('view-viewport'));
      this.toast(parsed.length + ' barang berhasil dikonversi ke tabel!', '✨');
    },

    openPasteExcelModal() {
      this.openModal(
        'Paste dari Excel / Upload File CSV',
        `
          <div style="font-size:12.5px;color:var(--label-secondary);">
            Format kolom (pisahkan Tab dari Excel atau koma/titik koma):<br>
            <code>Nama Barang, Kategori, Satuan, Modal, Ecer, Grosir, MinGrosir, Stok</code>
          </div>
          <textarea id="paste-excel-area" class="ios-textarea" rows="6" placeholder="Pulpen Boxy Hitam, Pulpen, pcs, 8000, 12000, 10000, 6, 40&#10;Kertas HVS A4 75gr, Kertas, rim, 44000, 54000, 50000, 5, 25"></textarea>
          <div class="field-group">
            <label class="field-label">Atau Pilih File .CSV</label>
            <input type="file" accept=".csv,.txt" class="ios-input" onchange="App.readCsvFileIntoPaste(this)">
          </div>
        `,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button>
          <button class="ios-btn ios-btn-primary" onclick="App.applyPasteExcelRows()">Masukkan ke Tabel</button>
        `
      );
    },

    readCsvFileIntoPaste(input) {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        document.getElementById('paste-excel-area').value = reader.result || '';
      };
      reader.readAsText(file);
    },

    applyPasteExcelRows() {
      const raw = document.getElementById('paste-excel-area').value;
      const rows = global.VoiceProductParser.parseDelimitedPaste(raw, this.state.categories);
      if (!rows.length) {
        this.toast('Tidak ada data valid terbaca', '⚠️');
        return;
      }
      const existing = this.state.bulkRows.filter((r) => r.name.trim() !== '');
      this.state.bulkRows = [...existing, ...rows, this.createEmptyBulkRow()];
      this.saveBulkDraft();
      this.closeModal();
      this.renderBulkInputView(document.getElementById('view-viewport'));
      this.toast(rows.length + ' baris berhasil dimuat ke tabel!', '📋');
    },

    async submitBulkProducts() {
      const valid = this.state.bulkRows.filter((r) => r.name && r.name.trim() !== '');
      if (!valid.length) {
        this.toast('Isi minimal 1 baris nama barang terlebih dahulu', '⚠️');
        return;
      }

      try {
        const res = await this.api('api/products.php', {
          method: 'POST',
          body: {
            action: 'bulk_create',
            user_id: this.state.currentUser.id,
            items: valid
          }
        });
        this.state.voiceTranscript = '';
        localStorage.removeItem('azzka_bulk_draft');
        this.initBulkRows(5);
        await this.refreshAll(true);
        this.toast(res.message || (res.created_count + ' barang tersimpan!'), '🎉');
      } catch (err) {
        this.toast(err.message, '⚠️');
      }
    }
  };

  global.App = App;
  document.addEventListener('DOMContentLoaded', () => App.init());
})(window);
