// Serves the built site (out/) on 127.0.0.1, for the Playwright tests and for looking at a
// build locally. Node's own http module only, so it adds no dependency.
//   node scripts/serve.mjs [folder] [port]
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

const root = resolve(process.argv[2] ?? "out");
const port = Number(process.argv[3] ?? 3000);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

async function fileFor(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  const path = normalize(join(root, decoded));
  // Never serve anything outside the folder.
  if (path !== root && !path.startsWith(root + sep)) return null;
  try {
    const info = await stat(path);
    if (info.isDirectory()) {
      const index = join(path, "index.html");
      return (await stat(index)).isFile() ? index : null;
    }
    return info.isFile() ? path : null;
  } catch {
    return null;
  }
}

createServer(async (request, response) => {
  const url = request.url ?? "/";
  const file = await fileFor(url);
  if (file === null) {
    // Folders are linked with a trailing slash (trailingSlash: true); add it like a host would.
    const withSlash = url.split("?")[0] + "/";
    if (!url.endsWith("/") && (await fileFor(withSlash)) !== null) {
      response.writeHead(308, { Location: withSlash });
      response.end();
      return;
    }
    const notFound = join(root, "404.html");
    response.writeHead(404, { "Content-Type": TYPES[".html"] });
    createReadStream(notFound)
      .on("error", () => response.end("Not found"))
      .pipe(response);
    return;
  }
  response.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(response);
}).listen(port, "127.0.0.1", () => {
  console.log(`Serving ${root} at http://127.0.0.1:${port}/`);
});
