CREATE TABLE IF NOT EXISTS gallery_images (
 id TEXT PRIMARY KEY,
 path TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
