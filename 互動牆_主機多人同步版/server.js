const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const POSTS_FILE = path.join(DATA_DIR, 'posts.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// 確保資料夾存在
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function makeSampleSvg(bg1, bg2, emoji, title, sub) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480" viewBox="0 0 800 480">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="800" height="480" fill="url(#g)" rx="24"/>
    <circle cx="400" cy="180" r="82" fill="rgba(255,255,255,0.28)"/>
    <text x="400" y="208" font-size="86" text-anchor="middle">${emoji}</text>
    <text x="400" y="320" font-size="36" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="sans-serif">${title}</text>
    <text x="400" y="370" font-size="22" fill="rgba(255,255,255,0.92)" text-anchor="middle" font-family="sans-serif">${sub}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const DEFAULT_POSTS = [
  {
    id: 'sample-1',
    category: 'photo',
    author: '資訊組 示範',
    title: '五乙電腦課：AI 真假圖片火眼金睛大挑戰',
    desc: '大家分組討論哪一張照片是 AI 生成的，還找出手指頭跟背景文字的破綻，超認真！',
    image: makeSampleSvg('#0284c7', '#06b6d4', '📸', '電腦課實作花絮', '所有上傳的照片都會儲存在老師電腦的 data/uploads 資料夾中'),
    url: '',
    fileName: '',
    fileUrl: '',
    bg: '#dbeafe',
    reactions: { like: 12, heart: 8, star: 5 },
    comments: [
      { id: 'c1', author: '五乙 小萱', text: '那張貓咪吃拉麵的圖居然是 AI 畫的，太逼真了！' }
    ],
    createdAt: Date.now() - 400000
  },
  {
    id: 'sample-2',
    category: 'canva',
    author: '六年甲班 陳小宇',
    title: '【Canva 海報】資安三不三要守則',
    desc: '我用 Canva 做了一張「不亂點陌生連結」的海報，希望大家不要被免費遊戲點數騙了！',
    image: makeSampleSvg('#7c3aed', '#ec4899', '🎨', '資安三不三要海報', 'Canva 設計作品示範'),
    url: 'https://www.canva.com/',
    fileName: '',
    fileUrl: '',
    bg: '#f3e8ff',
    reactions: { like: 9, heart: 11, star: 7 },
    comments: [
      { id: 'c2', author: '六甲 老師', text: '重點整理得很清楚，配色也很亮眼！' }
    ],
    createdAt: Date.now() - 300000
  },
  {
    id: 'sample-3',
    category: 'scratch',
    author: '六年丙班 林小安',
    title: '【Scratch 遊戲】資安防詐迷宮大冒險',
    desc: '貼上 Scratch 網址後，點開就能直接在網頁裡試玩！要避開釣魚連結才能拿到寶藏喔。',
    image: makeSampleSvg('#ea580c', '#f59e0b', '🐱', 'Scratch 互動遊戲', '支援貼上 scratch.mit.edu 網址直接內嵌試玩'),
    url: 'https://scratch.mit.edu/projects/10128407/',
    fileName: '',
    fileUrl: '',
    bg: '#fef08a',
    reactions: { like: 15, heart: 10, star: 14 },
    comments: [
      { id: 'c3', author: '六丙 阿哲', text: '🤖 程式很有趣！我破關了！' }
    ],
    createdAt: Date.now() - 200000
  },
  {
    id: 'sample-4',
    category: 'ppt',
    author: '五年甲班 第三組',
    title: '【PPT 簡報】AI 會犯錯嗎？認識 AI 幻覺',
    desc: '我們整理了 5 個向 AI 提問時要注意的查證技巧，歡迎下載簡報或留言給我們建議。',
    image: '',
    url: '',
    fileName: 'AI素養分組報告_五甲第三組.pptx（範例）',
    fileUrl: '',
    bg: '#dcfce7',
    reactions: { like: 7, heart: 4, star: 6 },
    comments: [],
    createdAt: Date.now() - 100000
  }
];

function loadPosts() {
  if (!fs.existsSync(POSTS_FILE)) {
    fs.writeFileSync(POSTS_FILE, JSON.stringify(DEFAULT_POSTS, null, 2), 'utf8');
    return [...DEFAULT_POSTS];
  }
  try {
    return JSON.parse(fs.readFileSync(POSTS_FILE, 'utf8'));
  } catch {
    return [...DEFAULT_POSTS];
  }
}

let posts = loadPosts();
function savePosts() {
  fs.writeFileSync(POSTS_FILE, JSON.stringify(posts, null, 2), 'utf8');
}

// SSE 即時同步連線清單
const sseClients = new Set();
function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try { res.write(payload); } catch { sseClients.delete(res); }
  }
}

function broadcastOnlineCount() {
  broadcast('online', { count: sseClients.size });
}

function saveBase64File(dataUrl, originalName) {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return '';
  const ext = path.extname(originalName || '') || (match[1].includes('png') ? '.png' : match[1].includes('jpeg') ? '.jpg' : '.bin');
  const safeBase = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext.replace(/[^a-zA-Z0-9.]/g, '')}`;
  const fullPath = path.join(UPLOADS_DIR, safeBase);
  fs.writeFileSync(fullPath, Buffer.from(match[2], 'base64'));
  return `/uploads/${safeBase}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > 25 * 1024 * 1024) { // 25MB limit
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  // SSE 即時同步端點
  if (req.method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });
    sseClients.add(res);
    res.write(`event: init\ndata: ${JSON.stringify({ posts, online: sseClients.size })}\n\n`);
    broadcastOnlineCount();
    const hb = setInterval(() => {
      try { res.write(': ping\n\n'); } catch {}
    }, 25000);
    req.on('close', () => {
      clearInterval(hb);
      sseClients.delete(res);
      broadcastOnlineCount();
    });
    return;
  }

  // 取得所有作品
  if (req.method === 'GET' && pathname === '/api/posts') {
    return sendJson(res, 200, { posts, online: sseClients.size });
  }

  // 新增作品
  if (req.method === 'POST' && pathname === '/api/posts') {
    try {
      const body = await readJsonBody(req);
      let imagePath = '';
      let fileUrl = '';
      if (body.imageData) {
        imagePath = saveBase64File(body.imageData, body.imageName || 'image.jpg');
      }
      if (body.fileData) {
        fileUrl = saveBase64File(body.fileData, body.fileName || 'file.bin');
      }
      const newPost = {
        id: 'post-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        category: body.category || 'photo',
        author: String(body.author || '匿名').slice(0, 60),
        title: String(body.title || '未命名作品').slice(0, 120),
        desc: String(body.desc || '').slice(0, 500),
        url: String(body.url || '').slice(0, 500),
        image: imagePath,
        fileName: String(body.fileName || '').slice(0, 150),
        fileUrl,
        bg: body.bg || '#ffffff',
        reactions: { like: 0, heart: 0, star: 0 },
        comments: [],
        createdAt: Date.now()
      };
      posts.unshift(newPost);
      savePosts();
      broadcast('sync', { posts });
      return sendJson(res, 201, newPost);
    } catch (e) {
      return sendJson(res, 400, { error: e.message });
    }
  }

  // 按讚 / 表情互動
  const reactMatch = pathname.match(/^\/api\/posts\/([^/]+)\/react$/);
  if (req.method === 'POST' && reactMatch) {
    const post = posts.find(p => p.id === reactMatch[1]);
    if (!post) return sendJson(res, 404, { error: 'Not found' });
    const body = await readJsonBody(req);
    const type = body.type;
    if (['like', 'heart', 'star'].includes(type)) {
      post.reactions[type] = (post.reactions[type] || 0) + 1;
      savePosts();
      broadcast('sync', { posts });
    }
    return sendJson(res, 200, post);
  }

  // 新增留言
  const commentMatch = pathname.match(/^\/api\/posts\/([^/]+)\/comments$/);
  if (req.method === 'POST' && commentMatch) {
    const post = posts.find(p => p.id === commentMatch[1]);
    if (!post) return sendJson(res, 404, { error: 'Not found' });
    const body = await readJsonBody(req);
    if (body.author && body.text) {
      post.comments.push({
        id: 'c-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
        author: String(body.author).slice(0, 50),
        text: String(body.text).slice(0, 300)
      });
      savePosts();
      broadcast('sync', { posts });
    }
    return sendJson(res, 201, post);
  }

  // 刪除作品
  const delPostMatch = pathname.match(/^\/api\/posts\/([^/]+)$/);
  if (req.method === 'DELETE' && delPostMatch) {
    posts = posts.filter(p => p.id !== delPostMatch[1]);
    savePosts();
    broadcast('sync', { posts });
    return sendJson(res, 200, { ok: true });
  }

  // 刪除留言
  const delCommentMatch = pathname.match(/^\/api\/posts\/([^/]+)\/comments\/([^/]+)$/);
  if (req.method === 'DELETE' && delCommentMatch) {
    const post = posts.find(p => p.id === delCommentMatch[1]);
    if (post) {
      post.comments = post.comments.filter(c => c.id !== delCommentMatch[2]);
      savePosts();
      broadcast('sync', { posts });
    }
    return sendJson(res, 200, { ok: true });
  }

  // 提供上傳檔案下載 / 圖片顯示
  if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
    const safeName = path.basename(pathname);
    const filePath = path.join(UPLOADS_DIR, safeName);
    if (fs.existsSync(filePath)) {
      const ext = path.extname(safeName).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      return fs.createReadStream(filePath).pipe(res);
    }
    res.writeHead(404);
    return res.end('Not found');
  }

  // 提供靜態網頁
  const target = pathname === '/' ? '/index.html' : pathname;
  const staticPath = path.join(PUBLIC_DIR, path.basename(target));
  if (fs.existsSync(staticPath) && fs.statSync(staticPath).isFile()) {
    const ext = path.extname(staticPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'text/html; charset=utf-8' });
    return fs.createReadStream(staticPath).pipe(res);
  }

  res.writeHead(404);
  res.end('Not found');
});

function getLocalIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('====================================================');
  console.log('🎉 國小資訊週 Padlet 互動牆（多人即時同步主機版）已啟動！');
  console.log(`📂 資料儲存位置：${DATA_DIR}`);
  console.log(`💻 本機開啟網址：http://localhost:${PORT}`);
  const ips = getLocalIps();
  if (ips.length) {
    console.log('📱 請讓學生平板／電腦連上同一個 Wi-Fi，並開啟以下網址：');
    ips.forEach(ip => console.log(`   👉 http://${ip}:${PORT}`));
  }
  console.log('====================================================');
});
