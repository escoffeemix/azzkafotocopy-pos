-- ============================================================
-- DATABASE: db_azzkafotocopy
-- Aplikasi Kasir AZZKA FOTOCOPY
-- ============================================================

CREATE DATABASE IF NOT EXISTS `db_azzkafotocopy`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `db_azzkafotocopy`;

SET NAMES utf8mb4;

-- 1. Pengaturan Toko
CREATE TABLE IF NOT EXISTS `store_settings` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY DEFAULT 1,
  `store_name` VARCHAR(120) NOT NULL DEFAULT 'AZZKA FOTOCOPY',
  `store_address` VARCHAR(255) NOT NULL DEFAULT 'Pusat Fotocopy, Percetakan & ATK',
  `store_phone` VARCHAR(40) NOT NULL DEFAULT '0812-0000-0000',
  `store_tagline` VARCHAR(160) NOT NULL DEFAULT 'Fotocopy, Percetakan & Alat Tulis Kantor Lengkap',
  `receipt_footer` TEXT NOT NULL,
  `paper_size` ENUM('58mm', '80mm') NOT NULL DEFAULT '58mm',
  `show_logo` TINYINT(1) NOT NULL DEFAULT 1,
  `auto_print` TINYINT(1) NOT NULL DEFAULT 0,
  `tax_percent` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `default_price_mode` ENUM('auto', 'ecer', 'grosir') NOT NULL DEFAULT 'auto',
  `logo_path` VARCHAR(255) NOT NULL DEFAULT 'assets/img/logo-azzka.png',
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Pengguna / Kasir
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(100) NOT NULL,
  `username` VARCHAR(50) NOT NULL UNIQUE,
  `pin_code` VARCHAR(10) NOT NULL,
  `role` ENUM('owner', 'admin', 'kasir') NOT NULL DEFAULT 'kasir',
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Kategori Barang & Jasa
CREATE TABLE IF NOT EXISTS `categories` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(80) NOT NULL,
  `icon` VARCHAR(20) NOT NULL DEFAULT '📦',
  `color` VARCHAR(20) NOT NULL DEFAULT '#111111',
  `is_service` TINYINT(1) NOT NULL DEFAULT 0,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Barang & Jasa
CREATE TABLE IF NOT EXISTS `products` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `sku` VARCHAR(50) NOT NULL UNIQUE,
  `barcode` VARCHAR(80) DEFAULT NULL,
  `name` VARCHAR(180) NOT NULL,
  `category_id` INT UNSIGNED DEFAULT NULL,
  `product_type` ENUM('barang', 'jasa') NOT NULL DEFAULT 'barang',
  `unit` VARCHAR(30) NOT NULL DEFAULT 'pcs',
  `harga_beli` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `harga_ecer` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `harga_grosir` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `min_qty_grosir` INT UNSIGNED NOT NULL DEFAULT 5,
  `stock` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `min_stock` DECIMAL(12,2) NOT NULL DEFAULT 5.00,
  `rack_location` VARCHAR(60) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `is_favorite` TINYINT(1) NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_products_barcode` (`barcode`),
  INDEX `idx_products_name` (`name`),
  INDEX `idx_products_category` (`category_id`),
  CONSTRAINT `fk_products_category` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Pelanggan
CREATE TABLE IF NOT EXISTS `customers` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(35) DEFAULT NULL,
  `address` VARCHAR(255) DEFAULT NULL,
  `customer_type` ENUM('umum', 'grosir', 'instansi') NOT NULL DEFAULT 'umum',
  `notes` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Supplier
CREATE TABLE IF NOT EXISTS `suppliers` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(35) DEFAULT NULL,
  `address` VARCHAR(255) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Shift Kasir
CREATE TABLE IF NOT EXISTS `cashier_shifts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT UNSIGNED NOT NULL,
  `opened_at` DATETIME NOT NULL,
  `closed_at` DATETIME DEFAULT NULL,
  `opening_cash` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `expected_cash` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `actual_cash` DECIMAL(15,2) DEFAULT NULL,
  `cash_difference` DECIMAL(15,2) DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `status` ENUM('open', 'closed') NOT NULL DEFAULT 'open',
  CONSTRAINT `fk_shift_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Transaksi Penjualan
CREATE TABLE IF NOT EXISTS `transactions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `invoice_number` VARCHAR(60) NOT NULL UNIQUE,
  `shift_id` INT UNSIGNED DEFAULT NULL,
  `user_id` INT UNSIGNED DEFAULT NULL,
  `customer_id` INT UNSIGNED DEFAULT NULL,
  `customer_name` VARCHAR(120) NOT NULL DEFAULT 'Pelanggan Umum',
  `price_tier` ENUM('auto', 'ecer', 'grosir') NOT NULL DEFAULT 'auto',
  `subtotal` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `discount_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `tax_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `total_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `total_modal` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `paid_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `change_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `debt_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `payment_method` ENUM('tunai', 'qris', 'transfer', 'tempo') NOT NULL DEFAULT 'tunai',
  `payment_status` ENUM('lunas', 'cicilan', 'belum_lunas', 'hold', 'void') NOT NULL DEFAULT 'lunas',
  `due_date` DATE DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_tx_date` (`created_at`),
  INDEX `idx_tx_status` (`payment_status`),
  CONSTRAINT `fk_tx_shift` FOREIGN KEY (`shift_id`) REFERENCES `cashier_shifts`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_tx_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_tx_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Detail Item Transaksi
CREATE TABLE IF NOT EXISTS `transaction_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `transaction_id` INT UNSIGNED NOT NULL,
  `product_id` INT UNSIGNED DEFAULT NULL,
  `sku` VARCHAR(50) NOT NULL,
  `product_name` VARCHAR(180) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'pcs',
  `qty` DECIMAL(12,2) NOT NULL DEFAULT 1.00,
  `price_mode` ENUM('ecer', 'grosir', 'custom') NOT NULL DEFAULT 'ecer',
  `harga_beli` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `unit_price` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `discount_item` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `subtotal` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `profit` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  CONSTRAINT `fk_ti_tx` FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ti_product` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Pembayaran Piutang / Kasbon
CREATE TABLE IF NOT EXISTS `debt_payments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `transaction_id` INT UNSIGNED NOT NULL,
  `customer_id` INT UNSIGNED DEFAULT NULL,
  `user_id` INT UNSIGNED DEFAULT NULL,
  `amount` DECIMAL(15,2) NOT NULL,
  `payment_method` ENUM('tunai', 'qris', 'transfer') NOT NULL DEFAULT 'tunai',
  `notes` VARCHAR(255) DEFAULT NULL,
  `paid_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_dp_tx` FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Pembelian / Kulakan dari Supplier
CREATE TABLE IF NOT EXISTS `purchases` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `purchase_number` VARCHAR(60) NOT NULL UNIQUE,
  `supplier_id` INT UNSIGNED DEFAULT NULL,
  `supplier_name` VARCHAR(120) NOT NULL DEFAULT 'Supplier Umum',
  `user_id` INT UNSIGNED DEFAULT NULL,
  `total_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `payment_status` ENUM('lunas', 'hutang') NOT NULL DEFAULT 'lunas',
  `notes` TEXT DEFAULT NULL,
  `purchased_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_pur_sup` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `purchase_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `purchase_id` INT UNSIGNED NOT NULL,
  `product_id` INT UNSIGNED DEFAULT NULL,
  `product_name` VARCHAR(180) NOT NULL,
  `qty` DECIMAL(12,2) NOT NULL DEFAULT 1.00,
  `cost_price` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `subtotal` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  CONSTRAINT `fk_pi_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pi_product` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Kartu Stok & Stock Opname
CREATE TABLE IF NOT EXISTS `stock_movements` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `product_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED DEFAULT NULL,
  `movement_type` ENUM('initial', 'sale', 'purchase', 'opname', 'void_return', 'adjustment_in', 'adjustment_out') NOT NULL,
  `qty_change` DECIMAL(12,2) NOT NULL,
  `stock_before` DECIMAL(12,2) NOT NULL,
  `stock_after` DECIMAL(12,2) NOT NULL,
  `reference_no` VARCHAR(80) DEFAULT NULL,
  `notes` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_sm_prod` (`product_id`, `created_at`),
  CONSTRAINT `fk_sm_prod` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Pengeluaran Operasional & Kas Laci
CREATE TABLE IF NOT EXISTS `expenses` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `shift_id` INT UNSIGNED DEFAULT NULL,
  `user_id` INT UNSIGNED DEFAULT NULL,
  `entry_type` ENUM('expense', 'cash_in', 'cash_out') NOT NULL DEFAULT 'expense',
  `category` VARCHAR(80) NOT NULL DEFAULT 'Operasional',
  `title` VARCHAR(160) NOT NULL,
  `amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `notes` TEXT DEFAULT NULL,
  `expense_date` DATE NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- SEED DATA AWAL
-- ============================================================

INSERT INTO `store_settings`
(`id`, `store_name`, `store_address`, `store_phone`, `store_tagline`, `receipt_footer`, `paper_size`, `show_logo`, `auto_print`, `tax_percent`, `default_price_mode`, `logo_path`)
VALUES
(1, 'AZZKA FOTOCOPY', 'Pusat Fotocopy, Percetakan & ATK', '0812-0000-0000', 'Fotocopy, Percetakan & Alat Tulis Kantor Lengkap', 'Terima kasih telah berbelanja di AZZKA FOTOCOPY!\nLayanan Cepat • Harga Ecer & Grosir', '58mm', 1, 0, 0.00, 'auto', 'assets/img/logo-azzka.png')
ON DUPLICATE KEY UPDATE
  `store_name` = VALUES(`store_name`),
  `store_address` = VALUES(`store_address`),
  `logo_path` = VALUES(`logo_path`);

INSERT IGNORE INTO `users` (`id`, `name`, `username`, `pin_code`, `role`, `is_active`) VALUES
(1, 'Azzka FotoCopy', 'owner', '123456', 'owner', 1),
(2, 'Kasir Pagi', 'kasir1', '111111', 'kasir', 1),
(3, 'Kasir Sore', 'kasir2', '222222', 'kasir', 1);

INSERT IGNORE INTO `categories` (`id`, `name`, `icon`, `color`, `is_service`, `sort_order`) VALUES
(1, 'Jasa Fotocopy & Print', '🖨️', '#111111', 1, 1),
(2, 'Jilid & Laminating', '📚', '#2C2C2E', 1, 2),
(3, 'Kertas & Rim', '📄', '#3A3A3C', 0, 3),
(4, 'Pulpen & Spidol', '🖊️', '#48484A', 0, 4),
(5, 'Buku & Notes', '📓', '#5C5C60', 0, 5),
(6, 'Map & Amplop', '📁', '#636366', 0, 6),
(7, 'Perlengkapan Kantor', '📎', '#76767A', 0, 7),
(8, 'Lakban, Lem & Gunting', '✂️', '#8E8E93', 0, 8),
(9, 'Materai & Aksesoris', '🏷️', '#1C1C1E', 0, 9);

INSERT IGNORE INTO `customers` (`id`, `name`, `phone`, `address`, `customer_type`, `notes`) VALUES
(1, 'Pelanggan Umum', '-', '-', 'umum', 'Pelanggan walk-in reguler'),
(2, 'Pelanggan Instansi / Sekolah', '-', '-', 'instansi', 'Pelanggan langganan harga grosir & tempo'),
(3, 'Pelanggan Grosir', '-', '-', 'grosir', 'Pembelian grosir ATK & kertas');

INSERT IGNORE INTO `suppliers` (`id`, `name`, `phone`, `address`, `notes`) VALUES
(1, 'Distributor Kertas Utama', '-', '-', 'Supplier kertas HVS A4/F4/A3 & folio'),
(2, 'Grosir ATK Lengkap', '-', '-', 'Supplier alat tulis kantor'),
(3, 'Sentra Toner & Fotocopy', '-', '-', 'Toner mesin fotocopy, spiral kawat, plastik laminating');

-- 77 Produk Lengkap Fotocopy & Alat Tulis Kantor (Harga Modal, Ecer, Grosir + Min Qty Grosir)
INSERT IGNORE INTO `products`
(`id`, `sku`, `barcode`, `name`, `category_id`, `product_type`, `unit`, `harga_beli`, `harga_ecer`, `harga_grosir`, `min_qty_grosir`, `stock`, `min_stock`, `rack_location`, `notes`, `is_favorite`) VALUES
-- 1. Jasa Fotocopy & Print
(1,  'FC-A4-1S',  '899001000001', 'Fotocopy HVS A4 (1 Sisi)', 1, 'jasa', 'lembar', 100, 300, 200, 50, 9999, 0, 'Mesin FC 1', 'Grosir otomatis mulai 50 lembar', 1),
(2,  'FC-A4-2S',  '899001000002', 'Fotocopy HVS A4 (Bolak-Balik)', 1, 'jasa', 'lembar', 180, 500, 350, 50, 9999, 0, 'Mesin FC 1', 'Grosir mulai 50 lembar', 1),
(3,  'FC-F4-1S',  '899001000003', 'Fotocopy HVS F4 / Folio (1 Sisi)', 1, 'jasa', 'lembar', 120, 350, 250, 50, 9999, 0, 'Mesin FC 1', 'Kertas F4 70gr', 1),
(4,  'FC-F4-2S',  '899001000004', 'Fotocopy HVS F4 (Bolak-Balik)', 1, 'jasa', 'lembar', 200, 600, 400, 50, 9999, 0, 'Mesin FC 1', 'Bolak balik F4', 0),
(5,  'FC-KTP',    '899001000005', 'Fotocopy KTP / KK / SIM (Per Lembar)', 1, 'jasa', 'lembar', 200, 1000, 500, 10, 9999, 0, 'Mesin FC 1', 'Perbesar/bolak-balik KTP', 1),
(6,  'FC-A3-1S',  '899001000006', 'Fotocopy Kertas Besar A3', 1, 'jasa', 'lembar', 450, 1500, 1000, 20, 9999, 0, 'Mesin FC 1', 'Ukuran A3', 0),
(7,  'PR-BW',     '899001000007', 'Print Hitam Putih A4 / F4', 1, 'jasa', 'lembar', 180, 500, 350, 20, 9999, 0, 'Meja Print', 'Print dokumen teks', 1),
(8,  'PR-CLR',    '899001000008', 'Print Warna Standar A4 / F4', 1, 'jasa', 'lembar', 600, 1500, 1000, 10, 9999, 0, 'Meja Print', 'Teks berwarna / grafik ringan', 1),
(9,  'PR-FULL',   '899001000009', 'Print Warna Full Gambar A4', 1, 'jasa', 'lembar', 1500, 3500, 2500, 5, 9999, 0, 'Meja Print', 'Cover / gambar blok penuh', 0),
(10, 'PR-FOTO4R', '899001000010', 'Cetak Foto 4R Kertas Glossy', 1, 'jasa', 'lembar', 1200, 3000, 2000, 10, 250, 20, 'Meja Print', 'Menggunakan kertas foto glossy', 0),
(11, 'PR-PASFOTO','899001000011', 'Cetak Pas Foto 2x3 / 3x4 / 4x6 (Isi 4)', 1, 'jasa', 'set', 2000, 6000, 4500, 3, 200, 10, 'Meja Print', 'Include edit background merah/biru', 1),
(12, 'SC-DOK',    '899001000012', 'Scan Dokumen ke PDF / JPG', 1, 'jasa', 'lembar', 100, 2000, 1000, 10, 9999, 0, 'Meja Print', 'Kirim WA / Email / Flashdisk', 0),

-- 2. Jilid & Laminating
(13, 'JL-LAKBAN', '899002000001', 'Jilid Lakban Biasa (Mika + Buffalo)', 2, 'jasa', 'buku', 1500, 4000, 3000, 5, 9999, 0, 'Meja Jilid', 'Jilid standar sekolah/kantor', 1),
(14, 'JL-SPIRAL', '899002000002', 'Jilid Spiral Plastik (Ring Standar)', 2, 'jasa', 'buku', 3500, 8000, 6500, 5, 120, 15, 'Meja Jilid', 'Tersedia ring 8mm-20mm', 1),
(15, 'JL-KAWAT',  '899002000003', 'Jilid Spiral Kawat', 2, 'jasa', 'buku', 5000, 12000, 9500, 5, 80, 10, 'Meja Jilid', 'Cocok untuk proposal & kalender', 0),
(16, 'JL-SOFT',   '899002000004', 'Jilid Softcover (Lem Panas)', 2, 'jasa', 'buku', 7000, 15000, 12000, 3, 9999, 0, 'Meja Jilid', 'Untuk laporan/makalah tebal', 0),
(17, 'JL-HARD',   '899002000005', 'Jilid Hardcover Skripsi + Tinta Emas', 2, 'jasa', 'buku', 18000, 35000, 30000, 3, 9999, 0, 'Meja Jilid', 'Board tebal + emboss', 0),
(18, 'LM-KTP',    '899002000006', 'Laminating KTP / Kartu', 2, 'jasa', 'pcs', 1000, 3000, 2000, 5, 300, 25, 'Meja Laminating', 'Plastik laminating 100 micron', 1),
(19, 'LM-A4F4',   '899002000007', 'Laminating Dokumen A4 / F4', 2, 'jasa', 'lembar', 1800, 5000, 3500, 5, 250, 20, 'Meja Laminating', 'Untuk ijazah, piagam, sertifikat', 1),
(20, 'LM-A3',     '899002000008', 'Laminating Ukuran Besar A3', 2, 'jasa', 'lembar', 3500, 9000, 7000, 5, 100, 10, 'Meja Laminating', 'Poster / denah A3', 0),

-- 3. Kertas & Rim
(21, 'KRT-A4-70', '899138921001', 'Kertas HVS A4 70gr SiDU (1 Rim)', 3, 'barang', 'rim', 42000, 52000, 48000, 5, 45, 10, 'Rak Kertas A', '1 Rim = 500 lembar', 1),
(22, 'KRT-A4-80', '899138921002', 'Kertas HVS A4 80gr SiDU (1 Rim)', 3, 'barang', 'rim', 47000, 58000, 53000, 5, 32, 8, 'Rak Kertas A', 'Kertas tebal cocok untuk skripsi', 0),
(23, 'KRT-F4-70', '899138921003', 'Kertas HVS F4/Folio 70gr SiDU (1 Rim)', 3, 'barang', 'rim', 46000, 56000, 51000, 5, 40, 10, 'Rak Kertas A', 'Ukuran F4 215x330mm', 1),
(24, 'KRT-F4-80', '899138921004', 'Kertas HVS F4/Folio 80gr SiDU (1 Rim)', 3, 'barang', 'rim', 52000, 63000, 58000, 5, 22, 5, 'Rak Kertas A', 'F4 tebal 80gr', 0),
(25, 'KRT-A3-80', '899138921005', 'Kertas HVS A3 80gr SiDU (1 Rim)', 3, 'barang', 'rim', 95000, 115000, 105000, 3, 10, 3, 'Rak Kertas B', 'Ukuran A3', 0),
(26, 'KRT-FOL-PK','899138921006', 'Kertas Folio Bergaris SiDU (Pack 50 Lbr)', 3, 'barang', 'pack', 11000, 16000, 13500, 5, 25, 5, 'Rak Kertas B', 'Double folio bergaris', 0),
(27, 'KRT-FOL-EC','899138921007', 'Kertas Folio Bergaris Eceran (Lembar)', 3, 'barang', 'lembar', 200, 500, 350, 10, 400, 50, 'Rak Kertas B', 'Jual eceran per lembar', 0),
(28, 'KRT-BUFF',  '899138921008', 'Kertas Buffalo / Cover Warna (Pack 100)', 3, 'barang', 'pack', 28000, 38000, 33000, 3, 15, 3, 'Rak Kertas B', 'Warna campur / merah / biru / kuning', 0),
(29, 'KRT-GLOSSY','899138921009', 'Kertas Foto Glossy A4 210gsm (20 Lbr)', 3, 'barang', 'pack', 16000, 25000, 21000, 5, 18, 4, 'Rak Kertas B', 'Tahan air glossy', 0),
(30, 'KRT-KARTON','899138921010', 'Kertas Karton Manila Besar (Lembar)', 3, 'barang', 'lembar', 2500, 4500, 3500, 10, 60, 10, 'Rak Kertas C', 'Untuk tugas sekolah / mading', 0),

-- 4. Pulpen & Spidol
(31, 'ATK-AE7-BK','899301010001', 'Pulpen Standard AE7 Hitam', 4, 'barang', 'pcs', 1600, 2500, 2000, 12, 144, 24, 'Rak Alat Tulis 1', '1 Lusin = 12 pcs', 1),
(32, 'ATK-AE7-BL','899301010002', 'Pulpen Standard AE7 Biru', 4, 'barang', 'pcs', 1600, 2500, 2000, 12, 96, 12, 'Rak Alat Tulis 1', '1 Lusin = 12 pcs', 0),
(33, 'ATK-KENKO', '899301010003', 'Pulpen Kenko Gel K-1 Hitam 0.5mm', 4, 'barang', 'pcs', 2500, 4000, 3200, 12, 84, 12, 'Rak Alat Tulis 1', 'Pulpen gel tinta lancar', 1),
(34, 'ATK-PILOTG2','899301010004', 'Pulpen Pilot G2 0.5mm Hitam', 4, 'barang', 'pcs', 14000, 20000, 17000, 6, 36, 6, 'Rak Alat Tulis 1', 'Pulpen gel premium kantor', 0),
(35, 'ATK-FASTER', '899301010005', 'Pulpen Faster C600 Hitam', 4, 'barang', 'pcs', 2000, 3000, 2400, 12, 120, 24, 'Rak Alat Tulis 1', 'Favorit pelajar', 0),
(36, 'ATK-PENSIL2B','899301010006','Pensil 2B Faber-Castell Asli', 4, 'barang', 'pcs', 3200, 5000, 4000, 12, 96, 12, 'Rak Alat Tulis 1', 'Standar ujian LJK', 1),
(37, 'ATK-PENSILMK','899301010007','Pensil Mekanik Joyko 0.5mm + Isi', 4, 'barang', 'set', 5500, 9000, 7500, 6, 30, 5, 'Rak Alat Tulis 1', 'Sudah termasuk isi pensil', 0),
(38, 'ATK-SPD-WB','899301010008', 'Spidol Whiteboard Snowman BG-12 Hitam', 4, 'barang', 'pcs', 5500, 8500, 7000, 6, 48, 10, 'Rak Alat Tulis 2', 'Bisa isi ulang', 1),
(39, 'ATK-SPD-PM','899301010009', 'Spidol Permanen Snowman G-12 Hitam', 4, 'barang', 'pcs', 5500, 8500, 7000, 6, 42, 10, 'Rak Alat Tulis 2', 'Tahan air permanen', 0),
(40, 'ATK-STABILO','899301010010', 'Stabilo Boss Highlighter Kuning', 4, 'barang', 'pcs', 7500, 12000, 10000, 6, 30, 6, 'Rak Alat Tulis 2', 'Penanda teks fluorescent', 0),
(41, 'ATK-TIPEX-C','899301010011', 'Tipe-X Cair Kenko KE-01', 4, 'barang', 'pcs', 4000, 6500, 5200, 6, 48, 8, 'Rak Alat Tulis 2', 'Ujung besi halus', 0),
(42, 'ATK-TIPEX-P','899301010012', 'Correction Tape Joyko CT-522', 4, 'barang', 'pcs', 5000, 8000, 6500, 6, 36, 6, 'Rak Alat Tulis 2', 'Tipe-X kertas roll', 0),

-- 5. Buku & Notes
(43, 'BK-SIDU38',  '899138922001', 'Buku Tulis SiDU 38 Lembar (Eceran)', 5, 'barang', 'buku', 2800, 4500, 3500, 10, 180, 20, 'Rak Buku 1', 'Grosir mulai 10 buku', 1),
(44, 'BK-SIDU38PK','899138922002', 'Buku Tulis SiDU 38 Lembar (Pack 10)', 5, 'barang', 'pack', 27000, 36000, 32000, 5, 35, 5, 'Rak Buku 1', '1 Pack isi 10 buku', 0),
(45, 'BK-SIDU58',  '899138922003', 'Buku Tulis SiDU 58 Lembar (Eceran)', 5, 'barang', 'buku', 4000, 6000, 4800, 10, 120, 20, 'Rak Buku 1', 'Tebal 58 lembar', 0),
(46, 'BK-GMB-A4',  '899138922004', 'Buku Gambar A4 SiDU', 5, 'barang', 'buku', 3500, 6000, 4500, 10, 60, 10, 'Rak Buku 1', 'Kertas tebal untuk mewarnai', 0),
(47, 'BK-KAS-HC',  '899138922005', 'Buku Kas / Kwarto Hardcover 100 Lbr', 5, 'barang', 'buku', 14000, 22000, 18000, 5, 24, 5, 'Rak Buku 2', 'Buku agenda / pembukuan', 0),
(48, 'BK-NOTA-2P', '899138922006', 'Buku Nota Kontan 2 Ply Kecil', 5, 'barang', 'buku', 3000, 5000, 4000, 10, 50, 10, 'Rak Buku 2', 'NCR 2 rangkap tanpa karbon', 0),
(49, 'BK-KWITANSI', '899138922007', 'Buku Kwitansi Besar 50 Lembar', 5, 'barang', 'buku', 4500, 7500, 6000, 5, 35, 5, 'Rak Buku 2', 'Kwitansi pembayaran', 0),
(50, 'BK-STICKY',  '899138922008', 'Sticky Notes / Post-It 76x76mm (100 Lbr)', 5, 'barang', 'pack', 4500, 8000, 6000, 6, 40, 8, 'Rak Buku 2', 'Kertas tempel warna neon', 0),

-- 6. Map & Amplop
(51, 'MP-BIOLA',   '899401001001', 'Map Kertas Biola / Manila F4', 6, 'barang', 'pcs', 1000, 2000, 1400, 10, 200, 30, 'Rak Map', 'Merah, Biru, Kuning, Hijau', 1),
(52, 'MP-SNEL',    '899401001002', 'Map Plastik Snelhecter F4', 6, 'barang', 'pcs', 2200, 4000, 3000, 10, 110, 20, 'Rak Map', 'Penjepit berkas berlubang', 1),
(53, 'MP-KANCING', '899401001003', 'Map Plastik Kancing Transparan F4', 6, 'barang', 'pcs', 2500, 4500, 3500, 10, 95, 15, 'Rak Map', 'Tahan air + kancing jepret', 0),
(54, 'MP-CLEARL',  '899401001004', 'Map L Clear Sleeve F4', 6, 'barang', 'pcs', 1200, 2500, 1800, 10, 150, 20, 'Rak Map', 'Map bening dokumen cepat', 0),
(55, 'AMP-PTH-BX', '899401001005', 'Amplop Putih Merpati No.90 (Box 100)', 6, 'barang', 'box', 18000, 26000, 22000, 5, 18, 4, 'Rak Map', 'Amplop surat berperekat', 0),
(56, 'AMP-CKL-FL', '899401001006', 'Amplop Coklat Folio / Kabinet (Lbr)', 6, 'barang', 'lembar', 700, 1500, 1000, 10, 250, 30, 'Rak Map', 'Amplop lamaran kerja / berkas', 1),
(57, 'AMP-CKL-TL', '899401001007', 'Amplop Coklat A4 Bertali (Lembar)', 6, 'barang', 'lembar', 1500, 3000, 2200, 10, 100, 15, 'Rak Map', 'Dengan tali pengikat rapi', 0),

-- 7. Perlengkapan Kantor
(58, 'KTR-STP-10', '899501001001', 'Stapler Kecil Joyko HD-10', 7, 'barang', 'pcs', 8000, 13000, 10500, 6, 28, 5, 'Rak Kantor', 'Stapler ukuran standar No.10', 0),
(59, 'KTR-ISI-10', '899501001002', 'Isi Staples No.10 Joyko/Kangaro', 7, 'barang', 'box', 1500, 3000, 2200, 10, 120, 20, 'Rak Kantor', 'Box kecil isi 1000 staples', 0),
(60, 'KTR-BC-107', '899501001003', 'Binder Clip Joyko No.107 (Box 12)', 7, 'barang', 'box', 3500, 6000, 4500, 5, 45, 8, 'Rak Kantor', 'Penjepit kertas 19mm', 0),
(61, 'KTR-BC-260', '899501001004', 'Binder Clip Jumbo No.260 (Box 12)', 7, 'barang', 'box', 11000, 17000, 14000, 5, 20, 4, 'Rak Kantor', 'Penjepit dokumen tebal 51mm', 0),
(62, 'KTR-PCLIP',  '899501001005', 'Paper Clip Trigonal No.3 (Box)', 7, 'barang', 'box', 2200, 4000, 3000, 10, 60, 10, 'Rak Kantor', 'Klip kertas stainless', 0),
(63, 'KTR-PGRS30', '899501001006', 'Penggaris Besi 30cm Butterfly', 7, 'barang', 'pcs', 5000, 8500, 6500, 6, 35, 6, 'Rak Kantor', 'Anti patah presisi', 0),
(64, 'KTR-HAPUS',  '899501001007', 'Penghapus Faber-Castell Putih Kecil', 7, 'barang', 'pcs', 2000, 3500, 2700, 12, 80, 12, 'Rak Kantor', 'Bersih bebas debu', 0),

-- 8. Lakban, Lem & Gunting
(65, 'LKB-BN-48',  '899601001001', 'Lakban Bening Daimaru 48mm x 90 Yard', 8, 'barang', 'roll', 10500, 16000, 13000, 6, 40, 8, 'Rak Lakban', 'Lakban packing tebal', 0),
(66, 'LKB-HT-48',  '899601001002', 'Lakban Kain Hitam Nachi 48mm (Jilid)', 8, 'barang', 'roll', 14000, 20000, 17000, 6, 25, 5, 'Rak Lakban', 'Lakban jilid buku/kertas', 0),
(67, 'LKB-ISOL12', '899601001003', 'Isolasi Bening Kecil 12mm', 8, 'barang', 'roll', 2000, 3500, 2600, 12, 72, 12, 'Rak Lakban', 'Selotip kertas/kado', 0),
(68, 'LKB-DBL24',  '899601001004', 'Double Tape Nachi 24mm', 8, 'barang', 'roll', 5000, 8500, 6500, 6, 30, 6, 'Rak Lakban', 'Perekat dua sisi', 0),
(69, 'LEM-STICK',  '899601001005', 'Lem Kertas Stick Joyko 15gr', 8, 'barang', 'pcs', 3500, 6000, 4500, 6, 45, 8, 'Rak Lakban', 'Bersih tidak mengotori tangan', 0),
(70, 'LEM-CAIR',   '899601001006', 'Lem Povinal Cair 75ml', 8, 'barang', 'pcs', 3000, 5000, 4000, 6, 36, 6, 'Rak Lakban', 'Lem kertas serbaguna', 0),
(71, 'GNT-JOYKO',  '899601001007', 'Gunting Kertas Sedang Joyko SC-838', 8, 'barang', 'pcs', 7500, 12000, 9500, 6, 24, 5, 'Rak Lakban', 'Stainless tajam', 0),
(72, 'CTR-L500',   '899601001008', 'Cutter Besar Joyko L-500', 8, 'barang', 'pcs', 11000, 17000, 14000, 6, 20, 4, 'Rak Lakban', 'Kunci putar kuat', 0),

-- 9. Materai & Aksesoris
(73, 'MTR-10000',  '899701001001', 'Materai 10000 Asli Kantor Pos', 9, 'barang', 'pcs', 10000, 12000, 11000, 5, 50, 10, 'Laci Kasir', 'Materai tempel resmi Rp10.000', 1),
(74, 'TNT-EP003',  '899701001002', 'Tinta Printer Epson 003 Hitam Original', 9, 'barang', 'pcs', 78000, 95000, 87000, 3, 12, 3, 'Etalase Depan', '65ml untuk L3110/L3210/L1110', 0),
(75, 'FD-32GB',    '899701001003', 'Flashdisk Sandisk Cruzer Blade 32GB', 9, 'barang', 'pcs', 52000, 70000, 62000, 3, 10, 2, 'Etalase Depan', 'Garansi resmi', 0),
(76, 'IDC-SET',    '899701001004', 'Tali Lanyard + Wadah ID Card Plastik', 9, 'barang', 'set', 4500, 8000, 6000, 10, 60, 10, 'Etalase Depan', 'Untuk panitia / sekolah / kantor', 0),
(77, 'BAT-AA-2',   '899701001005', 'Baterai ABC Alkaline AA (Isi 2)', 9, 'barang', 'pack', 8500, 13000, 10500, 6, 24, 5, 'Etalase Depan', 'Daya tahan lama', 0);
