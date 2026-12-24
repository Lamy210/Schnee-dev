import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  HOOK_TAG,
  INSTALLED_EVENTS,
  installHooksIntoSettings,
  resolveSettingsPath,
  uninstallHooksFromSettings,
} from '../src/hooks.ts';
import { cleanEnv, makeTmpDir, runCli } from './helpers.ts';

const EXISTING = {
  permissions: { allow: ['Read'] },
  model: 'fictional-model',
  hooks: {
    PreToolUse: [
      {
        matcher: 'Bash',
        hooks: [{ type: 'command', command: 'echo existing-hook' }],
      },
    ],
    Stop: [
      {
        hooks: [{ type: 'command', command: 'echo existing-stop' }],
      },
    ],
  },
};

function setupSettings(t: { after: (fn: () => void) => void }): { dir: string; settings: string; original: string } {
  const dir = makeTmpDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = path.join(dir, 'settings.json');
  const original = JSON.stringify(EXISTING, null, 2) + '\n';
  fs.writeFileSync(settings, original, 'utf8');
  return { dir, settings, original };
}

function backups(settings: string): string[] {
  return fs
    .readdirSync(path.dirname(settings))
    .filter((f) => f.startsWith(path.basename(settings) + '.bak-'))
    .sort();
}

test('install-hooks is dry-run by default and prints a diff without modifying settings', (t) => {
  const { settings, original } = setupSettings(t);
  const res = runCli(['install-hooks', '--settings', settings]);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /dry-run/);
  assert.match(res.stdout, /^\+\+\+/m);
  assert.match(res.stdout, /^\+.*schnee-session-analytics/m);
  assert.match(res.stdout, /^\+.*hook-recorder\.ts/m);
  assert.equal(fs.readFileSync(settings, 'utf8'), original);
  assert.equal(backups(settings).length, 0);
});

test('install-hooks --apply backs up existing settings, preserves existing hooks, adds only ours, and is idempotent', (t) => {
  const { settings, original } = setupSettings(t);
  const apply = runCli(['install-hooks', '--settings', settings, '--apply']);
  assert.equal(apply.status, 0, apply.stderr);
  assert.match(apply.stdout, /適用しました/);
  const baks = backups(settings);
  assert.equal(baks.length, 1);
  assert.equal(fs.readFileSync(path.join(path.dirname(settings), baks[0]), 'utf8'), original);

  const after = JSON.parse(fs.readFileSync(settings, 'utf8'));
  // Top-level keys preserved
  assert.deepEqual(after.permissions, { allow: ['Read'] });
  assert.equal(after.model, 'fictional-model');
  // Existing hooks preserved
  assert.equal(after.hooks.PreToolUse.length, 2);
  assert.equal(after.hooks.PreToolUse[0].matcher, 'Bash');
  assert.equal(after.hooks.PreToolUse[0].hooks[0].command, 'echo existing-hook');
  assert.equal(after.hooks.Stop[0].hooks[0].command, 'echo existing-stop');
  assert.equal(after.hooks.Stop.length, 2);
  // Only our own entries added, with official event names and tag
  let ownCount = 0;
  for (const event of INSTALLED_EVENTS) {
    assert.ok(Array.isArray(after.hooks[event]), `missing hook event ${event}`);
    for (const g of after.hooks[event]) {
      for (const h of g.hooks) {
        if (h.command?.includes(HOOK_TAG)) {
          ownCount += 1;
          assert.equal(h.type, 'command');
          assert.equal(h.async, true);
          assert.match(h.command, /^node '/);
          assert.match(h.command, /hook-recorder\.ts' --tag schnee-session-analytics$/);
        }
      }
    }
  }
  assert.equal(ownCount, INSTALLED_EVENTS.length);
  const preOwn = after.hooks.PreToolUse.find((g: { hooks: Array<{ command?: string }> }) =>
    g.hooks.some((h) => h.command?.includes(HOOK_TAG)),
  );
  assert.equal(preOwn.matcher, '*');
  const stopOwn = after.hooks.Stop.find((g: { hooks: Array<{ command?: string }> }) =>
    g.hooks.some((h) => h.command?.includes(HOOK_TAG)),
  );
  assert.equal('matcher' in stopOwn, false); // Stop has no matcher support

  // Idempotent: second apply reports no change and makes no new backup.
  const again = runCli(['install-hooks', '--settings', settings, '--apply']);
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /変更なし/);
  assert.equal(backups(settings).length, 1);
  assert.equal(fs.readFileSync(settings, 'utf8'), JSON.stringify(after, null, 2) + '\n');
  const lib = installHooksIntoSettings(after);
  assert.equal(lib.alreadyInstalled, true);
  assert.deepEqual(lib.changedEvents, []);
});

test('uninstall-hooks dry-run/apply removes only its own entries and preserves existing hooks', (t) => {
  const { settings, original } = setupSettings(t);
  assert.equal(runCli(['install-hooks', '--settings', settings, '--apply']).status, 0);
  const installed = fs.readFileSync(settings, 'utf8');

  const dry = runCli(['uninstall-hooks', '--settings', settings]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /dry-run/);
  assert.match(dry.stdout, /^-.*schnee-session-analytics/m);
  assert.equal(fs.readFileSync(settings, 'utf8'), installed);

  const apply = runCli(['uninstall-hooks', '--settings', settings, '--apply']);
  assert.equal(apply.status, 0, apply.stderr);
  assert.match(apply.stdout, /適用しました/);
  assert.equal(fs.readFileSync(settings, 'utf8'), original);
  assert.equal(backups(settings).length, 2); // one for install, one for uninstall

  // Second uninstall is a no-op (idempotent), no new backup.
  const again = runCli(['uninstall-hooks', '--settings', settings, '--apply']);
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /変更なし/);
  assert.equal(backups(settings).length, 2);

  const lib = uninstallHooksFromSettings(JSON.parse(installed));
  assert.equal(lib.removedHandlers, INSTALLED_EVENTS.length);
  assert.equal(JSON.stringify(lib.next), JSON.stringify(EXISTING));
});

test('uninstall removes hooks key entirely when only our entries exist', () => {
  const res = installHooksIntoSettings({ permissions: { allow: [] } });
  assert.equal(res.alreadyInstalled, false);
  assert.ok(res.next.hooks);
  const un = uninstallHooksFromSettings(res.next);
  assert.equal(un.removedHandlers, INSTALLED_EVENTS.length);
  assert.deepEqual(un.next, { permissions: { allow: [] } });
});

test('CLAUDE_CONFIG_DIR and --settings resolution on temp home', (t) => {
  const dir = makeTmpDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fakeHome = path.join(dir, 'home');
  const configDir = path.join(dir, 'custom-claude');
  fs.mkdirSync(fakeHome, { recursive: true });
  fs.mkdirSync(configDir, { recursive: true });
  const settings = path.join(configDir, 'settings.json');
  fs.writeFileSync(settings, JSON.stringify({ permissions: { allow: [] } }, null, 2) + '\n', 'utf8');
  const env = cleanEnv({ HOME: fakeHome, CLAUDE_CONFIG_DIR: configDir });
  assert.equal(resolveSettingsPath(undefined, env), settings);
  const dry = runCli(['install-hooks'], { env });
  assert.equal(dry.status, 0, dry.stderr);
  assert.ok(dry.stdout.includes(settings));
  assert.equal(fs.readFileSync(settings, 'utf8'), JSON.stringify({ permissions: { allow: [] } }, null, 2) + '\n');
  const applied = runCli(['install-hooks', '--apply'], { env });
  assert.equal(applied.status, 0, applied.stderr);
  const parsed = JSON.parse(fs.readFileSync(settings, 'utf8'));
  assert.ok(parsed.hooks.PreToolUse.some((g: { hooks: Array<{ command?: string }> }) =>
    g.hooks.some((h) => h.command?.includes(HOOK_TAG)),
  ));
  // Nothing written to the real ~/.claude or fake HOME.
  assert.equal(fs.existsSync(path.join(fakeHome, '.claude')), false);
});

test('invalid or non-object settings JSON fails with exit 1 and leaves the file untouched', (t) => {
  const dir = makeTmpDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = path.join(dir, 'settings.json');
  fs.writeFileSync(settings, '{ not valid json', 'utf8');
  const r1 = runCli(['install-hooks', '--settings', settings, '--apply']);
  assert.equal(r1.status, 1);
  assert.match(r1.stderr, /JSON/);
  assert.equal(fs.readFileSync(settings, 'utf8'), '{ not valid json');
  fs.writeFileSync(settings, '[]', 'utf8');
  const r2 = runCli(['uninstall-hooks', '--settings', settings, '--apply']);
  assert.equal(r2.status, 1);
  assert.equal(fs.readFileSync(settings, 'utf8'), '[]');
});

test('install-hooks creates a new settings file on --apply (no backup needed)', (t) => {
  const dir = makeTmpDir();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = path.join(dir, 'nested', 'settings.json');
  const res = runCli(['install-hooks', '--settings', settings, '--apply']);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(fs.existsSync(settings), true);
  assert.equal(backups(settings).length, 0);
  const parsed = JSON.parse(fs.readFileSync(settings, 'utf8'));
  assert.equal(Object.keys(parsed.hooks).length, INSTALLED_EVENTS.length);
});
