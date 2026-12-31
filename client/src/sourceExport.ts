/* ---------- Download Source Code (Settings, Admin only) ----------
   Packages this software's own source files — frontend, server actions,
   database schema/migrations, styles, build config, README and the
   desktop/ Windows .exe (Electron) build setup — into a
   ZIP the Admin can download. The file contents come from the generated
   snapshot in sourceBundle.generated.ts (refreshed on every build by
   scripts/generate-source-bundle.mjs). The package contains source code
   only: no school records, no saved settings, no database and no real
   passwords (defaults are CHANGE_ME_* placeholders in the snapshot).

   The ZIP is written with the "store" method (no compression) so no
   extra dependency is needed; every standard unzip tool can open it. */

import { SOURCE_FILES } from "./sourceBundle.generated";

const ROOT_FOLDER = "school-management-system-source";

// The generated snapshot cannot contain itself, so the ZIP carries this
// stub instead; the first build (or running the generator script)
// replaces it with the real snapshot of the unzipped source.
const GENERATED_STUB = [
  "// GENERATED FILE — do not edit by hand.",
  "// This stub ships inside the downloaded source package. Run",
  "//   node scripts/generate-source-bundle.mjs",
  "// to replace",
  "// it with the embedded source snapshot used by Settings →",
  "// Download Source Code.",
  "export const SOURCE_FILES: Record<string, string> = {};",
  "",
].join("\n");

export const SOURCE_FILE_COUNT = Object.keys(SOURCE_FILES).length + 1;
export const SOURCE_TOTAL_BYTES = Object.values(SOURCE_FILES).reduce(
  (sum, content) => sum + new TextEncoder().encode(content).length,
  new TextEncoder().encode(GENERATED_STUB).length,
);

/* CRC-32 (IEEE) for ZIP entries. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; day: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  return {
    time:
      (date.getHours() << 11) |
      (date.getMinutes() << 5) |
      Math.floor(date.getSeconds() / 2),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

const DESKTOP_ROOT = "school-management-desktop-app";
const DESKTOP_START_HERE = [
  "SCHOOL MANAGEMENT SYSTEM — WINDOWS .EXE / DESKTOP APP",
  "=====================================================",
  "",
  "This ZIP is the desktop-app setup. The ready .exe cannot be produced",
  "inside the online Space, so it is built once on your Windows PC:",
  "",
  "1. Unzip this file on a Windows computer.",
  "2. Open desktop/config.json and put this system's web address in appUrl.",
  "3. Double-click desktop/build-windows.bat.",
  "4. When it finishes, SchoolManagementSystem.exe is created —",
  "   double-click it to open the software like a desktop app.",
  "",
  "Full step-by-step instructions: desktop/README-WINDOWS-EXE.md",
  "No school records or passwords are inside this ZIP.",
  "",
].join("\r\n");

export const DESKTOP_FILE_COUNT =
  Object.keys(SOURCE_FILES).filter((path) => path.startsWith("desktop/")).length + 1;

/** Builds a store-method ZIP from name/content entries. */
function buildZip(
  files: { name: string; content: string }[],
  now = new Date(),
): Uint8Array {
  const encoder = new TextEncoder();
  const entries = files.map((f) => ({ name: f.name, data: encoder.encode(f.content) }));

  const { time, day } = dosDateTime(now);
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); // local file header signature
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 file names
    local.setUint16(8, 0, true); // store (no compression)
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true); // compressed size
    local.setUint32(22, size, true); // uncompressed size
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true); // extra field length
    chunks.push(new Uint8Array(local.buffer), nameBytes, entry.data);

    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true); // central directory signature
    header.setUint16(4, 20, true); // version made by
    header.setUint16(6, 20, true); // version needed
    header.setUint16(8, 0x0800, true); // UTF-8 file names
    header.setUint16(10, 0, true); // store
    header.setUint16(12, time, true);
    header.setUint16(14, day, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, size, true);
    header.setUint32(24, size, true);
    header.setUint16(28, nameBytes.length, true);
    // extra/comment/disk/attributes stay 0
    header.setUint32(42, offset, true); // local header offset
    central.push(new Uint8Array(header.buffer), nameBytes);

    offset += 30 + nameBytes.length + size;
  }

  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); // end of central directory
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const total = offset + centralSize + 22;
  const zip = new Uint8Array(total);
  let pos = 0;
  for (const chunk of [...chunks, ...central, new Uint8Array(end.buffer)]) {
    zip.set(chunk, pos);
    pos += chunk.length;
  }
  return zip;
}

/** Builds the full source-code ZIP and returns its bytes. */
export function buildSourceZip(now = new Date()): Uint8Array {
  const files = Object.entries(SOURCE_FILES)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, content]) => ({ name: `${ROOT_FOLDER}/${path}`, content }));
  files.push({
    name: `${ROOT_FOLDER}/client/src/sourceBundle.generated.ts`,
    content: GENERATED_STUB,
  });
  return buildZip(files, now);
}

/** Builds the small desktop-app (.exe setup) ZIP: desktop/ + START-HERE. */
export function buildDesktopZip(now = new Date()): Uint8Array {
  const files = Object.entries(SOURCE_FILES)
    .filter(([path]) => path.startsWith("desktop/"))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, content]) => ({ name: `${DESKTOP_ROOT}/${path}`, content }));
  files.unshift({ name: `${DESKTOP_ROOT}/START-HERE.txt`, content: DESKTOP_START_HERE });
  return buildZip(files, now);
}

function downloadZip(bytes: Uint8Array, fileName: string): string {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return fileName;
}

/**
 * Downloads the Windows desktop-app setup ZIP. Running
 * desktop/build-windows.bat on Windows produces
 * SchoolManagementSystem.exe — the .exe itself is not inside the ZIP.
 */
export function downloadDesktopSetup(): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return downloadZip(buildDesktopZip(), `school-management-desktop-app-${stamp}.zip`);
}

/** Downloads the source-code ZIP in the browser. Returns the file name. */
export function downloadSourceCode(): string {
  const stamp = new Date().toISOString().slice(0, 10);
  return downloadZip(buildSourceZip(), `school-management-system-source-${stamp}.zip`);
}
