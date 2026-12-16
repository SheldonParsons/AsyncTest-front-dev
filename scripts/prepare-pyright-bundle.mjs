#!/usr/bin/env node
/**
 * 将 pyright 运行时（核心 JS + Python stdlib typeshed，不含 196 个第三方 stubs 和 .map）
 * 打包为确定性的单文件 build/generated/pyright-runtime.zip。
 *
 * 设计要点：
 * 1. 固定条目排序与统一时间戳，确保同版本 pyright 每次构建产出字节完全一致，
 *    让 electron-updater 增量差分更新（blockmap）可以 100% 复用该文件、0 字节重复下载。
 * 2. 将 Windows 安装目录中的 5,252 个散文件压为 1 个压缩包，运行期首次启动 Python LSP 时
 *    才由 electron/lsp/pyrightServer.js 懒解压到 userData/pyright-runtime/<hash>/。
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PYRIGHT_DIR = path.join(ROOT_DIR, 'node_modules', 'pyright');
const OUT_DIR = path.join(ROOT_DIR, 'build', 'generated');
const OUT_ZIP = path.join(OUT_DIR, 'pyright-runtime.zip');
const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

const REQUIRED_FILES = [
  'langserver.index.js',
  'LICENSE.txt',
  'dist/pyright-langserver.js',
  'dist/pyright-internal.js',
  'dist/vendor.js',
];

const OPTIONAL_FILES = [
  'dist/vendor.js.LICENSE.txt',
];

function collectSortedFiles(dirPath, baseDir) {
  const results = [];
  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
        if (rel.endsWith('.map')) continue;
        results.push({ fullPath, rel });
      }
    }
  }
  walk(dirPath);
  return results;
}

async function main() {
  if (!fs.existsSync(PYRIGHT_DIR)) {
    throw new Error(`Missing pyright directory: ${PYRIGHT_DIR}. Run yarn install first.`);
  }

  const pyrightPkg = JSON.parse(fs.readFileSync(path.join(PYRIGHT_DIR, 'package.json'), 'utf8'));
  const files = [];

  for (const rel of REQUIRED_FILES) {
    const fullPath = path.join(PYRIGHT_DIR, rel);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing required pyright file: ${fullPath}`);
    }
    files.push({ fullPath, rel });
  }

  for (const rel of OPTIONAL_FILES) {
    const fullPath = path.join(PYRIGHT_DIR, rel);
    if (fs.existsSync(fullPath)) {
      files.push({ fullPath, rel });
    }
  }

  const stdlibDir = path.join(PYRIGHT_DIR, 'dist', 'typeshed-fallback', 'stdlib');
  if (!fs.existsSync(stdlibDir)) {
    throw new Error(`Missing pyright stdlib typeshed directory: ${stdlibDir}`);
  }
  files.push(...collectSortedFiles(stdlibDir, PYRIGHT_DIR));

  files.sort((a, b) => a.rel.localeCompare(b.rel));

  const zip = new JSZip();
  let totalRawBytes = 0;
  for (const item of files) {
    const content = fs.readFileSync(item.fullPath);
    totalRawBytes += content.length;
    zip.file(item.rel, content, {
      date: FIXED_DATE,
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
      unixPermissions: 0o644,
    });
  }

  // JSZip 为嵌套路径自动生成的目录条目默认带当前时间戳，统一覆写为 FIXED_DATE 保证字节级确定性
  for (const entry of Object.values(zip.files)) {
    entry.date = FIXED_DATE;
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
    platform: 'UNIX',
  });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_ZIP, buffer);

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  console.log(
    `[prepare-pyright] pyright@${pyrightPkg.version}: ${files.length} files, ` +
    `${(totalRawBytes / 1048576).toFixed(2)} MB raw -> ${(buffer.length / 1048576).toFixed(2)} MB zip ` +
    `(sha256:${sha256}) -> ${path.relative(ROOT_DIR, OUT_ZIP)}`
  );
}

main().catch((error) => {
  console.error('[prepare-pyright] failed:', error);
  process.exit(1);
});
