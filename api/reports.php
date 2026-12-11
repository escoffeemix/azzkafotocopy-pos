<?php
/**
 * Comprehensive POS Reports & Analytics API
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

setApiHeaders();
$pdo = getPDO();

try {
    $from = trim((string)($_GET['from'] ?? date('Y-m-d', strtotime('-6 days'))));
    $to = trim((string)($_GET['to'] ?? date('Y-m-d')));

    // 1. Ringkasan Omzet, Modal, Laba Kotor, Diskon
    $sumStmt = $pdo->prepare("
        SELECT
          COUNT(*) AS tx_count,
          COALESCE(SUM(subtotal), 0) AS gross_sales,
          COALESCE(SUM(discount_amount), 0) AS total_discount,
          COALESCE(SUM(tax_amount), 0) AS total_tax,
          COALESCE(SUM(total_amount), 0) AS net_revenue,
          COALESCE(SUM(total_modal), 0) AS total_hpp,
          COALESCE(SUM(total_amount - total_modal), 0) AS gross_profit,
          COALESCE(SUM(debt_amount), 0) AS outstanding_debt
        FROM transactions
        WHERE DATE(created_at) BETWEEN ? AND ?
          AND payment_status IN ('lunas', 'cicilan', 'belum_lunas')
    ");
    $sumStmt->execute([$from, $to]);
    $summary = $sumStmt->fetch() ?: [];

    // 2. Pengeluaran Operasional
    $expStmt = $pdo->prepare("
        SELECT COALESCE(SUM(amount), 0) AS total_expense
        FROM expenses
        WHERE expense_date BETWEEN ? AND ? AND entry_type = 'expense'
    ");
    $expStmt->execute([$from, $to]);
    $totalExpense = (float)$expStmt->fetchColumn();

    $summary['total_expense'] = $totalExpense;
    $summary['net_profit'] = (float)($summary['gross_profit'] ?? 0) - $totalExpense;

    // 3. Tren Harian (untuk grafik iOS-style)
    $trendStmt = $pdo->prepare("
        SELECT
          DATE(created_at) AS tx_date,
          COUNT(*) AS tx_count,
          COALESCE(SUM(total_amount), 0) AS revenue,
          COALESCE(SUM(total_amount - total_modal), 0) AS profit
        FROM transactions
        WHERE DATE(created_at) BETWEEN ? AND ?
          AND payment_status IN ('lunas', 'cicilan', 'belum_lunas')
        GROUP BY DATE(created_at)
        ORDER BY tx_date ASC
    ");
    $trendStmt->execute([$from, $to]);
    $trend = $trendStmt->fetchAll();

    // 4. Breakdown Metode Pembayaran
    $payStmt = $pdo->prepare("
        SELECT
          payment_method,
          COUNT(*) AS tx_count,
          COALESCE(SUM(total_amount), 0) AS total
        FROM transactions
        WHERE DATE(created_at) BETWEEN ? AND ?
          AND payment_status IN ('lunas', 'cicilan', 'belum_lunas')
        GROUP BY payment_method
    ");
    $payStmt->execute([$from, $to]);
    $paymentBreakdown = $payStmt->fetchAll();

    // 5. Breakdown Ecer vs Grosir
    $tierStmt = $pdo->prepare("
        SELECT
          ti.price_mode,
          COUNT(*) AS line_count,
          COALESCE(SUM(ti.qty), 0) AS total_qty,
          COALESCE(SUM(ti.subtotal), 0) AS total_sales,
          COALESCE(SUM(ti.profit), 0) AS total_profit
        FROM transaction_items ti
        INNER JOIN transactions t ON t.id = ti.transaction_id
        WHERE DATE(t.created_at) BETWEEN ? AND ?
          AND t.payment_status IN ('lunas', 'cicilan', 'belum_lunas')
        GROUP BY ti.price_mode
    ");
    $tierStmt->execute([$from, $to]);
    $tierBreakdown = $tierStmt->fetchAll();

    // 6. Top 12 Barang / Jasa Terlaris
    $topStmt = $pdo->prepare("
        SELECT
          ti.product_id,
          ti.product_name,
          ti.unit,
          COALESCE(SUM(ti.qty), 0) AS qty_sold,
          COALESCE(SUM(ti.subtotal), 0) AS revenue,
          COALESCE(SUM(ti.profit), 0) AS profit
        FROM transaction_items ti
        INNER JOIN transactions t ON t.id = ti.transaction_id
        WHERE DATE(t.created_at) BETWEEN ? AND ?
          AND t.payment_status IN ('lunas', 'cicilan', 'belum_lunas')
        GROUP BY ti.product_id, ti.product_name, ti.unit
        ORDER BY revenue DESC
        LIMIT 12
    ");
    $topStmt->execute([$from, $to]);
    $topProducts = $topStmt->fetchAll();

    // 7. Performa Kategori
    $catStmt = $pdo->prepare("
        SELECT
          COALESCE(c.name, 'Lainnya') AS category_name,
          COALESCE(c.icon, '📦') AS icon,
          COALESCE(c.color, '#111111') AS color,
          COALESCE(SUM(ti.subtotal), 0) AS revenue,
          COALESCE(SUM(ti.profit), 0) AS profit
        FROM transaction_items ti
        INNER JOIN transactions t ON t.id = ti.transaction_id
        LEFT JOIN products p ON p.id = ti.product_id
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE DATE(t.created_at) BETWEEN ? AND ?
          AND t.payment_status IN ('lunas', 'cicilan', 'belum_lunas')
        GROUP BY c.id, c.name, c.icon, c.color
        ORDER BY revenue DESC
    ");
    $catStmt->execute([$from, $to]);
    $categoryBreakdown = $catStmt->fetchAll();

    // 8. Valuasi Aset Stok Barang Fisik
    $stockVal = $pdo->query("
        SELECT
          COUNT(*) AS sku_count,
          COALESCE(SUM(CASE WHEN product_type = 'barang' THEN stock * harga_beli ELSE 0 END), 0) AS total_asset_cost,
          COALESCE(SUM(CASE WHEN product_type = 'barang' THEN stock * harga_ecer ELSE 0 END), 0) AS potential_ecer,
          COALESCE(SUM(CASE WHEN product_type = 'barang' THEN stock * harga_grosir ELSE 0 END), 0) AS potential_grosir,
          SUM(CASE WHEN product_type = 'barang' AND stock <= min_stock THEN 1 ELSE 0 END) AS low_stock_count
        FROM products
        WHERE is_active = 1
    ")->fetch() ?: [];

    jsonResponse([
        'ok' => true,
        'range' => ['from' => $from, 'to' => $to],
        'summary' => $summary,
        'trend' => $trend,
        'payment_breakdown' => $paymentBreakdown,
        'tier_breakdown' => $tierBreakdown,
        'top_products' => $topProducts,
        'category_breakdown' => $categoryBreakdown,
        'stock_valuation' => $stockVal,
    ]);
} catch (Throwable $e) {
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
}
