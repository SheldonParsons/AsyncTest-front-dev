; AsyncTest 自定义 NSIS 安装/卸载优化脚本
; 1. customCheckAppRunning：用原生 nsProcess + taskkill 替换默认反复冷启动 PowerShell/WMI，
;    将进程检测与清理耗时从 10~30 秒降至 < 0.5 秒。
; 2. customRemoveFiles：保留同盘符更新的原子重命名回滚机制，同时修复安装到非系统盘
;    （如 D:\AsyncTest）时因跨盘符 Rename 失败导致重试 5 轮并报错的问题。

!macro customCheckAppRunning
  !define _AST_CHK_ID ${__LINE__}

  ${if} ${isUpdated}
    ; 应用内 quitAndInstall 已先触发退出，短暂等待主进程释放句柄
    Sleep 300
  ${endIf}

  ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
  ${if} $R0 == 0
    ${if} ${isUpdated}
      Sleep 600
      ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
      ${if} $R0 != 0
        Goto _ast_not_running_${_AST_CHK_ID}
      ${endIf}
      Goto _ast_stop_proc_${_AST_CHK_ID}
    ${endIf}

    ${IfNot} ${Silent}
      MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK _ast_stop_proc_${_AST_CHK_ID}
      ${nsProcess::Unload}
      Quit
    ${endIf}

    _ast_stop_proc_${_AST_CHK_ID}:
      DetailPrint "$(appClosing)"
      ; 先尝试温和关闭
      nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}"`
      Pop $0
      Sleep 500

      StrCpy $R1 0
    _ast_stop_loop_${_AST_CHK_ID}:
      ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
      ${if} $R0 != 0
        Goto _ast_wait_release_${_AST_CHK_ID}
      ${endIf}

      IntOp $R1 $R1 + 1
      ; 强制结束残留进程树（含 Pyright/Renderer 子进程）
      nsExec::Exec `"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}" /T /F`
      Pop $0
      Sleep 400

      ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
      ${if} $R0 != 0
        Goto _ast_wait_release_${_AST_CHK_ID}
      ${endIf}

      ${if} $R1 < 5
        Sleep 400
        Goto _ast_stop_loop_${_AST_CHK_ID}
      ${endIf}

      ${IfNot} ${Silent}
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY _ast_stop_loop_${_AST_CHK_ID}
      ${endIf}
      ${nsProcess::Unload}
      Quit

    _ast_wait_release_${_AST_CHK_ID}:
      ; 等待操作系统彻底释放 exe/asar 文件锁
      Sleep 200
  ${endIf}

  _ast_not_running_${_AST_CHK_ID}:
  ${nsProcess::Unload}
  !undef _AST_CHK_ID
!macroend

!macro customRemoveFiles
  !define _AST_RM_ID ${__LINE__}

  ; 比较 $INSTDIR 与 $PLUGINSDIR 的盘符（前 2 个字符，如 "C:" vs "D:"）
  StrCpy $R0 $INSTDIR 2
  StrCpy $R1 $PLUGINSDIR 2

  ${if} ${isUpdated}
  ${andIf} $R0 == $R1
    ; 同盘符：沿用原子重命名（瘦身后仅 ~35 个文件，耗时 < 50ms 且保留失败回滚）
    CreateDirectory "$PLUGINSDIR\old-install"

    Push ""
    Call un.atomicRMDir
    Pop $R0

    ${if} $R0 != 0
      DetailPrint "File is busy, aborting: $R0"
      Push ""
      Call un.restoreFiles
      Pop $R0
      Abort `Can't rename "$INSTDIR" to "$PLUGINSDIR\old-install".`
    ${endif}
  ${endif}

  ; 移出 $INSTDIR，避免占用当前工作目录句柄
  SetOutPath $TEMP
  RMDir /r "$INSTDIR"

  !undef _AST_RM_ID
!macroend
