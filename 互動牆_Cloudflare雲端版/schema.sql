CREATE TABLE IF NOT EXISTS posts (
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
);

CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
