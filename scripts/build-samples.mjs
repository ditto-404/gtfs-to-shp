// Rebuild samples/*.zip from samples/src/<name>/ (run: npm run samples).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'samples');
const src = join(root, 'src');
const mtime = new Date('2025-03-01T00:00:00Z'); // deterministic output

function collect(dir, base, out) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) collect(p, base, out);
    else out[relative(base, p).split('\\').join('/')] = [new Uint8Array(readFileSync(p)), { mtime }];
  }
  return out;
}

for (const name of readdirSync(src)) {
  const dir = join(src, name);
  if (!statSync(dir).isDirectory()) continue;
  const zip = zipSync(collect(dir, dir, {}), { level: 6 });
  writeFileSync(join(root, `${name}.zip`), zip);
  console.log(`samples/${name}.zip  ${zip.length} bytes`);
}
