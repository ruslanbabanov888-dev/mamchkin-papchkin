import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "https://hfjfjmkvqdqmdkcdeoxj.supabase.co";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VK_APP_ID = Deno.env.get("VK_APP_ID") ?? "";
const VK_LAUNCH_SECRET = Deno.env.get("VK_LAUNCH_SECRET") ?? "";
const BUCKET = "vk-book-transfers";
const MAX_BYTES = 50 * 1024 * 1024;
const TTL_MS = 10 * 60 * 1000;
const ALLOWED_ORIGINS = new Set([
  "https://ruslanbabanov888-dev.github.io",
  "https://vk.com",
  "https://m.vk.com",
  "https://vk.ru",
  "https://m.vk.ru",
]);

function json(body: unknown, status = 200, origin = "") {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "POST, OPTIONS";
    headers["access-control-allow-headers"] = "content-type, x-vk-launch-params, x-file-name, x-cleanup-token";
    headers["access-control-max-age"] = "600";
    headers["vary"] = "Origin";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

function encodeQueryValue(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, "+");
}

async function verifyLaunchParams(raw: string): Promise<number | null> {
  if (!VK_APP_ID || !VK_LAUNCH_SECRET || !raw || raw.length > 8192) return null;
  const p = new URLSearchParams(raw);
  const signature = p.get("sign") ?? "";
  const appId = p.get("vk_app_id") ?? "";
  const userId = Number(p.get("vk_user_id") ?? 0);
  const ts = Number(p.get("vk_ts") ?? 0);
  const now = Math.floor(Date.now() / 1000);
  if (!signature || appId !== VK_APP_ID || !Number.isSafeInteger(userId) || userId <= 0 ||
      !Number.isInteger(ts) || ts <= 0 || ts > now + 60 || now - ts > 3600) return null;
  const entries = Array.from(p.entries()).filter(([k]) => k.startsWith("vk_")).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) return null;
  const canonical = entries.map(([k, v]) => k + "=" + encodeQueryValue(v)).join("&");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(VK_LAUNCH_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical)));
  let binary = "";
  for (const b of digest) binary += String.fromCharCode(b);
  const expected = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return safeEqual(expected, signature) ? userId : null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, b => b.toString(16).padStart(2, "0")).join("");
}

async function rpc(name: string, args: Record<string, unknown>): Promise<any> {
  if (!SERVICE_ROLE_KEY) throw new Error("transfer_backend_not_configured");
  const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: SERVICE_ROLE_KEY,
      authorization: "Bearer " + SERVICE_ROLE_KEY,
      "content-type": "application/json",
      "cache-control": "no-store",
    },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw new Error("transfer_database_error");
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function storageHeaders() {
  return {
    apikey: SERVICE_ROLE_KEY,
    authorization: "Bearer " + SERVICE_ROLE_KEY,
  };
}

async function deleteStorageObjects(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const response = await fetch(SUPABASE_URL + "/storage/v1/object/" + BUCKET, {
    method: "DELETE",
    headers: { ...storageHeaders(), "content-type": "application/json" },
    body: JSON.stringify({ prefixes: paths }),
  });
  if (!response.ok) throw new Error("transfer_storage_delete_failed");
}

function safeFileName(raw: string): string {
  let value = "Семейная-книга.html";
  try { value = decodeURIComponent(raw || value); } catch { value = raw || value; }
  value = Array.from(value, ch => { const code = ch.charCodeAt(0); return "/\\:*?\"<>|".includes(ch) || code < 32 || code === 127 ? "-" : ch; }).join("").trim().slice(0, 120);
  if (!value) value = "Семейная-книга.html";
  if (!value.toLowerCase().endsWith(".html") && !value.toLowerCase().endsWith(".htm")) value += ".html";
  return value;
}

function disposition(fileName: string): string {
  const ascii = Array.from(fileName, ch => {
    const code = ch.charCodeAt(0);
    return code >= 32 && code <= 126 && ch !== '"' && ch !== "\\\\" ? ch : "_";
  }).join("");
  return 'attachment; filename="' + ascii + '"; filename*=UTF-8\'\'' + encodeURIComponent(fileName);
}

async function createTransfer(req: Request, origin: string): Promise<Response> {
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "origin_not_allowed" }, 403, origin);
  const launchParams = req.headers.get("x-vk-launch-params") ?? "";
  const vkUserId = await verifyLaunchParams(launchParams);
  if (!vkUserId) return json({ error: "vk_authorization_failed" }, 401, origin);

  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BYTES) return json({ error: "book_too_large", maxBytes: MAX_BYTES }, 413, origin);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.byteLength > MAX_BYTES) return json({ error: "book_too_large_or_empty", maxBytes: MAX_BYTES }, 413, origin);
  const preview = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 512))).toLowerCase();
  if (!preview.includes("<html")) return json({ error: "invalid_html_book" }, 400, origin);

  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(tokenBytes, b => b.toString(16).padStart(2, "0")).join("");
  const tokenHash = await sha256Hex(token);
  const objectPath = token + ".html";
  const fileName = safeFileName(req.headers.get("x-file-name") ?? "");
  const expiresAt = new Date(Date.now() + TTL_MS).toISOString();

  const upload = await fetch(SUPABASE_URL + "/storage/v1/object/" + BUCKET + "/" + objectPath, {
    method: "POST",
    headers: {
      ...storageHeaders(),
      "content-type": "text/html; charset=utf-8",
      "cache-control": "0",
      "x-upsert": "false",
    },
    body: bytes,
  });
  if (!upload.ok) return json({ error: "temporary_upload_failed" }, 502, origin);

  try {
    await rpc("create_vk_book_export", {
      p_token_hash: tokenHash,
      p_vk_user_id: vkUserId,
      p_object_path: objectPath,
      p_file_name: fileName,
      p_expires_at: expiresAt,
    });
  } catch {
    await deleteStorageObjects([objectPath]).catch(() => undefined);
    return json({ error: "temporary_link_creation_failed" }, 503, origin);
  }

  return json({
    ok: true,
    downloadUrl: SUPABASE_URL + "/functions/v1/vk-book-transfer?token=" + token,
    expiresAt,
    expiresInSeconds: 600,
  }, 200, origin);
}

async function downloadTransfer(token: string): Promise<Response> {
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response("Ссылка недействительна или уже использована.", { status: 404 });
  const tokenHash = await sha256Hex(token);
  const rows = await rpc("get_vk_book_export", { p_token_hash: tokenHash });
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.object_path || !row?.file_name) {
    return new Response("Ссылка истекла или уже использована. Вернитесь в игру и создайте новую.", {
      status: 410, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }

  const stored = await fetch(SUPABASE_URL + "/storage/v1/object/" + BUCKET + "/" + row.object_path, {
    headers: storageHeaders(),
    cache: "no-store",
  });
  if (!stored.ok) return new Response("Временный файл уже недоступен. Создайте новую ссылку в игре.", { status: 410 });

  const bytes = await stored.arrayBuffer();
  const consumed = await rpc("consume_vk_book_export", { p_token_hash: tokenHash });
  const consumedRow = Array.isArray(consumed) ? consumed[0] : null;
  if (!consumedRow) {
    return new Response("Эта ссылка уже была использована.", { status: 410, headers: { "cache-control": "no-store" } });
  }
  await deleteStorageObjects([consumedRow.object_path]).catch(() => undefined);

  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": disposition(consumedRow.file_name),
      "content-length": String(bytes.byteLength),
      "cache-control": "no-store, private, max-age=0",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    },
  });
}

async function cleanupExpired(req: Request): Promise<Response> {
  const supplied = req.headers.get("x-cleanup-token") ?? "";
  if (supplied.length < 40) return json({ error: "unauthorized" }, 401);
  const valid = await rpc("verify_vk_book_cleanup_token", { p_token: supplied });
  if (valid !== true) return json({ error: "unauthorized" }, 401);

  const rows = await rpc("list_expired_vk_book_exports", {});
  const expired = Array.isArray(rows) ? rows : [];
  if (!expired.length) return json({ ok: true, removed: 0 });
  const paths = expired.map((row: any) => String(row.object_path)).filter((path: string) => path.endsWith(".html") && /^[0-9a-f]{64}$/.test(path.slice(0, -5)));
  await deleteStorageObjects(paths);
  const hashes = expired.map((row: any) => String(row.token_hash)).filter((hash: string) => /^[0-9a-f]{64}$/.test(hash));
  const removed = await rpc("delete_expired_vk_book_exports", { p_token_hashes: hashes });
  return json({ ok: true, removed: Number(removed) || 0 });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  const url = new URL(req.url);

  if (req.method === "OPTIONS") {
    if (!origin || !ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type, x-vk-launch-params, x-file-name, x-cleanup-token",
        "access-control-max-age": "600",
        "vary": "Origin",
      },
    });
  }

  try {
    if (req.method === "GET") return await downloadTransfer(url.searchParams.get("token") ?? "");
    if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, origin);
    if (url.searchParams.get("action") === "cleanup") return await cleanupExpired(req);
    return await createTransfer(req, origin);
  } catch (error) {
    console.error("VK book transfer failed:", error instanceof Error ? error.message : "unknown_error");
    return json({ error: "temporary_transfer_failed" }, 500, origin);
  }
});
