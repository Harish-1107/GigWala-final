import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const staticRoot = path.resolve(fileURLToPath(new URL('./dist/', import.meta.url)));
const indexPath = path.join(staticRoot, 'index.html');
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Bad Request');
    return;
  }

  let filePath = path.resolve(staticRoot, `.${pathname}`);
  if (filePath !== staticRoot && !filePath.startsWith(`${staticRoot}${path.sep}`)) {
    response.writeHead(404).end('Not Found');
    return;
  }

  try {
    const fileInfo = await stat(filePath);
    if (fileInfo.isDirectory()) filePath = path.join(filePath, 'index.html');
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Unable to inspect frontend asset:', error);
      response.writeHead(500).end('Internal Server Error');
      return;
    }
    if (path.extname(pathname)) {
      response.writeHead(404).end('Not Found');
      return;
    }
    filePath = indexPath;
  }

  try {
    const content = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': contentTypes[path.extname(filePath)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Unable to read frontend asset:', error);
      response.writeHead(500).end('Internal Server Error');
      return;
    }
    response.writeHead(404).end('Not Found');
  }
});

server.listen(Number(process.env.PORT) || 8080, '0.0.0.0');
