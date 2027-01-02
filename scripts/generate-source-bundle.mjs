// Regenerates client/src/sourceBundle.generated.ts — the embedded snapshot
// of this software's own source files that Settings → "Download Source Code"
// (Admin only) packages into a ZIP in the browser.
//
// The snapshot contains SOURCE CODE ONLY: no school records, no saved
// settings, no database, no secrets. Default login passwords are replaced
// with CHANGE_ME_* placeholders, and machine-local dependency paths in
// package.json are replaced with portable values.
//
// Run manually with:  node scripts/generate-source-bundle.mjs

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Built from parts so this script itself never contains the literal
// default passwords — it is part of the exported source package, and the
// exported copy must still be able to sanitize a future snapshot.
const PASSWORD_PLACEHOLDERS = Object.fromEntries(
  [
    ["admin", "CHANGE_ME_ADMIN_PASSWORD"],
    ["principal", "CHANGE_ME_PRINCIPAL_PASSWORD"],
    ["teacher", "CHANGE_ME_TEACHER_PASSWORD"],
    ["accounts", "CHANGE_ME_ACCOUNTANT_PASSWORD"],
    ["reception", "CHANGE_ME_RECEPTION_PASSWORD"],
    ["viceprincipal", "CHANGE_ME_VICE_PRINCIPAL_PASSWORD"],
    ["headteacher", "CHANGE_ME_HEAD_TEACHER_PASSWORD"],
    ["matric", "CHANGE_ME_COORDINATOR_MATRIC_PASSWORD"],
    ["junior", "CHANGE_ME_COORDINATOR_JUNIOR_PASSWORD"],
    ["female", "CHANGE_ME_COORDINATOR_FEMALE_PASSWORD"],
    ["coordinator", "CHANGE_ME_COORDINATOR_PASSWORD"],
  ].map(([name, placeholder]) => [`${name}123`, placeholder]),
);

// Files included in the source package, as paths relative to the project
// root. Deliberately excluded: app.db / any data, node_modules, dist build
// output, audits, icons, and client/src/sourceBundle.generated.ts itself
// (the ZIP carries a stub that this script regenerates on first build).
const SOURCE_FILES = [
  "README.md",
  "package.json",
  "vite.config.ts",
  "tsconfig.json",
  "vercel.json",
  "wrangler.toml",
  "client/public/_routes.json",
  "client/public/_headers",
  ".env.example",
  "client/index.html",
  "client/public/.well-known/assetlinks.json",
  "client/src/App.tsx",
  "client/src/api.ts",
  "client/src/main.tsx",
  "client/src/sdk-shim.tsx",
  "client/src/theme.css",
  "client/src/globals.d.ts",
  "client/src/sourceExport.ts",
  "server/src/actions.ts",
  "server/src/schema.ts",
  "server/src/db.ts",
  "server/src/session.ts",
  "api/actions.ts",
  "functions/api/actions.ts",
  "server/src/dispatch.ts",
  "scripts/generate-source-bundle.mjs",
  // Windows .exe (Electron) build setup — no data, no passwords;
  // config.json ships with an empty appUrl to fill in before building.
  "desktop/main.cjs",
  "desktop/package.json",
  "desktop/config.json",
  "desktop/build-windows.bat",
  "desktop/README-WINDOWS-EXE.md",
];

function sanitize(relPath, content) {
  let out = content;
  for (const [real, placeholder] of Object.entries(PASSWORD_PLACEHOLDERS)) {
    out = out.split(real).join(placeholder);
  }
  if (relPath === "package.json") {
    // Replace machine-local file: dependency paths with portable values.
    try {
      const pkg = JSON.parse(out);
      if (pkg.dependencies) {
        if (pkg.dependencies["@hatch/space-sdk"]) {
          pkg.dependencies["@hatch/space-sdk"] =
            "CHANGE_ME: provided by the Muse Space runtime (not published on npm)";
        }
        if (String(pkg.dependencies["lucide-react"] ?? "").startsWith("file:")) {
          pkg.dependencies["lucide-react"] = "0.469.0";
        }
      }
      out = `${JSON.stringify(pkg, null, 2)}\n`;
    } catch {
      /* keep the password-sanitized text as-is */
    }
  }
  return out;
}

export function generateSourceBundle(rootDir) {
  const files = {};
  for (const relPath of SOURCE_FILES) {
    files[relPath] = sanitize(relPath, readFileSync(join(rootDir, relPath), "utf8"));
  }
  const outPath = join(rootDir, "client/src/sourceBundle.generated.ts");
  const banner = [
    "// GENERATED FILE — do not edit by hand.",
    "// Snapshot of this software's source files (passwords replaced with",
    "// CHANGE_ME_* placeholders; no school data) used by Settings →",
    "// Download Source Code. Regenerate with:",
    "//   node scripts/generate-source-bundle.mjs",
        "",
  ].join("\n");
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(
    outPath,
    `${banner}export const SOURCE_FILES: Record<string, string> = ${JSON.stringify(files)};\n`,
  );
  return Object.keys(files).length;
}

const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
  const count = generateSourceBundle(rootDir);
  console.log(`Source bundle generated: ${count} files embedded.`);
}
