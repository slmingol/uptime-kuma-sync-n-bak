const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pruneBackups, parseBackupName } = require('../src/prune-backups.js');

const NOW = Date.UTC(2026, 11, 25, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

function stamp(daysAgo, hour = 0) {
  const d = new Date(NOW - daysAgo * DAY);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString().replace(/[:.]/g, '-').slice(0, -5);
}

describe('pruneBackups', () => {
  let dir;
  const make = (name) => fs.writeFileSync(path.join(dir, name), '{}');

  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('parses backup names and rejects others', () => {
    assert.deepStrictEqual(parseBackupName('primary-2026-12-25T23-20-16.json'),
      { instance: 'primary', time: Date.UTC(2026, 11, 25, 23, 20, 16) });
    assert.strictEqual(parseBackupName('notes.json'), null);
    assert.strictEqual(parseBackupName('primary-latest.json'), null);
  });

  it('does nothing when retentionDays is 0', () => {
    make(`primary-${stamp(400)}.json`);
    const r = pruneBackups(dir, { retentionDays: 0, keepMin: 0, now: NOW });
    assert.strictEqual(r.deleted.length, 0);
    assert.strictEqual(fs.readdirSync(dir).length, 1);
  });

  it('deletes old files and keeps recent ones', () => {
    const old = `primary-${stamp(60)}.json`;
    const fresh = `primary-${stamp(1)}.json`;
    make(old); make(fresh);
    const r = pruneBackups(dir, { retentionDays: 30, keepMin: 0, now: NOW });
    assert.deepStrictEqual(r.deleted, [old]);
    assert.deepStrictEqual(fs.readdirSync(dir), [fresh]);
  });

  it('keeps the newest keepMin files per instance even when old', () => {
    for (let i = 0; i < 5; i++) { make(`primary-${stamp(100 + i)}.json`); make(`secondary-${stamp(100 + i)}.json`); }
    const r = pruneBackups(dir, { retentionDays: 30, keepMin: 2, now: NOW });
    assert.strictEqual(r.deleted.length, 6);
    assert.strictEqual(fs.readdirSync(dir).filter(f => f.startsWith('primary-')).length, 2);
    assert.strictEqual(fs.readdirSync(dir).filter(f => f.startsWith('secondary-')).length, 2);
  });

  it('never touches files that do not match the pattern', () => {
    make('README.txt'); make('primary-manual.json');
    pruneBackups(dir, { retentionDays: 1, keepMin: 0, now: NOW });
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['README.txt', 'primary-manual.json']);
  });

  it('dry run reports but does not delete', () => {
    make(`primary-${stamp(60)}.json`);
    const r = pruneBackups(dir, { retentionDays: 30, keepMin: 0, now: NOW, dryRun: true });
    assert.strictEqual(r.deleted.length, 1);
    assert.strictEqual(fs.readdirSync(dir).length, 1);
  });

  it('returns empty result for a missing directory', () => {
    const r = pruneBackups(path.join(dir, 'nope'), { retentionDays: 30, now: NOW });
    assert.deepStrictEqual(r, { deleted: [], kept: 0, errors: [] });
  });
});
