<?php
/**
 * Cashier / User authentication (PIN switch) & user management
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

setApiHeaders();
$pdo = getPDO();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

try {
    if ($method === 'GET') {
        $users = $pdo->query('SELECT id, name, username, role, is_active, created_at FROM users ORDER BY id ASC')->fetchAll();
        jsonResponse(['ok' => true, 'users' => $users]);
    }

    $body = getJsonBody();
    $action = $body['action'] ?? 'login_pin';

    if ($action === 'login_pin') {
        $userId = isset($body['user_id']) ? (int)$body['user_id'] : 0;
        $pin = trim((string)($body['pin_code'] ?? ''));
        if ($pin === '') {
            jsonResponse(['ok' => false, 'error' => 'PIN kasir wajib diisi'], 400);
        }

        if ($userId > 0) {
            $stmt = $pdo->prepare('SELECT id, name, username, role, pin_code FROM users WHERE id = ? AND is_active = 1 LIMIT 1');
            $stmt->execute([$userId]);
        } else {
            $stmt = $pdo->prepare('SELECT id, name, username, role, pin_code FROM users WHERE pin_code = ? AND is_active = 1 LIMIT 1');
            $stmt->execute([$pin]);
        }
        $user = $stmt->fetch();
        if (!$user || $user['pin_code'] !== $pin) {
            jsonResponse(['ok' => false, 'error' => 'PIN salah atau akun tidak aktif'], 401);
        }

        unset($user['pin_code']);
        jsonResponse(['ok' => true, 'user' => $user]);
    }

    if ($action === 'create_user') {
        $name = trim((string)($body['name'] ?? ''));
        $username = trim((string)($body['username'] ?? ''));
        $pin = trim((string)($body['pin_code'] ?? ''));
        $role = in_array(($body['role'] ?? 'kasir'), ['owner', 'admin', 'kasir'], true) ? $body['role'] : 'kasir';

        if ($name === '' || $username === '' || strlen($pin) < 4) {
            jsonResponse(['ok' => false, 'error' => 'Nama, username, dan PIN (min 4 digit) wajib diisi'], 400);
        }

        $stmt = $pdo->prepare('INSERT INTO users (name, username, pin_code, role, is_active) VALUES (?, ?, ?, ?, 1)');
        $stmt->execute([$name, $username, $pin, $role]);
        jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId(), 'message' => 'Pengguna berhasil ditambahkan']);
    }

    if ($action === 'update_user') {
        $id = (int)($body['id'] ?? 0);
        if ($id <= 0) {
            jsonResponse(['ok' => false, 'error' => 'ID pengguna tidak valid'], 400);
        }
        $name = trim((string)($body['name'] ?? ''));
        $role = in_array(($body['role'] ?? 'kasir'), ['owner', 'admin', 'kasir'], true) ? $body['role'] : 'kasir';
        $isActive = isset($body['is_active']) ? (int)(bool)$body['is_active'] : 1;
        $pin = trim((string)($body['pin_code'] ?? ''));

        if ($pin !== '') {
            $stmt = $pdo->prepare('UPDATE users SET name = ?, role = ?, is_active = ?, pin_code = ? WHERE id = ?');
            $stmt->execute([$name, $role, $isActive, $pin, $id]);
        } else {
            $stmt = $pdo->prepare('UPDATE users SET name = ?, role = ?, is_active = ? WHERE id = ?');
            $stmt->execute([$name, $role, $isActive, $id]);
        }
        jsonResponse(['ok' => true, 'message' => 'Data pengguna diperbarui']);
    }

    jsonResponse(['ok' => false, 'error' => 'Aksi tidak dikenal'], 400);
} catch (Throwable $e) {
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 500);
}
