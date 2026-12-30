import htmlContent from './index.html';

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

async function ensureTables(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      author TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      url TEXT DEFAULT '',
      image TEXT DEFAULT '',
      file_name TEXT DEFAULT '',
      file_url TEXT DEFAULT '',
      bg TEXT DEFAULT '#ffffff',
      likes INTEGER DEFAULT 0,
      hearts INTEGER DEFAULT 0,
      stars INTEGER DEFAULT 0,
      comments_json TEXT DEFAULT '[]',
      created_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS uploads (
      id TEXT PRIMARY KEY,
      mime TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`)
  ]);
}

function rowToPost(r) {
  let comments = [];
  try { comments = JSON.parse(r.comments_json || '[]'); } catch {}
  return {
    id: r.id,
    category: r.category,
    author: r.author,
    title: r.title,
    desc: r.description,
    url: r.url,
    image: r.image,
    fileName: r.file_name,
    fileUrl: r.file_url,
    bg: r.bg,
    reactions: { like: r.likes || 0, heart: r.hearts || 0, star: r.stars || 0 },
    comments,
    createdAt: r.created_at
  };
}

async function saveDataUrl(db, dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return '';
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.prepare('INSERT INTO uploads (id, mime, data_base64, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, m[1], m[2], Date.now())
    .run();
  return `/uploads/${id}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'GET' && pathname === '/') {
      return new Response(htmlContent, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }

    if (request.method === 'GET' && pathname.startsWith('/uploads/')) {
      const id = pathname.replace('/uploads/', '');
      const row = await env.DB.prepare('SELECT mime, data_base64 FROM uploads WHERE id = ?').bind(id).first();
      if (!row) return new Response('Not found', { status: 404 });
      const bin = Uint8Array.from(atob(row.data_base64), c => c.charCodeAt(0));
      return new Response(bin, {
        headers: {
          'Content-Type': row.mime,
          'Cache-Control': 'public, max-age=31536000'
        }
      });
    }

    if (pathname === '/api/posts' && request.method === 'GET') {
      await ensureTables(env.DB);
      const { results } = await env.DB.prepare('SELECT * FROM posts ORDER BY created_at DESC').all();
      return new Response(JSON.stringify({ posts: (results || []).map(rowToPost) }), { headers: JSON_HEADERS });
    }

    if (pathname === '/api/posts' && request.method === 'POST') {
      await ensureTables(env.DB);
      const body = await request.json();
      const id = `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const image = body.imageData ? await saveDataUrl(env.DB, body.imageData) : '';
      const fileUrl = body.fileData ? await saveDataUrl(env.DB, body.fileData) : '';
      const now = Date.now();
      await env.DB.prepare(`INSERT INTO posts
        (id, category, author, title, description, url, image, file_name, file_url, bg, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(
          id,
          body.category || 'photo',
          String(body.author || '匿名').slice(0, 60),
          String(body.title || '未命名作品').slice(0, 120),
          String(body.desc || '').slice(0, 500),
          String(body.url || '').slice(0, 500),
          image,
          String(body.fileName || '').slice(0, 150),
          fileUrl,
          body.bg || '#ffffff',
          now
        ).run();
      return new Response(JSON.stringify({ ok: true, id }), { status: 201, headers: JSON_HEADERS });
    }

    const reactMatch = pathname.match(/^\/api\/posts\/([^/]+)\/react$/);
    if (request.method === 'POST' && reactMatch) {
      const body = await request.json();
      const col = body.type === 'like' ? 'likes' : body.type === 'heart' ? 'hearts' : body.type === 'star' ? 'stars' : null;
      if (col) {
        await env.DB.prepare(`UPDATE posts SET ${col} = ${col} + 1 WHERE id = ?`).bind(reactMatch[1]).run();
      }
      return new Response(JSON.stringify({ ok: true }), { headers: JSON_HEADERS });
    }

    const commentMatch = pathname.match(/^\/api\/posts\/([^/]+)\/comments$/);
    if (request.method === 'POST' && commentMatch) {
      const body = await request.json();
      const row = await env.DB.prepare('SELECT comments_json FROM posts WHERE id = ?').bind(commentMatch[1]).first();
      if (!row) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: JSON_HEADERS });
      let comments = [];
      try { comments = JSON.parse(row.comments_json || '[]'); } catch {}
      comments.push({
        id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        author: String(body.author || '').slice(0, 50),
        text: String(body.text || '').slice(0, 300)
      });
      await env.DB.prepare('UPDATE posts SET comments_json = ? WHERE id = ?')
        .bind(JSON.stringify(comments), commentMatch[1])
        .run();
      return new Response(JSON.stringify({ ok: true }), { status: 201, headers: JSON_HEADERS });
    }

    const delPostMatch = pathname.match(/^\/api\/posts\/([^/]+)$/);
    if (request.method === 'DELETE' && delPostMatch) {
      await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(delPostMatch[1]).run();
      return new Response(JSON.stringify({ ok: true }), { headers: JSON_HEADERS });
    }

    const delCommentMatch = pathname.match(/^\/api\/posts\/([^/]+)\/comments\/([^/]+)$/);
    if (request.method === 'DELETE' && delCommentMatch) {
      const row = await env.DB.prepare('SELECT comments_json FROM posts WHERE id = ?').bind(delCommentMatch[1]).first();
      if (row) {
        let comments = [];
        try { comments = JSON.parse(row.comments_json || '[]'); } catch {}
        comments = comments.filter(c => c.id !== delCommentMatch[2]);
        await env.DB.prepare('UPDATE posts SET comments_json = ? WHERE id = ?')
          .bind(JSON.stringify(comments), delCommentMatch[1])
          .run();
      }
      return new Response(JSON.stringify({ ok: true }), { headers: JSON_HEADERS });
    }

    return new Response('Not found', { status: 404 });
  }
};
