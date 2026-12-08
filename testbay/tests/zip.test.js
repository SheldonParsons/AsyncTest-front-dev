/**
 * zip 读取器测试。
 *
 * 仓库里没有 zip 写库，所以用 `fixtures/zip.js` 里的最小构造器：
 * 真实 zip 由测试造、解析由被测代码做，两边都按规范实现才算过关。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { extractZip, listZipEntries, safeJoin } from '../main/core/zip.js';
import { makeZip } from './fixtures/zip.js';

function tempDir(tag) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `testbay-zip-${tag}-`));
}

test('listZipEntries 读出条目名与压缩方法', () => {
  const buffer = makeZip([
    { name: 'cmdline-tools/bin/sdkmanager.bat', content: Buffer.from('echo hi'), method: 8 },
    { name: 'cmdline-tools/lib/readme.txt', content: Buffer.from('plain'), method: 0 },
  ]);
  const entries = listZipEntries(buffer);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].name, 'cmdline-tools/bin/sdkmanager.bat');
  assert.equal(entries[0].method, 8);
  assert.equal(entries[1].method, 0);
});

test('extractZip 同时还原 deflate 与 stored 条目', () => {
  const dir = tempDir('ok');
  const text = 'sdkmanager 内容 x'.repeat(200);
  const buffer = makeZip([
    { name: 'root/a/nested.txt', content: Buffer.from(text), method: 8 },
    { name: 'root/b/stored.txt', content: Buffer.from('stored-content'), method: 0 },
  ]);

  const written = extractZip(buffer, dir);
  assert.equal(written.length, 2);
  assert.equal(fs.readFileSync(path.join(dir, 'root/a/nested.txt'), 'utf8'), text);
  assert.equal(fs.readFileSync(path.join(dir, 'root/b/stored.txt'), 'utf8'), 'stored-content');
});

test('extractZip 处理目录条目', () => {
  const dir = tempDir('dir');
  const buffer = makeZip([
    { name: 'empty/', content: Buffer.alloc(0), method: 0 },
    { name: 'empty/file.txt', content: Buffer.from('x'), method: 0 },
  ]);
  extractZip(buffer, dir);
  assert.ok(fs.statSync(path.join(dir, 'empty')).isDirectory());
  assert.equal(fs.readFileSync(path.join(dir, 'empty/file.txt'), 'utf8'), 'x');
});

test('越界路径一律拒绝（zip-slip）', () => {
  const dir = tempDir('slip');
  for (const name of ['../evil.txt', 'root/../../evil.txt', '/etc/passwd', 'C:\\Windows\\evil.txt']) {
    assert.throws(
      () => extractZip(makeZip([{ name, content: Buffer.from('bad'), method: 0 }]), dir),
      (error) => {
        assert.equal(error.code, 'E_SDK_ZIP_SLIP', `应拦下 ${name}`);
        return true;
      },
    );
  }
  assert.equal(fs.existsSync(path.join(path.dirname(dir), 'evil.txt')), false, '不能真的写出越界文件');
});

test('safeJoin 允许普通相对路径，拒绝越界', () => {
  const root = path.resolve('C:/fake/root');
  const joined = safeJoin(root, 'a/b/c.txt');
  assert.equal(joined, path.resolve(root, 'a/b/c.txt'));
  assert.throws(() => safeJoin(root, '../x'), (error) => error.code === 'E_SDK_ZIP_SLIP');
});

test('不支持的压缩方法要报错', () => {
  const dir = tempDir('method');
  const buffer = makeZip([{ name: 'a.txt', content: Buffer.from('x'), method: 12 }]);
  assert.throws(
    () => extractZip(buffer, dir),
    (error) => {
      assert.equal(error.code, 'E_SDK_ZIP_METHOD');
      return true;
    },
  );
});

test('损坏或截断的包要报错', () => {
  const buffer = makeZip([{ name: 'a.txt', content: Buffer.from('abcdefg'), method: 8 }]);
  assert.throws(() => listZipEntries(Buffer.alloc(4)), (error) => error.code === 'E_SDK_ZIP_INVALID');
  // 砍掉尾部 10 字节，EOCD 就不完整了
  assert.throws(
    () => listZipEntries(buffer.subarray(0, buffer.length - 10)),
    (error) => error.code === 'E_SDK_ZIP_INVALID',
  );
});
