const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    toggleTrafficLights: (visible) => ipcRenderer.send('set-traffic-lights', visible),
    openExternal: (url) => ipcRenderer.send('open-url', url),
    send: (channel, data) => ipcRenderer.send(channel, data),
    invoke: (channel, data) => ipcRenderer.invoke(channel, data),

    on: (channel, callback) => {
        const subscription = (event, ...args) => callback(event, ...args);
        ipcRenderer.on(channel, subscription);
        return () => ipcRenderer.removeListener(channel, subscription);
    },

    wm: {
        open: (options) => ipcRenderer.invoke('wm:open', options),
        close: (key) => ipcRenderer.invoke('wm:close', key),
        focus: (key) => ipcRenderer.invoke('wm:focus', key),
        list: () => ipcRenderer.invoke('wm:list'),
        popupMenu: (options) => ipcRenderer.invoke('wm:popupMenu', options),
        sendTo: (targetKey, channel, payload) =>
            ipcRenderer.invoke('wm:sendTo', { targetKey, channel, payload }),
        broadcast: (channel, payload) =>
            ipcRenderer.invoke('wm:broadcast', { channel, payload }),
        control: (key, action) => ipcRenderer.invoke('wm:control', { key, action }),
        isMaximized: (key) => ipcRenderer.invoke('wm:isMaximized', key),

        // 新增：renderer 回应“是否允许关闭”
        closeResponse: ({ key, allow }) => ipcRenderer.invoke('wm:closeResponse', { key, allow }),
    },

    platform: process.platform,

    mcp: {
        mindConfig: () => ipcRenderer.invoke('mcp:mindConfig'),
    },

    mindClipboard: {
        writeNodeClipboard: (payload) => ipcRenderer.invoke('clipboard:writeMindNodes', payload),
        readNodeClipboard: () => ipcRenderer.invoke('clipboard:readMindNodes'),
        readPastePayload: (options) => ipcRenderer.invoke('clipboard:readMindPastePayload', options),
        writePngImage: (payload) => ipcRenderer.invoke('clipboard:writePngImage', payload),
    },

    amind: {
        new: (payload) => ipcRenderer.invoke('amind:new', payload),
        newAndOpenWindow: (payload) => ipcRenderer.invoke('amind:newAndOpenWindow', payload),
        openFileInWindow: (payload) => ipcRenderer.invoke('amind:openFileInWindow', payload),
        createFileAndOpen: (payload) => ipcRenderer.invoke('amind:createFileAndOpen', payload),
        openRemoteBufferInWindow: (payload) => ipcRenderer.invoke('amind:openRemoteBufferInWindow', payload),
        openFolder: (payload) => ipcRenderer.invoke('amind:openFolder', payload),
        fileExists: (payload) => ipcRenderer.invoke('amind:fileExists', payload),

        recents: () => ipcRenderer.invoke('amind:recents'),
        recentEntries: () => ipcRenderer.invoke('amind:recentEntries'),
        removeRecent: (payload) => ipcRenderer.invoke('amind:removeRecent', payload),
        openDialog: () => ipcRenderer.invoke('amind:openDialog'),
        read: (payload) => ipcRenderer.invoke('amind:read', payload),

        docGet: (payload) => ipcRenderer.invoke('amind:docGet', payload),
        docUpdate: (payload) => ipcRenderer.invoke('amind:docUpdate', payload),
        viewportUpdate: (payload) => ipcRenderer.invoke('amind:viewportUpdate', payload),
        checkExternalChange: (payload) => ipcRenderer.invoke('amind:checkExternalChange', payload),
        reloadFromDisk: (payload) => ipcRenderer.invoke('amind:reloadFromDisk', payload),
        confirmExternalConflict: (payload) => ipcRenderer.invoke('amind:confirmExternalConflict', payload),
        recoverySaveDraft: (payload) => ipcRenderer.invoke('amind:recoverySaveDraft', payload),
        recoveryClearDraft: (payload) => ipcRenderer.invoke('amind:recoveryClearDraft', payload),
        recoveryListDrafts: () => ipcRenderer.invoke('amind:recoveryListDrafts'),
        recoveryRestoreDraft: (payload) => ipcRenderer.invoke('amind:recoveryRestoreDraft', payload),
        workspaceGet: () => ipcRenderer.invoke('amind:workspaceGet'),
        workspaceActivateDocument: (payload) => ipcRenderer.invoke('amind:workspaceActivateDocument', payload),
        workspaceCloseDocument: (payload) => ipcRenderer.invoke('amind:workspaceCloseDocument', payload),
        workspaceReorderDocuments: (payload) => ipcRenderer.invoke('amind:workspaceReorderDocuments', payload),

        save: (payload) => ipcRenderer.invoke('amind:save', payload),
        saveAsDialog: (payload) => ipcRenderer.invoke('amind:saveAsDialog', payload),
        buildUploadPayload: (payload) => ipcRenderer.invoke('amind:buildUploadPayload', payload),
        exportXmindDialog: (payload) => ipcRenderer.invoke('amind:exportXmindDialog', payload),
        exportXmindDocDialog: (payload) => ipcRenderer.invoke('amind:exportXmindDocDialog', payload),
        exportAmindDialog: (payload) => ipcRenderer.invoke('amind:exportAmindDialog', payload),
        exportMarkdownDialog: (payload) => ipcRenderer.invoke('amind:exportMarkdownDialog', payload),
        exportMarkdownDocDialog: (payload) => ipcRenderer.invoke('amind:exportMarkdownDocDialog', payload),
        exportJsonDialog: (payload) => ipcRenderer.invoke('amind:exportJsonDialog', payload),
        exportPngDialog: (payload) => ipcRenderer.invoke('amind:exportPngDialog', payload),
        exportSvgDialog: (payload) => ipcRenderer.invoke('amind:exportSvgDialog', payload),
        exportPdfDialog: (payload) => ipcRenderer.invoke('amind:exportPdfDialog', payload),
        saveRecentPreview: (payload) => ipcRenderer.invoke('amind:saveRecentPreview', payload),
        prepareMindFonts: () => ipcRenderer.invoke('amind:prepareMindFonts'),
        retryMindFontDownload: (payload) => ipcRenderer.invoke('amind:retryMindFontDownload', payload),
        readMindFontFace: (payload) => ipcRenderer.invoke('amind:readMindFontFace', payload),

        assetAddFromFile: (payload) => ipcRenderer.invoke('amind:assetAddFromFile', payload),
        assetAddFromBytes: (payload) => ipcRenderer.invoke('amind:assetAddFromBytes', payload),
        assetGetBytes: (payload) => ipcRenderer.invoke('amind:assetGetBytes', payload),
    },

    report: {
        getLocalFilePath: (file) => webUtils.getPathForFile(file),
        call: (name, args = {}) => ipcRenderer.invoke('report:call', { name, args }),
        migrate: (legacy) => ipcRenderer.invoke('report:migrate', legacy),
        importFiles: (args) => ipcRenderer.invoke('report:import', args),
        importProjectFiles: (args) => ipcRenderer.invoke('report:importProject', args),
        setAuth: (auth) => ipcRenderer.invoke('report:auth', auth),
        getMcpConfig: () => ipcRenderer.invoke('report:mcpConfig'),
        control: (action) => ipcRenderer.invoke('report:control', action),
        saveArtifact: (artifactId) => ipcRenderer.invoke('report:saveArtifact', artifactId),
        onChanged: (callback) => { const listener = (_event, payload) => callback(payload); ipcRenderer.on('report:changed', listener); return () => ipcRenderer.removeListener('report:changed', listener); },
    },
    generator: {
        runZendao: (payload) => ipcRenderer.invoke('generator:runZendao', payload),
        getLatestZendaoRun: () => ipcRenderer.invoke('generator:getLatestZendaoRun'),
        getRecentExports: () => ipcRenderer.invoke('generator:getRecentExports'),
        saveRecentExport: (payload) => ipcRenderer.invoke('generator:saveRecentExport', payload),
        dumpCacheSnapshot: (payload) => ipcRenderer.invoke('generator:dumpCacheSnapshot', payload),
        exportDocxPackage: (payload) => ipcRenderer.invoke('generator:exportDocxPackage', payload),
    },

    projectFiles: {
        saveCurrentFolderZip: (payload) => ipcRenderer.invoke('projectFiles:saveCurrentFolderZip', payload),
    },

    lsp: {
        start: () => ipcRenderer.invoke('lsp:start'),
        stop: () => ipcRenderer.invoke('lsp:stop'),
        status: () => ipcRenderer.invoke('lsp:status'),
        didOpen: (payload) => ipcRenderer.invoke('lsp:didOpen', payload),
        didChange: (payload) => ipcRenderer.invoke('lsp:didChange', payload),
        didClose: (payload) => ipcRenderer.invoke('lsp:didClose', payload),
        completion: (payload) => ipcRenderer.invoke('lsp:completion', payload),
        hover: (payload) => ipcRenderer.invoke('lsp:hover', payload),
        signatureHelp: (payload) => ipcRenderer.invoke('lsp:signatureHelp', payload),
        definition: (payload) => ipcRenderer.invoke('lsp:definition', payload),
    },

    testbay: {
        call: (name, args = {}) => ipcRenderer.invoke('testbay:call', { name, args }),
        status: () => ipcRenderer.invoke('testbay:status'),
        stop: () => ipcRenderer.invoke('testbay:stop'),
        screen: (args = {}) => ipcRenderer.invoke('testbay:screen', args),
        pickFile: (options = {}) => ipcRenderer.invoke('testbay:pickFile', options),
        mcpConfig: () => ipcRenderer.invoke('testbay:mcpConfig'),
        // 长任务阶段推送（启动模拟器：booting → bootanim → package → unlock → ui → ready）
        onStage: (callback) => {
            const handler = (event, data) => callback(data);
            ipcRenderer.on('testbay:stage', handler);
            return () => ipcRenderer.removeListener('testbay:stage', handler);
        },
        // 细粒度事件推送（SDK 安装的下载百分比、解压输出等）
        onEvent: (callback) => {
            const handler = (event, data) => callback(data);
            ipcRenderer.on('testbay:event', handler);
            return () => ipcRenderer.removeListener('testbay:event', handler);
        },
    },

    python: {
        checkEnv: () => ipcRenderer.invoke('python:check-env'),
        run: (payload) => ipcRenderer.invoke('python:run', payload),
        stop: () => ipcRenderer.invoke('python:stop'),
        selectBinary: () => ipcRenderer.invoke('python:select-binary'),
        getConfig: () => ipcRenderer.invoke('python:get-config'),
        resetBinary: () => ipcRenderer.invoke('python:reset-binary'),
        onOutput: (callback) => {
            const handler = (event, data) => callback(data);
            ipcRenderer.on('python:output', handler);
            return () => ipcRenderer.removeListener('python:output', handler);
        },
        onExit: (callback) => {
            const handler = (event, data) => callback(data);
            ipcRenderer.on('python:exit', handler);
            return () => ipcRenderer.removeListener('python:exit', handler);
        },
    },
});
