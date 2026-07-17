import { readdirSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DIST_BUDGET_BYTES = 15 * 1024 * 1024;

export function directorySize(directory) {
  const root = resolve(directory);
  const files = readdirSync(root, { recursive: true })
    .map(String)
    .map((entry) => resolve(root, entry))
    .filter((entry) => statSync(entry).isFile())
    .sort((left, right) => left.localeCompare(right, 'en'));

  return {
    bytes: files.reduce((sum, file) => sum + statSync(file).size, 0),
    files: files.map((file) => relative(root, file).split('\\').join('/')),
  };
}

export function checkBudget(directory = 'dist', limit = DIST_BUDGET_BYTES) {
  const result = directorySize(directory);
  if (result.bytes > limit) {
    throw new Error(`dist size ${result.bytes} exceeds ${limit}`);
  }
  return result;
}

const invokedDirectly = process.argv[1]
  && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (invokedDirectly) {
  const { bytes, files } = checkBudget();
  console.log(`budget ok: ${bytes} bytes (${files.length} files; limit ${DIST_BUDGET_BYTES})`);
}
