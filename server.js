const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const mime = require("mime-types");

const app = express();
const PORT = process.env.PORT || 4000;
const UPLOAD_DIR = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);

// Enable CORS for all routes
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
  } else {
    next();
  }
});

// Multer setup (50 MB/file limit)
const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 100 * 1024 * 1024 },
});

// Static front-end
app.use(express.static(path.join(__dirname, "public")));

// Upload endpoint
app.post("/upload", upload.single("file"), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }
    
    // normalize filename (keep original name)
    const tmpPath = req.file.path;
    const safeName = req.file.originalname.replace(/[^\w.\- ]/g, "_");
    const finalPath = path.join(UPLOAD_DIR, safeName);
    
    fs.rename(tmpPath, finalPath, (err) => {
      if (err) {
        console.error("File rename error:", err);
        return res.status(500).json({ error: "Save failed" });
      }
      res.json({ ok: true, filename: safeName, url: `/files/${encodeURIComponent(safeName)}` });
    });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: "Upload failed" });
  }
});

// List files API
app.get("/api/files", (req, res) => {
  fs.readdir(UPLOAD_DIR, (err, items) => {
    if (err) return res.status(500).json({ error: "Read failed" });
    const files = items.map((name) => {
      const p = path.join(UPLOAD_DIR, name);
      const stat = fs.statSync(p);
      return { name, size: stat.size, mtime: stat.mtime };
    });
    res.json(files.sort((a,b)=> b.mtime - a.mtime));
  });
});

// File browser page
app.get("/files", (req, res) => {
  fs.readdir(UPLOAD_DIR, (err, items) => {
    if (err) return res.status(500).send("Error reading files");
    
    const files = items.map((name) => {
      const p = path.join(UPLOAD_DIR, name);
      const stat = fs.statSync(p);
      return { name, size: stat.size, mtime: stat.mtime };
    }).sort((a,b)=> b.mtime - a.mtime);
    
    const html = `
<!DOCTYPE html>
<html>
<head>
    <title>File Browser - Quick File Share</title>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
        body { font-family: system-ui, Arial, sans-serif; max-width: 800px; margin: 2rem auto; padding: 0 1rem; }
        .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem; }
        .file-list { list-style: none; padding: 0; }
        .file-item { display: flex; justify-content: space-between; align-items: center; padding: 1rem; border: 1px solid #ddd; border-radius: 8px; margin-bottom: 0.5rem; }
        .file-name { font-weight: 500; }
        .file-meta { color: #666; font-size: 0.9rem; }
        .download-btn { padding: 0.5rem 1rem; background: #007bff; color: white; border: none; border-radius: 4px; cursor: pointer; text-decoration: none; }
        .download-btn:hover { background: #0056b3; }
        .back-link { color: #007bff; text-decoration: none; }
        .back-link:hover { text-decoration: underline; }
    </style>
</head>
<body>
    <div class="header">
        <h1>📁 Available Files</h1>
        <a href="/" class="back-link">← Back to Upload</a>
    </div>
    
    ${files.length === 0 ? '<p>No files uploaded yet.</p>' : ''}
    
    <ul class="file-list">
        ${files.map(file => `
            <li class="file-item">
                <div>
                    <div class="file-name">${file.name}</div>
                    <div class="file-meta">
                        ${formatBytes(file.size)} • ${new Date(file.mtime).toLocaleString()}
                    </div>
                </div>
                <a href="/download/${encodeURIComponent(file.name)}" class="download-btn">Download</a>
            </li>
        `).join('')}
    </ul>
    
    <script>
        function formatBytes(bytes) {
            const units = ["B", "KB", "MB", "GB"];
            let i = 0;
            while (bytes >= 1024 && i < units.length - 1) {
                bytes /= 1024;
                i++;
            }
            return bytes.toFixed(1) + " " + units[i];
        }
        
        // Auto refresh every 5 seconds
        setInterval(() => {
            window.location.reload();
        }, 5000);
    </script>
</body>
</html>
    `;
    
    res.send(html);
  });
});

function formatBytes(bytes) {
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return bytes.toFixed(1) + " " + units[i];
}

// Download a file (old route for compatibility)
app.get("/files/:name", (req, res) => {
  const fileName = req.params.name;
  const filePath = path.join(UPLOAD_DIR, fileName);
  if (!fs.existsSync(filePath)) return res.status(404).send("Not found");
  const contentType = mime.lookup(fileName) || "application/octet-stream";
  res.setHeader("Content-Type", contentType);
  res.download(filePath, fileName); // forces download with original filename
});

// Download a file (new route)
app.get("/download/:name", (req, res) => {
  const fileName = req.params.name;
  const filePath = path.join(UPLOAD_DIR, fileName);
  if (!fs.existsSync(filePath)) return res.status(404).send("File not found");
  const contentType = mime.lookup(fileName) || "application/octet-stream";
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  res.download(filePath, fileName);
});

// Health
app.get("/health", (_, res) => res.json({ ok: true }));

// Global error handler
app.use((err, req, res, next) => {
  console.error("Global error handler:", err);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`File Share running at http://localhost:${PORT}`);
  console.log(`Also accessible at http://192.168.1.25:${PORT}`);
  console.log('Server started successfully!');
});
