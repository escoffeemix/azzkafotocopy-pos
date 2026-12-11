USE `db_azzkafotocopy`;

-- Buka 1 shift aktif hari ini jika belum ada
INSERT INTO `cashier_shifts` (`user_id`, `opened_at`, `opening_cash`, `expected_cash`, `notes`, `status`)
SELECT 1, CONCAT(CURDATE(), ' 07:30:00'), 200000.00, 200000.00, 'Modal laci awal pagi AZZKA FOTOCOPY', 'open'
WHERE NOT EXISTS (SELECT 1 FROM `cashier_shifts`);
