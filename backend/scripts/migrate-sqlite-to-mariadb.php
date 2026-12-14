<?php
declare(strict_types=1);

$root = dirname(__DIR__);
$configPath = $root . '/php-api/config.local.php';
$sqlitePath = $root . '/data/foundly.sqlite';
if (!is_file($configPath)) { fwrite(STDERR, "Create backend/php-api/config.local.php from config.example.php first.\n"); exit(1); }
$config = require $configPath;
if (($config['driver'] ?? '') !== 'mysql') { fwrite(STDERR, "Set driver to mysql in config.local.php first.\n"); exit(1); }
if (!is_file($sqlitePath)) { fwrite(STDERR, "No SQLite database found at backend/data/foundly.sqlite.\n"); exit(1); }

try {
  $source = new PDO('sqlite:' . $sqlitePath, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
  $source->exec('PRAGMA foreign_keys = ON');
  $target = new PDO($config['dsn'], $config['user'] ?? 'root', $config['password'] ?? '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);

  $reportColumns = array_column($source->query('PRAGMA table_info(item_reports)')->fetchAll(), 'name');
  if (!in_array('item_code', $reportColumns, true)) $source->exec('ALTER TABLE item_reports ADD COLUMN item_code TEXT');
  $source->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_report_item_code ON item_reports(item_code)');
  $missing = $source->query("SELECT id,item_type,item_date FROM item_reports WHERE item_code IS NULL OR item_code = ''")->fetchAll();
  $codeUpdate = $source->prepare('UPDATE item_reports SET item_code = ? WHERE id = ?');
  foreach ($missing as $row) {
    $prefix = $row['item_type'] === 'found' ? 'FD' : 'LS';
    $codeUpdate->execute([sprintf('%s-%s-%06d', $prefix, substr($row['item_date'], 0, 4), $row['id']), $row['id']]);
  }

  $tables = ['users', 'item_reports', 'claims', 'audit_events'];
  foreach ($tables as $table) {
    $count = (int)$target->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
    if ($count !== 0) throw new RuntimeException("Target table `$table` is not empty. Migration stopped to avoid duplicate or overwritten records.");
  }

  $columns = [
    'users' => ['id','full_name','email','password_hash','role','core_consent_at','photo_analysis_consent','created_at','updated_at'],
    'item_reports' => ['id','item_code','user_id','item_type','category','title','location','item_date','description','status','image_path','created_at','updated_at'],
    'claims' => ['id','report_id','claimant_id','ownership_details','status','reviewed_by','review_note','reviewed_at','created_at','updated_at'],
    'audit_events' => ['id','actor_id','action','entity_type','entity_id','created_at']
  ];

  $target->beginTransaction();
  foreach ($tables as $table) {
    $names = $columns[$table];
    $quoted = implode(',', array_map(static fn($name) => "`$name`", $names));
    $marks = implode(',', array_fill(0, count($names), '?'));
    $insert = $target->prepare("INSERT INTO `$table` ($quoted) VALUES ($marks)");
    foreach ($source->query("SELECT $quoted FROM `$table`") as $row) {
      $insert->execute(array_values($row));
    }
  }
  $target->commit();
  foreach ($tables as $table) {
    $next = (int)$target->query("SELECT COALESCE(MAX(id),0)+1 FROM `$table`")->fetchColumn();
    $target->exec("ALTER TABLE `$table` AUTO_INCREMENT = $next");
  }
  foreach ($tables as $table) {
    $count = (int)$target->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
    echo "$table: $count row(s) copied\n";
  }
  echo "Migration complete. The SQLite source was left unchanged.\n";
} catch (Throwable $error) {
  if (isset($target) && $target->inTransaction()) $target->rollBack();
  fwrite(STDERR, "Migration failed: " . $error->getMessage() . "\n");
  exit(1);
}
