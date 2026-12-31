import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function walk(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

describe('public build has no admin screens', () => {
  it('public client source contains no admin references', () => {
    const root = path.resolve(__dirname, '..', '..', 'client', 'src');
    const files = walk(root);
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      // Block admin-portal references; operator role names like OPERATOR_ADMIN are not the admin portal.
      const portalRef = /\/admin\b|AdminUsersPage|AdminPage|admin-client|Maralink admin/i.test(
        text,
      );
      if (portalRef) {
        throw new Error(`Admin reference found in ${f}`);
      }
      // Public client must not expose platform-admin approval actions/wording.
      const adminActionRef =
        /\b(Approve|Reject|Review)\b|'\s*(approve|reject|review)\s*'|"\s*(approve|reject|review)\s*"/.test(
          text,
        );
      if (adminActionRef) {
        throw new Error(`Admin approval action/wording found in public client: ${f}`);
      }
    }
    expect(true).toBe(true);
  });

  it('public client build (if present) contains no admin references', () => {
    const dist = path.resolve(__dirname, '..', '..', 'client', 'dist');
    if (!fs.existsSync(dist)) return;
    const files = walk(dist).filter((f) => f.endsWith('.js') || f.endsWith('.html'));
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      // Block admin-portal references; operator role names like OPERATOR_ADMIN are not the admin portal.
      const portalRef = /\/admin\b|AdminUsersPage|AdminPage|admin-client|Maralink admin/i.test(
        text,
      );
      if (portalRef) {
        throw new Error(`Admin reference found in built file ${f}`);
      }
      const adminActionRef = /\b(Approve|Reject|Review)\b/.test(text);
      if (adminActionRef) {
        throw new Error(`Admin approval action/wording found in built public client: ${f}`);
      }
    }
    expect(true).toBe(true);
  });

  it('public App has a not-found catch-all and no admin route', () => {
    const appPath = path.resolve(__dirname, '..', '..', 'client', 'src', 'App.tsx');
    const text = fs.readFileSync(appPath, 'utf8');
    expect(text).not.toMatch(/\/admin\/users/);
    expect(text).not.toMatch(/AdminUsersPage/);
    expect(text).toMatch(/NotFoundPage/);
  });
});
