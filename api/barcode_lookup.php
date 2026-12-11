<?php
/**
 * Barcode Lookup Proxy — Cek database lokal lalu cari otomatis dari internet
 * Sumber: OpenProductsFacts, UPCitemdb, OpenFoodFacts
 */

declare(strict_types=1);
require_once __DIR__ . '/../config/database.php';

setApiHeaders();
$code = trim((string)($_GET['code'] ?? ''));
if ($code === '') {
    jsonResponse(['ok' => false, 'error' => 'Kode barcode kosong'], 400);
}

$pdo = getPDO();

// 1. Cek database lokal terlebih dahulu
$stmt = $pdo->prepare('SELECT id, sku, barcode, name, category_id, unit, harga_beli, harga_ecer, harga_grosir FROM products WHERE barcode = ? OR sku = ? LIMIT 1');
$stmt->execute([$code, $code]);
$local = $stmt->fetch();
if ($local) {
    jsonResponse([
        'ok' => true,
        'found' => true,
        'source' => 'Database Toko (Sudah Terdaftar)',
        'barcode' => $code,
        'name' => $local['name'],
        'existing_product' => $local,
    ]);
}

function httpGetJson(string $url): ?array
{
    if (!function_exists('curl_init')) {
        return null;
    }
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT => 6,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_USERAGENT => 'AzzkaFotoCopyPOS/1.0 (https://localhost)',
    ]);
    $raw = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if (!$raw || $httpCode >= 400) {
        return null;
    }
    $data = json_decode($raw, true);
    return is_array($data) ? $data : null;
}

// 2. Coba UPCitemdb (sangat lengkap untuk ATK, elektronik, barang ritel EAN-13/UPC)
$upc = httpGetJson('https://api.upcitemdb.com/prod/trial/lookup?upc=' . urlencode($code));
if ($upc && !empty($upc['items'][0]['title'])) {
    $item = $upc['items'][0];
    $title = trim((string)$item['title']);
    $brand = trim((string)($item['brand'] ?? ''));
    jsonResponse([
        'ok' => true,
        'found' => true,
        'source' => 'UPCitemdb (Internet)',
        'barcode' => $code,
        'name' => $title,
        'brand' => $brand,
    ]);
}

// 3. Coba OpenProductsFacts
$opf = httpGetJson('https://world.openproductsfacts.org/api/v2/product/' . urlencode($code) . '.json');
if ($opf && ($opf['status'] ?? 0) == 1 && !empty($opf['product']['product_name'])) {
    $p = $opf['product'];
    $name = trim(($p['brands'] ?? '') . ' ' . $p['product_name']);
    jsonResponse([
        'ok' => true,
        'found' => true,
        'source' => 'OpenProductsFacts (Internet)',
        'barcode' => $code,
        'name' => $name,
        'brand' => $p['brands'] ?? '',
    ]);
}

// 4. Coba OpenFoodFacts
$off = httpGetJson('https://world.openfoodfacts.org/api/v2/product/' . urlencode($code) . '.json');
if ($off && ($off['status'] ?? 0) == 1 && !empty($off['product']['product_name'])) {
    $p = $off['product'];
    $name = trim(($p['brands'] ?? '') . ' ' . $p['product_name']);
    jsonResponse([
        'ok' => true,
        'found' => true,
        'source' => 'OpenFoodFacts (Internet)',
        'barcode' => $code,
        'name' => $name,
        'brand' => $p['brands'] ?? '',
    ]);
}

jsonResponse([
    'ok' => true,
    'found' => false,
    'source' => null,
    'barcode' => $code,
    'name' => '',
    'message' => 'Nama barang untuk barcode ' . $code . ' tidak ditemukan di database publik. Silakan ketik/dikte nama barang.',
]);
