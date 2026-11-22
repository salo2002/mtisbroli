// Save service for the mtisbroli.com admin page.
// Holds the GitHub key (secret GITHUB_TOKEN) so it never reaches the browser.
// Secrets: GITHUB_TOKEN, ADMIN_PASSWORD, SESSION_SECRET. Vars: REPO, BRANCH, ALLOWED_ORIGINS.

const enc = new TextEncoder();
const CONTENT_FILES = ['content/works.json', 'content/categories.json', 'content/site.json'];
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim());
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || '',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Vary': 'Origin',
    };
    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const path = new URL(req.url).pathname;

    try {
      if (path === '/login' && req.method === 'POST') {
        const { password } = await req.json();
        if (!password || !(await safeEqual(password, env.ADMIN_PASSWORD))) {
          await new Promise(r => setTimeout(r, 800)); // slow down guessing
          return json({ error: 'wrong_password' }, 401);
        }
        return json({ token: await makeToken(env.SESSION_SECRET) });
      }

      if (!(await checkToken(req.headers.get('Authorization'), env.SESSION_SECRET))) {
        return json({ error: 'login_required' }, 401);
      }

      if (path === '/content' && req.method === 'GET') {
        const gh = github(env);
        const out = {};
        for (const f of CONTENT_FILES) {
          const file = await gh(`/contents/${f}?ref=${env.BRANCH}`);
          out[f] = JSON.parse(b64decodeUtf8(file.content));
        }
        return json(out);
      }

      if (path === '/save' && req.method === 'POST') {
        const body = await req.json();
        return json(await save(env, body));
      }

      return json({ error: 'not_found' }, 404);
    } catch (e) {
      return json({ error: 'server', detail: String(e.message || e) }, 500);
    }
  },
};

// One commit with every changed JSON file and every new image.
async function save(env, { files = {}, images = [], message = 'Update from admin' }) {
  const gh = github(env);
  const tree = [];
  for (const [path, data] of Object.entries(files)) {
    if (!CONTENT_FILES.includes(path)) throw new Error('bad path ' + path);
    tree.push({ path, mode: '100644', type: 'blob', content: JSON.stringify(data, null, 1) + '\n' });
  }
  for (const img of images) {
    if (!/^images\/uploads\/[a-z0-9-]{1,80}\.(jpg|jpeg|png|webp)$/.test(img.path)) throw new Error('bad image path');
    if (img.base64.length * 0.75 > MAX_IMAGE_BYTES) throw new Error('image too large');
    const blob = await gh('/git/blobs', { method: 'POST', body: { content: img.base64, encoding: 'base64' } });
    tree.push({ path: img.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  if (!tree.length) return { ok: true, unchanged: true };

  const ref = await gh(`/git/ref/heads/${env.BRANCH}`);
  const parent = await gh(`/git/commits/${ref.object.sha}`);
  const newTree = await gh('/git/trees', { method: 'POST', body: { base_tree: parent.tree.sha, tree } });
  const commit = await gh('/git/commits', {
    method: 'POST',
    body: { message: String(message).slice(0, 200), tree: newTree.sha, parents: [ref.object.sha] },
  });
  await gh(`/git/refs/heads/${env.BRANCH}`, { method: 'PATCH', body: { sha: commit.sha } });
  return { ok: true, commit: commit.sha };
}

function github(env) {
  return async (path, opts = {}) => {
    const res = await fetch(`https://api.github.com/repos/${env.REPO}${path}`, {
      method: opts.method || 'GET',
      headers: {
        'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'mtisbroli-admin',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (!res.ok) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  };
}

function b64decodeUtf8(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
}

async function safeEqual(a, b) {
  // Compare HMACs so timing doesn't reveal the password.
  const k = 'cmp';
  return (await hmac(k, String(a))) === (await hmac(k, String(b || '')));
}

// Session token: "<expiry>.<signature>", valid 7 days.
async function makeToken(secret) {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  return `${exp}.${await hmac(secret, String(exp))}`;
}

async function checkToken(header, secret) {
  const token = (header || '').replace(/^Bearer /, '');
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return sig === (await hmac(secret, exp));
}
