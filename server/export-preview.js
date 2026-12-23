/* ==========================================================
   TARZ — export the shop for the GitHub Pages preview
   Run:  npm run export-preview
   Writes preview/tarz-catalog.json (public product list + public settings, the same
   as the website gets from /api/bootstrap) and copies any uploaded product photos.
   Cost prices, orders and customers are never included.
   ========================================================== */
const fs = require("fs");
const path = require("path");
const { db, UPLOAD_DIR, productOut, publicSettings } = require("./db");

const OUT = path.join(__dirname, "..", "preview");
fs.mkdirSync(OUT, { recursive: true });

const products = db.prepare("SELECT * FROM products WHERE active = 1 ORDER BY id").all().map(productOut);
const settings = publicSettings();
fs.writeFileSync(path.join(OUT, "tarz-catalog.json"), JSON.stringify({ products, settings }, null, 1) + "\n");

// Photos uploaded in the admin panel live in data/uploads, which isn't in git: copy the ones in use
const used = new Set(products.flatMap(p => [p.img, ...p.images]).filter(x => x.startsWith("uploads/")));
fs.rmSync(path.join(OUT, "uploads"), { recursive: true, force: true });
for (const rel of used) {
  const from = path.join(UPLOAD_DIR, path.basename(rel));
  if (!fs.existsSync(from)) { console.warn("missing photo:", rel); continue; }
  fs.mkdirSync(path.join(OUT, "uploads"), { recursive: true });
  fs.copyFileSync(from, path.join(OUT, "uploads", path.basename(rel)));
}
console.log(`Preview catalog: ${products.length} products, ${used.size} uploaded photos → preview/`);
console.log("Now commit and push the preview folder to update the GitHub Pages site.");
