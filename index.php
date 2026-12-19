<?php
/**
 * AZZKA FOTOCOPY — Aplikasi Kasir iOS-Style Monochrome (Web, Tablet, HP & Android)
 */
$logoPathDisk = __DIR__ . '/assets/img/logo-brand.png';
$logoInlineUri = is_file($logoPathDisk)
    ? 'data:image/png;base64,' . base64_encode((string)file_get_contents($logoPathDisk))
    : 'assets/img/logo-brand.png?v=3.0.5';
?>
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
  <meta name="theme-color" content="#111111">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">
  <meta name="apple-mobile-web-app-title" content="AZZKA FOTOCOPY">
  <title>AZZKA FOTOCOPY</title>

  <link rel="manifest" href="manifest.json">
  <link rel="icon" type="image/png" href="assets/img/favicon.png">
  <link rel="apple-touch-icon" href="assets/img/apple-touch-icon.png">

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet">

  <link rel="stylesheet" href="assets/css/ios-pos.css?v=3.0.5">
</head>
<body>
  <!-- iOS Launch Splash Screen -->
  <div id="aa-splash-screen" class="aa-splash-screen" aria-hidden="true">
    <div class="aa-splash-glow"></div>
    <div class="aa-splash-content">
      <div class="aa-splash-logo">
        <img id="splash-logo-img" src="<?= htmlspecialchars($logoInlineUri, ENT_QUOTES, 'UTF-8') ?>" alt="AZZKA FOTOCOPY">
      </div>
      <div class="aa-splash-title">AZZKA FOTOCOPY</div>
      <div class="aa-splash-addr">PUSAT FOTOCOPY, PERCETAKAN &amp; ATK</div>
      <div class="aa-splash-loader">
        <div class="aa-splash-bar"></div>
      </div>
    </div>
  </div>
  <script>
    window.AZZKA_LOGO_FALLBACK = (document.getElementById('splash-logo-img') && document.getElementById('splash-logo-img').src) || 'assets/img/logo-brand.png?v=3.0.5';
  </script>

  <!-- Dynamic Island Toast -->
  <div id="dynamic-toast" class="dynamic-toast" role="status" aria-live="polite">
    <span id="toast-icon" style="display:inline-flex;align-items:center;"></span>
    <span id="toast-text">Siap melayani</span>
  </div>

  <!-- Voice Listening Live Pill -->
  <div id="voice-pill" class="voice-listening-pill">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v5"/><path d="M8 22h8"/></svg>
    <span id="voice-pill-text">Mendengarkan suara...</span>
    <button type="button" onclick="window.VoiceEngine && window.VoiceEngine.stop()" style="background:var(--nav-active-ico-bg);color:inherit;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:700;">Stop</button>
  </div>

  <!-- Sidebar Drawer Backdrop -->
  <div id="drawer-backdrop" onclick="App.toggleDrawer(false)" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.35);backdrop-filter:blur(3px);z-index:28;"></div>

  <div class="app-shell">
    <!-- iOS Frosted Sidebar -->
    <aside id="ios-sidebar" class="ios-sidebar">
      <div class="brand-card">
        <div class="brand-logo-wrap">
          <img id="sidebar-logo-img" src="assets/img/logo-brand.png?v=3.0.5" onerror="this.onerror=null;if(window.AZZKA_LOGO_FALLBACK)this.src=window.AZZKA_LOGO_FALLBACK;" alt="Logo AZZKA FOTOCOPY">
        </div>
        <div class="brand-meta">
          <div id="sidebar-store-name" class="brand-title">AZZKA FOTOCOPY</div>
          <div id="sidebar-store-addr" class="brand-address">Pusat Fotocopy, Percetakan &amp; ATK</div>
        </div>
      </div>

      <nav class="nav-scroll" aria-label="Menu Utama">
        <div class="nav-section-label">Kasir &amp; Penjualan</div>
        <button class="nav-item active" data-view="pos" onclick="App.navigate('pos')">
          <span class="nav-ico" data-icon="receipt"></span>
          <span>Kasir (POS)</span>
        </button>
        <button class="nav-item" data-view="dashboard" onclick="App.navigate('dashboard')">
          <span class="nav-ico" data-icon="home"></span>
          <span>Beranda Toko</span>
        </button>
        <button class="nav-item" data-view="transactions" onclick="App.navigate('transactions')">
          <span class="nav-ico" data-icon="history"></span>
          <span>Riwayat &amp; Antrean</span>
          <span id="nav-hold-badge" class="nav-badge" style="display:none;">0</span>
        </button>

        <div class="nav-section-label">Barang &amp; Stok</div>
        <button class="nav-item" data-view="inventory" onclick="App.navigate('inventory')">
          <span class="nav-ico" data-icon="box"></span>
          <span>Daftar Barang &amp; Jasa</span>
        </button>
        <button class="nav-item" data-view="bulk_input" onclick="App.navigate('bulk_input')">
          <span class="nav-ico" data-icon="mic"></span>
          <span>Input Banyak + Voice</span>
        </button>
        <button class="nav-item" data-view="stock_purchase" onclick="App.navigate('stock_purchase')">
          <span class="nav-ico" data-icon="truck"></span>
          <span>Kulakan &amp; Opname</span>
        </button>

        <div class="nav-section-label">Keuangan &amp; Laporan</div>
        <button class="nav-item" data-view="debts" onclick="App.navigate('debts')">
          <span class="nav-ico" data-icon="users"></span>
          <span>Pelanggan &amp; Piutang</span>
        </button>
        <button class="nav-item" data-view="shifts_expenses" onclick="App.navigate('shifts_expenses')">
          <span class="nav-ico" data-icon="wallet"></span>
          <span>Shift Kasir &amp; Biaya</span>
        </button>
        <button class="nav-item" data-view="reports" onclick="App.navigate('reports')">
          <span class="nav-ico" data-icon="chart"></span>
          <span>Laporan Lengkap</span>
        </button>

        <div class="nav-section-label">Sistem &amp; Perangkat</div>
        <button class="nav-item" data-view="settings" onclick="App.navigate('settings')">
          <span class="nav-ico" data-icon="settings"></span>
          <span>Pengaturan</span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <button class="cashier-pill" onclick="App.openCashierSwitchModal()">
          <div id="active-user-avatar" class="cashier-avatar">AF</div>
          <div style="min-width:0;flex:1;">
            <div id="active-user-name" style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Azzka FotoCopy</div>
            <div id="active-shift-pill" style="font-size:11px;color:var(--ios-green);font-weight:600;">Shift Aktif</div>
          </div>
          <span style="color:var(--label-tertiary);font-size:12px;">Ganti</span>
        </button>
      </div>
    </aside>

    <!-- Main Workspace -->
    <div class="main-area">
      <!-- Frosted Topbar -->
      <header class="ios-topbar">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <button class="ios-icon-btn" id="mobile-menu-btn" onclick="App.toggleDrawer(true)" aria-label="Buka Menu" style="display:none;" data-icon="menu"></button>
          <div class="mobile-brand-inline">
            <img id="mobile-logo-img" src="assets/img/logo-brand.png?v=3.0.5" onerror="this.onerror=null;if(window.AZZKA_LOGO_FALLBACK)this.src=window.AZZKA_LOGO_FALLBACK;" alt="Azzka">
            <div style="min-width:0;">
              <div id="mobile-store-name" style="font-size:14.5px;font-weight:800;letter-spacing:-0.02em;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">AZZKA FOTOCOPY</div>
              <div id="mobile-store-addr" style="font-size:9px;font-weight:600;color:var(--label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Pusat Fotocopy, Percetakan &amp; ATK</div>
            </div>
          </div>
          <div class="topbar-title-group desktop-page-title">
            <h1 id="page-title">Kasir (POS)</h1>
            <p id="page-subtitle">AZZKA FOTOCOPY • Pusat Fotocopy, Percetakan &amp; ATK</p>
          </div>
        </div>

        <div class="topbar-actions">
          <button id="pwa-install-btn" class="ios-btn ios-btn-sm ios-btn-soft" style="display:none;" onclick="App.installPWA()" title="Install Aplikasi">
            <span data-icon="download"></span>
            <span class="hide-xs">Install App</span>
          </button>
          <button class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.navigate('bulk_input')" title="Input Banyak Barang + Voice">
            <span data-icon="mic"></span>
            <span class="hide-xs">Input Banyak</span>
          </button>
          <button class="ios-icon-btn" id="theme-toggle-btn" onclick="App.toggleTheme()" title="Mode Gelap / Terang" data-icon="moon"></button>
          <button class="ios-icon-btn" onclick="App.refreshAll()" title="Segarkan Data" data-icon="refresh"></button>
        </div>
      </header>

      <!-- Dynamic View Container -->
      <main id="view-viewport" class="view-viewport pos-mode"></main>
    </div>
  </div>

  <!-- Mobile Bottom Tab Bar -->
  <nav class="ios-tabbar" aria-label="Navigasi Bawah">
    <button class="tabbar-btn active" data-view="pos" onclick="App.navigate('pos')">
      <span class="tab-ico" data-icon="receipt"></span>
      <span>Kasir</span>
    </button>
    <button class="tabbar-btn" data-view="inventory" onclick="App.navigate('inventory')">
      <span class="tab-ico" data-icon="box"></span>
      <span>Barang</span>
    </button>
    <button class="tabbar-btn" data-view="bulk_input" onclick="App.navigate('bulk_input')">
      <span class="tab-ico" data-icon="mic"></span>
      <span>Input+</span>
    </button>
    <button class="tabbar-btn" data-view="reports" onclick="App.navigate('reports')">
      <span class="tab-ico" data-icon="chart"></span>
      <span>Laporan</span>
    </button>
    <button class="tabbar-btn" data-view="menu" onclick="App.toggleDrawer(true)">
      <span class="tab-ico" data-icon="menu"></span>
      <span>Lainnya</span>
    </button>
  </nav>

  <!-- Generic iOS Modal -->
  <div id="ios-modal-backdrop" class="ios-modal-backdrop" onclick="if(event.target===this) App.closeModal()">
    <div id="ios-modal-card" class="ios-modal-card">
      <div class="ios-modal-head">
        <h3 id="ios-modal-title">Judul</h3>
        <button class="ios-icon-btn" onclick="App.closeModal()" style="width:32px;height:32px;border-radius:50%;">✕</button>
      </div>
      <div id="ios-modal-body" class="ios-modal-body"></div>
      <div id="ios-modal-foot" class="ios-modal-foot"></div>
    </div>
  </div>

  <!-- Dedicated Print Area -->
  <div id="receipt-print-area"></div>

  <style>
    @media (max-width: 959px) {
      #mobile-menu-btn { display: inline-flex !important; }
      .hide-xs { display: none; }
    }
    .aa-svg { display: inline-block; vertical-align: middle; flex-shrink: 0; }
  </style>

  <script src="assets/js/icons.js?v=3.0.5"></script>
  <script src="assets/js/voice-parser.js?v=3.0.5"></script>
  <script src="assets/js/app.js?v=3.0.5"></script>
  <script src="assets/js/views-extra.js?v=3.0.5"></script>
</body>
</html>
