/**
 * 掌测舱运行时路径解析（批 0）
 *
 * dev：spawn 本机 Python 执行 `-m cwz_testbay mcp`，cwd 指向掌测舱项目根，
 *      这样 cwz_testbay 包可被 import，无需安装。
 * packaged：spawn 随安装包自带的 CWZ-TestBay.exe mcp（批 5 才真正打包，
 *      这里先把 app.isPackaged 分流写对）。
 *
 * 不 import electron，便于在纯 Node 下做链路自测。
 */
import path from 'node:path';
import fs from 'node:fs';

const EXE_NAME = process.platform === 'win32' ? 'CWZ-TestBay.exe' : 'CWZ-TestBay';

/**
 * @param {{ appPath: string, isPackaged: boolean, resourcesPath?: string }} opts
 */
export function resolveTestbayRuntime({ appPath, isPackaged, resourcesPath }) {
  if (isPackaged) {
    const resources = resourcesPath || path.resolve(appPath, '..');
    const exePath = path.join(resources, 'testbay', EXE_NAME);
    return {
      mode: 'packaged',
      command: exePath,
      args: ['mcp'],
      cwd: path.dirname(exePath),
      exePath,
      targetExists: fs.existsSync(exePath),
    };
  }

  // dev：默认取 AsyncTest 项目的兄弟目录，可用环境变量覆盖
  const root = process.env.CWZ_TESTBAY_ROOT
    || path.resolve(appPath, '..', 'cwz TestBay V1.0');
  const mainPy = path.join(root, 'cwz_testbay', '__main__.py');

  const configuredPython = process.env.CWZ_TESTBAY_PYTHON;
  const usePyLauncher = process.platform === 'win32' && !configuredPython;
  const command = configuredPython || (usePyLauncher ? 'py' : (process.platform === 'win32' ? 'python' : 'python3'));
  const pythonArgs = usePyLauncher ? ['-3.11'] : [];

  return {
    mode: 'dev',
    command,
    args: [...pythonArgs, '-m', 'cwz_testbay', 'mcp'],
    cwd: root,
    root,
    targetExists: fs.existsSync(mainPy),
  };
}
