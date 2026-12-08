/**
 * 下载器测试。
 *
 * 起一个本地 http server 造各种服务端行为（正常 / Range 续传 / 不支持 Range /
 * 302 重定向 / 404 / 慢速），全部离线可跑。
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { downloadFile, verifyChecksum } from '../main/core/download.js';

/** 100 KB 有规律的内容，够拆成多个 chunk */
const PAYLOAD = Buffer.from('cwz-testbay-payload-'.repeat(5000));

function tempDir(tag) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `testbay-dl-${tag}-`));
}

/** 起服务，返回 {server, base} */
async function serve(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, base: `http://127.0.0.1:${port}` };
}

test('普通下载：内容完整且回调有进度', async (t) => {
  const seen = [];
  const { server, base } = await serve((req, res) => {
    res.writeHead(200, { 'Content-Length': String(PAYLOAD.length) });
    res.end(PAYLOAD);
  });
  t.after(() => server.close());

  const dir = tempDir('plain');
  const target = path.join(dir, 'a.bin');
  const result = await downloadFile(`${base}/file`, target, {
    onProgress: (info) => seen.push(info.percent),
  });

  assert.equal(result.bytes, PAYLOAD.length);
  assert.ok(fs.readFileSync(target).equals(PAYLOAD));
  assert.ok(seen.length > 0, '应当有进度回调');
  assert.equal(seen[seen.length - 1], 100);
  assert.equal(fs.existsSync(`${target}.part`), false, '完成后不留 .part');
});

test('续传：带 Range 且服务端回 206 时接着写', async (t) => {
  let ranged = null;
  const { server, base } = await serve((req, res) => {
    ranged = req.headers.range ?? null;
    const match = /^bytes=(\d+)-$/.exec(ranged ?? '');
    const start = match ? Number(match[1]) : 0;
    const slice = PAYLOAD.subarray(start);
    res.writeHead(206, {
      'Content-Length': String(slice.length),
      'Content-Range': `bytes ${start}-${PAYLOAD.length - 1}/${PAYLOAD.length}`,
    });
    res.end(slice);
  });
  t.after(() => server.close());

  const dir = tempDir('resume');
  const target = path.join(dir, 'b.bin');
  fs.writeFileSync(`${target}.part`, PAYLOAD.subarray(0, 1024));

  const result = await downloadFile(`${base}/file`, target);
  assert.equal(ranged, 'bytes=1024-');
  assert.equal(result.bytes, PAYLOAD.length);
  assert.ok(fs.readFileSync(target).equals(PAYLOAD), '续传后内容必须和原文件一致');
});

test('服务端不支持 Range 时从头重写，不拼接脏数据', async (t) => {
  const { server, base } = await serve((req, res) => {
    res.writeHead(200, { 'Content-Length': String(PAYLOAD.length) });
    res.end(PAYLOAD);
  });
  t.after(() => server.close());

  const dir = tempDir('norange');
  const target = path.join(dir, 'c.bin');
  // 故意写一段错的前缀，模拟上次下了一半但服务端不支持续传
  fs.writeFileSync(`${target}.part`, Buffer.alloc(1024, 0xff));

  await downloadFile(`${base}/file`, target);
  assert.ok(fs.readFileSync(target).equals(PAYLOAD), '必须整体覆盖，不能把旧前缀留下');
});

test('跟随 302 重定向', async (t) => {
  const { server, base } = await serve((req, res) => {
    if (req.url === '/redir') {
      res.writeHead(302, { Location: '/real' });
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Length': String(PAYLOAD.length) });
    res.end(PAYLOAD);
  });
  t.after(() => server.close());

  const dir = tempDir('redir');
  const target = path.join(dir, 'd.bin');
  await downloadFile(`${base}/redir`, target);
  assert.ok(fs.readFileSync(target).equals(PAYLOAD));
});

test('HTTP 错误码抛 E_SDK_DOWNLOAD', async (t) => {
  const { server, base } = await serve((req, res) => {
    res.writeHead(404);
    res.end('not found');
  });
  t.after(() => server.close());

  const dir = tempDir('404');
  await assert.rejects(
    () => downloadFile(`${base}/missing`, path.join(dir, 'e.bin')),
    (error) => {
      assert.equal(error.code, 'E_SDK_DOWNLOAD');
      assert.match(error.message, /404/);
      return true;
    },
  );
});

test('取消信号能让下载立即停下', async (t) => {
  const { server, base } = await serve((req, res) => {
    res.writeHead(200, { 'Content-Length': String(PAYLOAD.length) });
    let sent = 0;
    const timer = setInterval(() => {
      if (sent >= PAYLOAD.length) {
        clearInterval(timer);
        res.end();
        return;
      }
      res.write(PAYLOAD.subarray(sent, sent + 1024));
      sent += 1024;
    }, 5);
    res.on('close', () => clearInterval(timer));
  });
  t.after(() => server.close());

  const dir = tempDir('cancel');
  const target = path.join(dir, 'f.bin');
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 60);

  await assert.rejects(
    () => downloadFile(`${base}/slow`, target, { signal: controller.signal }),
    (error) => {
      assert.equal(error.code, 'E_SDK_CANCELLED');
      return true;
    },
  );
  assert.equal(fs.existsSync(target), false, '取消后不该出成品文件');
});

test('verifyChecksum 通过时返回摘要、不匹配时删文件', async () => {
  const dir = tempDir('sha');
  const file = path.join(dir, 'x.bin');
  fs.writeFileSync(file, PAYLOAD);
  const good = crypto.createHash('sha256').update(PAYLOAD).digest('hex');

  assert.equal(await verifyChecksum(file, 'sha256', good), good);
  assert.ok(fs.existsSync(file));

  await assert.rejects(
    () => verifyChecksum(file, 'sha256', 'deadbeef'),
    (error) => {
      assert.equal(error.code, 'E_SDK_CHECKSUM');
      return true;
    },
  );
  assert.equal(fs.existsSync(file), false, '校验失败要删掉坏文件');
});
