<?php
/**
 * Database connection & shared API helpers for AZZKA FOTOCOPY POS
 */

declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');

$hostHeader = $_SERVER['HTTP_HOST'] ?? '';
$hostNoPort = explode(':', $hostHeader)[0];
$isLocalEnv = (PHP_SAPI === 'cli')
    || (strpos($hostNoPort, 'localhost') !== false)
    || (strpos($hostNoPort, '127.0.0.1') !== false)
    || (strncmp($hostNoPort, '192.168.', 8) === 0)
    || (strncmp($hostNoPort, '10.', 3) === 0);

if ($isLocalEnv) {
    define('DB_HOST', '127.0.0.1');
    define('DB_NAME', 'db_azzkafotocopy');
    define('DB_USER', 'root');
    define('DB_PASS', '');
} else {
    // Konfigurasi Produksi InfinityFree (AZZKA FOTOCOPY)
    define('DB_HOST', 'sql213.infinityfree.com');
    define('DB_NAME', 'if0_43325508_azzkafc');
    define('DB_USER', 'if0_43325508');
    define('DB_PASS', 'QLRXQL6hri1wccB');
}

function setApiHeaders(): void
{
    ini_set('display_errors', '0');
    if (!headers_sent()) {
        header('Content-Type: application/json; charset=utf-8');
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    }
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function getPDO(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 5,
    ];

    try {
        $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
    } catch (PDOException $e) {
        jsonResponse([
            'ok' => false,
            'error' => 'Koneksi database ' . DB_NAME . ' gagal: ' . $e->getMessage(),
        ], 500);
    }

    return $pdo;
}

function jsonResponse(array $payload, int $status = 200): void
{
    if (ob_get_level() > 0 && ob_get_length()) {
        ob_clean();
    }
    setApiHeaders();
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return $_POST ?: [];
    }
    $decoded = json_decode($raw, true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
        return $_POST ?: [];
    }
    return $decoded;
}

function generateUniqueSku(PDO $pdo, string $prefix = 'AZK'): string
{
    $clean = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $prefix));
    $clean = substr($clean ?: 'AZK', 0, 5);
    for ($i = 0; $i < 10; $i++) {
        $candidate = $clean . '-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 6));
        $stmt = $pdo->prepare('SELECT id FROM products WHERE sku = ? LIMIT 1');
        $stmt->execute([$candidate]);
        if (!$stmt->fetch()) {
            return $candidate;
        }
    }
    return $clean . '-' . time();
}

function logStockMovement(
    PDO $pdo,
    int $productId,
    ?int $userId,
    string $type,
    float $qtyChange,
    float $stockBefore,
    float $stockAfter,
    ?string $refNo = null,
    ?string $notes = null
): void {
    $stmt = $pdo->prepare('
        INSERT INTO stock_movements
        (product_id, user_id, movement_type, qty_change, stock_before, stock_after, reference_no, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute([
        $productId,
        $userId,
        $type,
        $qtyChange,
        $stockBefore,
        $stockAfter,
        $refNo,
        $notes,
    ]);
}

function getLanAddresses(): array
{
    $ips = [];
    $host = gethostname();
    if ($host) {
        $resolved = gethostbynamel($host);
        if (is_array($resolved)) {
            foreach ($resolved as $ip) {
                if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) && strpos($ip, '127.') !== 0 && strpos($ip, '169.254.') !== 0) {
                    $ips[] = $ip;
                }
            }
        }
    }
    return array_values(array_unique($ips));
}

function getActiveShift(PDO $pdo): ?array
{
    $stmt = $pdo->query("
        SELECT s.*, u.name AS cashier_name, u.role AS cashier_role
        FROM cashier_shifts s
        LEFT JOIN users u ON u.id = s.user_id
        WHERE s.status = 'open'
        ORDER BY s.id DESC
        LIMIT 1
    ");
    $shift = $stmt->fetch();
    if (!$shift) {
        return null;
    }

    // Hitung ringkasan kas shift live
    $sid = (int)$shift['id'];
    $txStmt = $pdo->prepare("
        SELECT
          COALESCE(SUM(CASE WHEN payment_method = 'tunai' AND payment_status IN ('lunas','cicilan') THEN LEAST(paid_amount, total_amount) ELSE 0 END), 0) AS cash_sales,
          COALESCE(SUM(CASE WHEN payment_method IN ('qris','transfer') AND payment_status IN ('lunas','cicilan') THEN total_amount ELSE 0 END), 0) AS noncash_sales,
          COALESCE(SUM(CASE WHEN payment_status IN ('lunas','cicilan','belum_lunas') THEN total_amount ELSE 0 END), 0) AS gross_sales,
          COUNT(CASE WHEN payment_status IN ('lunas','cicilan','belum_lunas') THEN 1 END) AS tx_count
        FROM transactions
        WHERE shift_id = ? AND payment_status != 'void' AND payment_status != 'hold'
    ");
    $txStmt->execute([$sid]);
    $txSum = $txStmt->fetch() ?: [];

    $expStmt = $pdo->prepare("
        SELECT
          COALESCE(SUM(CASE WHEN entry_type = 'cash_in' THEN amount ELSE 0 END), 0) AS cash_in,
          COALESCE(SUM(CASE WHEN entry_type IN ('cash_out','expense') THEN amount ELSE 0 END), 0) AS cash_out
        FROM expenses
        WHERE shift_id = ?
    ");
    $expStmt->execute([$sid]);
    $expSum = $expStmt->fetch() ?: [];

    $opening = (float)$shift['opening_cash'];
    $cashSales = (float)($txSum['cash_sales'] ?? 0);
    $cashIn = (float)($expSum['cash_in'] ?? 0);
    $cashOut = (float)($expSum['cash_out'] ?? 0);

    $shift['cash_sales'] = $cashSales;
    $shift['noncash_sales'] = (float)($txSum['noncash_sales'] ?? 0);
    $shift['gross_sales'] = (float)($txSum['gross_sales'] ?? 0);
    $shift['tx_count'] = (int)($txSum['tx_count'] ?? 0);
    $shift['cash_in'] = $cashIn;
    $shift['cash_out'] = $cashOut;
    $shift['expected_cash_live'] = $opening + $cashSales + $cashIn - $cashOut;

    return $shift;
}
