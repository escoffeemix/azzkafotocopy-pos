/**
 * AZZKA FOTOCOPY — Secondary Modules (Transactions, Stock & Purchase, Debts, Shifts, Reports, Settings)
 */

(function (global) {
  'use strict';

  const App = global.App;
  if (!App) return;

  App.extraViews = {
    txFilterStatus: 'all',
    txFilterQuery: '',
    spTab: 'kulakan', // kulakan | opname | ledger
    purchaseCart: [],
    debtTab: 'piutang', // piutang | customers | suppliers
    repFrom: new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10),
    repTo: new Date().toISOString().slice(0, 10),

    /* ======================================================================
       5. RIWAYAT TRANSAKSI, ANTREAN (HOLD), REPRINT & VOID
       ====================================================================== */
    async transactions(vp) {
      vp.innerHTML = `<div class="ios-card">Memuat riwayat transaksi...</div>`;
      try {
        const statusParam = this.txFilterStatus === 'all' ? '' : '&status=' + encodeURIComponent(this.txFilterStatus);
        const qParam = this.txFilterQuery ? '&q=' + encodeURIComponent(this.txFilterQuery) : '';
        const res = await App.api('api/transactions.php?limit=100' + statusParam + qParam);
        const txs = res.transactions || [];

        const badgeFor = (st) => {
          if (st === 'lunas') return '<span class="badge badge-green">LUNAS</span>';
          if (st === 'hold') return '<span class="badge badge-amber">ANTREAN</span>';
          if (st === 'cicilan' || st === 'belum_lunas') return '<span class="badge badge-blue">PIUTANG</span>';
          if (st === 'void') return '<span class="badge badge-red">VOID</span>';
          return `<span class="badge">${App.esc(st)}</span>`;
        };

        vp.innerHTML = `
          <div class="ios-card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div class="ios-segmented">
              ${[
                ['all', 'Semua'],
                ['hold', `Antrean (${App.state.holdCount})`],
                ['lunas', 'Lunas'],
                ['piutang', 'Piutang'],
                ['void', 'Void']
              ].map(([k, lbl]) => `
                <button class="ios-seg-btn ${this.txFilterStatus === k ? 'active' : ''}" onclick="App.extraViews.txFilterStatus='${k}';App.extraViews.transactions(document.getElementById('view-viewport'))">${lbl}</button>
              `).join('')}
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <input class="ios-input" style="width:220px;min-height:36px;" placeholder="Cari no struk / pelanggan..." value="${App.esc(this.txFilterQuery)}"
                onkeydown="if(event.key==='Enter'){App.extraViews.txFilterQuery=this.value;App.extraViews.transactions(document.getElementById('view-viewport'));}">
              <a class="ios-btn ios-btn-sm ios-btn-soft" style="text-decoration:none;" href="api/settings.php?action=export_transactions_csv">⬇️ Export CSV</a>
            </div>
          </div>

          <div class="ios-table-wrap">
            <table class="ios-table">
              <thead>
                <tr>
                  <th>No Struk &amp; Waktu</th>
                  <th>Pelanggan</th>
                  <th>Metode</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Laba Kotor</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${txs.length ? txs.map((t) => `
                  <tr>
                    <td>
                      <div style="font-weight:700;" class="tnum">${App.esc(t.invoice_number)}</div>
                      <div style="font-size:11.5px;color:var(--label-tertiary);">${App.esc(t.created_at)} • ${App.esc(t.cashier_name || '-')}</div>
                    </td>
                    <td>
                      <div style="font-weight:600;">${App.esc(t.customer_name)}</div>
                      <div style="font-size:11px;color:var(--label-tertiary);">${t.item_count} item ${t.notes ? '• ' + App.esc(t.notes) : ''}</div>
                    </td>
                    <td><span class="badge badge-orange">${App.esc(String(t.payment_method).toUpperCase())}</span></td>
                    <td>${badgeFor(t.payment_status)}</td>
                    <td class="tnum" style="font-weight:800;">${App.rupiah(t.total_amount)}</td>
                    <td class="tnum" style="color:var(--ios-green);font-weight:700;">${t.payment_status === 'void' ? '-' : App.rupiah(Number(t.total_amount) - Number(t.total_modal))}</td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${t.payment_status === 'hold' ? `
                          <button class="ios-btn ios-btn-sm ios-btn-primary" onclick="App.extraViews.resumeHoldOrder(${t.id})">▶️ Lanjut Kasir</button>
                          <button class="ios-btn ios-btn-sm ios-btn-red" onclick="App.extraViews.deleteHold(${t.id})">🗑️</button>
                        ` : `
                          <button class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.extraViews.viewAndPrintTx(${t.id})">🧾 Struk</button>
                          ${t.payment_status !== 'void' ? `<button class="ios-btn ios-btn-sm ios-btn-red" onclick="App.extraViews.voidTx(${t.id}, '${App.esc(t.invoice_number)}')">Void</button>` : ''}
                        `}
                      </div>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--label-tertiary);">Belum ada transaksi pada filter ini.</td></tr>`}
              </tbody>
            </table>
          </div>
        `;
      } catch (err) {
        vp.innerHTML = `<div class="ios-card">${App.esc(err.message)}</div>`;
      }
    },

    async viewAndPrintTx(id) {
      try {
        const res = await App.api('api/transactions.php?id=' + id);
        App.openReceiptModal(res.transaction);
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    async resumeHoldOrder(id) {
      try {
        const res = await App.api('api/transactions.php?id=' + id);
        const tx = res.transaction;
        App.state.cart = (tx.items || []).map((it) => {
          const prod = App.state.products.find((p) => Number(p.id) === Number(it.product_id));
          return {
            product_id: it.product_id ? Number(it.product_id) : null,
            sku: it.sku,
            name: it.product_name,
            unit: it.unit,
            product_type: prod?.product_type || 'barang',
            qty: Number(it.qty),
            harga_beli: Number(it.harga_beli),
            harga_ecer: Number(prod?.harga_ecer ?? it.unit_price),
            harga_grosir: Number(prod?.harga_grosir ?? it.unit_price),
            min_qty_grosir: Number(prod?.min_qty_grosir ?? 5),
            price_mode: it.price_mode === 'custom' ? 'custom' : null,
            custom_price: Number(it.unit_price),
            discount_item: Number(it.discount_item || 0)
          };
        });
        App.state.resumeHoldId = Number(tx.id);
        App.state.cartCustomerId = Number(tx.customer_id || 1);
        App.state.cartDiscount = Number(tx.discount_amount || 0);
        App.state.cartNotes = tx.notes || '';
        App.saveCartDraft();
        App.navigate('pos');
        App.toast('Antrean ' + tx.invoice_number + ' dimuat ke Kasir', '▶️');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    async deleteHold(id) {
      if (!confirm('Hapus pesanan antrean ini?')) return;
      await App.api('api/transactions.php', { method: 'POST', body: { action: 'delete_hold', transaction_id: id } });
      await App.refreshAll(true);
      App.toast('Antrean dihapus', '🗑️');
    },

    async voidTx(id, inv) {
      const reason = prompt('Masukkan alasan pembatalan / void untuk ' + inv + ':', 'Salah input barang');
      if (reason === null) return;
      try {
        await App.api('api/transactions.php', {
          method: 'POST',
          body: { action: 'void', transaction_id: id, reason, user_id: App.state.currentUser.id }
        });
        await App.refreshAll(true);
        App.toast('Transaksi dibatalkan & stok dipulihkan', '↩️');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    /* ======================================================================
       6. KULAKAN SUPPLIER, STOCK OPNAME & KARTU STOK
       ====================================================================== */
    async stock_purchase(vp) {
      const tab = this.spTab;
      const tabHeader = `
        <div class="ios-card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div class="ios-segmented">
            <button class="ios-seg-btn ${tab === 'kulakan' ? 'active' : ''}" onclick="App.extraViews.spTab='kulakan';App.extraViews.stock_purchase(document.getElementById('view-viewport'))">🚚 Kulakan Supplier</button>
            <button class="ios-seg-btn ${tab === 'opname' ? 'active' : ''}" onclick="App.extraViews.spTab='opname';App.extraViews.stock_purchase(document.getElementById('view-viewport'))">📋 Stock Opname</button>
            <button class="ios-seg-btn ${tab === 'ledger' ? 'active' : ''}" onclick="App.extraViews.spTab='ledger';App.extraViews.stock_purchase(document.getElementById('view-viewport'))">📜 Kartu Stok</button>
          </div>
          <a class="ios-btn ios-btn-sm ios-btn-soft" style="text-decoration:none;" href="api/settings.php?action=export_products_csv">⬇️ Export Stok CSV</a>
        </div>
      `;

      if (tab === 'opname') {
        const physicalProducts = App.state.products.filter((p) => p.product_type === 'barang');
        vp.innerHTML = tabHeader + `
          <div class="ios-table-wrap">
            <table class="ios-table">
              <thead>
                <tr><th>SKU</th><th>Nama Barang</th><th>Stok Sistem</th><th>Min Alert</th><th>Penyesuaian Cepat</th></tr>
              </thead>
              <tbody>
                ${physicalProducts.map((p) => `
                  <tr>
                    <td class="tnum">${App.esc(p.sku)}</td>
                    <td style="font-weight:600;">${App.esc(p.name)}</td>
                    <td class="tnum"><span class="badge ${Number(p.stock) <= Number(p.min_stock) ? 'badge-red' : 'badge-green'}">${App.num(p.stock)} ${App.esc(p.unit)}</span></td>
                    <td class="tnum">${App.num(p.min_stock)}</td>
                    <td>
                      <button class="ios-btn ios-btn-sm ios-btn-primary" onclick="App.extraViews.openOpnameModal(${p.id})">⚖️ Koreksi Stok</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        return;
      }

      if (tab === 'ledger') {
        vp.innerHTML = tabHeader + `<div class="ios-card">Memuat riwayat pergerakan stok...</div>`;
        const res = await App.api('api/products.php?action=movements');
        const rows = res.movements || [];
        vp.innerHTML = tabHeader + `
          <div class="ios-table-wrap">
            <table class="ios-table">
              <thead>
                <tr><th>Waktu</th><th>Barang</th><th>Jenis</th><th>Perubahan</th><th>Sebelum → Sesudah</th><th>Ref / Catatan</th></tr>
              </thead>
              <tbody>
                ${rows.map((r) => `
                  <tr>
                    <td style="font-size:12px;">${App.esc(r.created_at)}</td>
                    <td style="font-weight:600;">${App.esc(r.product_name || '-')}</td>
                    <td><span class="badge badge-blue">${App.esc(r.movement_type)}</span></td>
                    <td class="tnum" style="font-weight:800;color:${Number(r.qty_change) >= 0 ? 'var(--ios-green)' : 'var(--ios-red)'};">
                      ${Number(r.qty_change) >= 0 ? '+' : ''}${App.num(r.qty_change)} ${App.esc(r.unit || '')}
                    </td>
                    <td class="tnum">${App.num(r.stock_before)} → <strong>${App.num(r.stock_after)}</strong></td>
                    <td style="font-size:12px;">${App.esc(r.reference_no || '')} ${r.notes ? '• ' + App.esc(r.notes) : ''}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        return;
      }

      // Tab Kulakan Supplier
      const res = await App.api('api/purchases.php');
      const purchases = res.purchases || [];
      const physicalProducts = App.state.products.filter((p) => p.product_type === 'barang');

      if (!this.purchaseCart.length && physicalProducts.length) {
        // biarkan kosong sampai user klik tambah
      }

      const purTotal = this.purchaseCart.reduce((acc, it) => acc + (Number(it.qty) * Number(it.cost_price)), 0);

      vp.innerHTML = tabHeader + `
        <div class="grid-2" style="margin-bottom:16px;">
          <div class="ios-card">
            <h3 style="margin:0 0 12px;font-size:16px;">➕ Input Kulakan / Stok Masuk Baru</h3>
            <div class="field-group" style="margin-bottom:10px;">
              <label class="field-label">Pilih Supplier</label>
              <select id="pur-supplier" class="ios-select">
                ${App.state.suppliers.map((s) => `<option value="${s.id}">${App.esc(s.name)}</option>`).join('')}
              </select>
            </div>
            <div style="display:flex;gap:8px;margin-bottom:10px;align-items:flex-end;">
              <div class="field-group" style="flex:1;">
                <label class="field-label">Pilih Barang untuk Kulakan</label>
                <select id="pur-prod-select" class="ios-select">
                  ${physicalProducts.map((p) => `<option value="${p.id}" data-cost="${p.harga_beli}">${App.esc(p.name)} (Stok: ${App.num(p.stock)})</option>`).join('')}
                </select>
              </div>
              <button class="ios-btn ios-btn-soft" onclick="App.extraViews.addPurchaseItem()">+ Tambah</button>
            </div>

            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              ${this.purchaseCart.map((it, idx) => `
                <div style="display:grid;grid-template-columns:2fr 75px 100px 34px;gap:6px;align-items:center;background:var(--bg-grouped);padding:8px;border-radius:11px;">
                  <div style="font-size:12.5px;font-weight:600;">${App.esc(it.name)}</div>
                  <input type="number" step="any" class="bulk-cell-input tnum" value="${it.qty}" onchange="App.extraViews.purchaseCart[${idx}].qty=Number(this.value)||1;App.extraViews.stock_purchase(document.getElementById('view-viewport'))" title="Qty">
                  <input type="number" class="bulk-cell-input tnum" value="${it.cost_price}" onchange="App.extraViews.purchaseCart[${idx}].cost_price=Number(this.value)||0;App.extraViews.stock_purchase(document.getElementById('view-viewport'))" title="Harga Beli">
                  <button class="ios-btn ios-btn-sm ios-btn-red" onclick="App.extraViews.purchaseCart.splice(${idx},1);App.extraViews.stock_purchase(document.getElementById('view-viewport'))">✕</button>
                </div>
              `).join('') || `<div style="color:var(--label-tertiary);font-size:12.5px;padding:8px 0;">Pilih barang di atas lalu klik + Tambah.</div>`}
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid var(--separator);">
              <strong>Total Kulakan</strong>
              <strong class="tnum" style="font-size:18px;color:var(--aa-orange);">${App.rupiah(purTotal)}</strong>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:10px;cursor:pointer;">
              <input id="pur-deduct-cash" type="checkbox" checked> Potong dari Kas Laci Shift (Kas Keluar)
            </label>
            <button class="ios-btn ios-btn-primary" style="width:100%;" onclick="App.extraViews.submitPurchase()">💾 Simpan Kulakan &amp; Tambah Stok</button>
          </div>

          <div class="ios-card">
            <h3 style="margin:0 0 12px;font-size:16px;">🧾 Riwayat Kulakan Terakhir</h3>
            <div style="display:flex;flex-direction:column;gap:8px;max-height:420px;overflow-y:auto;">
              ${purchases.length ? purchases.map((pur) => `
                <div style="padding:10px 12px;border-radius:13px;background:var(--bg-grouped);border:1px solid var(--separator);">
                  <div style="display:flex;justify-content:space-between;font-weight:700;">
                    <span>${App.esc(pur.purchase_number)}</span>
                    <span class="tnum" style="color:var(--aa-orange);">${App.rupiah(pur.total_amount)}</span>
                  </div>
                  <div style="font-size:12px;color:var(--label-secondary);margin-top:2px;">${App.esc(pur.supplier_name)} • ${App.esc(pur.purchased_at)}</div>
                </div>
              `).join('') : `<div style="color:var(--label-tertiary);">Belum ada riwayat pembelian supplier.</div>`}
            </div>
          </div>
        </div>
      `;
    },

    addPurchaseItem() {
      const sel = document.getElementById('pur-prod-select');
      if (!sel) return;
      const pid = Number(sel.value);
      const prod = App.state.products.find((p) => Number(p.id) === pid);
      if (!prod) return;
      const ex = this.purchaseCart.find((x) => x.product_id === pid);
      if (ex) ex.qty += 10;
      else this.purchaseCart.push({ product_id: pid, name: prod.name, qty: 10, cost_price: Number(prod.harga_beli) });
      this.stock_purchase(document.getElementById('view-viewport'));
    },

    async submitPurchase() {
      if (!this.purchaseCart.length) {
        App.toast('Daftar kulakan masih kosong', '⚠️');
        return;
      }
      const supSel = document.getElementById('pur-supplier');
      const supId = supSel.value;
      const supName = supSel.options[supSel.selectedIndex]?.text || 'Supplier';
      const deduct = document.getElementById('pur-deduct-cash')?.checked;
      try {
        await App.api('api/purchases.php', {
          method: 'POST',
          body: {
            action: 'create',
            user_id: App.state.currentUser.id,
            supplier_id: supId,
            supplier_name: supName,
            record_expense: deduct,
            items: this.purchaseCart
          }
        });
        this.purchaseCart = [];
        await App.refreshAll(true);
        App.toast('Kulakan tersimpan & stok bertambah!', '🚚');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    openOpnameModal(prodId) {
      const p = App.state.products.find((x) => Number(x.id) === Number(prodId));
      if (!p) return;
      App.openModal(
        'Stock Opname • ' + p.name,
        `
          <div style="padding:10px 12px;border-radius:12px;background:var(--bg-grouped);">
            Stok Sistem Saat Ini: <strong class="tnum">${App.num(p.stock)} ${App.esc(p.unit)}</strong>
          </div>
          <div class="field-group">
            <label class="field-label">Mode Penyesuaian</label>
            <select id="opn-mode" class="ios-select">
              <option value="set">Set Stok Fisik Aktual (Hasil Hitung Ulang)</option>
              <option value="add">Tambah Stok (+)</option>
              <option value="subtract">Kurangi Stok (− Barang Rusak / Hilang)</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">Jumlah (${App.esc(p.unit)})</label>
            <input id="opn-qty" type="number" step="any" class="ios-input tnum" value="${p.stock}">
          </div>
          <div class="field-group">
            <label class="field-label">Alasan / Catatan Opname</label>
            <input id="opn-notes" class="ios-input" placeholder="Misal: Hitung fisik akhir bulan">
          </div>
        `,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button>
          <button class="ios-btn ios-btn-primary" onclick="App.extraViews.submitOpname(${p.id})">Simpan Opname</button>
        `
      );
    },

    async submitOpname(prodId) {
      try {
        await App.api('api/products.php', {
          method: 'POST',
          body: {
            action: 'stock_opname',
            product_id: prodId,
            user_id: App.state.currentUser.id,
            mode: document.getElementById('opn-mode').value,
            qty: document.getElementById('opn-qty').value,
            notes: document.getElementById('opn-notes').value
          }
        });
        App.closeModal();
        await App.refreshAll(true);
        App.toast('Stock opname tersimpan', '⚖️');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    /* ======================================================================
       7. PELANGGAN, PIUTANG (KASBON) & SUPPLIER
       ====================================================================== */
    async debts(vp) {
      const tab = this.debtTab;
      const head = `
        <div class="ios-card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div class="ios-segmented">
            <button class="ios-seg-btn ${tab === 'piutang' ? 'active' : ''}" onclick="App.extraViews.debtTab='piutang';App.extraViews.debts(document.getElementById('view-viewport'))">📝 Piutang / Kasbon</button>
            <button class="ios-seg-btn ${tab === 'customers' ? 'active' : ''}" onclick="App.extraViews.debtTab='customers';App.extraViews.debts(document.getElementById('view-viewport'))">👥 Pelanggan (${App.state.customers.length})</button>
            <button class="ios-seg-btn ${tab === 'suppliers' ? 'active' : ''}" onclick="App.extraViews.debtTab='suppliers';App.extraViews.debts(document.getElementById('view-viewport'))">🚚 Supplier (${App.state.suppliers.length})</button>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="ios-btn ios-btn-sm ios-btn-soft" onclick="App.extraViews.openCustomerModal()">+ Pelanggan</button>
            <button class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.extraViews.openSupplierModal()">+ Supplier</button>
          </div>
        </div>
      `;

      if (tab === 'customers') {
        vp.innerHTML = head + `
          <div class="ios-table-wrap">
            <table class="ios-table">
              <thead><tr><th>Nama Pelanggan</th><th>Kategori</th><th>No HP / WA</th><th>Alamat</th><th>Piutang Aktif</th></tr></thead>
              <tbody>
                ${App.state.customers.map((c) => `
                  <tr>
                    <td style="font-weight:700;">${App.esc(c.name)}</td>
                    <td><span class="badge ${c.customer_type === 'umum' ? 'badge-orange' : 'badge-blue'}">${App.esc(c.customer_type.toUpperCase())}</span></td>
                    <td class="tnum">${App.esc(c.phone || '-')}</td>
                    <td>${App.esc(c.address || '-')}</td>
                    <td class="tnum" style="font-weight:800;color:${Number(c.total_debt) > 0 ? 'var(--ios-red)' : 'var(--ios-green)'};">${App.rupiah(c.total_debt)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        return;
      }

      if (tab === 'suppliers') {
        vp.innerHTML = head + `
          <div class="ios-table-wrap">
            <table class="ios-table">
              <thead><tr><th>Nama Supplier</th><th>Telepon</th><th>Alamat</th><th>Catatan</th></tr></thead>
              <tbody>
                ${App.state.suppliers.map((s) => `
                  <tr>
                    <td style="font-weight:700;">${App.esc(s.name)}</td>
                    <td class="tnum">${App.esc(s.phone || '-')}</td>
                    <td>${App.esc(s.address || '-')}</td>
                    <td>${App.esc(s.notes || '-')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        return;
      }

      const res = await App.api('api/transactions.php?status=piutang&limit=100');
      const debts = res.transactions || [];

      vp.innerHTML = head + `
        <div class="ios-table-wrap">
          <table class="ios-table">
            <thead><tr><th>No Nota</th><th>Pelanggan</th><th>Jatuh Tempo</th><th>Total Nota</th><th>Sudah Dibayar</th><th>Sisa Piutang</th><th>Aksi</th></tr></thead>
            <tbody>
              ${debts.length ? debts.map((t) => `
                <tr>
                  <td><strong class="tnum">${App.esc(t.invoice_number)}</strong><br><span style="font-size:11px;color:var(--label-tertiary);">${App.esc(t.created_at)}</span></td>
                  <td style="font-weight:600;">${App.esc(t.customer_name)}</td>
                  <td><span class="badge badge-amber">${App.esc(t.due_date || '-')}</span></td>
                  <td class="tnum">${App.rupiah(t.total_amount)}</td>
                  <td class="tnum" style="color:var(--ios-green);">${App.rupiah(t.paid_amount)}</td>
                  <td class="tnum" style="font-weight:800;color:var(--ios-red);">${App.rupiah(t.debt_amount)}</td>
                  <td>
                    <button class="ios-btn ios-btn-sm ios-btn-primary" onclick="App.extraViews.openPayDebtModal(${t.id}, '${App.esc(t.invoice_number)}', ${t.debt_amount})">💳 Bayar / Cicil</button>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--label-tertiary);">Tidak ada piutang yang belum lunas 🎉</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    },

    openPayDebtModal(txId, inv, remaining) {
      App.openModal(
        'Bayar Piutang • ' + inv,
        `
          <div style="padding:12px;border-radius:14px;background:var(--ios-amber-soft);color:var(--ios-amber);font-weight:700;">
            Sisa Tagihan: <span class="tnum">${App.rupiah(remaining)}</span>
          </div>
          <div class="field-group">
            <label class="field-label">Nominal Pembayaran (Rp)</label>
            <input id="pd-amount" type="number" class="ios-input tnum" value="${remaining}">
          </div>
          <div class="field-group">
            <label class="field-label">Metode Pembayaran</label>
            <select id="pd-method" class="ios-select">
              <option value="tunai">Tunai</option>
              <option value="qris">QRIS</option>
              <option value="transfer">Transfer Bank</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">Catatan</label>
            <input id="pd-notes" class="ios-input" value="Pelunasan / cicilan kasbon">
          </div>
        `,
        `
          <button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button>
          <button class="ios-btn ios-btn-primary" onclick="App.extraViews.submitPayDebt(${txId})">💾 Catat Pembayaran</button>
        `
      );
    },

    async submitPayDebt(txId) {
      try {
        const res = await App.api('api/transactions.php', {
          method: 'POST',
          body: {
            action: 'pay_debt',
            transaction_id: txId,
            user_id: App.state.currentUser.id,
            amount: document.getElementById('pd-amount').value,
            payment_method: document.getElementById('pd-method').value,
            notes: document.getElementById('pd-notes').value
          }
        });
        App.closeModal();
        await App.refreshAll(true);
        App.toast(res.message, '✅');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    openCustomerModal() {
      App.openModal(
        'Tambah Pelanggan Baru',
        `
          <div class="field-group"><label class="field-label">Nama Pelanggan / Instansi</label><input id="cm-name" class="ios-input" placeholder="Misal: SMPN 01 / Kantor Desa"></div>
          <div class="field-group"><label class="field-label">Tipe Pelanggan</label>
            <select id="cm-type" class="ios-select">
              <option value="umum">Umum (Harga Otomatis/Ecer)</option>
              <option value="grosir">Langganan Grosir (Otomatis Harga Grosir)</option>
              <option value="instansi">Instansi / Sekolah (Otomatis Harga Grosir)</option>
            </select>
          </div>
          <div class="field-group"><label class="field-label">No HP / WhatsApp</label><input id="cm-phone" class="ios-input"></div>
          <div class="field-group"><label class="field-label">Alamat</label><input id="cm-addr" class="ios-input"></div>
        `,
        `<button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button><button class="ios-btn ios-btn-primary" onclick="App.extraViews.saveCustomer()">Simpan</button>`
      );
    },

    async saveCustomer() {
      try {
        await App.api('api/settings.php', {
          method: 'POST',
          body: {
            action: 'save_customer',
            name: document.getElementById('cm-name').value,
            customer_type: document.getElementById('cm-type').value,
            phone: document.getElementById('cm-phone').value,
            address: document.getElementById('cm-addr').value
          }
        });
        App.closeModal();
        await App.refreshAll(true);
        App.toast('Pelanggan ditambahkan', '👥');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    openSupplierModal() {
      App.openModal(
        'Tambah Supplier Baru',
        `
          <div class="field-group"><label class="field-label">Nama Supplier / Toko Kulakan</label><input id="sm-name" class="ios-input"></div>
          <div class="field-group"><label class="field-label">No Telepon</label><input id="sm-phone" class="ios-input"></div>
          <div class="field-group"><label class="field-label">Alamat / Kota</label><input id="sm-addr" class="ios-input"></div>
          <div class="field-group"><label class="field-label">Catatan Barang</label><input id="sm-notes" class="ios-input"></div>
        `,
        `<button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button><button class="ios-btn ios-btn-primary" onclick="App.extraViews.saveSupplier()">Simpan</button>`
      );
    },

    async saveSupplier() {
      try {
        await App.api('api/settings.php', {
          method: 'POST',
          body: {
            action: 'save_supplier',
            name: document.getElementById('sm-name').value,
            phone: document.getElementById('sm-phone').value,
            address: document.getElementById('sm-addr').value,
            notes: document.getElementById('sm-notes').value
          }
        });
        App.closeModal();
        await App.refreshAll(true);
        App.toast('Supplier ditambahkan', '🚚');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    /* ======================================================================
       8. SHIFT KASIR, KAS LACI & BIAYA OPERASIONAL
       ====================================================================== */
    async shifts_expenses(vp) {
      const res = await App.api('api/shifts_expenses.php');
      const shift = res.active_shift;
      const shifts = res.shifts || [];
      const expenses = res.expenses || [];

      vp.innerHTML = `
        <div class="grid-2" style="margin-bottom:16px;">
          <div class="ios-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
              <h3 style="margin:0;font-size:16px;">💵 Status Shift &amp; Laci Kasir</h3>
              <span class="badge ${shift ? 'badge-green' : 'badge-amber'}">${shift ? '● SHIFT AKTIF' : 'BELUM BUKA'}</span>
            </div>
            ${shift ? `
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;">
                <div style="background:var(--bg-grouped);padding:10px;border-radius:12px;">
                  <div style="font-size:11.5px;color:var(--label-secondary);">Modal Awal Laci</div>
                  <div class="tnum" style="font-weight:800;font-size:16px;">${App.rupiah(shift.opening_cash)}</div>
                </div>
                <div style="background:var(--bg-grouped);padding:10px;border-radius:12px;">
                  <div style="font-size:11.5px;color:var(--label-secondary);">Penjualan Tunai</div>
                  <div class="tnum" style="font-weight:800;font-size:16px;color:var(--ios-green);">+${App.rupiah(shift.cash_sales)}</div>
                </div>
                <div style="background:var(--bg-grouped);padding:10px;border-radius:12px;">
                  <div style="font-size:11.5px;color:var(--label-secondary);">Penjualan QRIS / Transfer</div>
                  <div class="tnum" style="font-weight:800;font-size:16px;color:var(--ios-blue);">${App.rupiah(shift.noncash_sales)}</div>
                </div>
                <div style="background:var(--aa-orange-soft);padding:10px;border-radius:12px;">
                  <div style="font-size:11.5px;color:var(--aa-orange);">Ekspektasi Uang di Laci</div>
                  <div class="tnum" style="font-weight:800;font-size:16px;color:var(--aa-orange);">${App.rupiah(shift.expected_cash_live)}</div>
                </div>
              </div>
              <button class="ios-btn ios-btn-red" style="width:100%;" onclick="App.extraViews.openCloseShiftModal(${shift.expected_cash_live})">🔒 Tutup Shift &amp; Hitung Uang Laci</button>
            ` : `
              <p style="color:var(--label-secondary);font-size:13px;">Buka shift kasir untuk mencatat modal awal laci dan merekap penjualan harian.</p>
              <button class="ios-btn ios-btn-primary" style="width:100%;" onclick="App.extraViews.openStartShiftModal()">🔓 Buka Shift Kasir Sekarang</button>
            `}
          </div>

          <div class="ios-card">
            <h3 style="margin:0 0 12px;font-size:16px;">➕ Catat Biaya / Kas Masuk &amp; Keluar</h3>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
              <select id="exp-type" class="ios-select">
                <option value="expense">Biaya Operasional (Kurangi Laba)</option>
                <option value="cash_out">Kas Keluar / Setoran</option>
                <option value="cash_in">Kas Masuk Laci</option>
              </select>
              <input id="exp-cat" class="ios-input" value="Operasional Toko" placeholder="Kategori">
            </div>
            <div class="input-with-mic" style="margin-bottom:8px;">
              <input id="exp-title" class="ios-input" placeholder="Judul (Misal: Beli Toner / Bayar Listrik)">
              <button type="button" class="mic-inline-btn" onclick="App.voiceFillInput('exp-title')">🎙️</button>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
              <input id="exp-amount" type="number" class="ios-input tnum" placeholder="Nominal (Rp)">
              <input id="exp-date" type="date" class="ios-input" value="${new Date().toISOString().slice(0, 10)}">
            </div>
            <button class="ios-btn ios-btn-primary" style="width:100%;" onclick="App.extraViews.submitExpense()">💾 Simpan Catatan Kas</button>
          </div>
        </div>

        <div class="grid-2">
          <div class="ios-card">
            <h3 style="margin:0 0 10px;font-size:15.5px;">Catatan Pengeluaran &amp; Kas Bulan Ini</h3>
            <div style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;">
              ${expenses.map((e) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-radius:12px;background:var(--bg-grouped);">
                  <div>
                    <div style="font-weight:700;font-size:13.5px;">${App.esc(e.title)}</div>
                    <div style="font-size:11.5px;color:var(--label-tertiary);">${App.esc(e.expense_date)} • ${App.esc(e.category)} (${App.esc(e.entry_type)})</div>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span class="tnum" style="font-weight:800;color:${e.entry_type === 'cash_in' ? 'var(--ios-green)' : 'var(--ios-red)'};">
                      ${e.entry_type === 'cash_in' ? '+' : '-'}${App.rupiah(e.amount)}
                    </span>
                    <button class="ios-btn ios-btn-sm ios-btn-red" onclick="App.extraViews.deleteExpense(${e.id})">✕</button>
                  </div>
                </div>
              `).join('') || '<div style="color:var(--label-tertiary);">Belum ada catatan pengeluaran.</div>'}
            </div>
          </div>

          <div class="ios-card">
            <h3 style="margin:0 0 10px;font-size:15.5px;">Riwayat Shift Kasir</h3>
            <div style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;">
              ${shifts.map((s) => `
                <div style="padding:10px 12px;border-radius:12px;background:var(--bg-grouped);border:1px solid var(--separator);">
                  <div style="display:flex;justify-content:space-between;font-weight:700;">
                    <span>${App.esc(s.cashier_name || 'Kasir')}</span>
                    <span class="badge ${s.status === 'open' ? 'badge-green' : 'badge-blue'}">${s.status.toUpperCase()}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--label-secondary);margin-top:3px;">Buka: ${App.esc(s.opened_at)} ${s.closed_at ? '• Tutup: ' + App.esc(s.closed_at) : ''}</div>
                  <div style="font-size:12px;margin-top:4px;" class="tnum">Modal: ${App.rupiah(s.opening_cash)} ${s.actual_cash !== null ? '• Aktual: ' + App.rupiah(s.actual_cash) + ' (Selisih: ' + App.rupiah(s.cash_difference) + ')' : ''}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    },

    openStartShiftModal() {
      App.openModal(
        'Buka Shift Kasir',
        `<div class="field-group"><label class="field-label">Modal Awal Uang Pecahan di Laci (Rp)</label><input id="sh-open-cash" type="number" class="ios-input tnum" value="200000"></div>`,
        `<button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button><button class="ios-btn ios-btn-primary" onclick="App.extraViews.submitOpenShift()">🔓 Buka Shift</button>`
      );
    },

    async submitOpenShift() {
      try {
        await App.api('api/shifts_expenses.php', {
          method: 'POST',
          body: { action: 'open_shift', user_id: App.state.currentUser.id, opening_cash: document.getElementById('sh-open-cash').value }
        });
        App.closeModal();
        await App.refreshAll(true);
        App.toast('Shift kasir dibuka!', '🔓');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    openCloseShiftModal(expected) {
      App.openModal(
        'Tutup Shift & Rekonsiliasi Kas',
        `
          <div style="padding:12px;border-radius:14px;background:var(--aa-orange-soft);">
            Ekspektasi Sistem di Laci: <strong class="tnum">${App.rupiah(expected)}</strong>
          </div>
          <div class="field-group"><label class="field-label">Uang Fisik Dihitung di Laci (Rp)</label><input id="sh-actual" type="number" class="ios-input tnum" value="${expected}"></div>
          <div class="field-group"><label class="field-label">Catatan Tutup Shift</label><input id="sh-notes" class="ios-input" placeholder="Opsional"></div>
        `,
        `<button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button><button class="ios-btn ios-btn-red" onclick="App.extraViews.submitCloseShift()">🔒 Tutup Shift</button>`
      );
    },

    async submitCloseShift() {
      try {
        await App.api('api/shifts_expenses.php', {
          method: 'POST',
          body: { action: 'close_shift', actual_cash: document.getElementById('sh-actual').value, notes: document.getElementById('sh-notes').value }
        });
        App.closeModal();
        await App.refreshAll(true);
        App.toast('Shift berhasil ditutup!', '🔒');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    async submitExpense() {
      try {
        await App.api('api/shifts_expenses.php', {
          method: 'POST',
          body: {
            action: 'add_expense',
            user_id: App.state.currentUser.id,
            entry_type: document.getElementById('exp-type').value,
            category: document.getElementById('exp-cat').value,
            title: document.getElementById('exp-title').value,
            amount: document.getElementById('exp-amount').value,
            expense_date: document.getElementById('exp-date').value
          }
        });
        await App.refreshAll(true);
        App.toast('Catatan kas tersimpan', '✅');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    async deleteExpense(id) {
      await App.api('api/shifts_expenses.php', { method: 'POST', body: { action: 'delete_expense', id } });
      await App.refreshAll(true);
      App.toast('Catatan dihapus', '🗑️');
    },

    /* ======================================================================
       9. LAPORAN LENGKAP & LABA RUGI
       ====================================================================== */
    async reports(vp) {
      vp.innerHTML = `<div class="ios-card">Menyusun laporan analitik AZZKA FOTOCOPY...</div>`;
      const res = await App.api(`api/reports.php?from=${this.repFrom}&to=${this.repTo}`);
      const s = res.summary || {};
      const sv = res.stock_valuation || {};
      const trend = res.trend || [];
      const maxRev = Math.max(1, ...trend.map((t) => Number(t.revenue)));

      vp.innerHTML = `
        <div class="ios-card" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <input type="date" class="ios-input" style="width:auto;" value="${this.repFrom}" onchange="App.extraViews.repFrom=this.value;App.extraViews.reports(document.getElementById('view-viewport'))">
            <span>s/d</span>
            <input type="date" class="ios-input" style="width:auto;" value="${this.repTo}" onchange="App.extraViews.repTo=this.value;App.extraViews.reports(document.getElementById('view-viewport'))">
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.extraViews.setReportDays(0)">Hari Ini</button>
            <button class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.extraViews.setReportDays(6)">7 Hari</button>
            <button class="ios-btn ios-btn-sm ios-btn-secondary" onclick="App.extraViews.setReportDays(29)">30 Hari</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-head"><span>Total Omzet Penjualan</span><span>💵</span></div>
            <div class="kpi-val tnum" style="color:var(--aa-orange);">${App.rupiah(s.net_revenue)}</div>
            <div class="kpi-sub">${s.tx_count || 0} nota • Diskon ${App.rupiah(s.total_discount)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-head"><span>Total Modal (HPP)</span><span>📦</span></div>
            <div class="kpi-val tnum">${App.rupiah(s.total_hpp)}</div>
            <div class="kpi-sub">Laba kotor: ${App.rupiah(s.gross_profit)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-head"><span>Pengeluaran Biaya</span><span>🧾</span></div>
            <div class="kpi-val tnum" style="color:var(--ios-red);">${App.rupiah(s.total_expense)}</div>
            <div class="kpi-sub">Operasional toko</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-head"><span>Laba Bersih</span><span>🏆</span></div>
            <div class="kpi-val tnum" style="color:${Number(s.net_profit) >= 0 ? 'var(--ios-green)' : 'var(--ios-red)'};">${App.rupiah(s.net_profit)}</div>
            <div class="kpi-sub">Laba kotor − biaya</div>
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:14px;">
          <div class="ios-card">
            <h3 style="margin:0 0 12px;font-size:16px;">📈 Grafik Omzet Harian</h3>
            ${trend.length ? `
              <div style="display:flex;align-items:flex-end;gap:10px;height:185px;padding-top:16px;overflow-x:auto;">
                ${trend.map((t) => {
                  const pct = Math.max(8, Math.round((Number(t.revenue) / maxRev) * 100));
                  return `
                    <div style="flex:1;min-width:44px;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;gap:5px;">
                      <div class="tnum" style="font-size:10px;font-weight:700;color:var(--label-secondary);">${Math.round(Number(t.revenue) / 1000)}rb</div>
                      <div style="width:100%;max-width:38px;height:${pct}%;background:linear-gradient(180deg,var(--accent),var(--label-tertiary));border-radius:10px 10px 4px 4px;transition:height 0.4s var(--spring);"></div>
                      <div style="font-size:10.5px;color:var(--label-tertiary);">${App.esc(t.tx_date.slice(5))}</div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `<div style="color:var(--label-tertiary);padding:24px 0;">Belum ada data penjualan pada rentang ini.</div>`}
          </div>

          <div class="ios-card">
            <h3 style="margin:0 0 12px;font-size:16px;">🏷️ Penjualan Ecer vs Grosir &amp; Metode Bayar</h3>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">
              ${(res.tier_breakdown || []).map((tb) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-radius:11px;background:var(--bg-grouped);">
                  <span class="badge ${tb.price_mode === 'grosir' ? 'badge-blue' : 'badge-orange'}">${App.esc(tb.price_mode.toUpperCase())} (${App.num(tb.total_qty)} unit)</span>
                  <span class="tnum" style="font-weight:800;">${App.rupiah(tb.total_sales)}</span>
                </div>
              `).join('') || '<div style="color:var(--label-tertiary);">Belum ada data</div>'}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${(res.payment_breakdown || []).map((pm) => `
                <div style="flex:1;min-width:110px;padding:9px 11px;border-radius:12px;background:var(--bg-grouped);">
                  <div style="font-size:11px;color:var(--label-tertiary);font-weight:700;">${App.esc(pm.payment_method.toUpperCase())} (${pm.tx_count})</div>
                  <div class="tnum" style="font-weight:800;font-size:14px;">${App.rupiah(pm.total)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="ios-card">
            <h3 style="margin:0 0 10px;font-size:15.5px;">🔥 Barang &amp; Jasa Terlaris</h3>
            <div style="display:flex;flex-direction:column;gap:7px;">
              ${(res.top_products || []).map((p, idx) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 11px;border-radius:11px;background:var(--bg-grouped);">
                  <div>
                    <span style="font-weight:800;color:var(--aa-orange);margin-right:6px;">#${idx + 1}</span>
                    <span style="font-weight:600;">${App.esc(p.product_name)}</span>
                    <span style="font-size:11.5px;color:var(--label-tertiary);"> (${App.num(p.qty_sold)} ${App.esc(p.unit)})</span>
                  </div>
                  <span class="tnum" style="font-weight:800;">${App.rupiah(p.revenue)}</span>
                </div>
              `).join('') || '<div style="color:var(--label-tertiary);">Belum ada data.</div>'}
            </div>
          </div>

          <div class="ios-card">
            <h3 style="margin:0 0 10px;font-size:15.5px;">🏛️ Valuasi Aset Stok Barang (${sv.sku_count || 0} SKU)</h3>
            <div style="display:flex;flex-direction:column;gap:9px;">
              <div style="display:flex;justify-content:space-between;padding:10px 12px;border-radius:12px;background:var(--bg-grouped);">
                <span>Nilai Modal Stok Fisik</span>
                <strong class="tnum">${App.rupiah(sv.total_asset_cost)}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;padding:10px 12px;border-radius:12px;background:var(--aa-orange-soft);">
                <span>Potensi Omzet (Harga Ecer)</span>
                <strong class="tnum" style="color:var(--aa-orange);">${App.rupiah(sv.potential_ecer)}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;padding:10px 12px;border-radius:12px;background:var(--ios-blue-soft);">
                <span>Potensi Omzet (Harga Grosir)</span>
                <strong class="tnum" style="color:var(--ios-blue);">${App.rupiah(sv.potential_grosir)}</strong>
              </div>
            </div>
          </div>
        </div>
      `;
    },

    setReportDays(daysBack) {
      const to = new Date();
      const from = new Date(Date.now() - daysBack * 86400000);
      this.repTo = to.toISOString().slice(0, 10);
      this.repFrom = from.toISOString().slice(0, 10);
      this.reports(document.getElementById('view-viewport'));
    },

    /* ======================================================================
       10. PENGATURAN TOKO, PRINTER & APLIKASI ANDROID TANPA PLAY STORE
       ====================================================================== */
    settings(vp) {
      const s = App.state.settings;
      const savedBtName = localStorage.getItem('azzka_bt_printer_name') || localStorage.getItem('azzka_bt_printer_addr') || 'Belum dipilih';

      vp.innerHTML = `
        <div class="grid-2">
          <div class="ios-card">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
              <img src="${App.esc(App.getLogoUrl())}" onerror="this.onerror=null;if(window.AZZKA_LOGO_FALLBACK)this.src=window.AZZKA_LOGO_FALLBACK;" alt="Logo" style="width:52px;height:52px;border-radius:14px;object-fit:contain;background:#fff;border:1px solid var(--separator-strong);flex-shrink:0;">
              <div>
                <h3 style="margin:0;font-size:17px;">Profil Toko &amp; Struk</h3>
                <div style="font-size:12px;color:var(--label-secondary);">Perubahan langsung terlihat pada preview struk</div>
              </div>
            </div>

            <div style="display:flex;flex-direction:column;gap:10px;">
              <div class="field-group"><label class="field-label">Nama Toko</label><input id="st-name" class="ios-input" value="${App.esc(s.store_name || 'AZZKA FOTOCOPY')}" oninput="App.extraViews.updateReceiptPreview()"></div>
              <div class="field-group"><label class="field-label">Alamat / Keterangan Toko</label><input id="st-addr" class="ios-input" value="${App.esc(s.store_address || 'Pusat Fotocopy, Percetakan & ATK')}" oninput="App.extraViews.updateReceiptPreview()"></div>
              <div class="field-group"><label class="field-label">No. Telepon / WhatsApp</label><input id="st-phone" class="ios-input" value="${App.esc(s.store_phone || '')}" oninput="App.extraViews.updateReceiptPreview()"></div>
              <div class="grid-2" style="grid-template-columns:1fr 1fr;gap:10px;">
                <div class="field-group"><label class="field-label">Ukuran Kertas Struk</label>
                  <select id="st-paper" class="ios-select" onchange="App.extraViews.updateReceiptPreview()">
                    <option value="58mm" ${s.paper_size === '58mm' ? 'selected' : ''}>Thermal 58mm</option>
                    <option value="80mm" ${s.paper_size === '80mm' ? 'selected' : ''}>Thermal 80mm</option>
                  </select>
                </div>
                <div class="field-group"><label class="field-label">Pajak Default (%)</label>
                  <input id="st-tax" type="number" step="0.5" class="ios-input tnum" value="${s.tax_percent || 0}">
                </div>
              </div>
              <div class="field-group"><label class="field-label">Footer Struk Belanja</label><textarea id="st-footer" class="ios-textarea" rows="3" oninput="App.extraViews.updateReceiptPreview()">${App.esc(s.receipt_footer || '')}</textarea></div>
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;"><input id="st-logo" type="checkbox" ${Number(s.show_logo) !== 0 ? 'checked' : ''} onchange="App.extraViews.updateReceiptPreview()"> Tampilkan Logo Toko di Struk</label>
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;"><input id="st-autoprint" type="checkbox" ${Number(s.auto_print) ? 'checked' : ''}> Otomatis Cetak Setelah Checkout</label>
              <button class="ios-btn ios-btn-primary" onclick="App.extraViews.saveStoreSettings()">${Icon('check', 15)} Simpan Pengaturan</button>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:14px;">
            <div class="ios-card">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                <h3 style="margin:0;font-size:16px;display:flex;align-items:center;gap:7px;">${Icon('receipt', 17)} Preview Struk</h3>
                <span id="preview-paper-badge" class="badge badge-orange">${App.esc(s.paper_size || '58mm')}</span>
              </div>
              <div id="settings-receipt-preview"></div>
            </div>

            <div class="ios-card">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <h3 style="margin:0;font-size:16px;display:flex;align-items:center;gap:7px;">${Icon('bluetooth', 17)} Printer Thermal Bluetooth</h3>
                <span class="badge badge-blue">${App.esc(savedBtName)}</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="ios-btn ios-btn-sm ios-btn-primary" onclick="App.extraViews.testBluetoothPrint()">${Icon('printer', 14)} Test Cetak Bluetooth</button>
                <a class="ios-btn ios-btn-sm ios-btn-secondary" style="text-decoration:none;" href="api/settings.php?action=export_products_csv">${Icon('download', 14)} Export Barang CSV</a>
                <a class="ios-btn ios-btn-sm ios-btn-secondary" style="text-decoration:none;" href="api/settings.php?action=export_transactions_csv">${Icon('download', 14)} Export Penjualan CSV</a>
                <a class="ios-btn ios-btn-sm ios-btn-soft" style="text-decoration:none;" href="api/settings.php?action=backup_json">${Icon('download', 14)} Backup JSON</a>
                ${window.AndroidBridge && typeof window.AndroidBridge.configureServer === 'function' ? `<button class="ios-btn ios-btn-sm ios-btn-secondary" onclick="window.AndroidBridge.configureServer()">${Icon('settings', 14)} Server APK</button>` : ''}
              </div>
            </div>
          </div>
        </div>
      `;
      this.updateReceiptPreview();
    },

    updateReceiptPreview() {
      const wrap = document.getElementById('settings-receipt-preview');
      if (!wrap) return;
      const name = document.getElementById('st-name')?.value || 'AZZKA FOTOCOPY';
      const addr = document.getElementById('st-addr')?.value || 'Pusat Fotocopy, Percetakan & ATK';
      const phone = document.getElementById('st-phone')?.value || '';
      const paper = document.getElementById('st-paper')?.value || '58mm';
      const footer = document.getElementById('st-footer')?.value || '';
      const showLogo = document.getElementById('st-logo')?.checked;
      const badge = document.getElementById('preview-paper-badge');
      if (badge) badge.textContent = paper;

      const prevSettings = { ...App.state.settings };
      App.state.settings = { ...prevSettings, store_name: name, store_address: addr, store_phone: phone, paper_size: paper, receipt_footer: footer, show_logo: showLogo ? 1 : 0 };
      wrap.innerHTML = App.buildReceiptHtml({
        invoice_number: 'AZK-20261211-0001',
        created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
        cashier_name: App.state.currentUser?.name || 'Azzka FotoCopy',
        customer_name: 'Pelanggan Umum',
        subtotal: 26000,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 26000,
        paid_amount: 50000,
        change_amount: 24000,
        debt_amount: 0,
        payment_method: 'tunai',
        items: [
          { product_name: 'Fotocopy HVS A4 (1 Sisi)', qty: 50, unit: 'lembar', unit_price: 200, price_mode: 'grosir', subtotal: 10000 },
          { product_name: 'Jilid Lakban Biasa', qty: 4, unit: 'buku', unit_price: 4000, price_mode: 'ecer', subtotal: 16000 }
        ]
      });
      App.state.settings = prevSettings;
    },

    testBluetoothPrint() {
      App._lastReceiptTx = {
        invoice_number: 'TEST-PRINT-001',
        created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
        cashier_name: App.state.currentUser?.name || 'Azzka FotoCopy',
        customer_name: 'Test Printer Thermal',
        subtotal: 5000,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 5000,
        paid_amount: 5000,
        change_amount: 0,
        debt_amount: 0,
        payment_method: 'tunai',
        items: [{ product_name: 'Test Koneksi Thermal Azzka', qty: 1, unit: 'pcs', unit_price: 5000, price_mode: 'ecer', subtotal: 5000 }]
      };
      App.printBluetoothThermal();
    },

    openAddCategoryModal() {
      App.openModal(
        'Tambah Kategori Baru',
        `
          <div class="field-group"><label class="field-label">Nama Kategori</label><input id="cat-name" class="ios-input" placeholder="Misal: Perlengkapan Sekolah"></div>
          <div class="field-group"><label class="field-label">Ikon Emoji</label><input id="cat-icon" class="ios-input" value="🎒"></div>
        `,
        `<button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button><button class="ios-btn ios-btn-primary" onclick="App.extraViews.saveNewCategory()">Simpan</button>`
      );
    },

    async saveNewCategory() {
      try {
        await App.api('api/settings.php', {
          method: 'POST',
          body: { action: 'save_category', name: document.getElementById('cat-name').value, icon: document.getElementById('cat-icon').value }
        });
        App.closeModal();
        await App.refreshAll(true);
        App.toast('Kategori baru ditambahkan!', '✅');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    openAddUserModal() {
      App.openModal(
        'Tambah Akun Kasir / Admin',
        `
          <div class="field-group"><label class="field-label">Nama Lengkap</label><input id="nu-name" class="ios-input" placeholder="Misal: Kasir Malam"></div>
          <div class="field-group"><label class="field-label">Username</label><input id="nu-user" class="ios-input" placeholder="kasir3"></div>
          <div class="field-group"><label class="field-label">PIN Login (6 Digit)</label><input id="nu-pin" type="number" class="ios-input tnum" placeholder="333333"></div>
          <div class="field-group"><label class="field-label">Role</label>
            <select id="nu-role" class="ios-select"><option value="kasir">Kasir</option><option value="admin">Admin</option><option value="owner">Owner</option></select>
          </div>
        `,
        `<button class="ios-btn ios-btn-secondary" onclick="App.closeModal()">Batal</button><button class="ios-btn ios-btn-primary" onclick="App.extraViews.saveNewUser()">Simpan</button>`
      );
    },

    async saveNewUser() {
      try {
        await App.api('api/auth.php', {
          method: 'POST',
          body: {
            action: 'create_user',
            name: document.getElementById('nu-name').value,
            username: document.getElementById('nu-user').value,
            pin_code: document.getElementById('nu-pin').value,
            role: document.getElementById('nu-role').value
          }
        });
        App.closeModal();
        await App.refreshAll(true);
        App.toast('Akun kasir berhasil dibuat!', '👤');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    },

    async saveStoreSettings() {
      try {
        await App.api('api/settings.php', {
          method: 'POST',
          body: {
            action: 'update_store',
            store_name: document.getElementById('st-name').value,
            store_address: document.getElementById('st-addr').value,
            store_phone: document.getElementById('st-phone').value,
            paper_size: document.getElementById('st-paper').value,
            tax_percent: document.getElementById('st-tax').value,
            receipt_footer: document.getElementById('st-footer').value,
            show_logo: document.getElementById('st-logo').checked ? 1 : 0,
            auto_print: document.getElementById('st-autoprint').checked ? 1 : 0
          }
        });
        await App.refreshAll(true);
        App.toast('Pengaturan toko disimpan!', '✅');
      } catch (err) {
        App.toast(err.message, '⚠️');
      }
    }
  };
})(window);
