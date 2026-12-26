/**
 * Prune old backup files.
 *
 * Backup files are named `<instance>-YYYY-MM-DDTHH-MM-SS.json` (UTC).
 * A file is deleted when both conditions hold:
 *   1. It is older than `retentionDays`.
 *   2. It is not one of the newest `keepMin` files for its instance.
 *
 * Files that do not match the naming pattern are never touched.
 */

const fs = require('fs');
const path = require('path');

const BACKUP_NAME = /^(.+)-(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})\.json$/;

function parseBackupName(name) {
  const m = BACKUP_NAME.exec(name);
  if (!m) return null;
  const [, instance, y, mo, d, h, mi, s] = m;
  const time = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  return Number.isNaN(time) ? null : { instance, time };
}

/**
 * @param {string} dir            Backup directory.
 * @param {object} opts
 * @param {number} opts.retentionDays  Delete files older than this. 0 or less disables pruning.
 * @param {number} [opts.keepMin=10]   Always keep this many newest files per instance.
 * @param {number} [opts.now=Date.now()]
 * @param {boolean} [opts.dryRun=false]
 * @returns {{deleted: string[], kept: number, errors: string[]}}
 */
function pruneBackups(dir, { retentionDays, keepMin = 10, now = Date.now(), dryRun = false } = {}) {
  const result = { deleted: [], kept: 0, errors: [] };
  if (!(retentionDays > 0) || !fs.existsSync(dir)) return result;

  const cutoff = now - retentionDays * 24 * 60 * 60 * 1000;
  const byInstance = new Map();
  for (const name of fs.readdirSync(dir)) {
    const parsed = parseBackupName(name);
    if (!parsed) continue;
    if (!byInstance.has(parsed.instance)) byInstance.set(parsed.instance, []);
    byInstance.get(parsed.instance).push({ name, time: parsed.time });
  }

  for (const files of byInstance.values()) {
    files.sort((a, b) => b.time - a.time); // newest first
    files.forEach((file, index) => {
      if (index < keepMin || file.time >= cutoff) {
        result.kept++;
        return;
      }
      try {
        if (!dryRun) fs.unlinkSync(path.join(dir, file.name));
        result.deleted.push(file.name);
      } catch (err) {
        result.errors.push(`${file.name}: ${err.message}`);
        result.kept++;
      }
    });
  }

  return result;
}

module.exports = { pruneBackups, parseBackupName };
