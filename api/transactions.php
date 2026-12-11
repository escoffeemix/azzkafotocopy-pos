<?php
/**
 * POS Transactions, Hold Queue, Debt/Piutang Payments, & Void API
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

setApiHeaders();
$pdo = getPDO();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

function generateInvoiceNumber(PDO $pdo): string
{
    $prefix = 'AZK-' . date('Ymd') . '-';
    $stmt = $pdo->prepare("SELECT invoice_number FROM transactions WHERE invoice_number LIKE ? ORDER BY id DESC LIMIT 1");
    $stmt->execute([$prefix . '%']);
    $last = $stmt->fetchColumn();
    $nextNum = 1;
    if ($last) {
        $parts = explode('-', $last);
        $nextNum = ((int)end($parts)) + 1;
    }
    return $prefix . str_pad((string)$nextNum, 4, '0', STR_PAD_LEFT);
}

try {
    if ($method === 'GET') {
        $id = isset($_GET['id']) ? (int)$_GET['id'] : 0;
        if ($id > 0) {
            $stmt = $pdo->prepare("
                SELECT t.*, u.name AS cashier_name, c.phone AS customer_phone
                FROM transactions t
                LEFT JOIN users u ON u.id = t.user_id
                LEFT JOIN customers c ON c.id = t.customer_id
                WHERE t.id = ? LIMIT 1
            ");
            $stmt->execute([$id]);
            $tx = $stmt->fetch();
            if (!$tx) {
                jsonResponse(['ok' => false, 'error' => 'Transaksi tidak ditemukan'], 404);
            }
            $itemsStmt = $pdo->prepare('SELECT * FROM transaction_items WHERE transaction_id = ? ORDER BY id ASC');
            $itemsStmt->execute([$id]);
            $tx['items'] = $itemsStmt->fetchAll();

            $dpStmt = $pdo->prepare('
                SELECT dp.*, u.name AS cashier_name
                FROM debt_payments dp
                LEFT JOIN users u ON u.id = dp.user_id
                WHERE dp.transaction_id = ?
                ORDER BY dp.id DESC
            ');
            $dpStmt->execute([$id]);
            $tx['debt_payments'] = $dpStmt->fetchAll();

            jsonResponse(['ok' => true, 'transaction' => $tx]);
        }

        $status = trim((string)($_GET['status'] ?? ''));
        $methodFilter = trim((string)($_GET['payment_method'] ?? ''));
        $from = trim((string)($_GET['from'] ?? ''));
        $to = trim((string)($_GET['to'] ?? ''));
        $q = trim((string)($_GET['q'] ?? ''));
        $limit = min(200, max(10, (int)($_GET['limit'] ?? 80)));

        $sql = "
            SELECT t.*, u.name AS cashier_name,
              (SELECT COUNT(*) FROM transaction_items ti WHERE ti.transaction_id = t.id) AS item_count
            FROM transactions t
            LEFT JOIN users u ON u.id = t.user_id
            WHERE 1=1
        ";
        $params = [];

        if ($status === 'piutang') {
            $sql .= " AND t.payment_status IN ('cicilan', 'belum_lunas')";
        } elseif ($status !== '') {
            $sql .= ' AND t.payment_status = ?';
            $params[] = $status;
        }
        if ($methodFilter !== '') {
            $sql .= ' AND t.payment_method = ?';
            $params[] = $methodFilter;
        }
        if ($from !== '') {
            $sql .= ' AND DATE(t.created_at) >= ?';
            $params[] = $from;
        }
        if ($to !== '') {
            $sql .= ' AND DATE(t.created_at) <= ?';
            $params[] = $to;
        }
        if ($q !== '') {
            $sql .= ' AND (t.invoice_number LIKE ? OR t.customer_name LIKE ? OR t.notes LIKE ?)';
            $like = "%$q%";
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
        }

        $sql .= " ORDER BY t.id DESC LIMIT $limit";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        jsonResponse(['ok' => true, 'transactions' => $stmt->fetchAll()]);
    }

    $body = getJsonBody();
    $action = $body['action'] ?? 'create';
    $userId = (int)($body['user_id'] ?? 1);

    if ($action === 'create') {
        $items = $body['items'] ?? [];
        if (!is_array($items) || count($items) === 0) {
            jsonResponse(['ok' => false, 'error' => 'Keranjang belanja masih kosong'], 400);
        }

        $isHold = !empty($body['is_hold']);
        $resumeId = isset($body['resume_id']) ? (int)$body['resume_id'] : 0;
        $priceTier = in_array(($body['price_tier'] ?? 'auto'), ['auto', 'ecer', 'grosir'], true) ? $body['price_tier'] : 'auto';
        $customerId = isset($body['customer_id']) && (int)$body['customer_id'] > 0 ? (int)$body['customer_id'] : 1;
        $customerName = trim((string)($body['customer_name'] ?? 'Pelanggan Umum')) ?: 'Pelanggan Umum';
        $discountAmount = max(0, (float)($body['discount_amount'] ?? 0));
        $paymentMethod = in_array(($body['payment_method'] ?? 'tunai'), ['tunai', 'qris', 'transfer', 'tempo'], true)
            ? $body['payment_method'] : 'tunai';
        $paidAmount = max(0, (float)($body['paid_amount'] ?? 0));
        $dueDate = !empty($body['due_date']) ? $body['due_date'] : null;
        $notes = trim((string)($body['notes'] ?? '')) ?: null;

        $settings = $pdo->query('SELECT tax_percent FROM store_settings WHERE id = 1')->fetch();
        $taxPercent = (float)($settings['tax_percent'] ?? 0);

        $activeShift = getActiveShift($pdo);
        $shiftId = $activeShift ? (int)$activeShift['id'] : null;

        $pdo->beginTransaction();

        // Hitung detail item secara presisi
        $preparedItems = [];
        $subtotalAll = 0.0;
        $totalModal = 0.0;

        $prodStmt = $pdo->prepare('SELECT * FROM products WHERE id = ? LIMIT 1');

        foreach ($items as $rawItem) {
            $qty = (float)($rawItem['qty'] ?? 1);
            if ($qty <= 0) {
                continue;
            }

            $productId = isset($rawItem['product_id']) ? (int)$rawItem['product_id'] : 0;
            $prod = null;
            if ($productId > 0) {
                $prodStmt->execute([$productId]);
                $prod = $prodStmt->fetch();
            }

            if ($prod) {
                $sku = $prod['sku'];
                $pName = trim((string)($rawItem['product_name'] ?? $prod['name']));
                $unit = $prod['unit'];
                $hargaBeli = (float)$prod['harga_beli'];
                $ecer = (float)$prod['harga_ecer'];
                $grosir = (float)$prod['harga_grosir'];
                $minGrosir = (int)$prod['min_qty_grosir'];
                $pType = $prod['product_type'];

                $itemMode = $rawItem['price_mode'] ?? $priceTier;
                if ($itemMode === 'custom' && isset($rawItem['unit_price'])) {
                    $unitPrice = max(0, (float)$rawItem['unit_price']);
                    $finalMode = 'custom';
                } elseif ($itemMode === 'grosir') {
                    $unitPrice = $grosir;
                    $finalMode = 'grosir';
                } elseif ($itemMode === 'ecer') {
                    $unitPrice = $ecer;
                    $finalMode = 'ecer';
                } else {
                    if ($qty >= $minGrosir && $grosir > 0) {
                        $unitPrice = $grosir;
                        $finalMode = 'grosir';
                    } else {
                        $unitPrice = $ecer;
                        $finalMode = 'ecer';
                    }
                }
            } else {
                // Item custom cepat (kasir manual)
                $sku = 'CUSTOM';
                $pName = trim((string)($rawItem['product_name'] ?? 'Item Custom'));
                $unit = trim((string)($rawItem['unit'] ?? 'pcs')) ?: 'pcs';
                $hargaBeli = max(0, (float)($rawItem['harga_beli'] ?? 0));
                $unitPrice = max(0, (float)($rawItem['unit_price'] ?? 0));
                $finalMode = 'custom';
                $pType = 'jasa';
            }

            $discItem = max(0, (float)($rawItem['discount_item'] ?? 0));
            $lineSubtotal = max(0, ($unitPrice * $qty) - $discItem);
            $lineModal = $hargaBeli * $qty;
            $lineProfit = $lineSubtotal - $lineModal;

            $subtotalAll += $lineSubtotal;
            $totalModal += $lineModal;

            $preparedItems[] = [
                'product_id' => $prod ? (int)$prod['id'] : null,
                'product_type' => $pType,
                'stock_before' => $prod ? (float)$prod['stock'] : 0,
                'sku' => $sku,
                'product_name' => $pName,
                'unit' => $unit,
                'qty' => $qty,
                'price_mode' => $finalMode,
                'harga_beli' => $hargaBeli,
                'unit_price' => $unitPrice,
                'discount_item' => $discItem,
                'subtotal' => $lineSubtotal,
                'profit' => $lineProfit,
            ];
        }

        if (count($preparedItems) === 0) {
            $pdo->rollBack();
            jsonResponse(['ok' => false, 'error' => 'Tidak ada item valid di keranjang'], 400);
        }

        $afterDisc = max(0, $subtotalAll - $discountAmount);
        $taxAmount = round($afterDisc * ($taxPercent / 100), 0);
        $totalAmount = $afterDisc + $taxAmount;

        if ($isHold) {
            $paymentStatus = 'hold';
            $changeAmount = 0;
            $debtAmount = 0;
            $paidAmount = 0;
        } elseif ($paymentMethod === 'tempo') {
            $paidClamped = min($paidAmount, $totalAmount);
            $debtAmount = max(0, $totalAmount - $paidClamped);
            $changeAmount = 0;
            if ($debtAmount <= 0) {
                $paymentStatus = 'lunas';
            } elseif ($paidClamped > 0) {
                $paymentStatus = 'cicilan';
            } else {
                $paymentStatus = 'belum_lunas';
            }
            $paidAmount = $paidClamped;
        } else {
            if ($paymentMethod !== 'tunai' && $paidAmount <= 0) {
                $paidAmount = $totalAmount;
            }
            if ($paidAmount < $totalAmount) {
                $pdo->rollBack();
                jsonResponse(['ok' => false, 'error' => 'Jumlah bayar kurang dari total belanja! Gunakan metode Tempo untuk kasbon.'], 400);
            }
            $changeAmount = max(0, $paidAmount - $totalAmount);
            $debtAmount = 0;
            $paymentStatus = 'lunas';
        }

        if ($resumeId > 0) {
            $invoiceNo = $pdo->prepare('SELECT invoice_number FROM transactions WHERE id = ? AND payment_status = "hold"');
            $invoiceNo->execute([$resumeId]);
            $existingInv = $invoiceNo->fetchColumn();
            if ($existingInv) {
                $invNumber = $existingInv;
                $pdo->prepare('DELETE FROM transaction_items WHERE transaction_id = ?')->execute([$resumeId]);
                $upd = $pdo->prepare('
                    UPDATE transactions SET
                      shift_id = ?, user_id = ?, customer_id = ?, customer_name = ?, price_tier = ?,
                      subtotal = ?, discount_amount = ?, tax_amount = ?, total_amount = ?, total_modal = ?,
                      paid_amount = ?, change_amount = ?, debt_amount = ?, payment_method = ?, payment_status = ?,
                      due_date = ?, notes = ?, created_at = NOW()
                    WHERE id = ?
                ');
                $upd->execute([
                    $shiftId, $userId, $customerId, $customerName, $priceTier,
                    $subtotalAll, $discountAmount, $taxAmount, $totalAmount, $totalModal,
                    $paidAmount, $changeAmount, $debtAmount, $paymentMethod, $paymentStatus,
                    $dueDate, $notes, $resumeId,
                ]);
                $txId = $resumeId;
            } else {
                $resumeId = 0;
            }
        }

        if ($resumeId === 0) {
            $invNumber = generateInvoiceNumber($pdo);
            $ins = $pdo->prepare('
                INSERT INTO transactions
                (invoice_number, shift_id, user_id, customer_id, customer_name, price_tier,
                 subtotal, discount_amount, tax_amount, total_amount, total_modal,
                 paid_amount, change_amount, debt_amount, payment_method, payment_status, due_date, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ');
            $ins->execute([
                $invNumber, $shiftId, $userId, $customerId, $customerName, $priceTier,
                $subtotalAll, $discountAmount, $taxAmount, $totalAmount, $totalModal,
                $paidAmount, $changeAmount, $debtAmount, $paymentMethod, $paymentStatus, $dueDate, $notes,
            ]);
            $txId = (int)$pdo->lastInsertId();
        }

        $itemIns = $pdo->prepare('
            INSERT INTO transaction_items
            (transaction_id, product_id, sku, product_name, unit, qty, price_mode, harga_beli, unit_price, discount_item, subtotal, profit)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $updStock = $pdo->prepare('UPDATE products SET stock = GREATEST(0, stock - ?) WHERE id = ?');

        foreach ($preparedItems as $pi) {
            $itemIns->execute([
                $txId, $pi['product_id'], $pi['sku'], $pi['product_name'], $pi['unit'],
                $pi['qty'], $pi['price_mode'], $pi['harga_beli'], $pi['unit_price'],
                $pi['discount_item'], $pi['subtotal'], $pi['profit'],
            ]);

            if (!$isHold && $pi['product_id'] && $pi['product_type'] === 'barang') {
                $before = $pi['stock_before'];
                $after = max(0, $before - $pi['qty']);
                $updStock->execute([$pi['qty'], $pi['product_id']]);
                logStockMovement($pdo, $pi['product_id'], $userId, 'sale', -$pi['qty'], $before, $after, $invNumber, 'Penjualan kasir');
            }
        }

        // Catat DP pertama ke debt_payments jika tempo & ada DP
        if (!$isHold && $paymentMethod === 'tempo' && $paidAmount > 0) {
            $pdo->prepare('
                INSERT INTO debt_payments (transaction_id, customer_id, user_id, amount, payment_method, notes)
                VALUES (?, ?, ?, ?, ?, ?)
            ')->execute([$txId, $customerId, $userId, $paidAmount, 'tunai', 'DP Awal Transaksi Tempo']);
        }

        $pdo->commit();

        // Kembalikan transaksi lengkap untuk langsung cetak struk
        $txStmt = $pdo->prepare('SELECT t.*, u.name AS cashier_name FROM transactions t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?');
        $txStmt->execute([$txId]);
        $txData = $txStmt->fetch();
        $txData['items'] = $preparedItems;

        jsonResponse([
            'ok' => true,
            'transaction' => $txData,
            'message' => $isHold ? 'Pesanan disimpan ke antrean (Hold)' : 'Transaksi berhasil disimpan!',
        ]);
    }

    if ($action === 'pay_debt') {
        $txId = (int)($body['transaction_id'] ?? 0);
        $amount = max(0, (float)($body['amount'] ?? 0));
        $methodPay = in_array(($body['payment_method'] ?? 'tunai'), ['tunai', 'qris', 'transfer'], true)
            ? $body['payment_method'] : 'tunai';
        $notes = trim((string)($body['notes'] ?? 'Pembayaran piutang'));

        if ($txId <= 0 || $amount <= 0) {
            jsonResponse(['ok' => false, 'error' => 'Nominal pembayaran tidak valid'], 400);
        }

        $pdo->beginTransaction();
        $stmt = $pdo->prepare('SELECT * FROM transactions WHERE id = ? FOR UPDATE');
        $stmt->execute([$txId]);
        $tx = $stmt->fetch();
        if (!$tx) {
            $pdo->rollBack();
            jsonResponse(['ok' => false, 'error' => 'Transaksi tidak ditemukan'], 404);
        }

        $currentDebt = (float)$tx['debt_amount'];
        $payApplied = min($amount, $currentDebt);
        $newDebt = max(0, $currentDebt - $payApplied);
        $newPaid = (float)$tx['paid_amount'] + $payApplied;
        $newStatus = $newDebt <= 0.01 ? 'lunas' : 'cicilan';

        $pdo->prepare('UPDATE transactions SET paid_amount = ?, debt_amount = ?, payment_status = ? WHERE id = ?')
            ->execute([$newPaid, $newDebt, $newStatus, $txId]);

        $pdo->prepare('
            INSERT INTO debt_payments (transaction_id, customer_id, user_id, amount, payment_method, notes)
            VALUES (?, ?, ?, ?, ?, ?)
        ')->execute([$txId, $tx['customer_id'], $userId, $payApplied, $methodPay, $notes]);

        $pdo->commit();
        jsonResponse([
            'ok' => true,
            'remaining_debt' => $newDebt,
            'payment_status' => $newStatus,
            'message' => $newStatus === 'lunas' ? 'Piutang telah LUNAS!' : 'Cicilan piutang berhasil dicatat',
        ]);
    }

    if ($action === 'void') {
        $txId = (int)($body['transaction_id'] ?? 0);
        $reason = trim((string)($body['reason'] ?? 'Pembatalan / Void transaksi'));

        $pdo->beginTransaction();
        $stmt = $pdo->prepare('SELECT * FROM transactions WHERE id = ? FOR UPDATE');
        $stmt->execute([$txId]);
        $tx = $stmt->fetch();
        if (!$tx || $tx['payment_status'] === 'void') {
            $pdo->rollBack();
            jsonResponse(['ok' => false, 'error' => 'Transaksi tidak ditemukan atau sudah dibatalkan'], 400);
        }

        if ($tx['payment_status'] !== 'hold') {
            $itemsStmt = $pdo->prepare('
                SELECT ti.*, p.product_type, p.stock
                FROM transaction_items ti
                LEFT JOIN products p ON p.id = ti.product_id
                WHERE ti.transaction_id = ?
            ');
            $itemsStmt->execute([$txId]);
            foreach ($itemsStmt->fetchAll() as $it) {
                if ($it['product_id'] && $it['product_type'] === 'barang') {
                    $before = (float)$it['stock'];
                    $after = $before + (float)$it['qty'];
                    $pdo->prepare('UPDATE products SET stock = ? WHERE id = ?')->execute([$after, $it['product_id']]);
                    logStockMovement($pdo, (int)$it['product_id'], $userId, 'void_return', (float)$it['qty'], $before, $after, $tx['invoice_number'], $reason);
                }
            }
        }

        $newNotes = trim(($tx['notes'] ? $tx['notes'] . ' | ' : '') . '[VOID: ' . $reason . ']');
        $pdo->prepare("UPDATE transactions SET payment_status = 'void', notes = ? WHERE id = ?")->execute([$newNotes, $txId]);
        $pdo->commit();

        jsonResponse(['ok' => true, 'message' => 'Transaksi dibatalkan & stok barang dikembalikan']);
    }

    if ($action === 'delete_hold') {
        $txId = (int)($body['transaction_id'] ?? 0);
        $pdo->prepare("DELETE FROM transactions WHERE id = ? AND payment_status = 'hold'")->execute([$txId]);
        jsonResponse(['ok' => true, 'message' => 'Antrean dihapus']);
    }

    jsonResponse(['ok' => false, 'error' => 'Aksi tidak dikenal'], 400);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
}
