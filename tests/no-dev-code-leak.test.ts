import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Regression guard: one-time codes and reset/invite links must never be returned to the browser,
// even when no email provider is configured. These names were the old development-only leaks.
const FORBIDDEN = [
  'devOtp',
  'devCode',
  'devResetUrl',
  'devInviteUrl',
  'devConfirmUrl',
  'devChangeUrl',
  'devLink',
  'currentCodePreview',
  'canRevealDevToken',
  'DevOtp',
  'dev_fallback',
];

// Names that must never be written into page HTML, client components or API route responses.
const FORBIDDEN_OUTPUT_FIELDS = ['access_token', 'refresh_token', 'id_token', 'client_secret', 'codeHash', 'stateHash'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test('no source file exposes one-time codes or reset/invite links to the browser', () => {
  const files = sourceFiles(join(process.cwd(), 'src'));
  const hits: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const word of FORBIDDEN) {
      if (text.includes(word)) hits.push(`${file}: ${word}`);
    }
  }
  assert.deepEqual(hits, [], `Forbidden code-exposure names found:\n${hits.join('\n')}`);
});

test('pages, components and API routes never reference tokens, secrets or hashes as output fields', () => {
  const roots = [join(process.cwd(), 'src', 'app'), join(process.cwd(), 'src', 'components')];
  const hits: string[] = [];
  for (const root of roots) {
    for (const file of sourceFiles(root)) {
      const text = readFileSync(file, 'utf8');
      for (const word of FORBIDDEN_OUTPUT_FIELDS) {
        if (text.includes(word)) hits.push(`${file}: ${word}`);
      }
    }
  }
  assert.deepEqual(hits, [], `Forbidden secret/token output fields found:\n${hits.join('\n')}`);
});
