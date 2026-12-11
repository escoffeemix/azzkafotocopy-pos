<?php
/**
 * Store Settings, Categories, Customers, Suppliers CRUD, & Export/Backup API
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

$pdo = getPDO();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    if ($method === 'GET') {
        $action = $_GET['action'] ?? 'get';

        if ($action === 'export_products_csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="azzka-fotocopy-barang-' . date('Ymd') . '.csv"');
            $out = fopen('php://output', 'w');
            fputcsv($out, ['SKU', 'Barcode', 'Nama Barang', 'Kategori', 'Tipe', 'Satuan', 'Harga Beli', 'Harga Ecer', 'Harga Grosir', 'Min Qty Grosir', 'Stok', 'Stok Minimal', 'Lokasi Rak']);
            $rows = $pdo->query("
                SELECT p.sku, p.barcode, p.name, c.name AS cat, p.product_type, p.unit,
                       p.harga_beli, p.harga_ecer, p.harga_grosir, p.min_qty_grosir,
                       p.stock, p.min_stock, p.rack_location
                FROM products p LEFT JOIN categories c ON c.id = p.category_id
                WHERE p.is_active = 1 ORDER BY p.id ASC
            ")->fetchAll();
            foreach ($rows as $r) {
                fputcsv($out, array_values($r));
            }
            fclose($out);
            exit;
        }

        if ($action === 'export_transactions_csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="azzka-fotocopy-penjualan-' . date('Ymd') . '.csv"');
            $out = fopen('php://output', 'w');
            fputcsv($out, ['No Struk', 'Tanggal', 'Pelanggan', 'Metode', 'Status', 'Subtotal', 'Diskon', 'Total', 'Modal', 'Laba Kotor', 'Dibayar', 'Piutang']);
            $rows = $pdo->query("
                SELECT invoice_number, created_at, customer_name, payment_method, payment_status,
                       subtotal, discount_amount, total_amount, total_modal,
                       (total_amount - total_modal) AS profit, paid_amount, debt_amount
                FROM transactions ORDER BY id DESC
            ")->fetchAll();
            foreach ($rows as $r) {
                fputcsv($out, array_values($r));
            }
            fclose($out);
            exit;
        }

        if ($action === 'backup_json') {
            header('Content-Type: application/json; charset=utf-8');
            header('Content-Disposition: attachment; filename="backup-db_azzkafotocopy-' . date('Ymd-His') . '.json"');
            $tables = ['store_settings', 'categories', 'products', 'customers', 'suppliers', 'transactions', 'transaction_items', 'expenses'];
            $dump = ['exported_at' => date('c'), 'database' => DB_NAME, 'tables' => []];
            foreach ($tables as $t) {
                $dump['tables'][$t] = $pdo->query("SELECT * FROM `$t`")->fetchAll();
            }
            echo json_encode($dump, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
            exit;
        }

        setApiHeaders();
        $settings = $pdo->query('SELECT * FROM store_settings WHERE id = 1')->fetch();
        jsonResponse(['ok' => true, 'settings' => $settings]);
    }

    setApiHeaders();
    $body = getJsonBody();
    $action = $body['action'] ?? '';

    if ($action === 'update_store') {
        $stmt = $pdo->prepare('
            UPDATE store_settings SET
              store_name = ?, store_address = ?, store_phone = ?, store_tagline = ?,
              receipt_footer = ?, paper_size = ?, show_logo = ?, auto_print = ?,
              tax_percent = ?, default_price_mode = ?
            WHERE id = 1
        ');
        $stmt->execute([
            trim((string)($body['store_name'] ?? 'AZZKA FOTOCOPY')) ?: 'AZZKA FOTOCOPY',
            trim((string)($body['store_address'] ?? 'Pusat Fotocopy, Percetakan & ATK')) ?: 'Pusat Fotocopy, Percetakan & ATK',
            trim((string)($body['store_phone'] ?? '')),
            trim((string)($body['store_tagline'] ?? '')),
            trim((string)($body['receipt_footer'] ?? '')),
            in_array(($body['paper_size'] ?? '58mm'), ['58mm', '80mm'], true) ? $body['paper_size'] : '58mm',
            !empty($body['show_logo']) ? 1 : 0,
            !empty($body['auto_print']) ? 1 : 0,
            max(0, (float)($body['tax_percent'] ?? 0)),
            in_array(($body['default_price_mode'] ?? 'auto'), ['auto', 'ecer', 'grosir'], true) ? ($body['default_price_mode'] ?? 'auto') : 'auto',
        ]);
        jsonResponse(['ok' => true, 'message' => 'Pengaturan toko berhasil disimpan']);
    }

    if ($action === 'save_category') {
        $id = (int)($body['id'] ?? 0);
        $name = trim((string)($body['name'] ?? ''));
        $icon = trim((string)($body['icon'] ?? '📦')) ?: '📦';
        $color = trim((string)($body['color'] ?? '#111111')) ?: '#111111';
        $isService = !empty($body['is_service']) ? 1 : 0;
        if ($name === '') {
            jsonResponse(['ok' => false, 'error' => 'Nama kategori wajib diisi'], 400);
        }
        if ($id > 0) {
            $pdo->prepare('UPDATE categories SET name = ?, icon = ?, color = ?, is_service = ? WHERE id = ?')
                ->execute([$name, $icon, $color, $isService, $id]);
        } else {
            $pdo->prepare('INSERT INTO categories (name, icon, color, is_service, sort_order) VALUES (?, ?, ?, ?, 50)')
                ->execute([$name, $icon, $color, $isService]);
        }
        jsonResponse(['ok' => true, 'message' => 'Kategori disimpan']);
    }

    if ($action === 'save_customer') {
        $id = (int)($body['id'] ?? 0);
        $name = trim((string)($body['name'] ?? ''));
        $phone = trim((string)($body['phone'] ?? ''));
        $address = trim((string)($body['address'] ?? ''));
        $type = in_array(($body['customer_type'] ?? 'umum'), ['umum', 'grosir', 'instansi'], true) ? $body['customer_type'] : 'umum';
        $notes = trim((string)($body['notes'] ?? ''));
        if ($name === '') {
            jsonResponse(['ok' => false, 'error' => 'Nama pelanggan wajib diisi'], 400);
        }
        if ($id > 0) {
            $pdo->prepare('UPDATE customers SET name = ?, phone = ?, address = ?, customer_type = ?, notes = ? WHERE id = ?')
                ->execute([$name, $phone, $address, $type, $notes, $id]);
        } else {
            $pdo->prepare('INSERT INTO customers (name, phone, address, customer_type, notes) VALUES (?, ?, ?, ?, ?)')
                ->execute([$name, $phone, $address, $type, $notes]);
            $id = (int)$pdo->lastInsertId();
        }
        jsonResponse(['ok' => true, 'id' => $id, 'message' => 'Data pelanggan disimpan']);
    }

    if ($action === 'save_supplier') {
        $id = (int)($body['id'] ?? 0);
        $name = trim((string)($body['name'] ?? ''));
        $phone = trim((string)($body['phone'] ?? ''));
        $address = trim((string)($body['address'] ?? ''));
        $notes = trim((string)($body['notes'] ?? ''));
        if ($name === '') {
            jsonResponse(['ok' => false, 'error' => 'Nama supplier wajib diisi'], 400);
        }
        if ($id > 0) {
            $pdo->prepare('UPDATE suppliers SET name = ?, phone = ?, address = ?, notes = ? WHERE id = ?')
                ->execute([$name, $phone, $address, $notes, $id]);
        } else {
            $pdo->prepare('INSERT INTO suppliers (name, phone, address, notes) VALUES (?, ?, ?, ?)')
                ->execute([$name, $phone, $address, $notes]);
            $id = (int)$pdo->lastInsertId();
        }
        jsonResponse(['ok' => true, 'id' => $id, 'message' => 'Data supplier disimpan']);
    }

    jsonResponse(['ok' => false, 'error' => 'Aksi tidak dikenal'], 400);
} catch (Throwable $e) {
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
}
