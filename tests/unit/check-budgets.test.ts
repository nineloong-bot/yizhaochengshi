import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

// The release checker stays directly executable by Node, so its implementation is ESM JavaScript.
// @ts-expect-error The production script intentionally has no separate declaration file.
import { checkBudget, directorySize } from '../../scripts/check-budgets.mjs';

const temporaryDirectories: string[] = [];

function fixtureDirectory() {
  const directory = mkdtempSync(join(tmpdir(), 'carving-budget-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('bundle budget check', () => {
  it('counts every file recursively in deterministic path order', () => {
    const directory = fixtureDirectory();
    mkdirSync(join(directory, 'assets'));
    writeFileSync(join(directory, 'z.txt'), Buffer.alloc(7));
    writeFileSync(join(directory, 'assets', 'a.bin'), Buffer.alloc(11));

    expect(directorySize(directory)).toEqual({
      bytes: 18,
      files: ['assets/a.bin', 'z.txt'],
    });
  });

  it('rejects a directory whose total exceeds the configured limit', () => {
    const directory = fixtureDirectory();
    writeFileSync(join(directory, 'bundle.bin'), Buffer.alloc(9));

    expect(() => checkBudget(directory, 8)).toThrow('dist size 9 exceeds 8');
  });
});
