/**
 * 仓库 XML 解析测试。全部用内联 XML，不联网。
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  REPOSITORY_URL,
  officialUrl,
  parseCmdlineToolsArchive,
} from '../main/tools/sdk-repository.js';

/** 拼一个 remotePackage 块 */
function pkg({ path, major, minor = 0, micro = 0, channel = 'channel-0', host = 'windows', url, checksum = 'abc123', kind = 'sha1' }) {
  const hostLine = host === null ? '' : `<host-os>${host}</host-os>`;
  return `
  <remotePackage path="${path}">
    <revision><major>${major}</major><minor>${minor}</minor><micro>${micro}</micro></revision>
    <channelRef ref="${channel}"/>
    <archives>
      <archive>
        <complete>
          <size>123456</size>
          <checksum type="${kind}">${checksum}</checksum>
          <url>${url}</url>
        </complete>
        ${hostLine}
      </archive>
    </archives>
  </remotePackage>`;
}

function wrap(...blocks) {
  return `<?xml version="1.0"?><sdk:sdk-repository xmlns:sdk="http://schemas.android.com/sdk">${blocks.join('')}</sdk:sdk-repository>`;
}

test('在多个版本里挑出 19.0 的 Windows 稳定包', () => {
  const xml = wrap(
    pkg({ path: 'cmdline-tools;20.0', major: 20, url: 'cmdline-tools-20.zip', checksum: 'v20' }),
    pkg({ path: 'cmdline-tools;19.0', major: 19, url: 'commandlinetools-win-1900000_latest.zip', checksum: 'v19' }),
    pkg({ path: 'cmdline-tools;18.0', major: 18, url: 'cmdline-tools-18.zip', checksum: 'v18' }),
  );
  const result = parseCmdlineToolsArchive(xml);
  assert.equal(result.version, '19.0.0');
  assert.equal(result.checksum, 'v19');
  assert.equal(result.kind, 'sha1');
  assert.equal(result.url, 'https://dl.google.com/android/repository/commandlinetools-win-1900000_latest.zip');
});

test('跳过测试通道与其它平台的包', () => {
  const xml = wrap(
    pkg({ path: 'cmdline-tools;19.0', major: 19, channel: 'channel-3', url: 'beta.zip', checksum: 'beta' }),
    pkg({ path: 'cmdline-tools;19.0', major: 19, host: 'linux', url: 'linux.zip', checksum: 'linux' }),
    pkg({ path: 'cmdline-tools;19.0', major: 19, host: null, url: 'universal.zip', checksum: 'universal' }),
  );
  const result = parseCmdlineToolsArchive(xml);
  // 没有 host-os 视为通用包，可以用
  assert.equal(result.checksum, 'universal');
});

test('没有可用包时抛 E_SDK_REPOSITORY_PARSE', () => {
  const xml = wrap(
    pkg({ path: 'cmdline-tools;20.0', major: 20, url: 'a.zip' }),
    pkg({ path: 'platform-tools', major: 35, url: 'b.zip' }),
  );
  assert.throws(
    () => parseCmdlineToolsArchive(xml),
    (error) => {
      assert.equal(error.code, 'E_SDK_REPOSITORY_PARSE');
      return true;
    },
  );
});

test('拿到的不是仓库内容时也要报错，不能静默', () => {
  assert.throws(
    () => parseCmdlineToolsArchive('<html>403 Forbidden</html>'),
    (error) => error.code === 'E_SDK_REPOSITORY_PARSE',
  );
});

test('拒绝把下载地址指到非 Google 主机', () => {
  const xml = wrap(pkg({ path: 'cmdline-tools;19.0', major: 19, url: 'https://evil.example.com/x.zip' }));
  assert.throws(
    () => parseCmdlineToolsArchive(xml),
    (error) => {
      assert.equal(error.code, 'E_SDK_SOURCE_UNTRUSTED');
      return true;
    },
  );
});

test('拒绝 http 明文地址', () => {
  assert.throws(
    () => officialUrl('http://dl.google.com/x.zip'),
    (error) => error.code === 'E_SDK_SOURCE_UNTRUSTED',
  );
});

test('officialUrl 支持相对路径与绝对路径', () => {
  assert.equal(officialUrl('a.zip'), 'https://dl.google.com/android/repository/a.zip');
  assert.equal(
    officialUrl('https://dl.google.com/android/repository/a.zip'),
    'https://dl.google.com/android/repository/a.zip',
  );
  assert.equal(officialUrl('./a.zip', REPOSITORY_URL), 'https://dl.google.com/android/repository/a.zip');
});
