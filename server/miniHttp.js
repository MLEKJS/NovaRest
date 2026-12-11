const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

function sendJson(res, status, data) {
  const body = JSON.stringify(data ?? {});
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function createRes(nodeRes) {
  const res = {
    _status: 200,
    _headers: { 'Content-Type': 'application/json; charset=utf-8' },
    status(code) {
      this._status = code;
      return this;
    },
    json(data) {
      sendJson(nodeRes, this._status || 200, data);
    },
    sendFile(filePath) {
      fs.readFile(filePath, (err, data) => {
        if (err) {
          nodeRes.writeHead(404);
          nodeRes.end('Not found');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const types = {
          '.html': 'text/html; charset=utf-8',
          '.js': 'application/javascript; charset=utf-8',
          '.css': 'text/css; charset=utf-8',
          '.json': 'application/json; charset=utf-8',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.svg': 'image/svg+xml',
          '.ico': 'image/x-icon',
          '.woff': 'font/woff',
          '.woff2': 'font/woff2'
        };
        nodeRes.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
        nodeRes.end(data);
      });
    }
  };
  return res;
}

function matchPath(pattern, pathname) {
  const pp = pattern.split('/').filter(Boolean);
  const up = pathname.split('/').filter(Boolean);
  if (pp.length !== up.length) return null;
  const params = {};
  for (let i = 0; i < pp.length; i++) {
    if (pp[i].startsWith(':')) params[pp[i].slice(1)] = decodeURIComponent(up[i]);
    else if (pp[i] !== up[i]) return null;
  }
  return params;
}

function createApp() {
  const routes = [];
  const middlewares = [];

  const app = {
    use(pathOrFn, maybeFn) {
      if (typeof pathOrFn === 'function') {
        middlewares.push({ path: '/', fn: pathOrFn });
        return app;
      }
      middlewares.push({ path: pathOrFn || '/', fn: maybeFn });
      return app;
    },
    get(path, fn) { routes.push({ method: 'GET', path, fn }); return app; },
    post(path, fn) { routes.push({ method: 'POST', path, fn }); return app; },
    put(path, fn) { routes.push({ method: 'PUT', path, fn }); return app; },
    delete(path, fn) { routes.push({ method: 'DELETE', path, fn }); return app; },
    listen(port, host, cb) {
      if (typeof host === 'function') {
        cb = host;
        host = undefined;
      }
      const server = http.createServer(async (nodeReq, nodeRes) => {
        try {
          const hostHeader = nodeReq.headers.host || 'localhost';
          const url = new URL(nodeReq.url || '/', `http://${hostHeader}`);
          const req = nodeReq;
          req.originalUrl = nodeReq.url || '/';
          req.path = url.pathname;
          req.query = Object.fromEntries(url.searchParams.entries());
          req.params = {};
          req.body = {};
          req.headers = nodeReq.headers;
          req.ip = String(nodeReq.headers['x-forwarded-for'] || '').split(',')[0].trim() || (nodeReq.socket && nodeReq.socket.remoteAddress) || 'unknown';

          if (['POST', 'PUT', 'PATCH'].includes(nodeReq.method || '')) {
            const chunks = [];
            for await (const chunk of nodeReq) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            req.rawBody = raw || '';
            if (raw) {
              try {
                req.body = JSON.parse(raw);
              } catch {
                // application/x-www-form-urlencoded fallback
                try {
                  const params = new URLSearchParams(raw);
                  const obj = {};
                  for (const [k, v] of params.entries()) obj[k] = v;
                  req.body = obj;
                } catch {
                  req.body = {};
                }
              }
            }
          }

          const res = createRes(nodeRes);

          // middlewares mounted on /api
          const runMiddlewares = (list, i, done) => {
            if (i >= list.length) return done();
            const mw = list[i];
            const pathPrefix = mw.path === '/' ? '' : mw.path;
            if (pathPrefix && !url.pathname.startsWith(pathPrefix.replace(/\/$/, ''))) {
              return runMiddlewares(list, i + 1, done);
            }
            // strip mount path for req.path like express
            const prevPath = req.path;
            if (pathPrefix && pathPrefix !== '/') {
              req.path = url.pathname.slice(pathPrefix.length) || '/';
            }
            let nextCalled = false;
            mw.fn(req, res, (err) => {
              if (nextCalled) return;
              nextCalled = true;
              req.path = prevPath;
              if (err) {
                sendJson(nodeRes, 400, { error: err.message || String(err) });
                return;
              }
              // if response already sent, stop
              if (nodeRes.writableEnded) return;
              runMiddlewares(list, i + 1, done);
            });
          };

          runMiddlewares(middlewares, 0, () => {
            if (nodeRes.writableEnded) return;

            const method = nodeReq.method || 'GET';
            for (const route of routes) {
              if (route.method !== method) continue;
              const params = matchPath(route.path, url.pathname);
              if (params) {
                req.params = params;
                try {
                  route.fn(req, res);
                } catch (err) {
                  if (!nodeRes.writableEnded) {
                    sendJson(nodeRes, 400, { error: err.message || 'خطأ' });
                  }
                }
                return;
              }
            }

            // static dist fallback
            const distDir = path.join(__dirname, '..', 'dist');
            if (fs.existsSync(distDir) && !url.pathname.startsWith('/api')) {
              let filePath = path.join(distDir, url.pathname === '/' ? 'index.html' : url.pathname);
              if (!filePath.startsWith(distDir)) {
                sendJson(nodeRes, 403, { error: 'forbidden' });
                return;
              }
              if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
                createRes(nodeRes).sendFile(filePath);
                return;
              }
              const indexPath = path.join(distDir, 'index.html');
              if (fs.existsSync(indexPath)) {
                createRes(nodeRes).sendFile(indexPath);
                return;
              }
            }

            sendJson(nodeRes, 404, { error: 'not_found' });
          });
        } catch (err) {
          if (!nodeRes.writableEnded) {
            sendJson(nodeRes, 500, { error: err.message || 'server_error' });
          }
        }
      });

      if (host) server.listen(port, host, cb);
      else server.listen(port, cb);
      return server;
    }
  };

  return app;
}

module.exports = { createApp };
