#!/usr/bin/env node
/**
 * Prune historical Electron installer versions from a single Aliyun OSS channel directory,
 * keeping the newest N versions (default: 3) plus any manifest-referenced files.
 *
 * Cross-platform (macOS / Windows) for Node 20+/22 with zero third-party dependencies.
 *
 * Usage:
 *   node scripts/prune-oss-updates.mjs --prefix core/updates/public/mac/arm64/ [--keep 3] [--dry-run]
 *   node scripts/prune-oss-updates.mjs --env public --os win --arch x64 [--keep 3] [--dry-run]
 *
 * Required env vars:
 *   OSS_ACCESS_KEY_ID
 *   OSS_ACCESS_KEY_SECRET
 * Optional env vars:
 *   OSS_BUCKET (default: asynctest)
 *   OSS_ENDPOINT (default: oss-cn-shenzhen.aliyuncs.com)
 *   KEEP_VERSIONS (default: 3)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_BUCKET = 'asynctest';
const DEFAULT_ENDPOINT = 'oss-cn-shenzhen.aliyuncs.com';
const DEFAULT_KEEP_VERSIONS = 3;
const DEFAULT_KEEP_BLOCKMAPS = 20;
const CHANNEL_PREFIX_RE = /^core\/updates\/[^/]+\/[^/]+\/[^/]+\/$/;
const DELETE_BATCH_LIMIT = 1000;

/**
 * Decode basic XML character entities returned by Aliyun OSS XML responses.
 */
export function decodeXmlEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

/**
 * Escape text safely for XML payloads.
 */
export function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Parse a SemVer 2.0.0 string into structured numeric/prerelease fields.
 * Returns null if the string is not a strict MAJOR.MINOR.PATCH[-prerelease][+build] version.
 */
export function parseSemver(versionStr) {
  if (typeof versionStr !== 'string') return null;
  const trimmed = versionStr.trim();
  const match = trimmed.match(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
  );
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const prereleaseRaw = match[4] || '';
  const build = match[5] || '';
  const prerelease = prereleaseRaw ? prereleaseRaw.split('.') : [];

  for (const ident of prerelease) {
    // Per SemVer 2.0.0 §9, numeric identifiers must not include leading zeroes.
    if (/^\d+$/.test(ident) && ident.length > 1 && ident.startsWith('0')) {
      return null;
    }
  }

  const precedenceKey = `${major}.${minor}.${patch}${prerelease.length ? `-${prerelease.join('.')}` : ''}`;
  return {
    major,
    minor,
    patch,
    prerelease,
    build,
    version: precedenceKey,
    raw: trimmed,
  };
}

/**
 * Compare two SemVer strings or parsed SemVer objects per SemVer 2.0.0 §11.
 * Returns -1 if a < b, 0 if equal precedence, 1 if a > b.
 */
export function compareSemver(aInput, bInput) {
  const a = typeof aInput === 'string' ? parseSemver(aInput) : aInput;
  const b = typeof bInput === 'string' ? parseSemver(bInput) : bInput;
  if (!a || !b) {
    throw new Error(`Cannot compare invalid SemVer: ${String(aInput)} vs ${String(bInput)}`);
  }

  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;

  const aPre = a.prerelease;
  const bPre = b.prerelease;
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i += 1) {
    if (i >= aPre.length) return -1;
    if (i >= bPre.length) return 1;
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === bi) continue;

    const aNum = /^(?:0|[1-9]\d*)$/.test(ai);
    const bNum = /^(?:0|[1-9]\d*)$/.test(bi);
    if (aNum && bNum) {
      const na = BigInt(ai);
      const nb = BigInt(bi);
      return na < nb ? -1 : 1;
    }
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;
    return ai < bi ? -1 : 1;
  }
  return 0;
}

/**
 * Extract SemVer from an electron-builder top-level installer/blockmap filename.
 * Correctly strips architecture, platform, channel, and `.blockmap` suffixes so
 * tokens like `-arm64`, `-mac`, `_x64`, `_public`, `_internal` are never mistaken
 * for SemVer prerelease suffixes.
 *
 * Returns null for non-matching files, nested paths, directory markers, or manifests.
 */
export function extractArtifactVersion(filename, { productPrefix = 'AsyncTest' } = {}) {
  if (typeof filename !== 'string' || !filename) return null;
  if (filename.includes('/') || filename.endsWith('/')) return null;
  if (/\.ya?ml$/i.test(filename)) return null;

  const extMatch = filename.match(/^(.+?)\.(?:zip|dmg|exe)(?:\.blockmap)?$/);
  if (!extMatch) return null;

  let stem = extMatch[1];
  // Strip known electron-builder platform/arch/packaging suffixes from right to left.
  // Channel words (`public`, `internal`) are only stripped after `_` so hyphenated
  // prereleases like `-internal.1` cannot be altered.
  const trailingTokenRe =
    /(?:[-_](?:mac|win|linux|darwin|x64|arm64|ia32|armv7l|universal|setup|nsis|portable)|_(?:public|internal))$/i;
  while (trailingTokenRe.test(stem)) {
    stem = stem.replace(trailingTokenRe, '');
  }

  const escapedPrefix = productPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const prefixRe = new RegExp(`^${escapedPrefix}(?:[-_ ]Setup)?[-_ ](.+)$`);
  const prefixMatch = stem.match(prefixRe);
  if (!prefixMatch) return null;

  return parseSemver(prefixMatch[1]);
}

/**
 * Parse `latest.yml` / `latest-mac.yml` content for `version`, `path`, and `files[].url`.
 */
export function parseLatestYml(content) {
  if (typeof content !== 'string') {
    return { version: '', files: [] };
  }
  let version = '';
  let pathVal = '';
  const urls = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const verMatch = rawLine.match(/^version:\s*(?:'([^']+)'|"([^"]+)"|([^\s#]+))\s*$/);
    if (verMatch) {
      version = (verMatch[1] || verMatch[2] || verMatch[3] || '').trim();
      continue;
    }
    const urlMatch = rawLine.match(/^\s+-\s*url:\s*(?:'([^']+)'|"([^"]+)"|([^#]+?))\s*(?:#.*)?$/);
    if (urlMatch) {
      const val = (urlMatch[1] || urlMatch[2] || urlMatch[3] || '').trim();
      if (val) urls.push(val);
      continue;
    }
    const pathMatch = rawLine.match(/^path:\s*(?:'([^']+)'|"([^"]+)"|([^#]+?))\s*(?:#.*)?$/);
    if (pathMatch) {
      pathVal = (pathMatch[1] || pathMatch[2] || pathMatch[3] || '').trim();
    }
  }

  const files = [...new Set([...urls, ...(pathVal ? [pathVal] : [])])];
  return { version, files };
}

/**
 * Normalize and validate a single channel OSS prefix (`core/updates/<env>/<os>/<arch>/`).
 */
export function normalizeChannelPrefix(prefix) {
  if (typeof prefix !== 'string') {
    throw new Error('Channel prefix must be a string');
  }
  const clean = `${prefix.trim().replace(/^\/+/, '').replace(/\/+$/, '')}/`;
  if (!CHANNEL_PREFIX_RE.test(clean)) {
    throw new Error(
      `Refusing unsafe prefix "${prefix}". Must match core/updates/<env>/<os>/<arch>/`
    );
  }
  return clean;
}

/**
 * Build an Aliyun OSS Authorization header using HMAC-SHA1 v1 signing.
 */
export function signOssRequest({
  method,
  accessKeyId,
  accessKeySecret,
  canonicalizedResource,
  contentMd5 = '',
  contentType = '',
  dateHeader,
}) {
  const stringToSign = `${method}\n${contentMd5}\n${contentType}\n${dateHeader}\n${canonicalizedResource}`;
  const signature = crypto
    .createHmac('sha1', accessKeySecret)
    .update(stringToSign, 'utf8')
    .digest('base64');
  return `OSS ${accessKeyId}:${signature}`;
}

/**
 * Parse ListObjectsV2 XML response body.
 */
export function parseListObjectsV2Xml(xmlText) {
  const objects = [];
  const contentsRe = /<Contents>([\s\S]*?)<\/Contents>/g;
  let match;
  while ((match = contentsRe.exec(xmlText)) !== null) {
    const block = match[1];
    const keyMatch = block.match(/<Key>([\s\S]*?)<\/Key>/);
    const sizeMatch = block.match(/<Size>(\d+)<\/Size>/);
    const lastModifiedMatch = block.match(/<LastModified>([\s\S]*?)<\/LastModified>/);
    if (!keyMatch) continue;
    objects.push({
      key: decodeXmlEntities(keyMatch[1]),
      size: sizeMatch ? Number(sizeMatch[1]) : 0,
      lastModified: lastModifiedMatch ? decodeXmlEntities(lastModifiedMatch[1]) : '',
    });
  }

  const truncMatch = xmlText.match(/<IsTruncated>(true|false)<\/IsTruncated>/i);
  const isTruncated = Boolean(truncMatch && truncMatch[1].toLowerCase() === 'true');
  const nextTokenMatch = xmlText.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/);
  const nextContinuationToken = nextTokenMatch ? decodeXmlEntities(nextTokenMatch[1]) : '';
  return { objects, isTruncated, nextContinuationToken };
}

/**
 * Parse DeleteMultipleObjects XML response body for any <Error> entries.
 */
export function parseDeleteErrorsXml(xmlText) {
  const errors = [];
  if (!xmlText || !xmlText.trim()) return errors;
  const errRe = /<Error>([\s\S]*?)<\/Error>/g;
  let match;
  while ((match = errRe.exec(xmlText)) !== null) {
    const block = match[1];
    const keyMatch = block.match(/<Key>([\s\S]*?)<\/Key>/);
    const codeMatch = block.match(/<Code>([\s\S]*?)<\/Code>/);
    const msgMatch = block.match(/<Message>([\s\S]*?)<\/Message>/);
    errors.push({
      key: keyMatch ? decodeXmlEntities(keyMatch[1]) : '',
      code: codeMatch ? decodeXmlEntities(codeMatch[1]) : '',
      message: msgMatch ? decodeXmlEntities(msgMatch[1]) : '',
    });
  }
  return errors;
}

/**
 * Build DeleteMultipleObjects XML payload (max 1000 keys per request).
 */
export function buildDeleteXml(keys) {
  const entries = keys.map((k) => `<Object><Key>${escapeXml(k)}</Key></Object>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><Delete><Quiet>true</Quiet>${entries}</Delete>`;
}

/**
 * Create an Aliyun OSS REST client backed by `node:https`.
 */
export function createOssClient({ bucket, endpoint, accessKeyId, accessKeySecret }) {
  const cleanEndpoint = endpoint.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const cleanBucket = bucket.trim();
  const ak = accessKeyId.trim();
  const sk = accessKeySecret.trim();

  function request({ method, pathAndQuery, canonicalizedResource, body = null, contentType = '' }) {
    const bodyBuf = body === null ? null : Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
    const contentMd5 = bodyBuf ? crypto.createHash('md5').update(bodyBuf).digest('base64') : '';
    const dateHeader = new Date().toUTCString();
    const authorization = signOssRequest({
      method,
      accessKeyId: ak,
      accessKeySecret: sk,
      canonicalizedResource,
      contentMd5,
      contentType,
      dateHeader,
    });

    const headers = {
      Date: dateHeader,
      Authorization: authorization,
    };
    if (contentMd5) headers['Content-MD5'] = contentMd5;
    if (contentType) headers['Content-Type'] = contentType;
    if (bodyBuf) headers['Content-Length'] = String(bodyBuf.length);

    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          hostname: `${cleanBucket}.${cleanEndpoint}`,
          port: 443,
          path: pathAndQuery,
          method,
          headers,
          timeout: 60000,
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            const raw = Buffer.concat(chunks);
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              resolve(raw.toString('utf8'));
            } else {
              const snippet = raw.toString('utf8').slice(0, 500);
              reject(new Error(`OSS ${method} ${pathAndQuery} failed with HTTP ${res.statusCode}: ${snippet}`));
            }
          });
        }
      );
      req.on('timeout', () => {
        req.destroy(new Error(`OSS ${method} ${pathAndQuery} timed out`));
      });
      req.on('error', reject);
      if (bodyBuf) req.write(bodyBuf);
      req.end();
    });
  }

  return {
    async listObjects(prefix, { maxKeys = 1000 } = {}) {
      const normalized = normalizeChannelPrefix(prefix);
      const all = [];
      let token = '';
      while (true) {
        const params = new URLSearchParams({
          'list-type': '2',
          prefix: normalized,
          'max-keys': String(maxKeys),
        });
        let canon = `/${cleanBucket}/`;
        if (token) {
          params.set('continuation-token', token);
          canon = `/${cleanBucket}/?continuation-token=${token}`;
        }
        const xml = await request({
          method: 'GET',
          pathAndQuery: `/?${params.toString()}`,
          canonicalizedResource: canon,
        });
        const page = parseListObjectsV2Xml(xml);
        all.push(...page.objects);
        if (!page.isTruncated) break;
        if (!page.nextContinuationToken) {
          throw new Error('OSS ListObjectsV2 returned IsTruncated=true without NextContinuationToken');
        }
        token = page.nextContinuationToken;
      }
      return all;
    },

    async getObjectText(key) {
      const cleanKey = key.replace(/^\/+/, '');
      const encodedPath = `/${cleanKey.split('/').map((seg) => encodeURIComponent(seg)).join('/')}`;
      return request({
        method: 'GET',
        pathAndQuery: encodedPath,
        canonicalizedResource: `/${cleanBucket}/${cleanKey}`,
      });
    },

    async deleteObjects(keys) {
      const batches = [];
      for (let i = 0; i < keys.length; i += DELETE_BATCH_LIMIT) {
        const batch = keys.slice(i, i + DELETE_BATCH_LIMIT);
        const xmlBody = buildDeleteXml(batch);
        const respXml = await request({
          method: 'POST',
          pathAndQuery: '/?delete',
          canonicalizedResource: `/${cleanBucket}/?delete`,
          body: xmlBody,
          contentType: 'application/xml; charset=utf-8',
        });
        const errors = parseDeleteErrorsXml(respXml);
        if (errors.length > 0) {
          throw new Error(`OSS DeleteMultipleObjects returned ${errors.length} error(s): ${JSON.stringify(errors.slice(0, 5))}`);
        }
        batches.push({ requested: batch.length, errors: 0 });
      }
      return batches;
    },
  };
}

/**
 * Pure planning function: computes which objects to protect and which old-version objects to delete.
 * Throws if the channel has no valid `latest*.yml` manifest (fail-safe against accidental wipes).
 */
export function planPrune({
  prefix,
  objects,
  manifestsByKey,
  keepVersions = DEFAULT_KEEP_VERSIONS,
  keepBlockmaps = DEFAULT_KEEP_BLOCKMAPS,
  productPrefix = 'AsyncTest',
}) {
  const normalizedPrefix = normalizeChannelPrefix(prefix);
  if (!Number.isInteger(keepVersions) || keepVersions < 1) {
    throw new Error(`keepVersions must be a positive integer, got: ${keepVersions}`);
  }
  const effectiveKeepBlockmaps = Math.max(keepVersions, Number.isInteger(keepBlockmaps) && keepBlockmaps >= 1 ? keepBlockmaps : keepVersions);

  const protectedKeys = new Set();
  const protectedVersions = new Set();
  const manifestSummaries = [];

  for (const [mKey, content] of Object.entries(manifestsByKey || {})) {
    if (!mKey.startsWith(normalizedPrefix)) continue;
    const rel = mKey.slice(normalizedPrefix.length);
    if (rel.includes('/')) continue;

    protectedKeys.add(mKey);
    const parsed = parseLatestYml(content);
    const parsedVer = parseSemver(parsed.version);
    if (!parsedVer) {
      throw new Error(`Manifest ${mKey} does not declare a valid SemVer version: "${parsed.version}"`);
    }
    protectedVersions.add(parsedVer.version);

    for (const ref of parsed.files) {
      if (!ref || ref.includes('/')) continue;
      const refKey = `${normalizedPrefix}${ref}`;
      protectedKeys.add(refKey);
      if (!ref.endsWith('.blockmap')) {
        protectedKeys.add(`${refKey}.blockmap`);
      }
    }

    manifestSummaries.push({
      key: mKey,
      version: parsedVer.version,
      files: parsed.files,
    });
  }

  if (manifestSummaries.length === 0) {
    throw new Error(`Refusing to prune ${normalizedPrefix}: no latest*.yml manifest found in channel`);
  }

  const versionArtifacts = new Map();
  const preserved = [];

  for (const obj of objects) {
    const key = obj.key;
    if (typeof key !== 'string' || !key.startsWith(normalizedPrefix)) {
      throw new Error(`Unexpected object outside channel prefix ${normalizedPrefix}: ${key}`);
    }

    if (key.endsWith('/')) {
      protectedKeys.add(key);
      preserved.push({ ...obj, reason: 'directory_placeholder' });
      continue;
    }

    const rel = key.slice(normalizedPrefix.length);
    if (rel.includes('/')) {
      protectedKeys.add(key);
      preserved.push({ ...obj, reason: 'nested_object' });
      continue;
    }

    if (/\.ya?ml$/i.test(rel)) {
      protectedKeys.add(key);
      preserved.push({ ...obj, reason: 'yaml_manifest' });
      continue;
    }

    const parsedVer = extractArtifactVersion(rel, { productPrefix });
    if (!parsedVer) {
      protectedKeys.add(key);
      preserved.push({ ...obj, reason: 'non_matching_file' });
      continue;
    }

    if (!versionArtifacts.has(parsedVer.version)) {
      versionArtifacts.set(parsedVer.version, { semver: parsedVer, objects: [] });
    }
    versionArtifacts.get(parsedVer.version).objects.push(obj);
  }

  // Sort discovered versions descending (newest first)
  const discoveredVersionsDesc = [...versionArtifacts.values()]
    .map((entry) => entry.semver)
    .sort((a, b) => compareSemver(b, a));

  for (const ver of discoveredVersionsDesc.slice(0, keepVersions)) {
    protectedVersions.add(ver.version);
  }

  const protectedBlockmapVersions = new Set(protectedVersions);
  for (const ver of discoveredVersionsDesc.slice(0, effectiveKeepBlockmaps)) {
    protectedBlockmapVersions.add(ver.version);
  }

  const keepArtifacts = [];
  const deleteList = [];

  for (const ver of discoveredVersionsDesc) {
    const group = versionArtifacts.get(ver.version);
    const isProtectedVersion = protectedVersions.has(ver.version);
    const isProtectedBlockmap = protectedBlockmapVersions.has(ver.version);
    for (const obj of group.objects) {
      if (isProtectedVersion || protectedKeys.has(obj.key)) {
        keepArtifacts.push({ ...obj, version: ver.version, reason: isProtectedVersion ? 'kept_version' : 'manifest_referenced' });
      } else if (isProtectedBlockmap && obj.key.endsWith('.blockmap')) {
        keepArtifacts.push({ ...obj, version: ver.version, reason: 'kept_blockmap' });
      } else {
        // Hard safety checks before adding to deleteList
        if (!obj.key.startsWith(normalizedPrefix) || obj.key.endsWith('/') || obj.key.slice(normalizedPrefix.length).includes('/')) {
          throw new Error(`Safety assertion failed for delete candidate: ${obj.key}`);
        }
        deleteList.push({ ...obj, version: ver.version });
      }
    }
  }

  deleteList.sort((a, b) => a.key.localeCompare(b.key));

  return {
    prefix: normalizedPrefix,
    keepVersions,
    keepBlockmaps: effectiveKeepBlockmaps,
    manifests: manifestSummaries,
    discoveredVersions: discoveredVersionsDesc.map((v) => v.version),
    keptVersions: discoveredVersionsDesc
      .filter((v) => protectedVersions.has(v.version))
      .map((v) => v.version),
    keptBlockmapVersions: discoveredVersionsDesc
      .filter((v) => protectedBlockmapVersions.has(v.version))
      .map((v) => v.version),
    prunedVersions: discoveredVersionsDesc
      .filter((v) => !protectedVersions.has(v.version))
      .map((v) => v.version),
    preservedOtherCount: preserved.length,
    preservedOther: preserved,
    keepArtifactsCount: keepArtifacts.length,
    deleteCount: deleteList.length,
    deleteBytes: deleteList.reduce((acc, item) => acc + Number(item.size || 0), 0),
    deleteList,
  };
}

/**
 * Execute pruning against OSS (or dry-run) using the given OSS client.
 */
export async function runPrune({
  ossClient,
  prefix,
  keepVersions = DEFAULT_KEEP_VERSIONS,
  keepBlockmaps = DEFAULT_KEEP_BLOCKMAPS,
  dryRun = false,
  productPrefix = 'AsyncTest',
  maxKeys = 1000,
}) {
  const normalizedPrefix = normalizeChannelPrefix(prefix);
  const objects = await ossClient.listObjects(normalizedPrefix, { maxKeys });

  const manifestKeys = objects
    .map((o) => o.key)
    .filter((k) => {
      if (!k.startsWith(normalizedPrefix) || k.endsWith('/')) return false;
      const rel = k.slice(normalizedPrefix.length);
      return !rel.includes('/') && /^latest.*\.ya?ml$/i.test(rel);
    })
    .sort();

  if (manifestKeys.length === 0) {
    throw new Error(`No latest*.yml manifest found under ${normalizedPrefix}; aborting without deletion`);
  }

  const manifestsByKey = {};
  for (const mKey of manifestKeys) {
    manifestsByKey[mKey] = await ossClient.getObjectText(mKey);
  }

  const plan = planPrune({
    prefix: normalizedPrefix,
    objects,
    manifestsByKey,
    keepVersions,
    keepBlockmaps,
    productPrefix,
  });

  if (!dryRun && plan.deleteList.length > 0) {
    const keysToDelete = plan.deleteList.map((item) => item.key);
    const batches = await ossClient.deleteObjects(keysToDelete);
    return { ...plan, dryRun, executed: true, batches };
  }

  return { ...plan, dryRun, executed: false, batches: [] };
}

export function parseCliArgs(argv, env = process.env) {
  const args = {
    prefix: '',
    appEnv: env.APP_ENV || '',
    os: '',
    arch: '',
    keep: Number(env.KEEP_VERSIONS || DEFAULT_KEEP_VERSIONS),
    keepBlockmaps: Number(env.KEEP_BLOCKMAPS || DEFAULT_KEEP_BLOCKMAPS),
    dryRun: false,
    bucket: env.OSS_BUCKET || DEFAULT_BUCKET,
    endpoint: env.OSS_ENDPOINT || DEFAULT_ENDPOINT,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--dry-run') {
      args.dryRun = true;
    } else if (token === '--json') {
      args.json = true;
    } else if (token === '--prefix') {
      args.prefix = argv[++i] || '';
    } else if (token === '--env') {
      args.appEnv = argv[++i] || '';
    } else if (token === '--os') {
      args.os = argv[++i] || '';
    } else if (token === '--arch') {
      args.arch = argv[++i] || '';
    } else if (token === '--keep') {
      args.keep = Number(argv[++i]);
    } else if (token === '--keep-blockmaps') {
      args.keepBlockmaps = Number(argv[++i]);
    } else if (token === '--bucket') {
      args.bucket = argv[++i] || '';
    } else if (token === '--endpoint') {
      args.endpoint = argv[++i] || '';
    } else if (token === '--help' || token === '-h') {
      args.help = true;
    } else {
      throw new Error(`Unknown CLI argument: ${token}`);
    }
  }

  if (!args.prefix && args.appEnv && args.os && args.arch) {
    args.prefix = `core/updates/${args.appEnv}/${args.os}/${args.arch}/`;
  }
  return args;
}

function formatGiB(bytes) {
  return `${(bytes / (1024 ** 3)).toFixed(4)} GiB`;
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2), process.env);
  if (cli.help) {
    console.log(
      'Usage: node scripts/prune-oss-updates.mjs (--prefix <core/updates/env/os/arch/> | --env <env> --os <os> --arch <arch>) [--keep 3] [--dry-run] [--json]'
    );
    return;
  }

  if (!cli.prefix) {
    throw new Error('Missing --prefix (or --env + --os + --arch)');
  }
  const normalizedPrefix = normalizeChannelPrefix(cli.prefix);

  const accessKeyId = (process.env.OSS_ACCESS_KEY_ID || '').trim();
  const accessKeySecret = (process.env.OSS_ACCESS_KEY_SECRET || '').trim();
  if (!accessKeyId || !accessKeySecret) {
    throw new Error('Missing OSS_ACCESS_KEY_ID or OSS_ACCESS_KEY_SECRET environment variable');
  }

  const ossClient = createOssClient({
    bucket: cli.bucket,
    endpoint: cli.endpoint,
    accessKeyId,
    accessKeySecret,
  });

  const result = await runPrune({
    ossClient,
    prefix: normalizedPrefix,
    keepVersions: cli.keep,
    keepBlockmaps: cli.keepBlockmaps,
    dryRun: cli.dryRun,
  });

  if (cli.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const modeLabel = result.dryRun ? '[DRY-RUN]' : '[PRUNE]';
  console.log(`${modeLabel} Channel: ${result.prefix} (keep=${result.keepVersions}, keepBlockmaps=${result.keepBlockmaps})`);
  console.log(
    `  Manifests: ${result.manifests.map((m) => `${path.posix.basename(m.key)}=${m.version}`).join(', ')}`
  );
  console.log(`  Discovered versions (${result.discoveredVersions.length}): ${result.discoveredVersions.join(', ')}`);
  console.log(`  Kept versions (${result.keptVersions.length}): ${result.keptVersions.join(', ')}`);
  console.log(`  Non-matching / protected files preserved: ${result.preservedOtherCount}`);
  if (result.deleteCount === 0) {
    console.log('  Objects to delete: 0 (nothing to prune)');
    return;
  }
  console.log(
    `  ${result.dryRun ? 'Would delete' : 'Deleted'} ${result.deleteCount} object(s) (${formatGiB(result.deleteBytes)}):`
  );
  for (const item of result.deleteList) {
    console.log(`    - ${item.key} (${item.size} bytes, v${item.version})`);
  }
}

function isDirectInvocation() {
  if (!process.argv[1]) return false;
  try {
    return (
      fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isDirectInvocation()) {
  main().catch((err) => {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
