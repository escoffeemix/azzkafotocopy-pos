<?php
/**
 * Products, Bulk Import/Input, & Stock Opname API
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

setApiHeaders();
$pdo = getPDO();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

function resolveCategoryId(PDO $pdo, mixed $catId, ?string $catName): ?int
{
    if (!empty($catId) && is_numeric($catId)) {
        return (int)$catId;
    }
    if ($catName && trim($catName) !== '') {
        $name = trim($catName);
        $stmt = $pdo->prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) LIMIT 1');
        $stmt->execute([$name]);
        $found = $stmt->fetchColumn();
        if ($found) {
            return (int)$found;
        }
        $stmt = $pdo->prepare('INSERT INTO categories (name, icon, color, is_service, sort_order) VALUES (?, ?, ?, 0, 99)');
        $stmt->execute([$name, '📦', '#111111']);
        return (int)$pdo->lastInsertId();
    }
    return 7; // Default: Perlengkapan Kantor
}

function insertSingleProduct(PDO $pdo, array $item, int $userId = 1): int
{
    $name = trim((string)($item['name'] ?? ''));
    if ($name === '') {
        throw new InvalidArgumentException('Nama barang tidak boleh kosong');
    }

    $sku = trim((string)($item['sku'] ?? ''));
    if ($sku === '') {
        $sku = generateUniqueSku($pdo, substr($name, 0, 4));
    } else {
        $chk = $pdo->prepare('SELECT id FROM products WHERE sku = ? LIMIT 1');
        $chk->execute([$sku]);
        if ($chk->fetch()) {
            $sku = generateUniqueSku($pdo, $sku);
        }
    }

    $barcode = trim((string)($item['barcode'] ?? ''));
    $barcode = $barcode !== '' ? $barcode : null;
    $categoryId = resolveCategoryId($pdo, $item['category_id'] ?? null, $item['category_name'] ?? null);
    $productType = (($item['product_type'] ?? 'barang') === 'jasa') ? 'jasa' : 'barang';
    $unit = trim((string)($item['unit'] ?? 'pcs')) ?: 'pcs';

    $hargaBeli = max(0, (float)($item['harga_beli'] ?? 0));
    $hargaEcer = max(0, (float)($item['harga_ecer'] ?? 0));
    $hargaGrosir = isset($item['harga_grosir']) && $item['harga_grosir'] !== ''
        ? max(0, (float)$item['harga_grosir'])
        : $hargaEcer;
    $minQtyGrosir = max(1, (int)($item['min_qty_grosir'] ?? 5));
    $stock = (float)($item['stock'] ?? ($productType === 'jasa' ? 9999 : 0));
    $minStock = max(0, (float)($item['min_stock'] ?? ($productType === 'jasa' ? 0 : 5)));
    $rack = trim((string)($item['rack_location'] ?? '')) ?: null;
    $notes = trim((string)($item['notes'] ?? '')) ?: null;
    $isFav = !empty($item['is_favorite']) ? 1 : 0;

    $stmt = $pdo->prepare('
        INSERT INTO products
        (sku, barcode, name, category_id, product_type, unit, harga_beli, harga_ecer, harga_grosir, min_qty_grosir, stock, min_stock, rack_location, notes, is_favorite, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    ');
    $stmt->execute([
        $sku, $barcode, $name, $categoryId, $productType, $unit,
        $hargaBeli, $hargaEcer, $hargaGrosir, $minQtyGrosir,
        $stock, $minStock, $rack, $notes, $isFav,
    ]);
    $productId = (int)$pdo->lastInsertId();

    if ($productType === 'barang' && $stock > 0) {
        logStockMovement($pdo, $productId, $userId, 'initial', $stock, 0, $stock, $sku, 'Stok awal barang baru');
    }

    return $productId;
}

try {
    if ($method === 'GET') {
        $action = $_GET['action'] ?? 'list';

        if ($action === 'movements') {
            $productId = isset($_GET['product_id']) ? (int)$_GET['product_id'] : 0;
            if ($productId > 0) {
                $stmt = $pdo->prepare("
                    SELECT sm.*, p.name AS product_name, p.unit, u.name AS user_name
                    FROM stock_movements sm
                    LEFT JOIN products p ON p.id = sm.product_id
                    LEFT JOIN users u ON u.id = sm.user_id
                    WHERE sm.product_id = ?
                    ORDER BY sm.id DESC
                    LIMIT 100
                ");
                $stmt->execute([$productId]);
            } else {
                $stmt = $pdo->query("
                    SELECT sm.*, p.name AS product_name, p.unit, u.name AS user_name
                    FROM stock_movements sm
                    LEFT JOIN products p ON p.id = sm.product_id
                    LEFT JOIN users u ON u.id = sm.user_id
                    ORDER BY sm.id DESC
                    LIMIT 100
                ");
            }
            jsonResponse(['ok' => true, 'movements' => $stmt->fetchAll()]);
        }

        $q = trim((string)($_GET['q'] ?? ''));
        $catId = isset($_GET['category_id']) ? (int)$_GET['category_id'] : 0;
        $onlyLow = !empty($_GET['low_stock']);

        $sql = "
            SELECT p.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
            WHERE p.is_active = 1
        ";
        $params = [];

        if ($q !== '') {
            $sql .= ' AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?)';
            $like = "%$q%";
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
        }
        if ($catId > 0) {
            $sql .= ' AND p.category_id = ?';
            $params[] = $catId;
        }
        if ($onlyLow) {
            $sql .= " AND p.product_type = 'barang' AND p.stock <= p.min_stock";
        }
        $sql .= ' ORDER BY p.is_favorite DESC, p.name ASC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        jsonResponse(['ok' => true, 'products' => $stmt->fetchAll()]);
    }

    $body = getJsonBody();
    $action = $body['action'] ?? 'create';
    $userId = (int)($body['user_id'] ?? 1);

    if ($action === 'create') {
        $pdo->beginTransaction();
        $id = insertSingleProduct($pdo, $body, $userId);
        $pdo->commit();
        $stmt = $pdo->prepare('
            SELECT p.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
            FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ?
        ');
        $stmt->execute([$id]);
        jsonResponse(['ok' => true, 'product' => $stmt->fetch(), 'message' => 'Barang berhasil disimpan']);
    }

    if ($action === 'bulk_create') {
        $items = $body['items'] ?? [];
        if (!is_array($items) || count($items) === 0) {
            jsonResponse(['ok' => false, 'error' => 'Daftar barang masih kosong'], 400);
        }

        $pdo->beginTransaction();
        $createdIds = [];
        $errors = [];

        foreach ($items as $idx => $item) {
            $name = trim((string)($item['name'] ?? ''));
            if ($name === '') {
                continue;
            }
            try {
                $createdIds[] = insertSingleProduct($pdo, $item, $userId);
            } catch (Throwable $ex) {
                $errors[] = 'Baris ' . ($idx + 1) . ': ' . $ex->getMessage();
            }
        }

        if (count($createdIds) === 0) {
            $pdo->rollBack();
            jsonResponse([
                'ok' => false,
                'error' => 'Tidak ada barang valid yang bisa disimpan. ' . implode('; ', $errors),
            ], 400);
        }

        $pdo->commit();
        jsonResponse([
            'ok' => true,
            'created_count' => count($createdIds),
            'created_ids' => $createdIds,
            'warnings' => $errors,
            'message' => count($createdIds) . ' barang berhasil ditambahkan sekaligus!',
        ]);
    }

    if ($action === 'update') {
        $id = (int)($body['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse(['ok' => false, 'error' => 'ID barang tidak valid'], 400);
        }

        $curStmt = $pdo->prepare('SELECT * FROM products WHERE id = ? LIMIT 1');
        $curStmt->execute([$id]);
        $current = $curStmt->fetch();
        if (!$current) {
            jsonResponse(['ok' => false, 'error' => 'Barang tidak ditemukan'], 404);
        }

        $name = trim((string)($body['name'] ?? $current['name']));
        $sku = trim((string)($body['sku'] ?? $current['sku'])) ?: $current['sku'];
        $barcode = trim((string)($body['barcode'] ?? ($current['barcode'] ?? '')));
        $barcode = $barcode !== '' ? $barcode : null;
        $categoryId = resolveCategoryId($pdo, $body['category_id'] ?? $current['category_id'], $body['category_name'] ?? null);
        $productType = (($body['product_type'] ?? $current['product_type']) === 'jasa') ? 'jasa' : 'barang';
        $unit = trim((string)($body['unit'] ?? $current['unit'])) ?: 'pcs';
        $hargaBeli = max(0, (float)($body['harga_beli'] ?? $current['harga_beli']));
        $hargaEcer = max(0, (float)($body['harga_ecer'] ?? $current['harga_ecer']));
        $hargaGrosir = max(0, (float)($body['harga_grosir'] ?? $current['harga_grosir']));
        $minQtyGrosir = max(1, (int)($body['min_qty_grosir'] ?? $current['min_qty_grosir']));
        $newStock = isset($body['stock']) ? (float)$body['stock'] : (float)$current['stock'];
        $minStock = max(0, (float)($body['min_stock'] ?? $current['min_stock']));
        $rack = trim((string)($body['rack_location'] ?? ($current['rack_location'] ?? ''))) ?: null;
        $notes = trim((string)($body['notes'] ?? ($current['notes'] ?? ''))) ?: null;
        $isFav = isset($body['is_favorite']) ? ((int)(bool)$body['is_favorite']) : (int)$current['is_favorite'];

        $pdo->beginTransaction();
        $stmt = $pdo->prepare('
            UPDATE products SET
              sku = ?, barcode = ?, name = ?, category_id = ?, product_type = ?, unit = ?,
              harga_beli = ?, harga_ecer = ?, harga_grosir = ?, min_qty_grosir = ?,
              stock = ?, min_stock = ?, rack_location = ?, notes = ?, is_favorite = ?
            WHERE id = ?
        ');
        $stmt->execute([
            $sku, $barcode, $name, $categoryId, $productType, $unit,
            $hargaBeli, $hargaEcer, $hargaGrosir, $minQtyGrosir,
            $newStock, $minStock, $rack, $notes, $isFav, $id,
        ]);

        $oldStock = (float)$current['stock'];
        if ($productType === 'barang' && abs($newStock - $oldStock) > 0.0001) {
            logStockMovement($pdo, $id, $userId, 'opname', $newStock - $oldStock, $oldStock, $newStock, 'EDIT-' . $id, 'Perubahan stok via edit barang');
        }
        $pdo->commit();

        jsonResponse(['ok' => true, 'message' => 'Data barang diperbarui']);
    }

    if ($action === 'toggle_favorite') {
        $id = (int)($body['id'] ?? 0);
        $pdo->prepare('UPDATE products SET is_favorite = 1 - is_favorite WHERE id = ?')->execute([$id]);
        jsonResponse(['ok' => true]);
    }

    if ($action === 'stock_opname') {
        $id = (int)($body['product_id'] ?? 0);
        $mode = $body['mode'] ?? 'set'; // set | add | subtract
        $qty = (float)($body['qty'] ?? 0);
        $notes = trim((string)($body['notes'] ?? 'Penyesuaian stok / Stock Opname'));

        $stmt = $pdo->prepare('SELECT id, name, stock FROM products WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $prod = $stmt->fetch();
        if (!$prod) {
            jsonResponse(['ok' => false, 'error' => 'Barang tidak ditemukan'], 404);
        }

        $before = (float)$prod['stock'];
        if ($mode === 'add') {
            $after = $before + abs($qty);
            $type = 'adjustment_in';
        } elseif ($mode === 'subtract') {
            $after = max(0, $before - abs($qty));
            $type = 'adjustment_out';
        } else {
            $after = max(0, $qty);
            $type = 'opname';
        }
        $change = $after - $before;

        $pdo->beginTransaction();
        $pdo->prepare('UPDATE products SET stock = ? WHERE id = ?')->execute([$after, $id]);
        logStockMovement($pdo, $id, $userId, $type, $change, $before, $after, 'OPN-' . date('YmdHis'), $notes);
        $pdo->commit();

        jsonResponse(['ok' => true, 'stock_before' => $before, 'stock_after' => $after, 'message' => 'Stok berhasil disesuaikan']);
    }

    if ($action === 'delete') {
        $id = (int)($body['id'] ?? 0);
        $pdo->prepare('UPDATE products SET is_active = 0 WHERE id = ?')->execute([$id]);
        jsonResponse(['ok' => true, 'message' => 'Barang dinonaktifkan dari katalog']);
    }

    jsonResponse(['ok' => false, 'error' => 'Aksi tidak dikenal'], 400);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
}
