/**
 * Vite `?raw` 静态文本导入的类型声明（仅掌测舱使用）。
 * 目前只用于把 `docs/掌测舱使用指南.md` 内联进界面阅读弹层。
 */
declare module '*?raw' {
  const content: string;
  export default content;
}
