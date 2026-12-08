/**
 * JRE 自动安装：干净机上「没有 Java 就装不了任何 SDK 包」的那条路。
 *
 * 覆盖：
 *   - 安装目录判定（bin/java.exe + release 两个都要）
 *   - 从 zip 解压到状态目录（含顶层目录收敛）
 *   - 已装过就跳过，不重复下载
 *   - 压缩包里没有 java 时报 E_JRE_ARCHIVE_INVALID
 *   - Adoptium assets API 的 JSON 解析
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { setStateDir } from '../main/core/state.js';
import {
  JRE_PACKAGE,
  installJre,
  jreDownloadUrls,
  jreHome,
  jreInstalled,
  jreJavaExe,
  resolveJreArchive,
} from '../main/tools/jre.js';
import { makeZip } from './fixtures/zip.js';

function useTempState(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `testbay-jre-${tag}-`));
  setStateDir(dir);
  return dir;
}

const isWin = process.platform === 'win32';
const JAVA_REL = isWin ? 'bin/java.exe' : 'bin/java';

/** 造一份结构合法的 JRE zip（Temurin 风格：唯一顶层目录） */
function jreZip(options = {}) {
  const files = [
    { name: `jdk-17.0.13+11-jre/${JAVA_REL}`, content: Buffer.from('stub-java'), method: 0 },
    { name: 'jdk-17.0.13+11-jre/release', content: Buffer.from('JAVA_VERSION="17.0.13"'), method: 8 },
  ];
  if (options.withoutJava) files.shift();
  return makeZip(files);
}

/** 假的下载/校验：把预置 zip 直接写到目标路径，并模拟一次进度回调 */
function fakeDownloader(zipBuffer) {
  return async (url, dest, options = {}) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, zipBuffer);
    if (typeof options.onProgress === 'function') {
      options.onProgress({ bytes: zipBuffer.length, total: zipBuffer.length, percent: 100 });
    }
    return { path: dest, bytes: zipBuffer.length, total: zipBuffer.length };
  };
}

const archiveOf = async () => ({
  url: 'https://example.invalid/jre.zip',
  checksum: 'deadbeef',
  kind: 'sha256',
  name: 'jre-17-win-x64.zip',
  size: 1024,
});

test('空状态目录下判定为未安装', () => {
  useTempState('empty');
  assert.equal(jreInstalled(), false);
  assert.equal(jreJavaExe(), null);
});

test('installJre 解压到状态目录并把顶层目录收敛掉', async () => {
  const state = useTempState('install');
  const events = [];
  const result = await installJre(
    { onEvent: (event) => events.push(event) },
    {
      resolveArchive: archiveOf,
      downloadFile: fakeDownloader(jreZip()),
      verifyChecksum: async () => {},
    },
  );

  assert.equal(result.ok, true);
  assert.equal(result.home, path.join(state, 'jre'));
  assert.equal(jreInstalled(), true);
  // 顶层 jdk-17.x-jre 已被收敛，java 直接在 <state>/jre/bin 下
  assert.ok(fs.existsSync(path.join(state, 'jre', ...JAVA_REL.split('/'))));
  assert.ok(fs.existsSync(path.join(state, 'jre', 'release')));
  assert.ok(events.some((event) => event.type === 'download' && event.package === JRE_PACKAGE));
});

test('已经装好时直接跳过，不再下载', async () => {
  useTempState('skip');
  let downloads = 0;
  const deps = {
    resolveArchive: async () => {
      throw new Error('不该走到查仓库');
    },
    downloadFile: async () => {
      downloads += 1;
      return { path: '', bytes: 0, total: 0 };
    },
    verifyChecksum: async () => {},
  };

  // 先装一次
  await installJre({}, { ...deps, resolveArchive: archiveOf, downloadFile: fakeDownloader(jreZip()) });
  const second = await installJre({}, deps);

  assert.equal(second.ok, true);
  assert.equal(second.skipped, true);
  assert.equal(downloads, 0);
});

test('压缩包里没有 bin/java 时抛 E_JRE_ARCHIVE_INVALID', async () => {
  useTempState('broken');
  await assert.rejects(
    () => installJre({}, {
      resolveArchive: archiveOf,
      downloadFile: fakeDownloader(jreZip({ withoutJava: true })),
      verifyChecksum: async () => {},
    }),
    (error) => error.code === 'E_JRE_ARCHIVE_INVALID',
  );
});

test('resolveJreArchive 解析 Adoptium assets JSON', async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ([{
      binary: {
        package: {
          name: 'OpenJDK17U-jre_x64_windows_hotspot_17.0.13_11.zip',
          link: 'https://github.com/adoptium/temurin17-binaries/releases/download/x/y.zip',
          checksum: 'abc123',
          size: 45678,
        },
      },
    }]),
  });

  const archive = await resolveJreArchive(fakeFetch);
  assert.equal(archive.name, 'OpenJDK17U-jre_x64_windows_hotspot_17.0.13_11.zip');
  assert.equal(archive.checksum, 'abc123');
  assert.equal(archive.kind, 'sha256');
  assert.match(archive.url, /^https:\/\/github\.com\//);
});

test('resolveJreArchive 在仓库不可用时给出可读错误', async () => {
  await assert.rejects(
    () => resolveJreArchive(async () => ({ ok: false, status: 503 })),
    (error) => error.code === 'E_JRE_REPOSITORY' && /503/.test(error.message),
  );
});

test('下载地址把清华镜像排在 GitHub 直链之前', () => {
  // GitHub releases 在国内经常连得上但拉不动（实测 30 秒无数据超时）
  const urls = jreDownloadUrls({
    name: 'OpenJDK17U-jre_x64_windows_hotspot_17.0.21.1_2.zip',
    url: 'https://github.com/adoptium/temurin17-binaries/releases/download/x/y.zip',
  });
  assert.equal(urls.length, 2);
  assert.match(urls[0], /^https:\/\/mirrors\.tuna\.tsinghua\.edu\.cn\/Adoptium\/17\/jre\/x64\/windows\//);
  assert.match(urls[1], /^https:\/\/github\.com\//);
});

test('文件名不是官方命名时只用原始链接', () => {
  const urls = jreDownloadUrls({ name: 'weird.zip', url: 'https://example.com/a.zip' });
  assert.deepEqual(urls, ['https://example.com/a.zip']);
});
