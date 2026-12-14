<?php
declare(strict_types=1);

// Local development API using PHP's SQLite driver.
const JWT_SECRET = 'foundly-local-development-secret-change-before-sharing';
header('Content-Type: application/json; charset=utf-8');
$requestOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';
$configuredOrigins = getenv('FRONTEND_ORIGIN') ?: 'http://127.0.0.1:4173,http://localhost:4173';
$allowedOrigins = array_unique(array_merge(array_map('trim', explode(',', $configuredOrigins)), ['http://localhost:4173', 'http://127.0.0.1:4173']));
if ($requestOrigin !== '' && in_array($requestOrigin, $allowedOrigins, true)) {
  header('Access-Control-Allow-Origin: ' . $requestOrigin);
  header('Vary: Origin');
}
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

function respond(int $status, array $data = []): never {
  http_response_code($status);
  echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

function db(): PDO {
  static $pdo = null;
  if ($pdo instanceof PDO) return $pdo;
  $configPath = __DIR__ . DIRECTORY_SEPARATOR . 'config.local.php';
  $config = is_file($configPath) ? require $configPath : ['driver' => 'sqlite'];
  if (($config['driver'] ?? 'sqlite') === 'mysql') {
    $pdo = new PDO($config['dsn'], $config['user'] ?? 'root', $config['password'] ?? '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    try { $pdo->query('SELECT id FROM users LIMIT 0'); }
    catch (PDOException $error) { throw new RuntimeException('MariaDB is reachable, but the Foundly tables are missing. Import backend/schema.sql in phpMyAdmin first.', 0, $error); }
    return $pdo;
  }
  $dataDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data';
  if (!is_dir($dataDir) && !mkdir($dataDir, 0775, true) && !is_dir($dataDir)) throw new RuntimeException('Could not create the local database folder.');
  $pdo = new PDO('sqlite:' . $dataDir . DIRECTORY_SEPARATOR . 'foundly.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
  $pdo->exec('PRAGMA foreign_keys = ON');
  $statements = [
    "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', core_consent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, photo_analysis_consent INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE IF NOT EXISTS item_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, item_code TEXT, user_id INTEGER NOT NULL REFERENCES users(id), item_type TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, item_date TEXT NOT NULL, description TEXT, status TEXT NOT NULL DEFAULT 'under_review', image_path TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE IF NOT EXISTS claims (id INTEGER PRIMARY KEY AUTOINCREMENT, report_id INTEGER NOT NULL REFERENCES item_reports(id), claimant_id INTEGER NOT NULL REFERENCES users(id), ownership_details TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', reviewed_by INTEGER REFERENCES users(id), review_note TEXT, reviewed_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(report_id, claimant_id))",
    "CREATE TABLE IF NOT EXISTS audit_events (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id INTEGER, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    'CREATE INDEX IF NOT EXISTS idx_reports_public ON item_reports(item_type, status, item_date)',
    'CREATE INDEX IF NOT EXISTS idx_reports_owner ON item_reports(user_id, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_claims_review ON claims(status, created_at)',
    'CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_events(entity_type, entity_id, created_at)'
  ];
  foreach ($statements as $sql) $pdo->exec($sql);
  $columns = array_column($pdo->query('PRAGMA table_info(item_reports)')->fetchAll(), 'name');
  if (!in_array('item_code', $columns, true)) $pdo->exec('ALTER TABLE item_reports ADD COLUMN item_code TEXT');
  $missingCodes = $pdo->query('SELECT id,item_type,item_date FROM item_reports WHERE item_code IS NULL OR item_code = ""')->fetchAll();
  $updateCode = $pdo->prepare('UPDATE item_reports SET item_code = ? WHERE id = ?');
  foreach ($missingCodes as $row) {
    $prefix = $row['item_type'] === 'found' ? 'FD' : 'LS';
    $updateCode->execute([sprintf('%s-%s-%06d', $prefix, substr($row['item_date'], 0, 4), $row['id']), $row['id']]);
  }
  $pdo->exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_report_item_code ON item_reports(item_code)');
  return $pdo;
}

function body(): array {
  $value = json_decode(file_get_contents('php://input'), true);
  return is_array($value) ? $value : [];
}

function audit(PDO $pdo, ?int $actor, string $action, string $entity, ?int $id): void {
  $stmt = $pdo->prepare('INSERT INTO audit_events (actor_id, action, entity_type, entity_id) VALUES (?, ?, ?, ?)');
  $stmt->execute([$actor, $action, $entity, $id]);
}

function b64url(string $value): string { return rtrim(strtr(base64_encode($value), '+/', '-_'), '='); }
function token_for(array $user): string {
  $header = b64url(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
  $payload = b64url(json_encode($user + ['exp' => time() + 28800]));
  $signature = b64url(hash_hmac('sha256', "$header.$payload", JWT_SECRET, true));
  return "$header.$payload.$signature";
}

function current_user(PDO $pdo): array {
  $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
  if (!preg_match('/^Bearer\s+(.+)$/i', $header, $match)) respond(401, ['error' => 'Sign in is required.']);
  $parts = explode('.', $match[1]);
  if (count($parts) !== 3) respond(401, ['error' => 'Your session is invalid or expired. Please sign in again.']);
  $expected = b64url(hash_hmac('sha256', "$parts[0].$parts[1]", JWT_SECRET, true));
  if (!hash_equals($expected, $parts[2])) respond(401, ['error' => 'Your session is invalid or expired. Please sign in again.']);
  $decoded = json_decode(base64_decode(strtr($parts[1], '-_', '+/')), true);
  if (!is_array($decoded) || ($decoded['exp'] ?? 0) < time()) respond(401, ['error' => 'Your session is invalid or expired. Please sign in again.']);
  $stmt = $pdo->prepare('SELECT id, full_name AS name, email, role FROM users WHERE id = ?');
  $stmt->execute([$decoded['id'] ?? 0]);
  $user = $stmt->fetch();
  if (!$user) respond(401, ['error' => 'Account not found.']);
  return $user;
}

function require_staff(array $user): void {
  if (!in_array($user['role'], ['staff', 'admin'], true)) respond(403, ['error' => 'You do not have permission to do that.']);
}

try {
  $pdo = db();
  $method = $_SERVER['REQUEST_METHOD'];
  $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
  $input = body();

  if ($method === 'GET' && $path === '/api/health') { $pdo->query('SELECT 1'); respond(200, ['status' => 'ok', 'database' => 'connected']); }
  if ($method === 'GET' && $path === '/api/stats') {
    $since = date('Y-m-d', strtotime('-6 days'));
    $found = $pdo->prepare("SELECT COUNT(*) FROM item_reports WHERE item_type='found' AND item_date >= ? AND status <> 'rejected'"); $found->execute([$since]);
    $returned = $pdo->query("SELECT COUNT(*) FROM item_reports WHERE status='returned'")->fetchColumn();
    $waiting = $pdo->query("SELECT COUNT(*) FROM item_reports WHERE item_type='found' AND status IN ('open','possible_match')")->fetchColumn();
    respond(200, ['foundThisWeek'=>(int)$found->fetchColumn(), 'returned'=>(int)$returned, 'waiting'=>(int)$waiting]);
  }

  if ($method === 'POST' && $path === '/api/auth/register') {
    $name = trim((string)($input['name'] ?? ''));
    $email = strtolower(trim((string)($input['email'] ?? '')));
    $password = (string)($input['password'] ?? '');
    if (strlen($name) < 2 || strlen($name) > 100) respond(400, ['error' => 'Enter a name between 2 and 100 characters.']);
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 160) respond(400, ['error' => 'Enter a valid email address.']);
    if (strlen($password) < 8 || strlen($password) > 72) respond(400, ['error' => 'Password must be at least 8 characters.']);
    if (($input['privacyConsent'] ?? false) !== true) respond(400, ['error' => 'Consent to the account and report data notice is required.']);
    $stmt = $pdo->prepare('INSERT INTO users (full_name, email, password_hash, core_consent_at, photo_analysis_consent) VALUES (?, ?, ?, CURRENT_TIMESTAMP, ?)');
    $stmt->execute([$name, $email, password_hash($password, PASSWORD_BCRYPT), !empty($input['imageConsent'])]);
    respond(201, ['user' => ['id' => (int)$pdo->lastInsertId(), 'name' => $name, 'email' => $email, 'role' => 'member']]);
  }

  if ($method === 'POST' && $path === '/api/auth/login') {
    $email = strtolower(trim((string)($input['email'] ?? '')));
    $password = (string)($input['password'] ?? '');
    $stmt = $pdo->prepare('SELECT id, full_name AS name, email, password_hash, role FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) respond(401, ['error' => 'Email or password is incorrect.']);
    $public = ['id' => (int)$user['id'], 'name' => $user['name'], 'email' => $user['email'], 'role' => $user['role']];
    audit($pdo, $public['id'], 'account.login', 'user', $public['id']);
    respond(200, ['token' => token_for($public), 'user' => $public]);
  }

  if ($method === 'GET' && $path === '/api/auth/me') { respond(200, ['user' => current_user($pdo)]); }
  if ($method === 'GET' && $path === '/api/me') { respond(200, ['user' => current_user($pdo)]); }

  if ($path === '/api/reports' && $method === 'GET') {
    $type = in_array($_GET['type'] ?? 'found', ['lost', 'found'], true) ? ($_GET['type'] ?? 'found') : 'found';
    $q = substr(trim((string)($_GET['q'] ?? '')), 0, 80);
    $category = trim((string)($_GET['category'] ?? ''));
    $sql = "SELECT id, item_code AS itemCode, item_type AS type, category, title, location, item_date AS date, description, status, created_at AS createdAt FROM item_reports WHERE item_type = ? AND status IN ('open','under_review','possible_match') AND (? = '' OR title LIKE ? OR description LIKE ? OR location LIKE ?) AND (? = '' OR category = ?) ORDER BY item_date DESC, created_at DESC LIMIT 100";
    $like = "%$q%";
    $stmt = $pdo->prepare($sql); $stmt->execute([$type, $q, $like, $like, $like, $category, $category]);
    respond(200, ['reports' => $stmt->fetchAll()]);
  }

  if (str_starts_with($path, '/api/reports')) {
    $user = current_user($pdo);
    if ($method === 'GET' && $path === '/api/reports/mine') {
      $stmt = $pdo->prepare('SELECT id, item_code AS itemCode, user_id AS userId, item_type AS type, category, title, location, item_date AS date, description, status, created_at AS createdAt FROM item_reports WHERE user_id = ? ORDER BY created_at DESC');
      $stmt->execute([$user['id']]); respond(200, ['reports' => $stmt->fetchAll()]);
    }
    if ($method === 'GET' && $path === '/api/reports/queue') {
      require_staff($user);
      $stmt = $pdo->query("SELECT r.id, r.item_code AS itemCode, r.user_id AS userId, r.item_type AS type, r.category, r.title, r.location, r.item_date AS date, r.description, r.status, r.created_at AS createdAt, u.full_name AS reporterName, u.email AS reporterEmail FROM item_reports r JOIN users u ON u.id = r.user_id WHERE r.status IN ('under_review','open','possible_match') ORDER BY r.created_at ASC");
      respond(200, ['reports' => $stmt->fetchAll()]);
    }
    if ($method === 'POST' && $path === '/api/reports') {
      $categories = ['Bottles','Electronics','ID cards','Bags','Keys','Personal items','School supplies','Other'];
      $date = DateTime::createFromFormat('!Y-m-d', (string)($input['date'] ?? ''));
      $type = $input['type'] ?? '';
      $category = $input['category'] ?? '';
      $title = trim((string)($input['title'] ?? ''));
      $location = trim((string)($input['location'] ?? ''));
      $description = trim((string)($input['description'] ?? ''));
      if (!in_array($type, ['lost','found'], true) || !in_array($category, $categories, true) || strlen($title) < 1 || strlen($title) > 70 || strlen($location) < 1 || strlen($location) > 120 || !$date || $date->format('Y-m-d') !== ($input['date'] ?? '') || strlen($description) > 400) respond(400, ['error' => 'Check the item type, category, name, location, date, and description.']);
      $stmt = $pdo->prepare('INSERT INTO item_reports (user_id,item_type,category,title,location,item_date,description,status) VALUES (?,?,?,?,?,?,?,?)');
      $stmt->execute([$user['id'],$type,$category,$title,$location,$date->format('Y-m-d'),$description ?: null,$type === 'found' ? 'open' : 'under_review']);
      $id = (int)$pdo->lastInsertId();
      $itemCode = sprintf('%s-%s-%06d', $type === 'found' ? 'FD' : 'LS', $date->format('Y'), $id);
      $pdo->prepare('UPDATE item_reports SET item_code = ? WHERE id = ?')->execute([$itemCode, $id]);
      audit($pdo,(int)$user['id'],'report.created','item_report',$id);
      respond(201, ['report' => ['id' => $id, 'itemCode' => $itemCode, 'type' => $type, 'category' => $category, 'title' => $title, 'location' => $location, 'date' => $date->format('Y-m-d'), 'description' => $description, 'status' => $type === 'found' ? 'open' : 'under_review']]);
    }
    if (preg_match('#^/api/reports/(\d+)/status$#', $path, $m) && $method === 'PATCH') {
      require_staff($user); $allowed = ['open','under_review','possible_match','claimed','returned','closed','rejected'];
      if (!in_array($input['status'] ?? '', $allowed, true)) respond(400, ['error' => 'That report status is not supported.']);
      $stmt = $pdo->prepare('UPDATE item_reports SET status = ? WHERE id = ?'); $stmt->execute([$input['status'], $m[1]]);
      if (!$stmt->rowCount()) { $check = $pdo->prepare('SELECT id FROM item_reports WHERE id = ?'); $check->execute([$m[1]]); if (!$check->fetch()) respond(404, ['error' => 'Report not found.']); }
      audit($pdo,(int)$user['id'],'report.status_changed','item_report',(int)$m[1]); respond(200, ['message' => 'Report status updated.']);
    }
    if (preg_match('#^/api/reports/(\d+)$#', $path, $m) && $method === 'DELETE') {
      $stmt = $pdo->prepare("DELETE FROM item_reports WHERE id = ? AND user_id = ? AND status IN ('under_review','open')"); $stmt->execute([$m[1],$user['id']]);
      if (!$stmt->rowCount()) respond(404, ['error' => 'Report not found or it can no longer be removed.']);
      audit($pdo,(int)$user['id'],'report.deleted','item_report',(int)$m[1]); respond(204);
    }
  }

  if (str_starts_with($path, '/api/claims')) {
    $user = current_user($pdo);
    if ($method === 'GET' && $path === '/api/claims/mine') {
      $stmt = $pdo->prepare('SELECT c.id,c.report_id AS reportId,r.item_code AS itemCode,r.title,r.location,c.ownership_details AS ownershipDetails,c.status,c.review_note AS reviewNote,c.created_at AS createdAt FROM claims c JOIN item_reports r ON r.id=c.report_id WHERE c.claimant_id=? ORDER BY c.created_at DESC');
      $stmt->execute([$user['id']]); respond(200, ['claims' => $stmt->fetchAll()]);
    }
    if ($method === 'GET' && $path === '/api/claims/queue') {
      require_staff($user); $stmt = $pdo->query("SELECT c.id,c.report_id AS reportId,r.item_code AS itemCode,r.title,r.location,c.ownership_details AS ownershipDetails,c.status,c.created_at AS createdAt,u.full_name AS claimantName,u.email AS claimantEmail FROM claims c JOIN item_reports r ON r.id=c.report_id JOIN users u ON u.id=c.claimant_id WHERE c.status IN ('pending','under_review') ORDER BY c.created_at ASC");
      respond(200, ['claims' => $stmt->fetchAll()]);
    }
    if ($method === 'POST' && $path === '/api/claims') {
      $reportId = filter_var($input['reportId'] ?? null, FILTER_VALIDATE_INT); $details = trim((string)($input['ownershipDetails'] ?? ''));
      if (!$reportId || strlen($details) < 10 || strlen($details) > 500) respond(400, ['error' => 'Choose an item and provide ownership details between 10 and 500 characters.']);
      $check = $pdo->prepare("SELECT id FROM item_reports WHERE id=? AND item_type='found' AND status IN ('open','possible_match')"); $check->execute([$reportId]);
      if (!$check->fetch()) respond(404, ['error' => 'That found item is not available for a claim.']);
      $stmt = $pdo->prepare('INSERT INTO claims (report_id,claimant_id,ownership_details) VALUES (?,?,?)'); $stmt->execute([$reportId,$user['id'],$details]);
      $id = (int)$pdo->lastInsertId(); audit($pdo,(int)$user['id'],'claim.created','claim',$id); $item=$pdo->prepare('SELECT item_code FROM item_reports WHERE id=?'); $item->execute([$reportId]); respond(201,['claim'=>['id'=>$id,'reportId'=>$reportId,'itemCode'=>$item->fetchColumn(),'status'=>'pending']]);
    }
    if (preg_match('#^/api/claims/(\d+)/review$#', $path, $m) && $method === 'PATCH') {
      require_staff($user); $allowed=['under_review','approved','declined','pickup_arranged','completed']; $status=$input['status']??''; $note=trim((string)($input['note']??''));
      if (!in_array($status,$allowed,true) || strlen($note)>500) respond(400,['error'=>'Check the review status and note.']);
      $stmt=$pdo->prepare('UPDATE claims SET status=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?'); $stmt->execute([$status,$note?:null,$user['id'],$m[1]]);
      if (!$stmt->rowCount()) { $check=$pdo->prepare('SELECT id FROM claims WHERE id=?'); $check->execute([$m[1]]); if (!$check->fetch()) respond(404,['error'=>'Claim not found.']); }
      audit($pdo,(int)$user['id'],'claim.reviewed','claim',(int)$m[1]); respond(200,['message'=>'Claim review saved. Staff must verify ownership and arrange supervised pickup.']);
    }
  }

  respond(404, ['error' => 'That API route was not found.']);
} catch (PDOException $error) {
  error_log($error->getMessage());
  if ((string)$error->getCode() === '23000' || str_contains($error->getMessage(), 'UNIQUE constraint failed')) respond(409, ['error' => 'That record already exists.']);
  respond(503, ['error' => 'The local database is unavailable.']);
} catch (Throwable $error) {
  error_log((string)$error);
  respond(500, ['error' => 'Something went wrong. Please try again.']);
}
