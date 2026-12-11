<?php
/**
 * Cashier Shifts, Cash Drawer In/Out, & Operational Expenses API
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

setApiHeaders();
$pdo = getPDO();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    if ($method === 'GET') {
        $activeShift = getActiveShift($pdo);
        $shifts = $pdo->query("
            SELECT s.*, u.name AS cashier_name
            FROM cashier_shifts s
            LEFT JOIN users u ON u.id = s.user_id
            ORDER BY s.id DESC
            LIMIT 30
        ")->fetchAll();

        $from = trim((string)($_GET['from'] ?? date('Y-m-01')));
        $to = trim((string)($_GET['to'] ?? date('Y-m-d')));
        $expStmt = $pdo->prepare("
            SELECT e.*, u.name AS user_name
            FROM expenses e
            LEFT JOIN users u ON u.id = e.user_id
            WHERE e.expense_date BETWEEN ? AND ?
            ORDER BY e.id DESC
            LIMIT 120
        ");
        $expStmt->execute([$from, $to]);

        jsonResponse([
            'ok' => true,
            'active_shift' => $activeShift,
            'shifts' => $shifts,
            'expenses' => $expStmt->fetchAll(),
        ]);
    }

    $body = getJsonBody();
    $action = $body['action'] ?? '';
    $userId = (int)($body['user_id'] ?? 1);

    if ($action === 'open_shift') {
        $existing = getActiveShift($pdo);
        if ($existing) {
            jsonResponse(['ok' => false, 'error' => 'Masih ada shift kasir yang sedang berjalan! Tutup shift lama dulu.'], 400);
        }
        $openingCash = max(0, (float)($body['opening_cash'] ?? 0));
        $notes = trim((string)($body['notes'] ?? 'Buka laci kasir'));

        $stmt = $pdo->prepare("
            INSERT INTO cashier_shifts (user_id, opened_at, opening_cash, expected_cash, notes, status)
            VALUES (?, NOW(), ?, ?, ?, 'open')
        ");
        $stmt->execute([$userId, $openingCash, $openingCash, $notes]);
        jsonResponse(['ok' => true, 'active_shift' => getActiveShift($pdo), 'message' => 'Shift kasir berhasil dibuka!']);
    }

    if ($action === 'close_shift') {
        $active = getActiveShift($pdo);
        if (!$active) {
            jsonResponse(['ok' => false, 'error' => 'Tidak ada shift aktif untuk ditutup'], 400);
        }
        $actualCash = max(0, (float)($body['actual_cash'] ?? 0));
        $expected = (float)$active['expected_cash_live'];
        $diff = $actualCash - $expected;
        $notes = trim((string)($body['notes'] ?? $active['notes'] ?? ''));

        $stmt = $pdo->prepare("
            UPDATE cashier_shifts
            SET closed_at = NOW(), expected_cash = ?, actual_cash = ?, cash_difference = ?, notes = ?, status = 'closed'
            WHERE id = ?
        ");
        $stmt->execute([$expected, $actualCash, $diff, $notes, $active['id']]);
        jsonResponse(['ok' => true, 'expected_cash' => $expected, 'actual_cash' => $actualCash, 'difference' => $diff, 'message' => 'Shift kasir telah ditutup & direkap!']);
    }

    if ($action === 'add_expense') {
        $entryType = in_array(($body['entry_type'] ?? 'expense'), ['expense', 'cash_in', 'cash_out'], true)
            ? $body['entry_type'] : 'expense';
        $category = trim((string)($body['category'] ?? 'Operasional')) ?: 'Operasional';
        $title = trim((string)($body['title'] ?? ''));
        $amount = max(0, (float)($body['amount'] ?? 0));
        $notes = trim((string)($body['notes'] ?? '')) ?: null;
        $expDate = !empty($body['expense_date']) ? $body['expense_date'] : date('Y-m-d');

        if ($title === '' || $amount <= 0) {
            jsonResponse(['ok' => false, 'error' => 'Judul dan nominal wajib diisi'], 400);
        }

        $active = getActiveShift($pdo);
        $shiftId = $active ? (int)$active['id'] : null;

        $stmt = $pdo->prepare('
            INSERT INTO expenses (shift_id, user_id, entry_type, category, title, amount, notes, expense_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $stmt->execute([$shiftId, $userId, $entryType, $category, $title, $amount, $notes, $expDate]);
        jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId(), 'message' => 'Catatan kas / pengeluaran berhasil disimpan']);
    }

    if ($action === 'delete_expense') {
        $id = (int)($body['id'] ?? 0);
        $pdo->prepare('DELETE FROM expenses WHERE id = ?')->execute([$id]);
        jsonResponse(['ok' => true, 'message' => 'Catatan dihapus']);
    }

    jsonResponse(['ok' => false, 'error' => 'Aksi tidak dikenal'], 400);
} catch (Throwable $e) {
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
}
