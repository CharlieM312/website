import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DAY_MS = 24 * 60 * 60 * 1000;

function parseSemver(version) {
    const match = String(version || '').trim().match(/(\d+)\.(\d+)\.(\d+)/);
    if (!match) return null;
    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(a, b) {
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
}

/**
 * Checks whether a dependency range string (e.g. "^15.0.5", ">=11.0.13", "13.2.0", "latest")
 * allows the target minimum version (or a newer compatible version in the same range).
 */
function rangeSatisfiesTarget(rawRange, targetVersion, latestPkgVersion) {
    const cleaned = String(rawRange || '').replace(/^npm:/, '').trim();
    if (!cleaned) return false;
    if (cleaned === 'latest' || cleaned === '*') {
        const latestParsed = parseSemver(latestPkgVersion);
        const targetParsed = parseSemver(targetVersion);
        return Boolean(latestParsed && targetParsed && compareSemver(latestParsed, targetParsed) >= 0);
    }

    const target = parseSemver(targetVersion);
    if (!target) return false;

    // Handle OR ranges like "^11.0.5 || ^12.0.0"
    const alternatives = cleaned.split('||').map(part => part.trim()).filter(Boolean);
    return alternatives.some(part => {
        if (part.startsWith('^')) {
            const base = parseSemver(part.slice(1));
            if (!base) return false;
            if (base[0] > 0) {
                return target[0] === base[0] && compareSemver(target, base) >= 0;
            }
            if (base[1] > 0) {
                return target[0] === 0 && target[1] === base[1] && compareSemver(target, base) >= 0;
            }
            return target[0] === 0 && target[1] === 0 && target[2] === base[2];
        }
        if (part.startsWith('~')) {
            const base = parseSemver(part.slice(1));
            if (!base) return false;
            return target[0] === base[0] && target[1] === base[1] && target[2] >= base[2];
        }
        if (part.startsWith('>=')) {
            const base = parseSemver(part.slice(2));
            return Boolean(base && compareSemver(target, base) >= 0);
        }
        const exact = parseSemver(part);
        return Boolean(exact && compareSemver(exact, target) >= 0);
    });
}

function parseMinimalAgeDays(yarnrcText) {
    const match = yarnrcText.match(/npmMinimalAgeGate:\s*['"]?(\d+)d['"]?/i);
    return match ? Number(match[1]) : 0;
}

function extractPackageNameFromLockHeader(header) {
    // e.g. '"@jest/reporters@npm:30.5.2"' -> '@jest/reporters'
    // e.g. '"@parcel/watcher@npm:2.6.0, @parcel/watcher@npm:^2.4.1"' -> '@parcel/watcher'
    const firstEntry = header.split(',')[0].trim().replace(/^"|"$/g, '');
    const atNpm = firstEntry.indexOf('@npm:');
    if (atNpm > 0) return firstEntry.slice(0, atNpm);
    const atPatch = firstEntry.indexOf('@patch:');
    if (atPatch > 0) return firstEntry.slice(0, atPatch);
    return firstEntry;
}

function findDirectParentsInLockfile(lockText, targetPackages) {
    const targetSet = new Set(targetPackages);
    const parents = Object.fromEntries(targetPackages.map(pkg => [pkg, new Map()]));
    const blocks = lockText.split(/\r?\n\r?\n/);

    for (const block of blocks) {
        const lines = block.split(/\r?\n/);
        if (lines.length === 0) continue;
        const header = lines[0].replace(/:$/, '');
        if (!header || header.startsWith('#') || header.startsWith('__metadata')) continue;

        const parentName = extractPackageNameFromLockHeader(header);
        let inDeps = false;

        for (let i = 1; i < lines.length; i++) {
            const line = lines[i];
            if (/^  (dependencies|optionalDependencies):/.test(line)) {
                inDeps = true;
                continue;
            }
            if (!line.startsWith('    ')) {
                inDeps = false;
                continue;
            }
            if (!inDeps) continue;

            const match = line.match(/^    "?([^":\s]+)"?:\s*"?([^"]+)"?/);
            if (!match) continue;

            const depName = match[1];
            const depRange = match[2].replace(/^npm:/, '');
            if (targetSet.has(depName) && parentName !== depName) {
                parents[depName].set(parentName, depRange);
            }
        }
    }

    return parents;
}

const registryCache = new Map();

async function fetchNpmPackage(packageName) {
    if (registryCache.has(packageName)) {
        return registryCache.get(packageName);
    }

    const encoded = packageName.startsWith('@')
        ? `@${encodeURIComponent(packageName.slice(1))}`
        : encodeURIComponent(packageName);
    const response = await fetch(`https://registry.npmjs.org/${encoded}`, {
        headers: {
            Accept: 'application/json'
        }
    });

    if (!response.ok) {
        throw new Error(`npm registry returned ${response.status} for ${packageName}`);
    }

    const data = await response.json();
    registryCache.set(packageName, data);
    return data;
}

function getAgeDays(publishedIso) {
    if (!publishedIso) return Infinity;
    const publishedMs = Date.parse(publishedIso);
    if (Number.isNaN(publishedMs)) return Infinity;
    return (Date.now() - publishedMs) / DAY_MS;
}

function parseArgs(argv) {
    let jsonOutputPath = '';
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--json' && argv[i + 1]) {
            jsonOutputPath = argv[i + 1];
            i++;
        }
    }
    return { jsonOutputPath };
}

async function main() {
    const { jsonOutputPath } = parseArgs(process.argv.slice(2));
    const appDir = resolve(process.cwd(), 'app');
    const pkgJson = JSON.parse(await readFile(resolve(appDir, 'package.json'), 'utf8'));
    const resolutions = pkgJson.resolutions || {};
    const resolvedEntries = Object.entries(resolutions);

    if (resolvedEntries.length === 0) {
        const message = 'No `resolutions` found in `app/package.json` — nothing to check.';
        console.log(message);
        if (jsonOutputPath) {
            await writeFile(jsonOutputPath, JSON.stringify({ readyToRemove: [], stillNeeded: [], markdown: message }, null, 2));
        }
        return;
    }

    const lockText = await readFile(resolve(appDir, 'yarn.lock'), 'utf8');
    let minimalAgeDays = 0;
    try {
        const yarnrcText = await readFile(resolve(appDir, '.yarnrc.yml'), 'utf8');
        minimalAgeDays = parseMinimalAgeDays(yarnrcText);
    } catch {
        minimalAgeDays = 0;
    }

    const targetPackages = resolvedEntries.map(([name]) => name);
    const directParents = findDirectParentsInLockfile(lockText, targetPackages);

    const readyToRemove = [];
    const stillNeeded = [];

    for (const [resPkg, resRange] of resolvedEntries) {
        const targetVersionMatch = parseSemver(resRange);
        const targetVersion = targetVersionMatch ? targetVersionMatch.join('.') : resRange;

        const resRegistry = await fetchNpmPackage(resPkg);
        const resLatest = resRegistry['dist-tags']?.latest || '';
        const resLatestPublished = resRegistry.time?.[resLatest] || '';
        const resLatestAgeDays = getAgeDays(resLatestPublished);

        const parentMap = directParents[resPkg] || new Map();
        const blockers = [];
        const upgradeNotes = [];

        for (const [parentName, lockedRange] of parentMap.entries()) {
            const alreadySatisfies = rangeSatisfiesTarget(lockedRange, targetVersion, resLatest);
            if (alreadySatisfies) {
                if (lockedRange === 'latest' && resLatestAgeDays < minimalAgeDays) {
                    blockers.push({
                        parent: parentName,
                        latestVersion: resLatest,
                        reason: `uses \`latest\`, but \`${resPkg}@${resLatest}\` is only ${resLatestAgeDays.toFixed(1)}d old (age gate: ${minimalAgeDays}d)`
                    });
                }
                continue;
            }

            const parentRegistry = await fetchNpmPackage(parentName);
            const parentLatest = parentRegistry['dist-tags']?.latest || '';
            const parentLatestMeta = parentRegistry.versions?.[parentLatest] || {};
            const parentLatestPublished = parentRegistry.time?.[parentLatest] || '';
            const parentLatestAgeDays = getAgeDays(parentLatestPublished);
            const latestDepRange =
                parentLatestMeta.dependencies?.[resPkg] ??
                parentLatestMeta.optionalDependencies?.[resPkg] ??
                null;

            if (latestDepRange === null) {
                if (parentLatestAgeDays >= minimalAgeDays) {
                    upgradeNotes.push(`upgrade \`${parentName}\` to \`${parentLatest}\` (no longer depends on \`${resPkg}\`)`);
                } else {
                    blockers.push({
                        parent: parentName,
                        latestVersion: parentLatest,
                        reason: `\`${parentName}@${parentLatest}\` drops \`${resPkg}\`, waiting for ${minimalAgeDays}d age gate (${parentLatestAgeDays.toFixed(1)}d old)`
                    });
                }
            } else if (rangeSatisfiesTarget(latestDepRange, targetVersion, resLatest)) {
                if (parentLatestAgeDays >= minimalAgeDays) {
                    upgradeNotes.push(`upgrade \`${parentName}\` to \`${parentLatest}\` (requests \`${resPkg}@${latestDepRange}\`)`);
                } else {
                    blockers.push({
                        parent: parentName,
                        latestVersion: parentLatest,
                        reason: `\`${parentName}@${parentLatest}\` updates range to \`${latestDepRange}\`, waiting for ${minimalAgeDays}d age gate (${parentLatestAgeDays.toFixed(1)}d old)`
                    });
                }
            } else {
                blockers.push({
                    parent: parentName,
                    latestVersion: parentLatest,
                    reason: `latest \`${parentName}@${parentLatest}\` still requires \`${resPkg}: ${latestDepRange}\``
                });
            }
        }

        if (blockers.length === 0) {
            readyToRemove.push({
                package: resPkg,
                resolution: resRange,
                latestVersion: resLatest,
                publishedAt: resLatestPublished,
                notes: upgradeNotes.length > 0
                    ? upgradeNotes.join('; ')
                    : `all consumers already accept \`${resPkg}@${resLatest}\` (past ${minimalAgeDays}d age gate)`
            });
        } else {
            stillNeeded.push({
                package: resPkg,
                resolution: resRange,
                blockers
            });
        }
    }

    const lines = [
        '## Security Resolutions Status (`app/package.json`)',
        '',
        `Checked on **${new Date().toISOString().slice(0, 10)}** (Yarn \`npmMinimalAgeGate\`: \`${minimalAgeDays}d\`).`,
        ''
    ];

    if (readyToRemove.length > 0) {
        lines.push('### Ready to Remove');
        for (const item of readyToRemove) {
            lines.push(`- **\`${item.package}\`** (\`${item.resolution}\`) — ${item.notes}`);
        }
        lines.push('');
    }

    if (stillNeeded.length > 0) {
        lines.push('### Still Needed');
        for (const item of stillNeeded) {
            const reasons = item.blockers.map(b => b.reason).join('; ');
            lines.push(`- **\`${item.package}\`** (\`${item.resolution}\`) — ${reasons}`);
        }
        lines.push('');
    }

    const markdown = lines.join('\n');
    console.log(markdown);

    if (process.env.GITHUB_STEP_SUMMARY) {
        await appendFile(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
    }

    if (jsonOutputPath) {
        await writeFile(
            jsonOutputPath,
            JSON.stringify({ readyToRemove, stillNeeded, markdown }, null, 2)
        );
    }
}

main().catch(error => {
    console.error('Failed to check resolutions:', error);
    process.exit(1);
});
