const path = require('path');
const express = require('express');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT = __dirname;

const BLOCKED_PATHS = new Set([
  '/server.js',
  '/three_render.js',
  '/package.json',
  '/package-lock.json',
  '/metadata.json',
]);

app.disable('x-powered-by');

app.use((req, res, next) => {
  const reqPath = req.path;
  if (
    BLOCKED_PATHS.has(reqPath) ||
    reqPath.startsWith('/node_modules') ||
    reqPath.startsWith('/dist')
  ) {
    return res.status(404).end();
  }
  next();
});

app.use(
  express.static(ROOT, {
    index: 'index.html',
    dotfiles: 'ignore',
    maxAge: 0,
  })
);

app.get('/', (req, res) => {
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Skyline Raider 3D serving on http://${HOST}:${PORT}`);
});
