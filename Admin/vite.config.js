import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, readdir, writeFile } from "node:fs/promises";

const __dirname = dirname(fileURLToPath(import.meta.url));
const photoDir = resolve(__dirname, "assets", "inventory-photos");

function safePhotoName(fileName) {
  const clean = String(fileName || "product-photo")
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const ext = clean.includes(".") ? clean.slice(clean.lastIndexOf(".")).toLowerCase() : "";
  const base = (clean.replace(/\.[^.]+$/, "") || "product-photo").slice(0, 64);
  return `${base}-${Date.now()}${ext}`;
}

function parseMultipart(buffer, contentType) {
  const boundaryMatch = /boundary=([^;]+)/i.exec(contentType || "");
  if (!boundaryMatch) return null;
  const boundary = Buffer.from(`--${boundaryMatch[1]}`);
  const start = buffer.indexOf(boundary);
  if (start < 0) return null;
  const headerStart = start + boundary.length + 2;
  const headerEnd = buffer.indexOf(Buffer.from("\r\n\r\n"), headerStart);
  if (headerEnd < 0) return null;
  const headers = buffer.slice(headerStart, headerEnd).toString("utf8");
  const nameMatch = /filename="([^"]+)"/i.exec(headers);
  const typeMatch = /Content-Type:\s*([^\r\n]+)/i.exec(headers);
  const dataStart = headerEnd + 4;
  const nextBoundary = buffer.indexOf(Buffer.from(`\r\n--${boundaryMatch[1]}`), dataStart);
  if (nextBoundary < 0 || !nameMatch) return null;
  return {
    fileName: nameMatch[1],
    mimeType: typeMatch?.[1]?.trim() || "application/octet-stream",
    data: buffer.slice(dataStart, nextBoundary)
  };
}

export default {
  root: __dirname,
  base: "./",
  build: {
    rollupOptions: {
      input: {
        index: resolve(__dirname, "index.html"),
        dashboard: resolve(__dirname, "dashboard.html"),
        login: resolve(__dirname, "login.html")
      }
    }
  },
  server: {
    open: true,
    fs: {
      allow: [resolve(__dirname, "..")]
    }
  },
  plugins: [{
    name: "admin-inventory-photo-upload",
    configureServer(server) {
      server.middlewares.use("/api/inventory-photos", (req, res) => {
        if (req.method !== "GET") {
          res.statusCode = 405;
          res.end("Method not allowed");
          return;
        }

        readdir(photoDir)
          .then((files) => {
            const imageFiles = files
              .filter((file) => /\.(png|jpe?g|webp|svg|gif)$/i.test(file))
              .sort((a, b) => a.localeCompare(b));
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(imageFiles));
          })
          .catch((error) => {
            res.statusCode = 500;
            res.end(error.message || "Could not list photos.");
          });
      });

      server.middlewares.use("/api/upload-inventory-photo", (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method not allowed");
          return;
        }

        const chunks = [];
        req.on("data", (chunk) => chunks.push(chunk));
        req.on("end", async () => {
          try {
            const upload = parseMultipart(Buffer.concat(chunks), req.headers["content-type"]);
            const allowedTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/gif"]);
            if (!upload || !allowedTypes.has(upload.mimeType)) {
              res.statusCode = 400;
              res.end("Upload a PNG, JPG, WEBP, SVG, or GIF image.");
              return;
            }
            const fileName = safePhotoName(upload.fileName);
            await mkdir(photoDir, { recursive: true });
            await writeFile(resolve(photoDir, fileName), upload.data);
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({
              fileName,
              url: `/assets/inventory-photos/${fileName}`
            }));
          } catch (error) {
            res.statusCode = 500;
            res.end(error.message || "Photo upload failed.");
          }
        });
      });
    }
  }]
};
