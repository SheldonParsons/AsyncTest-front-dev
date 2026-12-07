/**
 * 统一错误类型。
 *
 * 与掌测舱 Python 版 `core/errors.py` 一一对应：code / message / hint / data
 * 四个字段原样保留，前端与外部 MCP 客户端看到的 `{ok,data,error}` 契约不变。
 */

export class TestBayError extends Error {
  /**
   * @param {string} code 稳定的错误码字符串（E_ENV_MISSING / E_ADB_TIMEOUT …）
   * @param {string} message 面向用户的说明
   * @param {string} [hint] 可选的修复建议
   * @param {any} [data] 附加结构化数据
   */
  constructor(code, message, hint = null, data = null) {
    super(message);
    this.name = 'TestBayError';
    this.code = code;
    this.hint = hint;
    this.data = data;
  }

  /** 与 Python 的 `as_dict()` 等价，用于 IPC / MCP 的 error 字段 */
  toJSON() {
    /** @type {{code: string, message: string, hint?: string, data?: any}} */
    const error = { code: this.code, message: this.message };
    if (this.hint) error.hint = this.hint;
    if (this.data !== null && this.data !== undefined) error.data = this.data;
    return error;
  }
}

/**
 * 把任意异常归一成 {code,message,hint?,data?}，避免把 Node 内部错误结构泄漏给前端。
 * @param {unknown} error
 */
export function toErrorPayload(error) {
  if (error instanceof TestBayError) return error.toJSON();
  const message = error instanceof Error ? error.message : String(error ?? '未知错误');
  return { code: 'E_UNEXPECTED', message };
}
