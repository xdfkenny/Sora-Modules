#!/usr/bin/env node
/* Build a Tachimanga / Mihon extension repository index for the manga
 * sources that exist in this repo's library.
 *
 * It does not build extensions itself. It reads the upstream Keiyoushi
 * index.json, keeps the extensions mapped in mapping.json, and writes:
 *   tachimanga/index.json  readable modern index
 *   tachimanga/index.pb    gzipped protobuf index consumed by Tachimanga/Mihon
 *   tachimanga/repo.json   repository metadata
 *
 * No npm dependencies. Requires Node 18+ (global fetch) unless
 * TACHIMANGA_UPSTREAM points at a local index.json file.
 *
 *   node tachimanga/build-index.js
 *   TACHIMANGA_UPSTREAM=/tmp/kei-index.json node tachimanga/build-index.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = __dirname;
const mapping = JSON.parse(fs.readFileSync(path.join(ROOT, 'mapping.json'), 'utf8'));
const upstreamSource = process.env.TACHIMANGA_UPSTREAM || mapping.upstream.indexUrl;

async function loadJson(source) {
  if (/^https?:\/\//.test(source)) {
    const res = await fetch(source, {
      headers: { 'User-Agent': 'xdfkenny-sora-modules/tachimanga-index' }
    });
    if (!res.ok) throw new Error('Upstream fetch failed: HTTP ' + res.status + ' ' + source);
    return res.json();
  }
  return JSON.parse(fs.readFileSync(source, 'utf8'));
}

/* ---- minimal protobuf wire encoder (only the fields index.proto uses) ---- */

function varint(value) {
  let v = BigInt(value);
  if (v < 0n) throw new Error('negative varint unsupported');
  const out = [];
  while (v > 127n) {
    out.push(Number((v & 127n) | 128n));
    v >>= 7n;
  }
  out.push(Number(v));
  return Buffer.from(out);
}

function tag(field, wire) {
  return varint((BigInt(field) << 3n) | BigInt(wire));
}

function bytesField(field, buf) {
  return Buffer.concat([tag(field, 2), varint(buf.length), buf]);
}

function stringField(field, value) {
  if (value === undefined || value === null || value === '') return Buffer.alloc(0);
  return bytesField(field, Buffer.from(String(value), 'utf8'));
}

function varintField(field, value) {
  if (value === undefined || value === null) return Buffer.alloc(0);
  return Buffer.concat([tag(field, 0), varint(value)]);
}

const CONTENT_WARNINGS = {
  CONTENT_WARNING_UNSPECIFIED: 0,
  CONTENT_WARNING_SAFE: 1,
  CONTENT_WARNING_MIXED: 2,
  CONTENT_WARNING_NSFW: 3
};

function contentWarning(value) {
  if (value === undefined || value === null) return 0;
  if (typeof value === 'number') return value;
  if (value in CONTENT_WARNINGS) return CONTENT_WARNINGS[value];
  const key = 'CONTENT_WARNING_' + String(value).toUpperCase();
  return CONTENT_WARNINGS[key] || 0;
}

function encodeSource(source) {
  const parts = [
    varintField(1, source.id),
    stringField(2, source.name),
    stringField(3, source.language),
    stringField(4, source.homeUrl)
  ];
  for (const mirror of (source.mirrorUrls || [])) parts.push(stringField(5, mirror));
  if (source.message) parts.push(stringField(7, source.message));
  return Buffer.concat(parts.filter(Boolean));
}

function encodeResources(resources) {
  return Buffer.concat([
    stringField(1, resources.apkUrl),
    stringField(2, resources.iconUrl),
    stringField(501, resources.jarUrl)
  ].filter(Boolean));
}

function encodeExtension(ext) {
  const parts = [
    stringField(1, ext.name),
    stringField(2, ext.packageName),
    bytesField(3, encodeResources(ext.resources || {})),
    stringField(4, ext.extensionLib),
    varintField(5, ext.versionCode),
    stringField(6, ext.versionName)
  ];
  const warning = contentWarning(ext.contentWarning);
  if (warning) parts.push(varintField(7, warning));
  for (const source of (ext.sources || [])) parts.push(bytesField(8, encodeSource(source)));
  return Buffer.concat(parts.filter(Boolean));
}

function encodeExtensionList(extensions) {
  return Buffer.concat(extensions.map(ext => bytesField(1, encodeExtension(ext))));
}

function encodeContact(contact) {
  return Buffer.concat([
    stringField(1, contact.website),
    stringField(2, contact.discord)
  ].filter(Boolean));
}

function encodeIndex(index) {
  return Buffer.concat([
    stringField(1, index.name),
    stringField(2, index.badgeLabel),
    stringField(3, index.signingKey),
    bytesField(4, encodeContact(index.contact || {})),
    stringField(5, index.iconUrl),
    bytesField(101, encodeExtensionList(index.extensionList.extensions))
  ].filter(Boolean));
}

/* ------------------------------- build -------------------------------- */

async function main() {
  const upstream = await loadJson(upstreamSource);
  if (!upstream || !upstream.extensionList || !Array.isArray(upstream.extensionList.extensions)) {
    throw new Error('Upstream index has no extensionList.extensions');
  }

  const packageToModules = new Map();
  for (const [moduleId, packages] of Object.entries(mapping.modules)) {
    for (const pkg of packages) {
      if (!packageToModules.has(pkg)) packageToModules.set(pkg, []);
      packageToModules.get(pkg).push(moduleId);
    }
  }

  const excludedPackages = new Set();
  for (const entries of Object.values(mapping.excluded || {})) {
    for (const entry of entries || []) {
      for (const pkg of entry.packages || []) excludedPackages.add(pkg);
    }
  }
  const overlap = [...packageToModules.keys()].filter(pkg => excludedPackages.has(pkg));
  if (overlap.length) {
    throw new Error('Package(s) listed as both included and excluded: ' + overlap.join(', '));
  }

  const byPackage = new Map(upstream.extensionList.extensions.map(ext => [ext.packageName, ext]));
  const missing = [...packageToModules.keys()].filter(pkg => !byPackage.has(pkg));
  if (missing.length) {
    throw new Error('Mapped extension(s) not found upstream: ' + missing.join(', '));
  }

  const selected = [...packageToModules.keys()].map(pkg => byPackage.get(pkg))
    .sort((a, b) => a.packageName.localeCompare(b.packageName));

  const repo = mapping.repository;
  const index = {
    name: repo.name,
    badgeLabel: repo.badgeLabel,
    signingKey: upstream.signingKey || mapping.upstream.signingKey,
    contact: {
      website: repo.website,
      discord: repo.discord
    },
    iconUrl: repo.iconUrl,
    extensionList: { extensions: selected }
  };

  // Keep only fields in the modern schema, preserving int64 values as JSON strings.
  const cleanIndex = {
    name: index.name,
    badgeLabel: index.badgeLabel,
    signingKey: index.signingKey,
    contact: index.contact,
    iconUrl: index.iconUrl,
    extensionList: {
      extensions: selected.map(ext => ({
        name: ext.name,
        packageName: ext.packageName,
        resources: {
          apkUrl: ext.resources.apkUrl,
          iconUrl: ext.resources.iconUrl,
          jarUrl: ext.resources.jarUrl
        },
        extensionLib: ext.extensionLib,
        versionCode: String(ext.versionCode),
        versionName: ext.versionName,
        contentWarning: ext.contentWarning,
        sources: (ext.sources || []).map(src => {
          const out = {
            id: String(src.id),
            name: src.name,
            language: src.language,
            homeUrl: src.homeUrl
          };
          if (src.mirrorUrls && src.mirrorUrls.length) out.mirrorUrls = src.mirrorUrls;
          if (src.message) out.message = src.message;
          return out;
        })
      }))
    }
  };

  fs.writeFileSync(path.join(ROOT, 'index.json'), JSON.stringify(cleanIndex, null, 2) + '\n');
  const pb = encodeIndex(cleanIndex);
  fs.writeFileSync(path.join(ROOT, 'index.pb'), zlib.gzipSync(pb, { level: 9 }));
  fs.writeFileSync(path.join(ROOT, 'repo.json'), JSON.stringify({
    meta: {
      name: repo.name,
      shortName: repo.badgeLabel,
      website: repo.website,
      signingKeyFingerprint: cleanIndex.signingKey
    }
  }, null, 2) + '\n');

  const modules = [...packageToModules.keys()].sort().map(pkg => {
    const ext = byPackage.get(pkg);
    return `- ${pkg} (${ext.versionName}) <- ${packageToModules.get(pkg).join(', ')}`;
  });
  console.log('Tachimanga index built: ' + selected.length + ' extension(s)');
  for (const line of modules) console.log(line);
}

main().catch(err => {
  console.error('build-index failed: ' + (err && err.stack ? err.stack : err));
  process.exitCode = 1;
});
