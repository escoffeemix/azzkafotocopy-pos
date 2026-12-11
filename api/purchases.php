<?php
/**
 * Supplier Purchases / Kulakan & Auto-Restock API
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

setApiHeaders();
$pdo = getPDO();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    if ($method === 'GET') {
        $purchases = $pdo->query("
            SELECT p.*, u.name AS user_name,
              (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
            FROM purchases p
            LEFT JOIN users u ON u.id = p.user_id
            ORDER BY p.id DESC
            LIMIT 60
        ")->fetchAll();

        foreach ($purchases as &$pur) {
            $st = $pdo->prepare('SELECT * FROM purchase_items WHERE purchase_id = ?');
            $st->execute([$pur['id']]);
            $pur['items'] = $st->fetchAll();
        }
        jsonResponse(['ok' => true, 'purchases' => $purchases]);
    }

    $body = getJsonBody();
    $action = $body['action'] ?? 'create';
    $userId = (int)($body['user_id'] ?? 1);

    if ($action === 'create') {
        $items = $body['items'] ?? [];
        if (!is_array($items) || count($items) === 0) {
            jsonResponse(['ok' => false, 'error' => 'Item kulakan masih kosong'], 400);
        }

        $supplierId = !empty($body['supplier_id']) ? (int)$body['supplier_id'] : null;
        $supplierName = trim((string)($body['supplier_name'] ?? 'Supplier Umum')) ?: 'Supplier Umum';
        $payStatus = (($body['payment_status'] ?? 'lunas') === 'hutang') ? 'hutang' : 'lunas';
        $notes = trim((string)($body['notes'] ?? '')) ?: null;
        $deductCash = !empty($body['record_expense']);

        $purNumber = 'PO-' . date('Ymd-His');

        $pdo->beginTransaction();

        $totalAmount = 0;
        $prepared = [];
        $prodStmt = $pdo->prepare('SELECT id, name, stock FROM products WHERE id = ? LIMIT 1');

        foreach ($items as $it) {
            $pid = (int)($it['product_id'] ?? 0);
            $qty = max(0, (float)($it['qty'] ?? 0));
            $cost = max(0, (float)($it['cost_price'] ?? 0));
            if ($pid <= 0 || $qty <= 0) {
                continue;
            }
            $prodStmt->execute([$pid]);
            $prod = $prodStmt->fetch();
            if (!$prod) {
                continue;
            }
            $sub = $qty * $cost;
            $totalAmount += $sub;
            $prepared[] = [
                'product_id' => $pid,
                'product_name' => $prod['name'],
                'stock_before' => (float)$prod['stock'],
                'qty' => $qty,
                'cost_price' => $cost,
                'subtotal' => $sub,
            ];
        }

        if (count($prepared) === 0) {
            $pdo->rollBack();
            jsonResponse(['ok' => false, 'error' => 'Tidak ada item valid untuk kulakan'], 400);
        }

        $ins = $pdo->prepare('
            INSERT INTO purchases (purchase_number, supplier_id, supplier_name, user_id, total_amount, payment_status, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        ');
        $ins->execute([$purNumber, $supplierId, $supplierName, $userId, $totalAmount, $payStatus, $notes]);
        $purId = (int)$pdo->lastInsertId();

        $piIns = $pdo->prepare('
            INSERT INTO purchase_items (purchase_id, product_id, product_name, qty, cost_price, subtotal)
            VALUES (?, ?, ?, ?, ?, ?)
        ');
        $updProd = $pdo->prepare('UPDATE products SET stock = stock + ?, harga_beli = CASE WHEN ? > 0 THEN ? ELSE harga_beli END WHERE id = ?');

        foreach ($prepared as $row) {
            $piIns->execute([$purId, $row['product_id'], $row['product_name'], $row['qty'], $row['cost_price'], $row['subtotal']]);
            $updProd->execute([$row['qty'], $row['cost_price'], $row['cost_price'], $row['product_id']]);
            $after = $row['stock_before'] + $row['qty'];
            logStockMovement($pdo, $row['product_id'], $userId, 'purchase', $row['qty'], $row['stock_before'], $after, $purNumber, 'Kulakan dari ' . $supplierName);
        }

        if ($deductCash && $payStatus === 'lunas' && $totalAmount > 0) {
            $activeShift = getActiveShift($pdo);
            $pdo->prepare('
                INSERT INTO expenses (shift_id, user_id, entry_type, category, title, amount, notes, expense_date)
                VALUES (?, ?, "cash_out", "Kulakan Stok", ?, ?, ?, ?)
            ')->execute([
                $activeShift ? (int)$activeShift['id'] : null,
                $userId,
                'Kulakan ' . $purNumber . ' (' . $supplierName . ')',
                $totalAmount,
                $notes,
                date('Y-m-d'),
            ]);
        }

        $pdo->commit();
        jsonResponse(['ok' => true, 'purchase_number' => $purNumber, 'message' => 'Pembelian kulakan berhasil & stok bertambah!']);
    }

    jsonResponse(['ok' => false, 'error' => 'Aksi tidak dikenal'], 400);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
}
