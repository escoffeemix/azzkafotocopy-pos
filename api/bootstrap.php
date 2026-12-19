<?php
/**
 * Bootstrap initial state for AZZKA FOTOCOPY POS
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

setApiHeaders();
$pdo = getPDO();

try {
    $settings = $pdo->query('SELECT * FROM store_settings WHERE id = 1 LIMIT 1')->fetch();
    if (!$settings) {
        $settings = [
            'id' => 1,
            'store_name' => 'AZZKA FOTOCOPY',
            'store_address' => 'Pusat Fotocopy, Percetakan & ATK',
            'store_phone' => '0812-0000-0000',
            'store_tagline' => 'Fotocopy, Percetakan & Alat Tulis Kantor',
            'receipt_footer' => 'Terima kasih telah berbelanja di AZZKA FOTOCOPY!',
            'paper_size' => '58mm',
            'show_logo' => 1,
            'auto_print' => 0,
            'tax_percent' => 0,
            'default_price_mode' => 'auto',
            'logo_path' => 'assets/img/logo-brand.png',
        ];
    } elseif (empty($settings['logo_path']) || strpos((string)$settings['logo_path'], 'logo-aa') !== false || $settings['logo_path'] === 'assets/img/logo-azzka.png') {
        $settings['logo_path'] = 'assets/img/logo-brand.png';
    }

    $categories = $pdo->query('SELECT * FROM categories ORDER BY sort_order ASC, id ASC')->fetchAll();

    $products = $pdo->query("
        SELECT p.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.is_active = 1
        ORDER BY p.is_favorite DESC, c.sort_order ASC, p.name ASC
    ")->fetchAll();

    $customers = $pdo->query("
        SELECT c.*,
          COALESCE((
            SELECT SUM(t.debt_amount)
            FROM transactions t
            WHERE t.customer_id = c.id AND t.payment_status IN ('cicilan', 'belum_lunas')
          ), 0) AS total_debt
        FROM customers c
        ORDER BY c.id = 1 DESC, c.name ASC
    ")->fetchAll();

    $suppliers = $pdo->query('SELECT * FROM suppliers ORDER BY name ASC')->fetchAll();

    $users = $pdo->query('SELECT id, name, username, role, is_active FROM users WHERE is_active = 1 ORDER BY id ASC')->fetchAll();

    $activeShift = getActiveShift($pdo);

    $holdCount = (int)$pdo->query("SELECT COUNT(*) FROM transactions WHERE payment_status = 'hold'")->fetchColumn();

    $today = date('Y-m-d');
    $todayStmt = $pdo->prepare("
        SELECT
          COUNT(*) AS tx_count,
          COALESCE(SUM(total_amount), 0) AS revenue,
          COALESCE(SUM(total_amount - total_modal), 0) AS gross_profit
        FROM transactions
        WHERE DATE(created_at) = ? AND payment_status IN ('lunas', 'cicilan', 'belum_lunas')
    ");
    $todayStmt->execute([$today]);
    $todayStats = $todayStmt->fetch() ?: ['tx_count' => 0, 'revenue' => 0, 'gross_profit' => 0];

    $expStmt = $pdo->prepare("
        SELECT COALESCE(SUM(amount), 0) AS total_expense
        FROM expenses
        WHERE expense_date = ? AND entry_type = 'expense'
    ");
    $expStmt->execute([$today]);
    $todayExpense = (float)$expStmt->fetchColumn();

    $totalReceivable = (float)$pdo->query("
        SELECT COALESCE(SUM(debt_amount), 0)
        FROM transactions
        WHERE payment_status IN ('cicilan', 'belum_lunas')
    ")->fetchColumn();

    $lowStock = $pdo->query("
        SELECT id, sku, name, stock, min_stock, unit
        FROM products
        WHERE is_active = 1 AND product_type = 'barang' AND stock <= min_stock
        ORDER BY stock ASC, name ASC
        LIMIT 30
    ")->fetchAll();

    jsonResponse([
        'ok' => true,
        'server_time' => date('Y-m-d H:i:s'),
        'lan_ips' => getLanAddresses(),
        'settings' => $settings,
        'categories' => $categories,
        'products' => $products,
        'customers' => $customers,
        'suppliers' => $suppliers,
        'users' => $users,
        'active_shift' => $activeShift,
        'hold_count' => $holdCount,
        'low_stock_products' => $lowStock,
        'dashboard_today' => [
            'tx_count' => (int)$todayStats['tx_count'],
            'revenue' => (float)$todayStats['revenue'],
            'gross_profit' => (float)$todayStats['gross_profit'],
            'expenses' => $todayExpense,
            'net_profit' => (float)$todayStats['gross_profit'] - $todayExpense,
            'total_receivable' => $totalReceivable,
            'low_stock_count' => count($lowStock),
        ],
    ]);
} catch (Throwable $e) {
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
}
