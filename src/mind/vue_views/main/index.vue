<template>
  <div class="main-layout">
    <div
      class="main-container"
      :class="{ 'is-dark-canvas': activeCanvasTheme.isDark }"
      :style="{ backgroundColor: activeCanvasTheme.canvasBg }"
      ref="viewportRef"
      tabindex="0"
    >
      <MindAgentControlBar
        :visible="mindAgentControlVisible"
        :pending="mindAgentControlPending"
        :collapsed="mindAgentControlCollapsed"
        :state="mindAgentControlState"
        @exit="exitMindAgentControl"
        @approve-restore="approveMindAgentControlRestore"
        @reject-restore="rejectMindAgentControlRestore"
        @collapse="collapseMindAgentControl"
        @expand="expandMindAgentControl"
      />
      <MindContextMenu ref="canvasContextMenuRef" />
      <input
        ref="localImageInputRef"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        class="mind-hidden-file-input"
        @change="onLocalImageFileChange"
      />
      <div v-if="drillBreadcrumbItems.length" class="mind-drill-breadcrumb" @pointerdown.stop @click.stop>
        <button
          type="button"
          class="mind-drill-crumb mind-drill-crumb--home"
          title="返回全景导图 (F6)"
          @click="exitDrillDown()"
        >
          <Home :size="13" :stroke-width="2" />
          <span>全景</span>
        </button>
        <template v-for="(crumb, idx) in drillBreadcrumbItems" :key="crumb.nodeId">
          <ChevronRight :size="12" :stroke-width="2" class="mind-drill-sep" aria-hidden="true" />
          <button
            type="button"
            class="mind-drill-crumb"
            :class="{ 'is-current': idx === drillBreadcrumbItems.length - 1 }"
            :disabled="idx === drillBreadcrumbItems.length - 1"
            :title="crumb.title"
            @click="enterDrillDown(crumb.nodeId)"
          >
            {{ crumb.title }}
          </button>
        </template>
        <button
          type="button"
          class="mind-drill-exit-btn"
          title="退出下钻，返回全景导图"
          @click="exitDrillDown()"
        >
          退出下钻
        </button>
      </div>
      <div
        v-if="hoveredAccessory && !accessoryPopover.visible && !editingSession"
        class="mind-accessory-tooltip"
        :style="hoveredAccessoryTooltipStyle"
        role="tooltip"
      >
        <div class="mind-accessory-tooltip__badge">
          {{ hoveredAccessory.kind === 'note' ? '备注（点击编辑）' : '超链接（点击打开）' }}
        </div>
        <div class="mind-accessory-tooltip__text">{{ hoveredAccessory.value }}</div>
      </div>
      <MindNoteLinkPopover
        :visible="accessoryPopover.visible"
        :mode="accessoryPopover.mode"
        :node-title="accessoryPopoverNodeTitle"
        :initial-value="accessoryPopoverInitialValue"
        :anchor-x="accessoryPopover.anchorX"
        :anchor-y="accessoryPopover.anchorY"
        @save="onAccessoryPopoverSave"
        @clear="onAccessoryPopoverClear"
        @close="closeAccessoryPopover"
        @open-external="openNodeExternalLink"
      />
      <MindShortcutsModal :visible="shortcutsModalVisible" @close="shortcutsModalVisible = false" />
      <MindRelationToolbar
        :visible="viewMode === 'canvas' && selectedRelationToolbarState.visible"
        :anchor-x="selectedRelationToolbarState.anchorX"
        :anchor-y="selectedRelationToolbarState.anchorY"
        :viewport-w="viewportW"
        :viewport-h="viewportH"
        :label="selectedRelationToolbarState.label"
        :line-style="selectedRelationToolbarState.lineStyle"
        :arrow-mode="selectedRelationToolbarState.arrowMode"
        :color="selectedRelationToolbarState.color"
        :has-custom-curve="selectedRelationToolbarState.hasCustomCurve"
        :focus-label-token="relationFocusLabelToken"
        @update-label="onSelectedRelationUpdateLabel"
        @update-style="onSelectedRelationUpdateStyle"
        @reset-curve="onSelectedRelationResetCurve"
        @delete="onSelectedRelationDelete"
        @close="setSelectedRelation(null)"
      />
      <MindBoundaryToolbar
        :visible="viewMode === 'canvas' && selectedBoundaryToolbarState.visible"
        :anchor-x="selectedBoundaryToolbarState.anchorX"
        :anchor-y="selectedBoundaryToolbarState.anchorY"
        :viewport-w="viewportW"
        :viewport-h="viewportH"
        :title="selectedBoundaryToolbarState.title"
        :stroke-color="selectedBoundaryToolbarState.strokeColor"
        :border-style="selectedBoundaryToolbarState.borderStyle"
        :focus-title-token="boundaryFocusTitleToken"
        @update="onSelectedBoundaryUpdate"
        @delete="onSelectedBoundaryDelete"
        @close="setSelectedBoundary(null)"
      />
      <MindLabelPopover
        :visible="labelPopover.visible"
        :node-title="labelPopoverNodeTitle"
        :labels="labelPopoverCurrentLabels"
        :suggestions="boardLabelSuggestions"
        :anchor-x="labelPopover.anchorX"
        :anchor-y="labelPopover.anchorY"
        @update="onLabelPopoverUpdate"
        @close="closeLabelPopover"
      />
      <MindOutlinerView
        v-if="viewMode === 'outliner'"
        :doc="props.doc"
        :revision="contentRevision"
        :selected-node-id="primarySelectedNodeId"
        :is-dark="activeCanvasTheme.isDark"
        :focus-node-token="outlinerFocusToken"
        @select-node="onOutlinerSelectNode"
        @commit-text="onOutlinerCommitText"
        @add-sibling-after="onOutlinerAddSiblingAfter"
        @add-child="onOutlinerAddChild"
        @delete-node="onOutlinerDeleteNode"
        @indent-node="onOutlinerIndentNode"
        @outdent-node="onOutlinerOutdentNode"
        @reorder-node="onOutlinerReorderNode"
        @move-node="onOutlinerMoveNode"
        @toggle-collapse="onOutlinerToggleCollapse"
        @expand-all="expandToLevel('all')"
        @collapse-all="expandToLevel(0)"
        @edit-note="onOutlinerEditNote"
        @edit-link="onOutlinerEditLink"
        @edit-labels="onOutlinerEditLabels"
        @open-href="openNodeExternalLink"
        @focus-in-canvas="onOutlinerFocusInCanvas"
        @switch-to-canvas="setViewMode('canvas')"
      />
      <canvas ref="canvasRef" class="mind-canvas" :width="canvasPixelW" :height="canvasPixelH" :style="canvasStyle"
        @dblclick="onCanvasDoubleClick" @pointerdown="onCanvasPointerDown" @pointermove="onCanvasPointerMove"
        @pointerleave="onCanvasPointerLeave" @pointerup="onCanvasPointerUp" @pointercancel="onCanvasPointerCancel"
        @contextmenu="onCanvasContextMenu" @lostpointercapture="onCanvasLostPointerCapture" />
      <LexicalNodeEditorOverlay :visible="!!editingSession"
        :overlay-root-style="editingOverlayRootStyle" :text-box-rect="editingScreenTextBoxRect"
        :editor-shell-style="editingEditorShellStyle" :calibration-style="editingCalibrationStyle"
        :inner-translate-ypx="editingOverlayInnerTranslateYPx"
        :expected-baseline-px="editingExpectedBaselinePx"
        :node-id="editingSession?.nodeId ?? ''"
        :initial-state="editingDisplayLexicalState" :mode="editingSession?.mode ?? 'append'"
        :caret-placement="editingSession?.caretPlacement ?? 'end'" @change="onLexicalEditorChange"
        @dom-metrics="onLexicalDomMetrics" @commit="commitEditingSession"
        @cancel="cancelEditingSession"></LexicalNodeEditorOverlay>
      <div
        v-if="isMindAiInteractionLocked"
        class="mind-ai-input-lock"
        aria-label="Agent 正在操作，导图编辑已暂时锁定"
        @pointerdown.prevent.stop
        @mousedown.prevent.stop
        @click.prevent.stop
        @contextmenu.prevent.stop
      />
      <textarea ref="pendingDirectTypeInputRef" class="mind-ime-capture" tabindex="-1" autocomplete="off"
        autocapitalize="off" autocorrect="off" spellcheck="false" @input="onPendingDirectTypeInput"
        @compositionstart.stop="onPendingDirectTypeCaptureCompositionStart"
        @compositionupdate.stop="onPendingDirectTypeCaptureCompositionUpdate"
        @compositionend.stop="onPendingDirectTypeCaptureCompositionEnd" @blur="onPendingDirectTypeCaptureBlur" />

      <div v-if="horizontalScrollbar.visible" class="mind-scrollbar mind-scrollbar-x">
        <div class="mind-scrollbar-track">
          <div class="mind-scrollbar-thumb" :class="{ 'is-active': isScrollbarDragging }" :style="{
            width: `${horizontalScrollbar.thumbSize}px`,
            transform: `translateX(${horizontalScrollbar.thumbOffset}px)`,
          }" @mousedown.stop.prevent="onScrollbarMouseDown('x', $event)"></div>
        </div>
      </div>

      <div v-if="verticalScrollbar.visible" class="mind-scrollbar mind-scrollbar-y">
        <div class="mind-scrollbar-track">
          <div class="mind-scrollbar-thumb" :class="{ 'is-active': isScrollbarDragging }" :style="{
            height: `${verticalScrollbar.thumbSize}px`,
            transform: `translateY(${verticalScrollbar.thumbOffset}px)`,
          }" @mousedown.stop.prevent="onScrollbarMouseDown('y', $event)" />
        </div>
      </div>

      <MindMinimap
        :visible="!!showMinimap"
        :doc="props.doc"
        :world-boxes="worldBoxes"
        :layout-bounds="layoutBounds"
        :camera="camera"
        :viewport-w="viewportW"
        :viewport-h="viewportH"
        :revision="contentRevision"
        :shift-left="!!showFormatPanel"
        @navigate="onMinimapNavigate"
        @navigate-end="onMinimapNavigateEnd"
      />
    </div>

    <transition name="mind-drawer-left">
      <div v-if="showSearchPanel" class="search-panel-shell" @pointerdown.stop @mousedown.stop @click.stop>
        <aside class="search-panel" aria-label="搜索与筛选面板">
          <header class="drawer-header">
            <div class="drawer-segmented" role="tablist" aria-label="搜索模式">
              <button class="drawer-segment-btn" :class="{ 'is-active': searchPanelTab === 'text' }" type="button"
                role="tab" :aria-selected="searchPanelTab === 'text'" @click="searchPanelTab = 'text'">
                文本
              </button>
              <button class="drawer-segment-btn" :class="{ 'is-active': searchPanelTab === 'mark' }" type="button"
                role="tab" :aria-selected="searchPanelTab === 'mark'" @click="searchPanelTab = 'mark'">
                标记
                <span v-if="searchMarkerKeys.length + searchLabels.length" class="drawer-segment-badge">{{ searchMarkerKeys.length + searchLabels.length }}</span>
              </button>
            </div>
            <button class="drawer-close-btn" type="button" aria-label="关闭搜索面板" title="关闭搜索面板"
              @click="emit('toggleSearchPanel')">
              <X :size="14" :stroke-width="2" />
            </button>
          </header>

          <div class="search-panel-body">
            <div v-if="searchPanelTab === 'text'" class="search-pane">
              <section class="search-composer">
                <div class="search-input-field">
                  <Search class="search-input-icon" :size="14" :stroke-width="2" />
                  <input id="mind-search-text-input" v-model="searchTextQuery" class="search-input-control" type="text"
                    placeholder="查找节点内容..." autocomplete="off" spellcheck="false"
                    @keydown.stop
                    @keydown.enter.exact.prevent="stepSearchTextResult(1)"
                    @keydown.shift.enter.prevent="stepSearchTextResult(-1)" />
                  <button v-if="searchTextQuery" class="search-input-clear" type="button" aria-label="清空查找关键词"
                    @click="clearSearchTextQuery">
                    <X :size="12" :stroke-width="2.2" />
                  </button>
                  <button class="search-replace-toggle" :class="{ 'is-open': showReplaceControls }" type="button"
                    aria-label="展开或收起替换" title="替换" @click="showReplaceControls = !showReplaceControls">
                    <Replace :size="13" :stroke-width="1.9" />
                  </button>
                </div>

                <transition name="search-replace-expand">
                  <div v-if="showReplaceControls" class="search-replace-drawer">
                    <div class="search-input-field search-input-field--replace">
                      <Replace class="search-input-icon" :size="13" :stroke-width="1.9" />
                      <input v-model="searchReplaceText" class="search-input-control" type="text"
                        placeholder="替换为..." autocomplete="off" spellcheck="false" @keydown.stop />
                      <button v-if="searchReplaceText" class="search-input-clear" type="button" aria-label="清空替换内容"
                        @click="searchReplaceText = ''">
                        <X :size="12" :stroke-width="2.2" />
                      </button>
                    </div>
                    <div class="search-replace-actions">
                      <button class="search-pill-btn" type="button" :disabled="!canReplaceSelectedSearchResult"
                        @click="replaceSelectedSearchResult">
                        替换当前
                      </button>
                      <button class="search-pill-btn search-pill-btn--dark" type="button" :disabled="!canReplaceAllSearchResults"
                        @click="replaceAllSearchResults">
                        全部替换
                      </button>
                    </div>
                  </div>
                </transition>
              </section>

              <div v-if="searchTextResultCountLabel" class="search-status-bar">
                <span class="search-status-count">{{ searchTextResultCountLabel }}</span>
                <div v-if="searchTextResults.length" class="search-step-group">
                  <button class="search-step-btn" type="button" aria-label="上一个结果" title="上一个 (Shift+Enter)"
                    @click="stepSearchTextResult(-1)">
                    <ChevronUp :size="13" :stroke-width="2" />
                  </button>
                  <button class="search-step-btn" type="button" aria-label="下一个结果" title="下一个 (Enter)"
                    @click="stepSearchTextResult(1)">
                    <ChevronDown :size="13" :stroke-width="2" />
                  </button>
                </div>
              </div>

              <div v-if="searchTextResults.length" class="search-result-shell">
                <div ref="searchResultScrollRef" class="search-result-list-shell" @scroll.passive="updateSearchResultScrollMetrics">
                  <div class="search-result-list">
                    <button v-for="(result, index) in searchTextResults" :key="result.nodeId" class="search-result-item"
                      :class="{ 'is-active': selectedSearchResultNodeId === result.nodeId }" type="button"
                      @click="onSearchTextResultClick(result.nodeId)">
                      <span class="search-result-order">{{ String(index + 1).padStart(2, '0') }}</span>
                      <span class="search-result-text" :data-empty="result.singleLineText ? 'false' : 'true'">
                        <template v-for="(seg, segIdx) in splitSearchHighlightSegments(result.singleLineText)" :key="segIdx">
                          <mark v-if="seg.match" class="search-result-mark">{{ seg.text }}</mark>
                          <template v-else>{{ seg.text }}</template>
                        </template>
                      </span>
                    </button>
                  </div>
                </div>
                <div ref="searchResultHorizontalScrollbarRef" v-show="searchResultScrollMetrics.showHorizontal"
                  class="search-panel-scrollbar search-panel-scrollbar-x"
                  @mousedown.prevent="onSearchResultScrollbarTrackMouseDown('horizontal', $event)">
                  <div class="search-panel-scrollbar-thumb"
                    :class="{ 'is-dragging': searchResultScrollbarDrag?.axis === 'horizontal', 'is-disabled': !searchResultScrollMetrics.horizontalScrollable }"
                    :style="{
                      width: `${searchResultScrollMetrics.horizontalThumbSize}px`,
                      transform: `translateX(${searchResultScrollMetrics.horizontalThumbOffset}px)`,
                    }" @mousedown.stop.prevent="startSearchResultScrollbarDrag('horizontal', $event)" />
                </div>
                <div ref="searchResultVerticalScrollbarRef" v-show="searchResultScrollMetrics.showVertical"
                  class="search-panel-scrollbar search-panel-scrollbar-y"
                  @mousedown.prevent="onSearchResultScrollbarTrackMouseDown('vertical', $event)">
                  <div class="search-panel-scrollbar-thumb"
                    :class="{ 'is-dragging': searchResultScrollbarDrag?.axis === 'vertical', 'is-disabled': !searchResultScrollMetrics.verticalScrollable }"
                    :style="{
                      height: `${searchResultScrollMetrics.verticalThumbSize}px`,
                      transform: `translateY(${searchResultScrollMetrics.verticalThumbOffset}px)`,
                    }" @mousedown.stop.prevent="startSearchResultScrollbarDrag('vertical', $event)" />
                </div>
              </div>

              <div v-else-if="searchTextEmptyState" class="search-empty-state">
                <span class="search-empty-icon">
                  <Search :size="16" :stroke-width="1.8" />
                </span>
                <p class="search-empty-title">{{ searchTextEmptyState }}</p>
                <button class="search-empty-action" type="button" @click="clearSearchTextQuery">清空关键词</button>
              </div>

              <div v-else class="search-idle-state">
                <span class="search-empty-icon">
                  <Search :size="16" :stroke-width="1.8" />
                </span>
                <p class="search-empty-title">快速定位画布节点</p>
                <p class="search-empty-desc">输入关键词查找，支持 Enter 逐项跳转、批量替换与导出匹配分支</p>
              </div>
            </div>

            <div v-else class="search-pane">
              <div class="search-marker-groups">
                <section v-for="group in markerPanelGroups" :key="group.key" class="marker-group">
                  <h3 class="marker-group-title">{{ group.label }}</h3>
                  <div class="marker-grid">
                    <button v-for="marker in group.items" :key="marker.key" class="marker-tile search-marker-tile"
                      :class="{ 'is-selected': searchMarkerKeys.includes(marker.key) }" type="button" :title="marker.name"
                      @click="onSearchMarkerTileClick(marker.key)">
                      <img class="marker-tile-icon" :src="marker.src" :alt="marker.name" />
                    </button>
                  </div>
                </section>
                <section v-if="boardLabelSuggestions.length" class="marker-group search-label-group">
                  <h3 class="marker-group-title">自由标签</h3>
                  <div class="search-label-pill-list">
                    <button
                      v-for="item in boardLabelSuggestions"
                      :key="item.label"
                      type="button"
                      class="search-label-pill"
                      :class="{ 'is-selected': searchLabels.includes(item.label) }"
                      :style="getFreeLabelChipStyle(item.label)"
                      @click="onSearchLabelPillClick(item.label)"
                    >
                      <span>{{ item.label }}</span>
                      <span class="search-label-pill-count">{{ item.count }}</span>
                    </button>
                  </div>
                </section>
              </div>

              <div v-if="searchMarkerKeys.length || searchLabels.length" class="search-status-bar">
                <div class="search-status-main">
                  <span v-if="searchMarkerResultCountLabel" class="search-status-count">{{ searchMarkerResultCountLabel }}</span>
                  <span v-if="selectedSearchMarkerSummary" class="search-results-chip">{{ selectedSearchMarkerSummary }}</span>
                </div>
                <button class="search-clear-link" type="button" @click="clearSearchMarkerKeys">清空</button>
              </div>

              <div v-if="searchMarkerResults.length" class="search-result-shell">
                <div ref="searchResultScrollRef" class="search-result-list-shell" @scroll.passive="updateSearchResultScrollMetrics">
                  <div class="search-result-list">
                    <button v-for="(result, index) in searchMarkerResults" :key="result.nodeId" class="search-result-item"
                      :class="{ 'is-active': primarySelectedNodeId === result.nodeId }" type="button"
                      @click="focusSearchResultNode(result.nodeId)">
                      <span class="search-result-order">{{ String(index + 1).padStart(2, '0') }}</span>
                      <span class="search-result-text" :data-empty="result.singleLineText ? 'false' : 'true'">{{
                        result.singleLineText }}</span>
                      <span v-if="result.labels.length" class="search-result-labels">
                        <span
                          v-for="lbl in result.labels.slice(0, 2)"
                          :key="lbl"
                          class="search-result-label-chip"
                          :style="getFreeLabelChipStyle(lbl)"
                        >{{ lbl }}</span>
                      </span>
                    </button>
                  </div>
                </div>
                <div ref="searchResultHorizontalScrollbarRef" v-show="searchResultScrollMetrics.showHorizontal"
                  class="search-panel-scrollbar search-panel-scrollbar-x"
                  @mousedown.prevent="onSearchResultScrollbarTrackMouseDown('horizontal', $event)">
                  <div class="search-panel-scrollbar-thumb"
                    :class="{ 'is-dragging': searchResultScrollbarDrag?.axis === 'horizontal', 'is-disabled': !searchResultScrollMetrics.horizontalScrollable }"
                    :style="{
                      width: `${searchResultScrollMetrics.horizontalThumbSize}px`,
                      transform: `translateX(${searchResultScrollMetrics.horizontalThumbOffset}px)`,
                    }" @mousedown.stop.prevent="startSearchResultScrollbarDrag('horizontal', $event)" />
                </div>
                <div ref="searchResultVerticalScrollbarRef" v-show="searchResultScrollMetrics.showVertical"
                  class="search-panel-scrollbar search-panel-scrollbar-y"
                  @mousedown.prevent="onSearchResultScrollbarTrackMouseDown('vertical', $event)">
                  <div class="search-panel-scrollbar-thumb"
                    :class="{ 'is-dragging': searchResultScrollbarDrag?.axis === 'vertical', 'is-disabled': !searchResultScrollMetrics.verticalScrollable }"
                    :style="{
                      height: `${searchResultScrollMetrics.verticalThumbSize}px`,
                      transform: `translateY(${searchResultScrollMetrics.verticalThumbOffset}px)`,
                    }" @mousedown.stop.prevent="startSearchResultScrollbarDrag('vertical', $event)" />
                </div>
              </div>

              <div v-else-if="searchMarkerEmptyState" class="search-empty-state">
                <span class="search-empty-icon">
                  <Tag :size="15" :stroke-width="1.8" />
                </span>
                <p class="search-empty-title">{{ searchMarkerEmptyState }}</p>
                <button class="search-empty-action" type="button" @click="clearSearchMarkerKeys">清除标记筛选</button>
              </div>

              <div v-else class="search-idle-state search-idle-state--compact">
                <p class="search-empty-desc">点击上方标记筛选对应节点，支持多选组合</p>
              </div>
            </div>
          </div>

          <footer class="search-panel-footer">
            <div ref="searchExportDropdownRef" class="search-export-dropdown"
              :class="{ 'is-open': searchExportDropdownOpen }">
              <button class="search-export-trigger" type="button" :disabled="isExportingSearchResults"
                @click.stop="toggleSearchExportDropdown">
                <span class="search-export-trigger-value">{{ currentSearchExportFormatOption.label }}</span>
                <ChevronUp class="search-export-trigger-chevron" :size="13" :stroke-width="2" />
              </button>
              <transition name="search-export-menu">
                <div v-if="searchExportDropdownOpen" class="search-export-menu" @click.stop>
                  <button v-for="option in SEARCH_EXPORT_FORMAT_OPTIONS" :key="option.value"
                    class="search-export-option" :class="{ 'is-active': searchExportFormat === option.value }"
                    type="button" @click.stop="selectSearchExportFormat(option.value)">
                    <span class="search-export-option-title">{{ option.label }}</span>
                    <Check v-if="searchExportFormat === option.value" class="search-export-option-check" :size="13" :stroke-width="2.4" />
                  </button>
                </div>
              </transition>
            </div>
            <button class="search-export-submit" type="button"
              :disabled="!canExportCurrentSearchResults" @click="exportCurrentSearchResults">
              <Download :size="13" :stroke-width="2" />
              <span>{{ isExportingSearchResults ? '导出中...' : '导出筛选结果' }}</span>
            </button>
          </footer>
        </aside>
      </div>
    </transition>

    <transition name="mind-drawer-right">
      <div v-if="showFormatPanel" class="format-panel-shell" @pointerdown.stop @mousedown.stop @click.stop>
        <aside class="format-panel" aria-label="格式与样式检查器">
          <header class="drawer-header">
            <div class="drawer-segmented drawer-segmented--triple" role="tablist" aria-label="格式分类">
              <button class="drawer-segment-btn" :class="{ 'is-active': formatPanelTab === 'style' }" type="button"
                role="tab" :aria-selected="formatPanelTab === 'style'" @click="formatPanelTab = 'style'">
                样式
              </button>
              <button class="drawer-segment-btn" :class="{ 'is-active': formatPanelTab === 'mark' }" type="button"
                role="tab" :aria-selected="formatPanelTab === 'mark'" @click="formatPanelTab = 'mark'">
                标记
              </button>
              <button class="drawer-segment-btn" :class="{ 'is-active': formatPanelTab === 'theme' }" type="button"
                role="tab" :aria-selected="formatPanelTab === 'theme'" @click="formatPanelTab = 'theme'">
                主题
              </button>
            </div>
            <button class="drawer-close-btn" type="button" aria-label="关闭格式面板" title="关闭格式面板"
              @click="emit('toggleFormatPanel')">
              <X :size="14" :stroke-width="2" />
            </button>
          </header>

          <div v-if="(formatPanelTab === 'style' || formatPanelTab === 'mark') && !hasSelectedNodes"
            class="format-selection-banner" role="status">
            <MousePointerClick class="format-selection-banner-icon" :size="14" :stroke-width="2" />
            <span>请先在画布中选中节点以编辑{{ formatPanelTab === 'style' ? '样式' : '标记' }}</span>
          </div>

          <div class="format-panel-body" :class="{ 'is-disabled': !hasSelectedNodes && formatPanelTab !== 'theme' }">
            <div v-if="formatPanelTab === 'style'" class="style-panel" @pointerdown.prevent @mousedown.prevent>
              <section class="inspector-section">
                <div class="inspector-section-header">
                  <h3 class="inspector-section-title">形状与填充</h3>
                  <span v-if="hasSelectedNodes" class="inspector-selection-pill">已选 {{ selectedNodeCount }}</span>
                </div>

                <div class="inspector-field">
                  <span class="inspector-label">填充样式</span>
                  <div class="style-tile-strip style-tile-strip--5">
                    <button v-for="option in styleFillOptions" :key="option.key" class="style-mini-tile"
                      :class="{ 'is-selected': selectedFillPresetKey === option.key }" type="button" :title="option.label"
                      @click="onFillPresetSelect(option.key)">
                      <span class="style-mini-tile-art" v-html="option.previewSvg" />
                      <span class="style-mini-tile-label">{{ option.shortLabel }}</span>
                    </button>
                  </div>
                </div>

                <div class="inspector-field">
                  <span class="inspector-label">填充颜色</span>
                  <div class="style-color-picker" role="radiogroup" aria-label="填充颜色">
                    <button v-for="color in styleFillColorSwatches" :key="`fill-${color}`" class="style-color-item"
                      type="button" role="radio" :aria-checked="isSameSwatchColor(selectedFillColor, color)"
                      :data-state="isSameSwatchColor(selectedFillColor, color) ? 'checked' : 'unchecked'"
                      :aria-label="`填充颜色 ${color}`" @click="onFillColorSelect(color)">
                      <span class="style-color-swatch" :style="getColorSwatchStyle(color)" />
                      <span v-if="isSameSwatchColor(selectedFillColor, color)" class="style-color-indicator"
                        :class="{ 'is-light': isDarkColorSwatch(color) }">
                        <Check :size="11" :stroke-width="3" />
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              <section class="inspector-section">
                <div class="inspector-section-header">
                  <h3 class="inspector-section-title">边框</h3>
                </div>

                <div class="inspector-field">
                  <span class="inspector-label">边框样式</span>
                  <div class="style-tile-strip style-tile-strip--4">
                    <button v-for="option in styleBorderOptions" :key="option.key" class="style-mini-tile"
                      :class="{ 'is-selected': selectedBorderPresetKey === option.key }" type="button"
                      :title="option.label" @click="onBorderPresetSelect(option.key)">
                      <span class="style-mini-tile-art" v-html="option.previewSvg" />
                      <span class="style-mini-tile-label">{{ option.shortLabel }}</span>
                    </button>
                  </div>
                </div>

                <div class="inspector-field">
                  <span class="inspector-label">边框颜色</span>
                  <div class="style-color-picker" role="radiogroup" aria-label="边框颜色">
                    <button v-for="color in styleOutlineColorSwatches" :key="`border-${color}`" class="style-color-item"
                      type="button" role="radio" :aria-checked="isSameSwatchColor(selectedBorderColor, color)"
                      :data-state="isSameSwatchColor(selectedBorderColor, color) ? 'checked' : 'unchecked'"
                      :aria-label="`边框颜色 ${color}`" @click="onBorderColorSelect(color)">
                      <span class="style-color-swatch" :style="getColorSwatchStyle(color)" />
                      <span v-if="isSameSwatchColor(selectedBorderColor, color)" class="style-color-indicator"
                        :class="{ 'is-light': isDarkColorSwatch(color) }">
                        <Check :size="11" :stroke-width="3" />
                      </span>
                    </button>
                  </div>
                </div>

                <div class="inspector-field">
                  <span class="inspector-label">线条粗细</span>
                  <div class="inspector-segmented inspector-segmented--5">
                    <button v-for="option in styleStrokeWidthOptions" :key="option.key" class="style-weight-seg"
                      :class="{ 'is-selected': selectedBorderWidthKey === option.key }" type="button"
                      :title="option.label" :aria-label="option.label" @click="onBorderWidthSelect(option.key)">
                      <span class="style-weight-line" :style="{ height: `${option.previewPx}px` }" />
                    </button>
                  </div>
                </div>
              </section>

              <section class="inspector-section">
                <div class="inspector-section-header">
                  <h3 class="inspector-section-title">文本</h3>
                </div>

                <div class="inspector-field">
                  <span class="inspector-label">字体</span>
                  <div class="style-control-mask-shell">
                    <div class="style-font-list" :class="{ 'is-editing-locked': !!editingSession }">
                      <button v-for="option in styleFontOptions" :key="option.key" class="style-font-row"
                        :class="{
                          'is-selected': selectedFontKey === option.key,
                          'is-disabled': option.disabled,
                          'is-busy': option.status === 'downloading',
                          'is-failed': option.status === 'failed',
                        }" type="button" :disabled="option.disabled" @click="onFontFamilySelect(option.key)">
                        <span class="style-font-sample" :style="{ fontFamily: option.fontFamily }">Aa</span>
                        <span class="style-font-copy">
                          <span class="style-font-title">{{ option.label }}</span>
                          <span v-if="option.helperText" class="style-font-stack">{{ option.helperText }}</span>
                        </span>
                        <span v-if="option.statusLabel" class="style-font-status" :class="`is-${option.status}`">
                          <span v-if="option.status === 'downloading'" class="style-font-status-spinner" aria-hidden="true" />
                          {{ option.statusLabel }}
                        </span>
                        <Check v-else-if="selectedFontKey === option.key" class="style-font-check" :size="13" :stroke-width="2.4" />
                      </button>
                    </div>
                    <div v-if="editingSession" class="style-control-mask" aria-hidden="true" />
                  </div>
                </div>

                <div class="inspector-field">
                  <span class="inspector-label">字号</span>
                  <div class="style-control-mask-shell">
                    <div class="style-size-grid" :class="{ 'is-editing-locked': !!editingSession }">
                      <button v-for="size in styleFontSizes" :key="size" class="style-size-chip"
                        :class="{ 'is-selected': selectedFontSize === size }" type="button"
                        @click="onFontSizeSelect(size)">
                        {{ size }}
                      </button>
                    </div>
                    <div v-if="editingSession" class="style-control-mask" aria-hidden="true" />
                  </div>
                </div>

                <div class="inspector-field">
                  <span class="inspector-label">文字颜色</span>
                  <div class="style-color-picker" role="radiogroup" aria-label="文字颜色">
                    <button v-for="color in styleOutlineColorSwatches" :key="`text-${color}`" class="style-color-item"
                      type="button" role="radio" :aria-checked="isSameSwatchColor(selectedTextColor, color)"
                      :data-state="isSameSwatchColor(selectedTextColor, color) ? 'checked' : 'unchecked'"
                      :aria-label="`文字颜色 ${color}`" @click="onTextColorSelect(color)">
                      <span class="style-color-swatch" :style="getColorSwatchStyle(color)" />
                      <span v-if="isSameSwatchColor(selectedTextColor, color)" class="style-color-indicator"
                        :class="{ 'is-light': isDarkColorSwatch(color) }">
                        <Check :size="11" :stroke-width="3" />
                      </span>
                    </button>
                  </div>
                </div>

                <div class="inspector-field-row">
                  <div class="inspector-field inspector-field--grow">
                    <span class="inspector-label">字形</span>
                    <div class="inspector-segmented inspector-segmented--4">
                      <button v-for="option in styleTextToggleOptions" :key="option.key" class="style-seg-icon-btn"
                        :class="{ 'is-selected': textToggleState[option.key] }" type="button"
                        :title="option.label" :aria-label="option.label" @click="onTextToggleClick(option.key)">
                        <Bold v-if="option.key === 'bold'" :size="13" :stroke-width="2.4" />
                        <Italic v-else-if="option.key === 'italic'" :size="13" :stroke-width="2.2" />
                        <Underline v-else-if="option.key === 'underline'" :size="13" :stroke-width="2.2" />
                        <Strikethrough v-else :size="13" :stroke-width="2.2" />
                      </button>
                    </div>
                  </div>

                  <div class="inspector-field inspector-field--align">
                    <span class="inspector-label">对齐</span>
                    <div class="inspector-segmented inspector-segmented--3">
                      <button v-for="option in styleTextAlignOptions" :key="option.key" class="style-seg-icon-btn"
                        :class="{ 'is-selected': selectedTextAlign === option.key }" type="button"
                        :title="option.label" :aria-label="option.label" @click="onTextAlignSelect(option.key)">
                        <AlignLeft v-if="option.key === 'left'" :size="13" :stroke-width="2.1" />
                        <AlignCenter v-else-if="option.key === 'center'" :size="13" :stroke-width="2.1" />
                        <AlignRight v-else :size="13" :stroke-width="2.1" />
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <div v-if="formatPanelTab === 'mark'" class="marker-panel" :class="{ 'is-disabled': !hasSelectedNodes }">
              <div class="marker-mode-segmented" role="group" aria-label="标记操作模式">
                <button class="marker-mode-seg-btn" :class="{ 'is-active': !isMarkerDeleteMode }" type="button"
                  @click="isMarkerDeleteMode = false">
                  添加标记
                </button>
                <button class="marker-mode-seg-btn marker-mode-seg-btn--danger" :class="{ 'is-active': isMarkerDeleteMode }"
                  type="button" @click="isMarkerDeleteMode = true">
                  移除模式
                </button>
              </div>

              <section v-for="group in markerPanelGroups" :key="group.key" class="marker-group">
                <h3 class="marker-group-title">{{ group.label }}</h3>
                <div class="marker-grid">
                  <button v-for="marker in group.items" :key="marker.key" class="marker-tile" type="button"
                    :title="marker.name" @click="onMarkerTileClick(marker.key)">
                    <img class="marker-tile-icon" :src="marker.src" :alt="marker.name" />
                  </button>
                </div>
              </section>

              <div class="marker-footer-actions">
                <button class="marker-clear-button" type="button" @click="clearSelectedNodeMarkers">
                  <Trash2 :size="13" :stroke-width="2" />
                  <span>清除所选节点标记</span>
                </button>
              </div>

              <section class="marker-group format-free-labels-section">
                <div class="format-free-labels-header">
                  <h3 class="marker-group-title">自由标签</h3>
                  <span class="format-free-labels-hint">与图标标记独立</span>
                </div>
                <div v-if="selectedNodesUnionLabels.length" class="format-free-labels-chips">
                  <span
                    v-for="label in selectedNodesUnionLabels"
                    :key="label"
                    class="format-free-label-chip"
                    :style="getFreeLabelChipStyle(label)"
                  >
                    <span>{{ label }}</span>
                    <button
                      type="button"
                      class="format-free-label-remove"
                      :aria-label="`从选中节点移除标签 ${label}`"
                      @click="removeLabelFromSelectedNodes(label)"
                    >
                      <X :size="10" :stroke-width="2.2" />
                    </button>
                  </span>
                </div>
                <div class="format-free-labels-input-row">
                  <input
                    v-model="formatPanelLabelDraft"
                    type="text"
                    class="format-free-labels-input"
                    placeholder="输入自由标签，按 Enter 添加…"
                    :maxlength="MAX_NODE_LABEL_LENGTH"
                    @keydown.stop
                    @keydown.enter.prevent="addDraftLabelToSelectedNodes"
                  />
                  <kbd class="format-free-labels-kbd">↵</kbd>
                </div>
                <div v-if="availableFormatPanelLabelSuggestions.length" class="format-free-labels-suggestions">
                  <button
                    v-for="item in availableFormatPanelLabelSuggestions"
                    :key="item.label"
                    type="button"
                    class="format-free-label-suggestion"
                    :style="getFreeLabelChipStyle(item.label)"
                    :title="`点击为选中节点添加「${item.label}」`"
                    @click="addLabelToSelectedNodes(item.label)"
                  >
                    + {{ item.label }}
                  </button>
                </div>
              </section>
            </div>

            <div v-if="formatPanelTab === 'theme'" class="theme-panel" @pointerdown.prevent @mousedown.prevent>
              <section class="inspector-section inspector-section--theme">
                <div class="inspector-section-header">
                  <h3 class="inspector-section-title">画板配色方案</h3>
                </div>
                <div class="theme-card-grid">
                  <button
                    v-for="scheme in allColorSchemes"
                    :key="scheme.key"
                    class="theme-card"
                    :class="{ 'is-active': activeColorSchemeKey === scheme.key }"
                    type="button"
                    :title="scheme.name"
                    @click="onColorSchemeSelect(scheme.key)"
                  >
                    <span
                      class="theme-mini-canvas"
                      :style="{ backgroundColor: scheme.canvasBg || '#ffffff' }"
                      aria-hidden="true"
                    >
                      <span class="theme-mini-root" :style="{
                        backgroundColor: scheme.root.fill,
                        color: scheme.root.textColor,
                      }">
                        主题
                      </span>
                      <span class="theme-mini-connector" />
                      <span class="theme-mini-branches">
                        <span
                          v-for="(branchColor, branchIndex) in getThemeMiniBranches(scheme)"
                          :key="`${scheme.key}-b-${branchIndex}`"
                          class="theme-mini-branch-row"
                        >
                          <span class="theme-mini-pill" :style="{ backgroundColor: branchColor.secondary }" />
                          <span class="theme-mini-leaf" :style="{ backgroundColor: branchColor.leaf }" />
                        </span>
                      </span>
                    </span>
                    <span class="theme-card-footer">
                      <span class="theme-card-copy">
                        <span class="theme-card-title">{{ scheme.name }}</span>
                        <span class="theme-card-description">{{ scheme.description }}</span>
                      </span>
                      <span v-if="scheme.custom" class="theme-card-actions">
                        <span
                          class="theme-card-icon-btn"
                          role="button"
                          tabindex="0"
                          title="编辑自定义方案"
                          aria-label="编辑自定义方案"
                          @click.stop="showCustomColorSchemeComingSoon"
                          @keydown.enter.stop.prevent="showCustomColorSchemeComingSoon"
                          @keydown.space.stop.prevent="showCustomColorSchemeComingSoon"
                        >
                          <Pencil :size="12" :stroke-width="2" />
                        </span>
                        <span
                          class="theme-card-icon-btn is-danger"
                          role="button"
                          tabindex="0"
                          title="删除自定义方案"
                          aria-label="删除自定义方案"
                          @click.stop="deleteCustomColorScheme(scheme.key)"
                          @keydown.enter.stop.prevent="deleteCustomColorScheme(scheme.key)"
                          @keydown.space.stop.prevent="deleteCustomColorScheme(scheme.key)"
                        >
                          <Trash2 :size="12" :stroke-width="2" />
                        </span>
                      </span>
                    </span>
                  </button>
                </div>
                <button class="theme-custom-button" type="button" @click="showCustomColorSchemeComingSoon">
                  <Plus :size="14" :stroke-width="2" />
                  <span>自定义配色方案</span>
                </button>
              </section>

              <section class="inspector-section inspector-section--edge-style">
                <div class="inspector-section-header">
                  <h3 class="inspector-section-title">分支连线形态</h3>
                </div>
                <div class="edge-style-grid" role="radiogroup" aria-label="分支连线形态">
                  <button
                    v-for="opt in edgeStyleOptions"
                    :key="opt.key"
                    type="button"
                    class="edge-style-card"
                    :class="{ 'is-active': activeEdgeStyle === opt.key }"
                    :aria-checked="activeEdgeStyle === opt.key"
                    role="radio"
                    @click="onEdgeStyleSelect(opt.key)"
                  >
                    <svg class="edge-style-preview" viewBox="0 0 64 30" aria-hidden="true">
                      <template v-if="opt.key === 'polyline'">
                        <path d="M 8 15 L 26 15 M 26 6 L 26 24 M 26 10 Q 26 6 30 6 L 56 6 M 26 20 Q 26 24 30 24 L 56 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                      </template>
                      <template v-else-if="opt.key === 'bezier'">
                        <path d="M 8 15 C 28 15 30 6 56 6 M 8 15 C 28 15 30 24 56 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                      </template>
                      <template v-else>
                        <path d="M 8 12 C 26 12 30 5 56 5 L 56 7 C 30 7 26 16 8 16 Z" fill="currentColor" opacity="0.92" />
                        <path d="M 8 14 C 26 14 30 23 56 23 L 56 25 C 30 25 26 18 8 18 Z" fill="currentColor" opacity="0.6" />
                      </template>
                    </svg>
                    <span class="edge-style-label">{{ opt.label }}</span>
                  </button>
                </div>
              </section>
            </div>

            <div v-if="(formatPanelTab === 'mark' || formatPanelTab === 'style') && !hasSelectedNodes"
              class="format-panel-body-mask" aria-hidden="true" />
          </div>
        </aside>
      </div>
    </transition>

    <Teleport to="body">
      <transition name="mind-close-dialog-fade">
        <div
          v-if="customSchemeDialogOpen"
          class="theme-dialog-overlay"
          @click="closeCustomColorSchemeDialog"
        >
          <div class="theme-dialog" @click.stop @pointerdown.stop>
            <div class="theme-dialog-header">
              <div>
                <h2 class="theme-dialog-title">自定义配色方案</h2>
                <p class="theme-dialog-subtitle">配置根节点、二级节点和其他节点的默认视觉样式</p>
              </div>
              <button class="theme-dialog-close" type="button" @click="closeCustomColorSchemeDialog">×</button>
            </div>

            <label class="theme-dialog-name">
              <span>方案名称</span>
              <input v-model="customSchemeName" type="text" maxlength="24" />
            </label>

            <div class="theme-layer-grid">
              <section
                v-for="role in customThemeRoles"
                :key="role.key"
                class="theme-layer-editor"
              >
                <div class="theme-layer-heading">
                  <span>{{ role.label }}</span>
                  <span class="theme-layer-sample" :style="getCustomThemeLayerSampleStyle(role.key)">Aa</span>
                </div>

                <div class="theme-layer-row">
                  <span>填充</span>
                  <div class="theme-layer-options">
                    <button
                      v-for="option in styleFillOptions"
                      :key="`${role.key}-fill-${option.key}`"
                      class="theme-layer-chip"
                      :class="{ 'is-selected': customSchemeDraft[role.key].fillPreset === option.key }"
                      type="button"
                      @click="setCustomThemeLayerValue(role.key, 'fillPreset', option.key)"
                    >
                      {{ option.label }}
                    </button>
                  </div>
                </div>

                <div class="theme-layer-row">
                  <span>边框</span>
                  <div class="theme-layer-options">
                    <button
                      v-for="option in styleBorderOptions"
                      :key="`${role.key}-border-${option.key}`"
                      class="theme-layer-chip"
                      :class="{ 'is-selected': customSchemeDraft[role.key].borderPreset === option.key }"
                      type="button"
                      @click="setCustomThemeLayerValue(role.key, 'borderPreset', option.key)"
                    >
                      {{ option.label }}
                    </button>
                  </div>
                </div>

                <div class="theme-layer-row">
                  <span>颜色</span>
                  <div class="theme-layer-color-tabs">
                    <button
                      v-for="target in customThemeColorTargets"
                      :key="`${role.key}-${target.key}`"
                      class="theme-layer-color-button"
                      :class="{ 'is-selected': customSchemeActiveColorTarget[role.key] === target.key }"
                      type="button"
                      @click="customSchemeActiveColorTarget[role.key] = target.key"
                    >
                      <span
                        class="theme-layer-color-dot"
                        :style="getColorSwatchStyle(customSchemeDraft[role.key][target.key])"
                      />
                      {{ target.label }}
                    </button>
                  </div>
                </div>

                <div class="theme-layer-slider-stack">
                  <ColorSliderRoot
                    :model-value="getSliderColorModel(getCustomThemeActiveColor(role.key))"
                    class="style-color-slider"
                    color-space="hsl"
                    channel="hue"
                    @update:model-value="(color) => setCustomThemeActiveColor(role.key, String(color))"
                    @change="(color) => setCustomThemeActiveColor(role.key, color)"
                    @change-end="(color) => setCustomThemeActiveColor(role.key, color)"
                  >
                    <ColorSliderTrack class="style-color-slider-track">
                      <ColorSliderThumb class="style-color-slider-thumb" />
                    </ColorSliderTrack>
                  </ColorSliderRoot>
                  <div class="theme-layer-quick-colors">
                    <button
                      v-for="quickColor in customThemeQuickColors"
                      :key="`${role.key}-quick-${quickColor.key}`"
                      class="theme-layer-quick-color"
                      type="button"
                      :title="quickColor.label"
                      @click="setCustomThemeActiveColor(role.key, quickColor.value)"
                    >
                      <span :style="getColorSwatchStyle(quickColor.value)" />
                      {{ quickColor.label }}
                    </button>
                  </div>
                </div>

                <div class="theme-layer-row is-compact">
                  <span>线条粗细</span>
                  <div class="theme-layer-options">
                    <button
                      v-for="option in styleStrokeWidthOptions"
                      :key="`${role.key}-width-${option.key}`"
                      class="theme-layer-chip"
                      :class="{ 'is-selected': customSchemeDraft[role.key].strokeWidthPx === mapBorderWidthKeyToStrokeWidth(option.key) }"
                      type="button"
                      @click="setCustomThemeLayerValue(role.key, 'strokeWidthPx', mapBorderWidthKeyToStrokeWidth(option.key))"
                    >
                      {{ option.label }}
                    </button>
                  </div>
                </div>

                <div class="theme-layer-row is-compact">
                  <span>字号</span>
                  <div class="theme-layer-options">
                    <button
                      v-for="size in styleFontSizes"
                      :key="`${role.key}-font-${size}`"
                      class="theme-layer-chip"
                      :class="{ 'is-selected': customSchemeDraft[role.key].fontSizePx === size }"
                      type="button"
                      @click="setCustomThemeLayerValue(role.key, 'fontSizePx', size)"
                    >
                      {{ size }}
                    </button>
                  </div>
                </div>
              </section>
            </div>

            <div class="theme-dialog-actions">
              <button class="theme-dialog-button is-ghost" type="button" @click="closeCustomColorSchemeDialog">
                取消
              </button>
              <button class="theme-dialog-button is-primary" type="button" @click="saveCustomColorScheme">
                {{ customSchemeEditingKey ? '保存修改并应用' : '保存并应用' }}
              </button>
            </div>
          </div>
        </div>
      </transition>
    </Teleport>

    <Teleport to="body">
      <transition name="mind-close-dialog-fade">
        <div
          v-if="closeDialogState.visible"
          class="mind-close-dialog-overlay"
          @click="onCloseDialogCancel"
        >
          <div class="mind-close-dialog" @click.stop>
            <div class="mind-close-dialog-ornament" aria-hidden="true"></div>
            <div class="mind-close-dialog-brand">
              <div class="mind-close-dialog-logo-shell">
                <img class="mind-close-dialog-logo" :src="mindLogo" alt="" />
              </div>
              <div class="mind-close-dialog-copy">
                <p class="mind-close-dialog-title">你需要保存当前修改吗？</p>
                <p class="mind-close-dialog-subtitle">如果不保存，你当前所有做的修改将会丢失</p>
              </div>
            </div>
            <div class="mind-close-dialog-actions">
              <button
                class="mind-close-dialog-button mind-close-dialog-button--save"
                type="button"
                :disabled="closeDialogState.submitting || isSaving"
                @click="onCloseDialogSave"
              >
                {{ closeDialogState.submitting || isSaving ? '保存中...' : '保存' }}
              </button>
              <button
                class="mind-close-dialog-button mind-close-dialog-button--ghost"
                type="button"
                :disabled="closeDialogState.submitting || isSaving"
                @click="onCloseDialogDiscard"
              >
                不保存
              </button>
              <button
                class="mind-close-dialog-button mind-close-dialog-button--neutral"
                type="button"
                :disabled="closeDialogState.submitting || isSaving"
                @click="onCloseDialogCancel"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      </transition>
    </Teleport>

    <Teleport to="body">
      <transition name="mind-image-preview-fade">
        <div
          v-if="imagePreviewState.visible"
          class="mind-image-preview-overlay"
          @click="closeImagePreview"
        >
          <div class="mind-image-preview-shell" @click.stop>
            <button
              class="mind-image-preview-close"
              type="button"
              aria-label="关闭图片预览"
              @click="closeImagePreview"
            >
              ×
            </button>
            <img
              class="mind-image-preview-image"
              :src="imagePreviewState.src"
              :alt="imagePreviewState.title || '图片预览'"
            />
            <div v-if="imagePreviewState.title" class="mind-image-preview-caption">
              {{ imagePreviewState.title }}
            </div>
          </div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue';
import {
  type AcceptableValue,
  ColorSliderRoot,
  ColorSliderThumb,
  ColorSliderTrack,
  ColorSwatchPickerItem,
  ColorSwatchPickerItemIndicator,
  ColorSwatchPickerRoot,
} from 'reka-ui';
import { $forEachSelectedTextNode, $patchStyleText } from '@lexical/selection';
import { $getSelection, $isRangeSelection, FORMAT_ELEMENT_COMMAND, FORMAT_TEXT_COMMAND } from 'lexical';
import { clearInternalClipboard, getInternalClipboard, internalClipboardState, setInternalClipboard, type InternalClipboardState } from '@/mind/core/clipboard';
import { createBatchAddChildCommand, type SelectionSnapshot } from '@/mind/core/commands/BatchAddChildCommand';
import { createBatchAddParentCommand } from '@/mind/core/commands/BatchAddParentCommand';
import { createBatchAddSiblingCommand } from '@/mind/core/commands/BatchAddSiblingCommand';
import {
  createBatchUpdateNodePresentationCommand,
  type NodePresentationSnapshot,
} from '@/mind/core/commands/BatchUpdateNodePresentationCommand';
import { createBatchCutSubtreesCommand } from '@/mind/core/commands/BatchCutSubtreesCommand';
import { createBatchDeleteSubtreesCommand } from '@/mind/core/commands/BatchDeleteSubtreesCommand';
import { createBatchPasteSubtreesCommand } from '@/mind/core/commands/BatchPasteSubtreesCommand';
import { createCutSubtreeCommand } from '@/mind/core/commands/CutSubtreeCommand';
import { createDeleteSubtreeCommand } from '@/mind/core/commands/DeleteSubtreeCommand';
import { createMoveFreeRootCommand } from '@/mind/core/commands/MoveFreeRootCommand';
import { createMoveSubtreesCommand } from '@/mind/core/commands/MoveSubtreesCommand';
import { createPasteSubtreeCommand } from '@/mind/core/commands/PasteSubtreeCommand';
import { createSetNodeImageCommand } from '@/mind/core/commands/SetNodeImageCommand';
import { createSetNodeImageSizeCommand } from '@/mind/core/commands/SetNodeImageSizeCommand';
import { createUpdateNodeLexicalStateCommand, isLexicalStateEqual } from '@/mind/core/commands/UpdateNodeLexicalStateCommand';
import {
  collectSubtreeNodeIds,
  createSubtreeSnapshot,
  insertSubtreeSnapshot,
  removeSubtreeSnapshot,
  type MindSubtreeSnapshot,
} from '@/mind/core/commands/subtreeSnapshot';
import tools from '@/utils/tools';
import {
  cloneNodeImage,
  formatNodeSecrecyLabel,
  getNodeHref,
  getNodeImage,
  getNodeLabels,
  getNodeLexicalState,
  getNodeNote,
  getNodePlainText,
  getNodeRichText,
  setNodeRichText,
  getNodeSecrecy,
  hasNodeHref,
  hasNodeNote,
  MAX_NODE_LABEL_LENGTH,
  normalizeNodeLabels,
  setNodeHref,
  setNodeLabels,
  setNodeLexicalState,
  setNodeNote,
  setNodeSecrecy,
  type MindNodeImage,
  type MindNodeSecrecy,
} from '@/mind/core/nodeContent';
import {
  adjustBoundariesForSiblingInsert,
  getNodeBoundaries,
  MIND_BOUNDARY_PRESETS,
  setNodeBoundaries,
  type MindBoundaryBorderStyle,
  type MindBoundaryMeta,
} from '@/mind/core/boundaryMeta';
import {
  collectMindBoundaryRects,
  hitTestMindBoundary,
} from './nodeBoundaries';
import {
  getNodeLabelBandHeight,
  measureNodeLabelRowWidth,
  resolveNodeLabelColor,
} from './nodeLabels';
import { assertValidMindMarkerKey, getMindMarkerMeta } from '@/mind/markerRegistry.js';
import type { DragDropState, DragDropTarget } from '@/mind/core/drag/types';
import { createHistory, type Command, type HistorySnapshot } from '@/mind/core/history';
import { createMindTransactionCommand } from '@/mind/mcp/transactionCommand';
import { buildMindDocumentPatch } from '@/mind/mcp/documentPatch';
import { animateMindCamera } from '@/mind/mcp/cameraAnimation';
import { playMindTransactionPatch } from '@/mind/mcp/transactionPlayback';
import { useMindAgentControl } from '@/mind/mcp/useMindAgentControl';
import MindAgentControlBar from './components/MindAgentControlBar.vue';
import MindContextMenu, { type MindContextMenuItem } from '../components/MindContextMenu.vue';
import MindNoteLinkPopover from './components/MindNoteLinkPopover.vue';
import MindShortcutsModal from './components/MindShortcutsModal.vue';
import MindRelationToolbar, {
  type MindRelationArrowMode,
  type MindRelationLineStyle,
} from './components/MindRelationToolbar.vue';
import MindBoundaryToolbar from './components/MindBoundaryToolbar.vue';
import MindLabelPopover, { type MindBoardLabelSuggestion } from './components/MindLabelPopover.vue';
import MindOutlinerView from './components/MindOutlinerView.vue';
import {
  hitTestSummaryBracketHandle,
  resolveSummaryRangeIndexForWorldY,
  type SummaryHandleKind,
} from './summaryHandles';
import { ChevronRight, Home } from '@/components/icons/lucide';
import {
  hitTestNodeAccessory,
  measureNodeAccessories,
  type NodeAccessoryKind,
} from './nodeAccessories';
import { lexicalEditorManager } from '@/mind/core/lexicalEditorManager';
import {
  cloneLexicalState,
  convertLexicalStateFontSizesToRelativeEm,
  convertLexicalStateRelativeEmToPx,
  lexicalStateFromRichText,
  lexicalStateFromPlainText,
  richTextFromLexicalState,
  updateLexicalStateBlockAlign,
  updateLexicalStateTextMarks,
  type SerializedLexicalEditorState,
} from '@/mind/core/lexicalState';
import { richTextFromPlain } from '@/mind/core/richText';
import { compareSelectionTargetInfo, getSelectionTargetInfo, type SelectionTargetInfo } from '@/mind/core/selection/normalizeSelection';
import { getNodeSummaries, getRegularChildIds, getStructuralChildIds, hasSummaryRange, isSummaryNode, setNodeSummaries, type MindSummaryMeta } from '@/mind/core/summaryMeta';
import { createSummaryTransition, createMoveSummaryTransition, remapSummariesByChildren } from '../../../../electron/amind/summaryTransition.js';
import {
  DEFAULT_ROOT_H_GAP,
  DEFAULT_ROOT_V_GAP,
  MAX_MIND_BOARDS,
  addMindBoardToDoc,
  deleteMindBoardFromDoc,
  duplicateMindBoardInDoc,
  ensureMindRoots,
  ensureMultiMindDoc,
  getActiveMind,
  setActiveMindId,
  toPlainDoc,
} from './actions/useDocUtils';
import { exportMindHighResPng } from './exportPreview';
import MindMinimap from './components/MindMinimap.vue';
import { useLayout } from './actions/useLayout';
import { MAX_CAMERA_SCALE, getAxisConstraint, useCamera } from './actions/useCamera';
import { useDraw } from './actions/useDraw';
import { useEdges } from './actions/useEdges';
import { useRelations } from './actions/useRelations';
import { useInteraction } from './actions/useInteraction';
import { useMarquee } from './actions/useMarquee';
import { usePersistence } from './actions/usePersistence';
import {
  DEBUG_CANVAS_OVERLAY,
  DEBUG_MIND_PERF_CAMERA_FPS_SUMMARY,
  DEBUG_MIND_PERF_OPERATION_SUMMARY,
  DEBUG_MIND_PERF_PROBE,
  SPATIAL_GRID_CELL_SIZE,
} from './constants';
import { buildCollapseTagScreenMap, buildDescendantCountMap, hitTestCollapseTag } from './collapseTags';
import { logCameraReset, logRendererDebugInstructions } from './diagnostics';
import { getWorldViewportRect, pointInRect, rectContains, rectIntersects, screenToWorld, worldToScreen } from './geom/rect';
import { buildWorldBoxes, type WorldBoxes } from './geom/worldBoxes';
import { UniformGridSpatialIndex } from './grid/spatialIndex';
import {
  clearNodeMarkers,
  getNodeMarkerItem,
  getNodeMarkerKeys,
  getNodeBodyWorldRect,
  getNodeMarkerRowWorldRect,
  hitTestNodeMarker,
  measureNodeMarkerRow,
  NODE_MARKER_BODY_GAP_PX,
  NODE_MARKER_ICON_SIZE_PX,
  NODE_MARKER_STEP_PX,
  nodeMarkerGroups,
  removeNodeMarker,
  resolveNodeMarkers,
  upsertNodeMarker,
} from './nodeMarkers';
import {
  clampImageSize,
  computeImagePreviewSize,
  getResizeCursor,
  inflateImageWorldRect,
  IMAGE_OUTLINE_GAP_PX,
  getNodeImageWorldRect,
  hitTestImageHandle,
  pointInImageWorldRect,
  type ImageInteractionState,
  type ImageResizeHandle,
  type ImageSize,
} from './imageInteraction';
import {
  computeNodeWidthPreviewRect,
  getNodeWidthResizeCursor,
  hitTestNodeWidthHandle,
  inflateNodeWidthPreviewRect,
  NODE_WIDTH_OUTLINE_GAP_PX,
  type NodeWidthInteractionState,
  type NodeWidthPreviewRect,
  type NodeWidthResizeHandle,
} from './nodeWidthInteraction';
import {
  cloneRichText,
  normalizeRichText,
  type RichTextAlign,
  type RichTextDocument,
  type RichTextInline,
  type RichTextMarks,
} from '@/mind/core/richText';
import {
  bumpMindFontLayoutEpoch,
  computeNodeTextGeometry,
  getNodeMinimumWidth,
  subscribeMindFontLayoutEpoch,
  isRichTextFullyEmpty,
  measureNodeVisualLayout,
  resolveNodeContentWidthConstraint,
  getNodeTextStyle,
  measureTextVerticalMetrics,
  NODE_LINE_HEIGHT,
  NODE_PADDING_X,
  NODE_TEXT_INSET_X,
  NODE_TEXT_INSET_Y,
  measureNodeTextLayout,
} from './textLayout';
import { getDomTextTopOffset } from '@/mind/core/text/domTextCalibration';
import { NODE_H_HARD_MAX, NODE_W_HARD_MAX } from '@/mind/core/text/measureNodeText';
import LexicalNodeEditorOverlay from './components/LexicalNodeEditorOverlay.vue';
import {
  createEditingLexicalStateForNode,
  createPersistedRichTextForNode,
  isRichTextEqual,
} from './indexChild/nodeRichTextEditing';
import {
  isDarkColorSwatch,
  mapBorderPresetKeyToNodePreset,
  mapBorderWidthKeyToStrokeWidth,
  mapFillPresetKeyToNodePreset,
  mapNodeBorderPresetToPanelKey,
  mapNodeFillPresetToPanelKey,
  resolveFontOptionKey,
  resolveFontSizeValue,
  resolveStrokeWidthKey,
  styleBorderOptions,
  styleFillColorSwatches,
  styleFillOptions,
  styleFontDefinitions,
  styleFontSizes,
  styleOutlineColorSwatches,
  styleStrokeWidthOptions,
  styleTextAlignOptions,
  styleTextToggleOptions,
  type StyleBorderPresetKey,
  type StyleBorderWidthKey,
  type StyleFillPresetKey,
  type StyleFontKey,
  type StyleTextAlignKey,
  type StyleTextToggleKey,
} from './indexChild/stylePanelConfig';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Italic,
  MousePointerClick,
  Pencil,
  Plus,
  Replace,
  Search,
  Strikethrough,
  Tag,
  Trash2,
  Underline,
  X,
} from '@/components/icons/lucide';
import { useSaveFlow } from './indexChild/useSaveFlow';
import { buildBranchSubtreeDoc, exportMindPreviewPng } from './exportPreview';
import { exportMindSvg } from './exportSvg';
import mindLogo from '@/mind/core/action_icon/mind.svg';
import type { MindNodeRole } from './nodeStyles';
import { clearMindNodeStyleCache, createInitialNodeStyleForInsert, getMindNodeDefaultVisualStyle, getMindNodeRole } from './nodeStyles';
import {
  getMindCanvasTheme,
  getMindColorScheme,
  getMindColorSchemeStyleForRole,
  getAllMindColorSchemes,
  loadCustomMindColorSchemes,
  resolveMindDocumentColorSchemeKey,
  resolveMindEdgeStyle,
  saveCustomMindColorSchemes,
  setMindEdgeStyle,
  type MindBranchEdgeStyle,
  type MindColorScheme,
  type MindColorSchemeKey,
  type MindColorSchemeLayerStyle,
} from './colorSchemes';
import { getCurrentRoughTheme } from '@/mind/rendering/roughTheme';
import { ApiCheckProjectFileExists, ApiUploadProjectEntries } from '@/api/project/index';
import {
  buildRemoteBindingFromTarget,
  ensureAmindFileName,
  getRemoteBinding,
  setRemoteBinding,
  type MindRemoteBinding,
} from '@/mind/vue_views/remoteBinding';

type SearchPanelNodeEntry = {
  nodeId: string;
  singleLineText: string;
  normalizedLineTexts: string[];
  markerKeys: string[];
  labels: string[];
};

type SearchExportFormat = 'xmind' | 'amind';

const SEARCH_EXPORT_FORMAT_OPTIONS: Array<{
  value: SearchExportFormat;
  label: string;
}> = [
  { value: 'xmind', label: 'XMind' },
  { value: 'amind', label: 'AMind' },
];
const SUMMARY_DEFAULT_TEXT = '概要';
const FREE_TOPIC_DEFAULT_TEXT = '自由主题';

const props = defineProps<{
  doc?: any;
  filePath?: any;
  docId?: string;
  windowKey?: any;
  active?: boolean;
  initialDirty?: boolean;
  showSearchPanel?: boolean;
  showFormatPanel?: boolean;
  showMinimap?: boolean;
}>();
const isDocumentActive = computed(() => props.active !== false);
const emit = defineEmits<{
  (event: 'filePathChange', value: string | null): void;
  (event: 'docReloaded', value: { doc: any; filePath: string | null }): void;
  (event: 'saveStateChange', value: { isDirty: boolean; isSaving: boolean; displayName: string }): void;
  (event: 'nodeCountChange', value: { totalNodes: number; selectedNodes: number; canCreateSummary: boolean; canCreateRelation: boolean; canCreateBoundary?: boolean }): void;
  (event: 'toggleSearchPanel'): void;
  (event: 'toggleFormatPanel'): void;
  (event: 'scaleChange', value: number): void;
  (event: 'viewModeChange', value: 'canvas' | 'outliner'): void;
}>();

const viewportRef = ref<HTMLDivElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const {
  state: mindAgentControlState,
  requestPending: mindAgentControlPending,
  isCollapsed: mindAgentControlCollapsed,
  isInteractionLocked: isMindAiInteractionLocked,
  isVisible: mindAgentControlVisible,
  exitControl: exitMindAgentControl,
  approveRestore: approveMindAgentControlRestore,
  rejectRestore: rejectMindAgentControlRestore,
  collapseStatus: collapseMindAgentControl,
  expandStatus: expandMindAgentControl,
} = useMindAgentControl(() => typeof props.windowKey === 'string' ? props.windowKey : null);
const SEARCH_TEXT_QUERY_DEBOUNCE_MS = 300;
const searchPanelTab = ref<'text' | 'mark'>('text');
const showReplaceControls = ref(false);
const searchTextQuery = ref('');
const searchResolvedTextQuery = ref('');
const searchReplaceText = ref('');
const searchExportFormat = ref<SearchExportFormat>('xmind');
const searchExportDropdownOpen = ref(false);
const searchExportDropdownRef = ref<HTMLElement | null>(null);
const isExportingSearchResults = ref(false);
const searchMarkerKeys = ref<string[]>([]);
const searchLabels = ref<string[]>([]);
const formatPanelLabelDraft = ref('');
const labelPopover = ref<{
  visible: boolean;
  nodeId: string;
  anchorX: number;
  anchorY: number;
}>({
  visible: false,
  nodeId: '',
  anchorX: 0,
  anchorY: 0,
});
const searchResultScrollRef = ref<HTMLDivElement | null>(null);
const searchResultHorizontalScrollbarRef = ref<HTMLDivElement | null>(null);
const searchResultVerticalScrollbarRef = ref<HTMLDivElement | null>(null);
const searchNodeEntries = ref<SearchPanelNodeEntry[]>([]);
const searchNodeEntriesRevisionKey = ref('');
const selectedSearchResultNodeId = ref<string | null>(null);
const SEARCH_RESULT_SCROLLBAR_MIN_THUMB = 32;
const searchResultScrollMetrics = ref({
  showHorizontal: false,
  showVertical: false,
  horizontalScrollable: false,
  verticalScrollable: false,
  horizontalThumbSize: SEARCH_RESULT_SCROLLBAR_MIN_THUMB,
  horizontalThumbOffset: 0,
  verticalThumbSize: SEARCH_RESULT_SCROLLBAR_MIN_THUMB,
  verticalThumbOffset: 0,
});
const searchResultScrollbarDrag = ref<null | {
  axis: 'horizontal' | 'vertical';
  startClient: number;
  startOffset: number;
}>(null);
const boardLabelSuggestions = computed<MindBoardLabelSuggestion[]>(() => {
  contentRevision.value;
  const nodes = getMindNodes();
  if (!nodes) return [];
  const counts = new Map<string, number>();
  for (const node of Object.values(nodes)) {
    for (const label of getNodeLabels(node)) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.label.localeCompare(b.label, 'zh-CN')));
});
const selectedNodesUnionLabels = computed<string[]>(() => {
  contentRevision.value;
  const nodes = getMindNodes();
  if (!nodes || !selectedIds.value.size) return [];
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const nodeId of selectedIds.value) {
    for (const label of getNodeLabels(nodes[nodeId])) {
      if (!seen.has(label)) {
        seen.add(label);
        ordered.push(label);
      }
    }
  }
  return ordered;
});
const availableFormatPanelLabelSuggestions = computed(() => {
  const currentSet = new Set(selectedNodesUnionLabels.value);
  return boardLabelSuggestions.value.filter((item) => !currentSet.has(item.label)).slice(0, 12);
});
const labelPopoverNodeTitle = computed(() => {
  contentRevision.value;
  if (!labelPopover.value.visible || !labelPopover.value.nodeId) return '';
  const node = getMindNodes()?.[labelPopover.value.nodeId];
  return node ? getNodePlainText(node).replace(/\s+/g, ' ').trim() : '';
});
const labelPopoverCurrentLabels = computed<string[]>(() => {
  contentRevision.value;
  if (!labelPopover.value.visible || !labelPopover.value.nodeId) return [];
  const node = getMindNodes()?.[labelPopover.value.nodeId];
  return node ? getNodeLabels(node) : [];
});
const selectedSearchMarkerSummary = computed(() => {
  const markerCount = searchMarkerKeys.value.length;
  const labelCount = searchLabels.value.length;
  if (!markerCount && !labelCount) return '';
  const parts: string[] = [];
  if (markerCount === 1) {
    parts.push(getNodeMarkerItem(searchMarkerKeys.value[0])?.name ?? '1 个标记');
  } else if (markerCount > 1) {
    parts.push(`${markerCount} 个标记`);
  }
  if (labelCount === 1) {
    parts.push(`标签「${searchLabels.value[0]}」`);
  } else if (labelCount > 1) {
    parts.push(`${labelCount} 个标签`);
  }
  return parts.join(' + ');
});
const searchTextResults = computed(() => {
  if (!props.showSearchPanel) return [] as SearchPanelNodeEntry[];
  const query = searchResolvedTextQuery.value;
  if (!query) return [] as SearchPanelNodeEntry[];
  return searchNodeEntries.value.filter((entry) => entry.normalizedLineTexts.some((lineText) => lineText.includes(query)));
});
const searchMarkerResults = computed(() => {
  if (!props.showSearchPanel || (!searchMarkerKeys.value.length && !searchLabels.value.length)) {
    return [] as SearchPanelNodeEntry[];
  }
  return searchNodeEntries.value.filter(
    (entry) =>
      searchMarkerKeys.value.every((markerKey) => entry.markerKeys.includes(markerKey)) &&
      searchLabels.value.every((label) => entry.labels.includes(label))
  );
});
const currentSearchResults = computed(() =>
  searchPanelTab.value === 'text' ? searchTextResults.value : searchMarkerResults.value
);
const currentSearchExportFormatOption = computed(() =>
  SEARCH_EXPORT_FORMAT_OPTIONS.find((option) => option.value === searchExportFormat.value) ?? SEARCH_EXPORT_FORMAT_OPTIONS[0]
);
const canExportCurrentSearchResults = computed(() =>
  !isExportingSearchResults.value && currentSearchResults.value.length > 0
);
const canReplaceSelectedSearchResult = computed(() => {
  if (!searchResolvedTextQuery.value || !selectedSearchResultNodeId.value) return false;
  return searchTextResults.value.some((entry) => entry.nodeId === selectedSearchResultNodeId.value);
});
const canReplaceAllSearchResults = computed(() => !!searchResolvedTextQuery.value && searchTextResults.value.length > 0);
const searchTextResultCountLabel = computed(() =>
  searchResolvedTextQuery.value ? `找到 ${searchTextResults.value.length} 个节点` : ''
);
const searchMarkerResultCountLabel = computed(() => {
  if (!searchMarkerKeys.value.length && !searchLabels.value.length) return '';
  return `找到 ${searchMarkerResults.value.length} 个节点`;
});
const searchTextEmptyState = computed(() =>
  searchResolvedTextQuery.value ? '未找到匹配节点' : ''
);
const searchMarkerEmptyState = computed(() =>
  searchMarkerKeys.value.length || searchLabels.value.length ? '当前筛选条件下没有节点' : ''
);
let searchTextQueryDebounceTimerId: number | null = null;
let searchResultResizeObserver: ResizeObserver | null = null;
const formatPanelTab = ref<'style' | 'mark' | 'theme'>('style');
const isMarkerDeleteMode = ref(false);
const markerPanelGroups = nodeMarkerGroups;
const hasSelectedNodes = computed(() => selectedIds.value.size > 0);
const selectedNodeCount = computed(() => selectedIds.value.size);
const selectedFillPresetKey = ref<(typeof styleFillOptions)[number]['key']>('rough-hachure');
const selectedFillColor = ref<string>('#ffffff');
const selectedBorderPresetKey = ref<(typeof styleBorderOptions)[number]['key']>('rough-solid');
const selectedBorderColor = ref<string>('#111111');
const selectedBorderWidthKey = ref<(typeof styleStrokeWidthOptions)[number]['key']>('medium');
const selectedFontKey = ref<StyleFontKey>('platform-default');
const selectedFontSize = ref<(typeof styleFontSizes)[number]>(18);
type CustomThemeRoleKey = 'root' | 'secondary' | 'default';
type CustomThemeColorTargetKey = 'fill' | 'stroke' | 'textColor';
type EditableColorSchemeLayerStyle = Required<Pick<MindColorSchemeLayerStyle, 'fill' | 'stroke' | 'textColor'>> & {
  fillPreset: StyleFillPresetKey;
  borderPreset: StyleBorderPresetKey;
  strokeWidthPx: number;
  fontSizePx: number;
};
const customThemeRoles = [
  { key: 'root', label: '根节点' },
  { key: 'secondary', label: '二级节点' },
  { key: 'default', label: '其他节点' },
] as const;
const customThemeColorTargets = [
  { key: 'fill', label: '填充' },
  { key: 'stroke', label: '边框' },
  { key: 'textColor', label: '字体' },
] as const;
const customThemeQuickColors = [
  { key: 'black', label: '黑色', value: '#000000' },
  { key: 'transparent', label: '透明', value: 'rgba(0, 0, 0, 0)' },
  { key: 'white', label: '白色', value: '#ffffff' },
] as const;
const customColorSchemes = ref<MindColorScheme[]>(loadCustomMindColorSchemes());
const allColorSchemes = computed(() => {
  customColorSchemes.value;
  return getAllMindColorSchemes();
});
const edgeStyleOptions: ReadonlyArray<{ key: MindBranchEdgeStyle; label: string }> = [
  { key: 'polyline', label: '圆角折线' },
  { key: 'bezier', label: '柔和曲线' },
  { key: 'tapered', label: '渐细彩虹' },
];
const activeColorSchemeKey = computed(() => {
  contentRevision.value;
  return resolveMindDocumentColorSchemeKey(props.doc);
});
const activeCanvasTheme = computed(() => {
  contentRevision.value;
  return getMindCanvasTheme(props.doc);
});
const activeEdgeStyle = computed<MindBranchEdgeStyle>(() => {
  contentRevision.value;
  return resolveMindEdgeStyle(props.doc);
});
const customSchemeDialogOpen = ref(false);
const customSchemeName = ref('我的配色');
const customSchemeEditingKey = ref<string | null>(null);
const customSchemeDraft = ref<Record<CustomThemeRoleKey, EditableColorSchemeLayerStyle>>({
  root: createEditableLayerFromScheme(getMindColorScheme('rainbow').root, 'root'),
  secondary: createEditableLayerFromScheme(getMindColorScheme('rainbow').secondary, 'secondary'),
  default: createEditableLayerFromScheme(getMindColorScheme('rainbow').default, 'default'),
});
const customSchemeActiveColorTarget = ref<Record<CustomThemeRoleKey, CustomThemeColorTargetKey>>({
  root: 'fill',
  secondary: 'fill',
  default: 'fill',
});

type MindFontFaceEntry = {
  variant: 'regular' | 'bold';
  weight: number;
  style: 'normal' | 'italic';
  format: string;
  filePath: string;
  exists: boolean;
};

type MindFontCatalogEntry = {
  key: StyleFontKey;
  label: string;
  sample: string;
  fontFamily: string;
  familyName: string;
  downloadable: boolean;
  status: 'ready' | 'downloading' | 'failed' | 'unavailable';
  error?: string | null;
  faces: MindFontFaceEntry[];
};

type MindFontCatalogPayload = {
  version?: number;
  platform?: string;
  fonts?: MindFontCatalogEntry[];
};

type MindFontPanelOption = (typeof styleFontDefinitions)[number] & {
  status: 'ready' | 'downloading' | 'failed' | 'unavailable';
  disabled: boolean;
  helperText: string;
  statusLabel: string;
};

const mindFontCatalogEntries = ref<Record<string, MindFontCatalogEntry>>({});
const mindFontRegistrationState = ref<Record<string, 'ready' | 'failed'>>({});
const registeredMindFontFaceKeys = new Set<string>();
let removeMindFontUpdateListener: (() => void) | null = null;
const selectedTextColor = ref<string>('#111111');
const selectedTextAlign = ref<(typeof styleTextAlignOptions)[number]['key']>('left');
const textToggleState = ref<Record<(typeof styleTextToggleOptions)[number]['key'], boolean>>({
  bold: false,
  italic: false,
  underline: false,
  strike: false,
});

function setTextToggleLocally(key: StyleTextToggleKey, enabled: boolean) {
  textToggleState.value[key] = enabled;
}

function resetTextToggleState() {
  textToggleState.value = {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
  };
}

function getMindFontCatalogEntry(key: StyleFontKey) {
  return mindFontCatalogEntries.value[key] ?? null;
}

function getMindFontOptionStatus(key: StyleFontKey): MindFontPanelOption['status'] {
  if (key === 'platform-default') return 'ready';
  const entry = getMindFontCatalogEntry(key);
  if (!entry) return 'unavailable';
  if (entry.status === 'failed') return 'failed';
  if (entry.status === 'downloading') return 'downloading';
  if (entry.status === 'ready') {
    if (mindFontRegistrationState.value[key] === 'failed') return 'failed';
    return mindFontRegistrationState.value[key] === 'ready' ? 'ready' : 'downloading';
  }
  return 'unavailable';
}

function buildMindFontHelperText(option: (typeof styleFontDefinitions)[number], status: MindFontPanelOption['status'], entry: MindFontCatalogEntry | null) {
  if (status === 'failed') return entry?.error?.trim() || '下载失败';
  if (status === 'downloading') return option.downloadable ? '下载中，完成后可选' : option.sample;
  if (status === 'unavailable') return option.downloadable ? '等待检查字体缓存' : option.sample;
  return option.sample;
}

function buildMindFontStatusLabel(status: MindFontPanelOption['status']) {
  if (status === 'downloading') return '下载中';
  if (status === 'failed') return '失败';
  if (status === 'unavailable') return '未就绪';
  return '';
}

const styleFontOptions = computed<MindFontPanelOption[]>(() =>
  styleFontDefinitions.map((option) => {
    const entry = getMindFontCatalogEntry(option.key as StyleFontKey);
    const status = getMindFontOptionStatus(option.key as StyleFontKey);
    return {
      ...option,
      status,
      disabled: !!editingSession.value || status === 'downloading' || status === 'unavailable',
      helperText: buildMindFontHelperText(option, status, entry),
      statusLabel: buildMindFontStatusLabel(status),
    };
  })
);

async function registerMindFontFace(entry: MindFontCatalogEntry, face: MindFontFaceEntry) {
  if (typeof document === 'undefined' || !document.fonts) return false;
  const faceKey = `${entry.key}:${face.weight}:${face.filePath}`;
  if (registeredMindFontFaceKeys.has(faceKey)) return true;
  const payload = await window.electronAPI.amind.readMindFontFace({
    key: entry.key,
    variant: face.variant,
  });
  const bytes =
    payload?.bytes instanceof Uint8Array
      ? payload.bytes
      : Array.isArray(payload?.bytes)
        ? Uint8Array.from(payload.bytes)
        : new Uint8Array(payload?.bytes ?? []);
  const fontFace = new FontFace(entry.familyName, bytes, {
    style: face.style,
    weight: `${face.weight}`,
  });
  await fontFace.load();
  document.fonts.add(fontFace);
  registeredMindFontFaceKeys.add(faceKey);
  return true;
}

async function registerMindFontEntry(entry: MindFontCatalogEntry) {
  if (!entry.downloadable || entry.status !== 'ready') return;
  try {
    for (const face of entry.faces) {
      if (!face.exists) continue;
      await registerMindFontFace(entry, face);
    }
    mindFontRegistrationState.value = {
      ...mindFontRegistrationState.value,
      [entry.key]: 'ready',
    };
  } catch (error) {
    console.error('[mind-font] failed to register font', { key: entry.key, error });
    mindFontRegistrationState.value = {
      ...mindFontRegistrationState.value,
      [entry.key]: 'failed',
    };
  }
}

async function applyMindFontCatalog(payload: MindFontCatalogPayload | null | undefined) {
  const entries = Array.isArray(payload?.fonts) ? payload.fonts : [];
  const nextEntries: Record<string, MindFontCatalogEntry> = {};
  let registeredAny = false;
  for (const entry of entries) {
    if (!entry?.key) continue;
    nextEntries[entry.key] = entry;
    const prevState = mindFontRegistrationState.value[entry.key];
    await registerMindFontEntry(entry);
    if (mindFontRegistrationState.value[entry.key] === 'ready' && prevState !== 'ready') {
      registeredAny = true;
    }
  }
  mindFontCatalogEntries.value = nextEntries;
  if (registeredAny) {
    bumpMindFontLayoutEpoch();
  }
}

async function bootstrapMindFonts() {
  if (!window.electronAPI?.amind?.prepareMindFonts) return;
  try {
    const payload = await window.electronAPI.amind.prepareMindFonts();
    await applyMindFontCatalog(payload);
  } catch (error) {
    console.error('[mind-font] failed to prepare fonts', error);
  }
}

async function retryMindFontDownload(key: StyleFontKey) {
  if (!window.electronAPI?.amind?.retryMindFontDownload || key === 'platform-default') return;
  try {
    const payload = await window.electronAPI.amind.retryMindFontDownload({ key });
    await applyMindFontCatalog(payload);
  } catch (error) {
    console.error('[mind-font] failed to retry font download', { key, error });
  }
}

function schedulePendingDirectTypeFocusRetry(nodeId: string, attempt = 0) {
  clearPendingDirectTypeFocusRetry();
  pendingDirectTypeFocusRetryRafId = requestAnimationFrame(() => {
    pendingDirectTypeFocusRetryRafId = null;
    if (editingSession.value || primarySelectedNodeId.value !== nodeId) return;
    if (getEditingTextBoxRectForNode(nodeId) && focusPendingDirectTypeInput(nodeId)) {
      return;
    }
    if (attempt < 2) {
      schedulePendingDirectTypeFocusRetry(nodeId, attempt + 1);
    }
  });
}

function focusViewportWithoutScroll() {
  if (!editingSession.value && primarySelectedNodeId.value) {
    const currentNodeId = primarySelectedNodeId.value;
    if (getEditingTextBoxRectForNode(currentNodeId) && focusPendingDirectTypeInput(currentNodeId)) {
      return;
    }
    schedulePendingDirectTypeFocusRetry(currentNodeId);
  }
  focusViewportElementWithoutScroll();
}

function focusViewportElementWithoutScroll() {
  const element = viewportRef.value;
  if (!element) return;
  if (typeof document !== 'undefined' && document.activeElement === element) return;
  try {
    element.focus({ preventScroll: true });
  } catch {
    element.focus();
  }
}

function movePendingDirectTypeInputOffscreen() {
  const element = pendingDirectTypeInputRef.value;
  if (!element) return;
  Object.assign(element.style, {
    left: '-10000px',
    top: '-10000px',
    width: '1px',
    height: '1px',
    color: 'transparent',
    caretColor: 'transparent',
    opacity: '0',
    overflow: 'hidden',
  });
}

function clearPendingDirectTypeFlushTimeout() {
  if (pendingDirectTypeFlushTimeoutId != null) window.clearTimeout(pendingDirectTypeFlushTimeoutId);
  pendingDirectTypeFlushTimeoutId = null;
}

function clearPendingDirectTypeFocusRetry() {
  if (pendingDirectTypeFocusRetryRafId != null) cancelAnimationFrame(pendingDirectTypeFocusRetryRafId);
  pendingDirectTypeFocusRetryRafId = null;
}

function clearPendingDirectTypeSeed() {
  const element = pendingDirectTypeInputRef.value;
  clearPendingDirectTypeFocusRetry();
  clearPendingDirectTypeFlushTimeout();
  pendingDirectTypeSeed.value = null;
  pendingDirectTypeCaptureComposing.value = false;
  if (element) {
    element.value = '';
    movePendingDirectTypeInputOffscreen();
    if (typeof document !== 'undefined' && document.activeElement === element) {
      element.blur();
    }
  }
}

function startLexicalEditingSession(
  nodeId: string,
  initialState: SerializedLexicalEditorState,
  mode: 'append' | 'replace',
  caretPlacement: 'start' | 'end' | 'none',
  shouldFocus = true,
  options?: { selectAllText?: boolean }
) {
  lexicalEditorManager.startSession({
    nodeId,
    initialState,
    mode,
    caretPlacement,
    selectAllText: options?.selectAllText ?? false,
    shouldFocus,
    onChange: (state) => onLexicalEditorChange(state),
    onCommit: () => commitEditingSession(),
    onCancel: () => cancelEditingSession(),
  });
}

function layoutPendingDirectTypeInput(nodeId: string, options?: { showPreview?: boolean }) {
  const element = pendingDirectTypeInputRef.value;
  const node = getNodeById(nodeId);
  if (!element || !node) return false;
  const showPreview = options?.showPreview ?? false;
  const textBoxRect = getEditingTextBoxRectForNode(nodeId);
  const textStyle = getNodeTextStyle(node, { doc: props.doc, nodeId });
  const screenRect = textBoxRect
    ? {
      x: textBoxRect.x * camera.value.scale + camera.value.tx,
      y: textBoxRect.y * camera.value.scale + camera.value.ty,
      width: Math.max(1, textBoxRect.width * camera.value.scale),
      height: Math.max(1, textBoxRect.height * camera.value.scale),
    }
    : {
      x: -10000,
      y: -10000,
      width: 1,
      height: 1,
    };
  Object.assign(element.style, {
    left: `${screenRect.x}px`,
    top: `${screenRect.y}px`,
    width: `${screenRect.width}px`,
    height: `${screenRect.height}px`,
    fontFamily: textStyle.fontFamily,
    fontSize: `${textStyle.fontSizePx * camera.value.scale}px`,
    fontWeight: String(textStyle.fontWeight),
      fontStyle: textStyle.fontStyle,
      lineHeight: `${textStyle.lineHeightPx * camera.value.scale}px`,
      letterSpacing: `${textStyle.letterSpacingPx * camera.value.scale}px`,
      textAlign: textStyle.textAlign,
      color: showPreview ? textStyle.color : 'transparent',
      caretColor: showPreview ? textStyle.color : 'transparent',
      opacity: showPreview ? '1' : '0',
      overflow: showPreview ? 'visible' : 'hidden',
    });
  return true;
}

function focusPendingDirectTypeInput(nodeId: string, options?: { showPreview?: boolean }) {
  const element = pendingDirectTypeInputRef.value;
  if (!element || !layoutPendingDirectTypeInput(nodeId, options)) return false;
  pendingDirectTypeCaptureComposing.value = false;
  element.value = '';
  try {
    element.focus({ preventScroll: true });
  } catch {
    element.focus();
  }
  element.setSelectionRange(0, 0);
  return true;
}

function flushPendingDirectTypeToEditor(text: string) {
  const pending = pendingDirectTypeSeed.value;
  if (!pending) return;
  clearPendingDirectTypeFlushTimeout();
  const nextText = text;
  clearPendingDirectTypeSeed();
  if (!nextText) {
    if (editingSession.value && editingSession.value.nodeId === pending.nodeId) {
      cancelEditingSession();
    }
    focusViewportWithoutScroll();
    return;
  }
  applyCapturedDirectTypeText(pending.nodeId, nextText);
}

function onPendingDirectTypeInput() {
  const pending = pendingDirectTypeSeed.value;
  const element = pendingDirectTypeInputRef.value;
  if (!pending || !element) return;
  if (pendingDirectTypeCaptureComposing.value) {
    syncPendingDirectTypePreviewText(pending.nodeId, element.value);
    return;
  }
  flushPendingDirectTypeToEditor(element.value);
}

function schedulePendingDirectTypeFlushFromCapture() {
  clearPendingDirectTypeFlushTimeout();
  pendingDirectTypeFlushTimeoutId = window.setTimeout(() => {
    pendingDirectTypeFlushTimeoutId = null;
    if (!pendingDirectTypeSeed.value || pendingDirectTypeCaptureComposing.value) return;
    flushPendingDirectTypeToEditor(pendingDirectTypeInputRef.value?.value ?? '');
  }, 0);
}

function onPendingDirectTypeCaptureCompositionStart() {
  clearPendingDirectTypeFlushTimeout();
  pendingDirectTypeCaptureComposing.value = true;
  isComposing.value = true;
  const targetNodeId = pendingDirectTypeSeed.value?.nodeId ?? getPrimarySelectedId();
  if (!targetNodeId) return;
  if (!pendingDirectTypeSeed.value) {
    pendingDirectTypeSeed.value = {
      nodeId: targetNodeId,
      key: '',
    };
  }
  if (!editingSession.value || editingSession.value.nodeId !== targetNodeId || editingSession.value.mode !== 'replace') {
    startEditing(targetNodeId, {
      mode: 'replace',
      insertedText: '',
      caretPlacement: 'end',
      shouldFocusEditor: false,
    });
  }
  layoutPendingDirectTypeInput(targetNodeId);
}

function onPendingDirectTypeCaptureCompositionUpdate(event: CompositionEvent) {
  const targetNodeId = pendingDirectTypeSeed.value?.nodeId ?? getPrimarySelectedId();
  if (!targetNodeId) return;
  const nextText =
    typeof event.data === 'string' && event.data.length > 0
      ? event.data
      : pendingDirectTypeInputRef.value?.value ?? '';
  syncPendingDirectTypePreviewText(targetNodeId, nextText);
}

function onPendingDirectTypeCaptureCompositionEnd(event: CompositionEvent) {
  pendingDirectTypeCaptureComposing.value = false;
  isComposing.value = false;
  const committedText =
    typeof event.data === 'string' && event.data.length > 0
      ? event.data
      : pendingDirectTypeInputRef.value?.value ?? '';
  if (committedText) {
    flushPendingDirectTypeToEditor(committedText);
    return;
  }
  schedulePendingDirectTypeFlushFromCapture();
}

function onPendingDirectTypeCaptureBlur() {
  if (!pendingDirectTypeSeed.value || pendingDirectTypeCaptureComposing.value) return;
  schedulePendingDirectTypeFlushFromCapture();
}

function isPendingDirectTypeInputTarget(target: EventTarget | null) {
  return !!pendingDirectTypeInputRef.value && target === pendingDirectTypeInputRef.value;
}

function applyCapturedDirectTypeText(nodeId: string, text: string) {
  const node = getNodeById(nodeId);
  const session = editingSession.value;
  if (!node) return;
  if (!session || session.nodeId !== nodeId || session.mode !== 'replace') {
    startEditing(nodeId, { mode: 'replace', insertedText: text, caretPlacement: 'end' });
    return;
  }
  const nextLexicalState = createEditingLexicalStateForNode(props.doc, node, nodeId, richTextFromPlain(text));
  const nextRichText = cloneRichText(
    createPersistedRichTextForNode(
      props.doc,
      node,
      nodeId,
      richTextFromLexicalState(nextLexicalState)
    )
  );
  const displayLexicalState = convertLexicalStateFontSizesToRelativeEm(
    nextLexicalState,
    Math.max(1, getNodeTextStyle(node, { doc: props.doc, nodeId }).fontSizePx)
  );
  editingDraftLexicalState.value = nextLexicalState;
  editingDraftRichText.value = nextRichText;
  editingDisplayLexicalState.value = displayLexicalState;
  startLexicalEditingSession(nodeId, displayLexicalState, 'replace', session.caretPlacement, true);
  scheduleEditingPreviewRelayout();
}

function syncPendingDirectTypePreviewText(nodeId: string, text: string) {
  const node = getNodeById(nodeId);
  const session = editingSession.value;
  if (!node || !session || session.nodeId !== nodeId || session.mode !== 'replace') return;
  const nextLexicalState = createEditingLexicalStateForNode(props.doc, node, nodeId, richTextFromPlain(text));
  if (isLexicalStateEqual(nextLexicalState, editingDraftLexicalState.value)) return;
  const nextRichText = cloneRichText(
    createPersistedRichTextForNode(
      props.doc,
      node,
      nodeId,
      richTextFromLexicalState(nextLexicalState)
    )
  );
  const displayLexicalState = convertLexicalStateFontSizesToRelativeEm(
    nextLexicalState,
    Math.max(1, getNodeTextStyle(node, { doc: props.doc, nodeId }).fontSizePx)
  );
  editingDraftLexicalState.value = nextLexicalState;
  editingDraftRichText.value = nextRichText;
  editingDisplayLexicalState.value = displayLexicalState;
  startLexicalEditingSession(nodeId, displayLexicalState, 'replace', session.caretPlacement, false);
  scheduleEditingPreviewRelayout();
}

function getPanelSourceSelectedNodeId() {
  return getPrimarySelectedId() ?? selectedIds.value.values().next().value ?? null;
}

function syncStylePanelFromSelection() {
  const nodeId = getPanelSourceSelectedNodeId();
  const node = getNodeById(nodeId);
  if (!node || !nodeId) return;

  const visualStyle = getMindNodeDefaultVisualStyle(props.doc, nodeId);
  const textStyle = getNodeTextStyle(node, { doc: props.doc, nodeId });
  const richText = getNodeRichText(node);
  const firstBlock = richText.blocks[0];
  const firstInline = firstBlock?.inlines.find((inline) => inline.text.length || inline.marks) ?? firstBlock?.inlines[0];
  const marks = firstInline?.marks;
  const roughTheme = getCurrentRoughTheme();
  const shapeStyle = node.style?.shape ?? null;

  selectedFillPresetKey.value = mapNodeFillPresetToPanelKey(visualStyle.fillPreset);
  selectedFillColor.value = visualStyle.fill;
  selectedBorderPresetKey.value = mapNodeBorderPresetToPanelKey(visualStyle.borderPreset);
  selectedBorderColor.value = visualStyle.stroke;
  selectedBorderWidthKey.value = resolveStrokeWidthKey(shapeStyle?.strokeWidthPx ?? roughTheme.strokeWidthPx);
  selectedFontKey.value = resolveFontOptionKey(node.style?.text?.fontFamily ?? textStyle.fontFamily);
  selectedFontSize.value = resolveFontSizeValue(textStyle.fontSizePx);
  selectedTextColor.value = textStyle.color;
  selectedTextAlign.value = textStyle.textAlign;
  textToggleState.value = {
    bold: textStyle.fontWeight >= 700,
    italic: textStyle.fontStyle === 'italic',
    underline: !!marks?.underline,
    strike: !!marks?.strike,
  };
}

function clearSearchTextQueryDebounceTimer() {
  if (searchTextQueryDebounceTimerId != null) window.clearTimeout(searchTextQueryDebounceTimerId);
  searchTextQueryDebounceTimerId = null;
}

function resetSearchResultScrollMetrics() {
  searchResultScrollMetrics.value = {
    showHorizontal: false,
    showVertical: false,
    horizontalScrollable: false,
    verticalScrollable: false,
    horizontalThumbSize: SEARCH_RESULT_SCROLLBAR_MIN_THUMB,
    horizontalThumbOffset: 0,
    verticalThumbSize: SEARCH_RESULT_SCROLLBAR_MIN_THUMB,
    verticalThumbOffset: 0,
  };
}

function stopSearchResultScrollbarDrag() {
  searchResultScrollbarDrag.value = null;
  window.removeEventListener('mousemove', handleSearchResultScrollbarDrag);
  window.removeEventListener('mouseup', stopSearchResultScrollbarDrag);
}

function teardownSearchResultResizeObserver() {
  searchResultResizeObserver?.disconnect();
  searchResultResizeObserver = null;
}

function bindSearchResultResizeObserver() {
  teardownSearchResultResizeObserver();
  const container = searchResultScrollRef.value;
  if (!container) return;
  searchResultResizeObserver = new ResizeObserver(() => {
    updateSearchResultScrollMetrics();
  });
  searchResultResizeObserver.observe(container);
  const content = container.firstElementChild;
  if (content instanceof HTMLElement) {
    searchResultResizeObserver.observe(content);
  }
}

function updateSearchResultScrollMetrics() {
  const container = searchResultScrollRef.value;
  const hasResults = searchPanelTab.value === 'text' ? searchTextResults.value.length > 0 : searchMarkerResults.value.length > 0;
  if (!container || !props.showSearchPanel || !hasResults) {
    resetSearchResultScrollMetrics();
    return;
  }

  const horizontalOverflow = Math.max(container.scrollWidth - container.clientWidth, 0);
  const verticalOverflow = Math.max(container.scrollHeight - container.clientHeight, 0);
  const horizontalScrollable = horizontalOverflow > 1;
  const verticalScrollable = verticalOverflow > 1;
  const horizontalTrackSize =
    searchResultHorizontalScrollbarRef.value?.clientWidth ?? Math.max(container.clientWidth - 14, 0);
  const verticalTrackSize =
    searchResultVerticalScrollbarRef.value?.clientHeight ?? Math.max(container.clientHeight - 14, 0);
  const horizontalThumbSize = horizontalScrollable
    ? Math.max((container.clientWidth / container.scrollWidth) * horizontalTrackSize, SEARCH_RESULT_SCROLLBAR_MIN_THUMB)
    : horizontalTrackSize;
  const verticalThumbSize = verticalScrollable
    ? Math.max((container.clientHeight / container.scrollHeight) * verticalTrackSize, SEARCH_RESULT_SCROLLBAR_MIN_THUMB)
    : verticalTrackSize;
  const horizontalTravel = Math.max(horizontalTrackSize - horizontalThumbSize, 0);
  const verticalTravel = Math.max(verticalTrackSize - verticalThumbSize, 0);

  searchResultScrollMetrics.value = {
    showHorizontal: true,
    showVertical: true,
    horizontalScrollable,
    verticalScrollable,
    horizontalThumbSize,
    horizontalThumbOffset:
      horizontalScrollable && horizontalOverflow > 0 ? (container.scrollLeft / horizontalOverflow) * horizontalTravel : 0,
    verticalThumbSize,
    verticalThumbOffset:
      verticalScrollable && verticalOverflow > 0 ? (container.scrollTop / verticalOverflow) * verticalTravel : 0,
  };
}

function onSearchResultScrollbarTrackMouseDown(axis: 'horizontal' | 'vertical', event: MouseEvent) {
  const container = searchResultScrollRef.value;
  if (!container) return;
  const track = event.currentTarget as HTMLDivElement | null;
  if (!track) return;
  const isScrollable =
    axis === 'horizontal' ? searchResultScrollMetrics.value.horizontalScrollable : searchResultScrollMetrics.value.verticalScrollable;
  if (!isScrollable) return;

  const rect = track.getBoundingClientRect();
  if (axis === 'horizontal') {
    const maxThumbOffset = Math.max(rect.width - searchResultScrollMetrics.value.horizontalThumbSize, 1);
    const pointer = Math.min(
      maxThumbOffset,
      Math.max(0, event.clientX - rect.left - searchResultScrollMetrics.value.horizontalThumbSize / 2)
    );
    container.scrollLeft = (pointer / maxThumbOffset) * Math.max(container.scrollWidth - container.clientWidth, 0);
  } else {
    const maxThumbOffset = Math.max(rect.height - searchResultScrollMetrics.value.verticalThumbSize, 1);
    const pointer = Math.min(
      maxThumbOffset,
      Math.max(0, event.clientY - rect.top - searchResultScrollMetrics.value.verticalThumbSize / 2)
    );
    container.scrollTop = (pointer / maxThumbOffset) * Math.max(container.scrollHeight - container.clientHeight, 0);
  }

  updateSearchResultScrollMetrics();
}

function startSearchResultScrollbarDrag(axis: 'horizontal' | 'vertical', event: MouseEvent) {
  const isScrollable =
    axis === 'horizontal' ? searchResultScrollMetrics.value.horizontalScrollable : searchResultScrollMetrics.value.verticalScrollable;
  if (!isScrollable) return;

  searchResultScrollbarDrag.value = {
    axis,
    startClient: axis === 'horizontal' ? event.clientX : event.clientY,
    startOffset:
      axis === 'horizontal'
        ? searchResultScrollMetrics.value.horizontalThumbOffset
        : searchResultScrollMetrics.value.verticalThumbOffset,
  };
  window.addEventListener('mousemove', handleSearchResultScrollbarDrag);
  window.addEventListener('mouseup', stopSearchResultScrollbarDrag);
}

function handleSearchResultScrollbarDrag(event: MouseEvent) {
  const drag = searchResultScrollbarDrag.value;
  const container = searchResultScrollRef.value;
  if (!drag || !container) return;

  if (drag.axis === 'horizontal') {
    const trackSize = searchResultHorizontalScrollbarRef.value?.clientWidth ?? container.clientWidth;
    const maxThumbOffset = Math.max(trackSize - searchResultScrollMetrics.value.horizontalThumbSize, 1);
    const nextOffset = Math.min(maxThumbOffset, Math.max(0, drag.startOffset + (event.clientX - drag.startClient)));
    container.scrollLeft = (nextOffset / maxThumbOffset) * Math.max(container.scrollWidth - container.clientWidth, 0);
  } else {
    const trackSize = searchResultVerticalScrollbarRef.value?.clientHeight ?? container.clientHeight;
    const maxThumbOffset = Math.max(trackSize - searchResultScrollMetrics.value.verticalThumbSize, 1);
    const nextOffset = Math.min(maxThumbOffset, Math.max(0, drag.startOffset + (event.clientY - drag.startClient)));
    container.scrollTop = (nextOffset / maxThumbOffset) * Math.max(container.scrollHeight - container.clientHeight, 0);
  }

  updateSearchResultScrollMetrics();
}

function normalizeSearchDisplayText(text: string) {
  return text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeSearchQuery(text: string) {
  return normalizeSearchDisplayText(text).toLocaleLowerCase();
}

function buildSearchNodeOrder(nodes: Record<string, any>) {
  const orderedNodeIds: string[] = [];
  const visited = new Set<string>();
  const activeMind = getActiveMind(props.doc);

  function visit(nodeId: string | null | undefined) {
    if (typeof nodeId !== 'string' || !nodeId || visited.has(nodeId) || !nodes[nodeId]) return;
    visited.add(nodeId);
    orderedNodeIds.push(nodeId);
    const children = Array.isArray(nodes[nodeId]?.children) ? nodes[nodeId].children : [];
    children.forEach((childId: string) => visit(childId));
  }

  const roots = Array.isArray(activeMind?.roots) ? activeMind.roots : [];
  roots.forEach((root: any) => visit(root?.rootId));
  Object.keys(nodes).forEach((nodeId) => visit(nodeId));

  return orderedNodeIds;
}

function buildSearchNodeEntries() {
  const nodes = getMindNodes();
  if (!nodes) return [] as SearchPanelNodeEntry[];

  return buildSearchNodeOrder(nodes).map((nodeId) => {
    const plainText = getNodePlainText(nodes[nodeId]);
    const singleLineText = normalizeSearchDisplayText(plainText);
    return {
      nodeId,
      singleLineText,
      normalizedLineTexts: plainText.split('\n').map((lineText) => normalizeSearchQuery(lineText)),
      markerKeys: getNodeMarkerKeys(nodes[nodeId]),
      labels: getNodeLabels(nodes[nodeId]),
    } satisfies SearchPanelNodeEntry;
  });
}

function buildSearchNodeEntriesRevisionKey() {
  return `${getActiveMind(props.doc)?.id ?? 'none'}:${contentRevision.value}`;
}

function rebuildSearchNodeEntries(force = false) {
  const nextRevisionKey = buildSearchNodeEntriesRevisionKey();
  if (!force && searchNodeEntriesRevisionKey.value === nextRevisionKey) return;
  searchNodeEntries.value = buildSearchNodeEntries();
  searchNodeEntriesRevisionKey.value = nextRevisionKey;
}

function getCurrentSelectionSnapshot(): SelectionSnapshot {
  return {
    ids: Array.from(selectedIds.value),
    primaryId: getPrimarySelectedId(),
  };
}

function escapeSearchReplacePattern(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function createLineReplacePattern(query: string) {
  const compactQuery = query.trim().replace(/\s+/g, ' ');
  if (!compactQuery) return null;
  const pattern = compactQuery
    .split(' ')
    .map((part) => escapeSearchReplacePattern(part))
    .join('[\\t ]+');
  return new RegExp(pattern, 'giu');
}

function downgradeRichTextToPlainBlocks(richText: RichTextDocument) {
  const normalized = normalizeRichText(richText);
  return normalized.blocks.map((block) => ({
    align: block.align,
    text: block.inlines.map((inline) => inline.text).join(''),
  }));
}

function buildPlainRichTextFromBlocks(blocks: Array<{ align: RichTextAlign; text: string }>): RichTextDocument {
  return {
    blocks: blocks.length
      ? blocks.map((block) => ({
        align: block.align,
        inlines: [{ text: block.text }],
      }))
      : [{ align: 'left', inlines: [{ text: '' }] }],
  };
}

function buildSearchReplaceRichText(
  richText: RichTextDocument,
  searchQuery: string,
  replacementText: string
): RichTextDocument | null {
  const pattern = createLineReplacePattern(searchQuery);
  if (!pattern) return null;

  let changed = false;
  const nextBlocks = downgradeRichTextToPlainBlocks(richText).map((block) => {
    const nextText = block.text.replace(pattern, () => replacementText);
    if (nextText !== block.text) changed = true;
    return {
      align: block.align,
      text: nextText,
    };
  });

  if (!changed) return null;
  return buildPlainRichTextFromBlocks(nextBlocks);
}

function createSearchReplaceCommand(targetNodeIds: string[], replacementText: string, preferredSelectionNodeId: string | null) {
  const nodes = getMindNodes();
  if (!nodes || !searchResolvedTextQuery.value) return null;

  const beforeSnapshots: NodePresentationSnapshot[] = [];
  const afterSnapshots: NodePresentationSnapshot[] = [];

  targetNodeIds.forEach((nodeId) => {
    const node = nodes[nodeId];
    if (!node) return;
    const beforeRichText = getNodeRichText(node);
    const afterRichText = buildSearchReplaceRichText(beforeRichText, searchResolvedTextQuery.value, replacementText);
    if (!afterRichText || isRichTextEqual(beforeRichText, afterRichText)) return;
    beforeSnapshots.push({
      nodeId,
      lexicalState: getNodeLexicalState(node),
      richText: beforeRichText,
    });
    afterSnapshots.push({
      nodeId,
      lexicalState: lexicalStateFromRichText(afterRichText),
      richText: afterRichText,
    });
  });

  if (!afterSnapshots.length) return null;

  const previousSelection = getCurrentSelectionSnapshot();
  const preferredNodeId =
    preferredSelectionNodeId && afterSnapshots.some((snapshot) => snapshot.nodeId === preferredSelectionNodeId)
      ? preferredSelectionNodeId
      : afterSnapshots[0]?.nodeId ?? null;
  const nextSelection: SelectionSnapshot = preferredNodeId
    ? { ids: [preferredNodeId], primaryId: preferredNodeId }
    : previousSelection;

  return createBatchUpdateNodePresentationCommand(
    {
      getNodes: getMindNodes,
      setSelection: (nodeIds, primaryId) => setSelection(nodeIds, primaryId ?? null),
      applyMutation: (reason, options) =>
        applyDocumentMutation(reason, {
          ensureVisibleNodeIds: options?.ensureVisibleNodeIds,
          markDirty: true,
        }),
    },
    {
      name: 'SearchReplaceTextCommand',
      mutationReason: 'search-replace-text',
      beforeSnapshots,
      afterSnapshots,
      previousSelection,
      nextSelection,
      ensureVisibleNodeIds: afterSnapshots.map((snapshot) => snapshot.nodeId),
    }
  );
}

const viewportW = ref(1200);
const viewportH = ref(800);
const canvasDpr = ref(1);
const canvasPixelW = ref(1200);
const canvasPixelH = ref(800);
const worldBoxes = ref<WorldBoxes>(new Map());
const descendantCounts = ref<Map<string, number>>(new Map());
const parentIndexByNodeId = ref<Map<string, { parentId: string; index: number }>>(new Map());
const hoverNodeId = ref<string | null>(null);
const hoveredMarker = ref<{ nodeId: string; index: number } | null>(null);
const hoverRelationId = ref<string | null>(null);
const collapseTagHoverNodeId = ref<string | null>(null);
const collapseTagStickyNodeId = ref<string | null>(null);
const editingNodeId = ref<string | null>(null);
const editingSession = ref<null | {
  nodeId: string;
  initialLexicalState: SerializedLexicalEditorState;
  initialRichText: RichTextDocument;
  mode: 'append' | 'replace';
  caretPlacement: 'start' | 'end' | 'none';
}>(null);
const editingDraftLexicalState = ref<SerializedLexicalEditorState>(getNodeLexicalState(null));
const editingDraftRichText = ref<RichTextDocument>(getNodeRichText(null));
const editingDisplayLexicalState = ref<SerializedLexicalEditorState>(getNodeLexicalState(null));
const ENABLE_TEXT_ALIGNMENT_DIAGNOSTICS = true;
const editingBaseFontSizePx = computed(() => {
  const session = editingSession.value;
  const node = getNodeById(session?.nodeId);
  if (!session || !node) return 14;
  return Math.max(1, getNodeTextStyle(node, { doc: props.doc, nodeId: session.nodeId }).fontSizePx);
});
const editingDomMetrics = ref<null | { nodeId: string; width: number; height: number }>(null);
let removeFontEpochListener: (() => void) | null = null;
let fontReloadRelayoutRafId: number | null = null;

function scheduleFontReloadRelayout() {
  if (!isDocumentActive.value || !props.doc) return;
  if (fontReloadRelayoutRafId != null) return;
  fontReloadRelayoutRafId = requestAnimationFrame(() => {
    fontReloadRelayoutRafId = null;
    editingTextLayoutCache = new Map();
    if (!isDocumentActive.value || !props.doc) return;
    void redrawAllInternal('fonts-loaded', { restoreViewport: false, forceFullEdgeRebuild: true });
    if (editingSession.value) {
      scheduleEditingPreviewRelayout();
    }
  });
}

function onLexicalDomMetrics(metrics: { nodeId: string; width: number; height: number }) {
  const session = editingSession.value;
  if (!session || session.nodeId !== metrics.nodeId) return;
  const prev = editingDomMetrics.value;
  const preview = editingPreview.value?.nodeId === metrics.nodeId ? editingPreview.value : null;
  if (
    prev &&
    prev.nodeId === metrics.nodeId &&
    Math.abs(prev.height - metrics.height) <= 1 &&
    Math.abs(prev.width - metrics.width) <= 1
  ) {
    return;
  }
  editingDomMetrics.value = metrics;
  // Plan A: re-sync when live DOM overflows the predicted box, OR when a previously
  // DOM-expanded preview can now shrink back down (e.g. after backspacing a newline).
  const domOverflowed =
    !!preview && (metrics.height > preview.textLineBoxHeight + 1 || metrics.width > preview.measuredTextW + 1);
  const domShrunkAfterExpand =
    !!preview?.wasDomExpanded &&
    (metrics.height < preview.measuredTextH - 1 || metrics.width < preview.measuredTextW - 1);
  if (domOverflowed || domShrunkAfterExpand) {
    scheduleEditingPreviewRelayout();
  }
}

const editingPreview = ref<null | {
  nodeId: string;
  measuredTextW: number;
  measuredTextH: number;
  computedNodeW: number;
  computedNodeH: number;
  lineCount: number;
  textLineBoxTop: number;
  textLineBoxHeight: number;
  wasDomExpanded?: boolean;
}>(null);
const editingWidthPreview = ref<null | {
  nodeId: string;
  baseNodeWidth: number;
  deltaX: number;
  subtreeNodeIds: Set<string>;
  affectedParentIds: Set<string>;
}>(null);
const newlyAddedNodeIdsPendingSpaceSelectAll = ref<Set<string>>(new Set());
const isComposing = ref(false);
const pendingDirectTypeInputRef = ref<HTMLTextAreaElement | null>(null);
const pendingDirectTypeSeed = ref<null | {
  nodeId: string;
  key: string;
}>(null);
const pendingDirectTypeCaptureComposing = ref(false);
let pendingDirectTypeFlushTimeoutId: number | null = null;
let pendingDirectTypeFocusRetryRafId: number | null = null;
const selectedRelationId = ref<string | null>(null);
const selectedBoundaryId = ref<string | null>(null);
const hoverBoundaryId = ref<string | null>(null);
const boundaryFocusTitleToken = ref(0);
const primarySelectedNodeId = ref<string | null>(null);
const selectionAnchorNodeId = ref<string | null>(null);
const selectionAnchorByGroup = ref<Record<string, string>>({});
const historySnapshot = ref<HistorySnapshot>({
  canUndo: false,
  canRedo: false,
  undoDepth: 0,
  redoDepth: 0,
  lastCommandName: null,
});
const isSaving = ref(false);
const saveError = ref<string | null>(null);
const contentRevision = ref(props.initialDirty ? 1 : 0);
const lastSavedContentRevision = ref(0);
const editorDebugState = ref({
  lastDeletedNodeId: null as string | null,
  lastPastedRootId: null as string | null,
  filteredOutDescendantsCount: 0,
  rebuildCountInLastCommand: 0,
});
let lastCopiedNodeClipboardPlainText: string | null = null;
const imageInteraction = ref<ImageInteractionState | null>(null);
const nodeWidthInteraction = ref<NodeWidthInteractionState | null>(null);
const cameraInteractionPreview = ref<{ kind: 'zoom' } | null>(null);
let lastGlobalPointerClient: { x: number; y: number } | null = null;
const relationDraft = ref({
  active: false,
  stage: 'source' as 'source' | 'target',
  fromNodeId: null as string | null,
  hoverTargetNodeId: null as string | null,
  cursorScreenX: 0,
  cursorScreenY: 0,
});
const allRelationsSelected = ref(false);
const allImagesSelected = ref(false);
const dragState = ref<DragDropState>({
  isDragging: false,
  dragKind: 'subtree',
  dragRoots: [],
  dragRootTexts: [],
  dragRootTextLayouts: [],
  primaryDragRootId: null,
  rootId: null,
  draggedSubtreeNodeIds: new Set(),
  blockedDropNodeIds: new Set(),
  previewWorldOffsetX: 0,
  previewWorldOffsetY: 0,
  freeRootBasePosX: null,
  freeRootBasePosY: null,
  cursorScreenX: 0,
  cursorScreenY: 0,
  dropTarget: null,
  lastValidDropTarget: null,
  invalidReason: null,
  filteredOutDescendantsCount: 0,
  autoPanActive: false,
  autoPanVelocityX: 0,
  autoPanVelocityY: 0,
});
const spatialIndex = new UniformGridSpatialIndex(SPATIAL_GRID_CELL_SIZE);

function resizeToViewport() {
  const el = viewportRef.value;
  if (!el) return;
  viewportW.value = Math.max(1, el.clientWidth);
  viewportH.value = Math.max(1, el.clientHeight);
  canvasDpr.value = typeof window === 'undefined' ? 1 : Math.max(1, window.devicePixelRatio || 1);
  canvasPixelW.value = Math.max(1, Math.round(viewportW.value * canvasDpr.value));
  canvasPixelH.value = Math.max(1, Math.round(viewportH.value * canvasDpr.value));
}

const drillDownRootId = ref<string | null>(null);
const hoveredAccessory = ref<{
  nodeId: string;
  kind: NodeAccessoryKind;
  value: string;
  screenX: number;
  screenY: number;
} | null>(null);
const accessoryPopover = ref<{
  visible: boolean;
  mode: 'note' | 'link';
  nodeId: string;
  anchorX: number;
  anchorY: number;
}>({
  visible: false,
  mode: 'note',
  nodeId: '',
  anchorX: 120,
  anchorY: 120,
});
const shortcutsModalVisible = ref(false);
const localImageInputRef = ref<HTMLInputElement | null>(null);
const localImagePendingTargetIds = ref<string[]>([]);

const canvasStyle = computed<CSSProperties>(() => ({
  width: `${viewportW.value}px`,
  height: `${viewportH.value}px`,
  cursor: hoveredAccessory.value ? 'pointer' : undefined,
}));

// camera（唯一真相）
const {
  layoutLocal,
  layoutBounds,
  rebuildLayout,
  invalidateSubtreeHeightCache,
  getLastLayoutPerfMetrics,
  getLastLayoutTranslationOps,
  getLastLayoutChangedNodeIds,
} = useLayout(
  props,
  canvasRef,
  (nodeId) => {
    const preview = editingPreview.value;
    if (!preview || preview.nodeId !== nodeId) return null;
    const labelBandH = getNodeLabelBandHeight(getNodeById(nodeId));
    return { w: preview.computedNodeW, h: preview.computedNodeH + labelBandH };
  },
  drillDownRootId
);
const {
  camera,
  clampScale,
  zoomAtViewportPoint,
  panByPixels,
  setCamera,
  fitAndCenterCamera,
  centerCamera,
  constrainToBounds,
  fitScaleToViewport,
  getPaddedLayoutBounds,
  getMinCameraScale,
} = useCamera(viewportRef, layoutBounds);

const {
  isMarquee,
  rectScreen: marqueeRectScreen,
  worldRect: marqueeWorldRect,
  selectedIds,
  previewSelectedIds: marqueePreviewSelectedIds,
  startSelection: startMarqueeSelection,
  updateSelection: updateMarqueeSelection,
  finishSelection: finishMarqueeSelection,
  cancelSelection: cancelMarqueeSelection,
  cleanup: cleanupMarquee,
} = useMarquee(camera, spatialIndex, worldBoxes, requestRender);
const displaySelectedIds = computed(() => (isMarquee.value ? marqueePreviewSelectedIds.value : selectedIds.value));
const collapseTagVisibleNodeIds = computed(() => {
  if (!worldBoxes.value.size || viewportW.value <= 0 || viewportH.value <= 0) return [] as string[];
  const viewportRect = getWorldViewportRect(camera.value, viewportW.value, viewportH.value);
  const candidateIds = spatialIndex.queryRect(viewportRect);
  return candidateIds.filter((id) => {
    const rect = worldBoxes.value.get(id);
    return !!rect && rectIntersects(viewportRect, rect);
  });
});
const collapseTagActiveNodeIds = computed(() => {
  const active = new Set<string>();
  if (hoverNodeId.value) active.add(hoverNodeId.value);
  if (collapseTagHoverNodeId.value) active.add(collapseTagHoverNodeId.value);
  if (collapseTagStickyNodeId.value) active.add(collapseTagStickyNodeId.value);
  if (displaySelectedIds.value.size <= BULK_SELECTION_ACTIVE_VISUAL_LIMIT) {
    for (const nodeId of displaySelectedIds.value) active.add(nodeId);
  } else {
    let addedCount = 0;
    for (const nodeId of collapseTagVisibleNodeIds.value) {
      if (!displaySelectedIds.value.has(nodeId)) continue;
      active.add(nodeId);
      addedCount += 1;
      if (addedCount >= BULK_SELECTION_ACTIVE_VISUAL_LIMIT) break;
    }
    if (!addedCount) {
      const primaryId = getPrimarySelectedId();
      if (primaryId) active.add(primaryId);
    }
  }
  return active;
});
const collapseTagScreenMap = computed(() =>
  buildCollapseTagScreenMap(
    props.doc,
    worldBoxes.value,
    camera.value,
    collapseTagVisibleNodeIds.value,
    descendantCounts.value
  )
);

const history = createHistory((nextSnapshot) => {
  historySnapshot.value = nextSnapshot;
});

// layout + draw
const { edgeStats, rebuildEdgeCache, queryVisibleParentEdgeGeoms } = useEdges();
const {
  relationGeoms,
  relationCacheVersion,
  rebuildRelationCache,
  queryVisibleRelationGeoms,
  hitTestRelation,
  hitTestRelationControlHandle,
} = useRelations();
const { draw } = useDraw(
  props,
  canvasRef,
  camera,
  worldBoxes,
  collapseTagScreenMap,
  collapseTagActiveNodeIds,
  collapseTagHoverNodeId,
  queryVisibleParentEdgeGeoms,
  queryVisibleRelationGeoms,
  edgeStats,
  relationCacheVersion,
  spatialIndex,
  hoverNodeId,
  hoveredMarker,
  displaySelectedIds,
  selectedRelationId,
  allRelationsSelected,
  hoverRelationId,
  relationDraft,
  marqueeRectScreen,
  marqueeWorldRect,
  dragState,
  editingNodeId,
  imageInteraction,
  nodeWidthInteraction,
  primarySelectedNodeId,
  editingWidthPreview,
  (nodeId, rect) => {
    const preview = editingPreview.value;
    if (preview?.nodeId === nodeId) {
      const labelBandH = getNodeLabelBandHeight(getNodeById(nodeId));
      return {
        x1: rect.x1,
        y1: rect.y1,
        x2: rect.x1 + preview.computedNodeW,
        y2: rect.y1 + preview.computedNodeH + labelBandH,
      };
    }
    const widthPreview = editingWidthPreview.value;
    if (!widthPreview || !widthPreview.deltaX || !widthPreview.subtreeNodeIds.has(nodeId)) return null;
    return {
      x1: rect.x1 + widthPreview.deltaX,
      y1: rect.y1,
      x2: rect.x2 + widthPreview.deltaX,
      y2: rect.y2,
    };
  },
  historySnapshot,
  internalClipboardState,
  editorDebugState,
  cameraInteractionPreview,
  hoveredAccessory,
  drillDownRootId,
  selectedBoundaryId,
  hoverBoundaryId
);

// persistence（只存 camera）
const { schedulePersistViewport, restoreViewportFromDoc, clearPersistTimer, writeViewportToDoc } =
  usePersistence(props, camera);

let drawRafId: number | null = null;
let resizeObserver: ResizeObserver | null = null;
let autoPanRafId: number | null = null;
let autoPanLastAt = 0;
type MindPerfProbeAnchor = {
  name: string;
  sinceStartMs: number;
  data?: Record<string, unknown>;
};

type MindPerfProbe = {
  id: number;
  op: 'add-node-enter' | 'add-parent-shortcut' | 'drag-node';
  commandKind: string | null;
  commandName: string | null;
  targetNodeId: string | null;
  selectedCount: number;
  startedAt: number;
  nodeCountBefore: number;
  nodeCountAfter: number | null;
  mutationReason: string | null;
  mutationQueuedAt: number | null;
  flushStartedAt: number | null;
  preFlushRequestRenderCount: number;
  preFlushDrawCount: number;
  preFlushDrawMs: number;
  historyExecuteMs: number | null;
  commandDoMs: number | null;
  mutationQueueDelayMs: number | null;
  flushTotalMs: number | null;
  totalMs: number | null;
  redrawTotalMs: number | null;
  layoutRebuildMs: number | null;
  layoutMeasureMs: number | null;
  layoutMeasureCalls: number | null;
  layoutMeasureCacheHits: number | null;
  layoutSubtreeMs: number | null;
  layoutSubtreeCalls: number | null;
  layoutSubtreeCacheHits: number | null;
  layoutPlaceMs: number | null;
  layoutPlaceCalls: number | null;
  worldBoxesBuildMs: number | null;
  parentIndexBuildMs: number | null;
  changedNodeScanMs: number | null;
  changedNodeCount: number | null;
  descendantCountsMs: number | null;
  spatialIndexMs: number | null;
  edgeCacheMs: number | null;
  edgeAffectedParentCount: number | null;
  edgeTranslatedParentCount: number | null;
  edgesRebuildMs: number | null;
  drawMs: number | null;
  ensureVisibleMs: number | null;
  dragRootCount: number | null;
  pointerDownLeadMs: number | null;
  normalizeDragRootsMs: number | null;
  dragStartSetupMs: number | null;
  bootstrapRafDelayMs: number | null;
  bootstrapTextLayoutMs: number | null;
  dragStartToFollowVisibleMs: number | null;
  subtreeWarmupDelayMs: number | null;
  subtreeWarmupMs: number | null;
  dropResolveCount: number;
  dropResolveTotalMs: number;
  dropResolveMaxMs: number | null;
  buildMoveCommandMs: number | null;
  buildMoveSourceInfosMs: number | null;
  buildMoveParentSnapshotMs: number | null;
  buildMoveApplyMs: number | null;
  buildMoveChangedCheckMs: number | null;
  buildMoveHashMs: number | null;
  buildMoveCreateCommandMs: number | null;
  buildMoveAffectedParentCount: number | null;
  buildMoveAffectedChildrenTotal: number | null;
  buildMoveMaxChildrenCount: number | null;
  finalizeDropMs: number | null;
  releaseStartedAt: number | null;
  releaseToDropRenderedMs: number | null;
  finalDropTargetType: string | null;
  finalDropToParentId: string | null;
  finalDropToIndex: number | null;
  finishedReason: string | null;
  committed: boolean;
  anchors: MindPerfProbeAnchor[];
};

type MindPerfOperationKey =
  | 'click-select'
  | 'double-click-edit'
  | 'space-edit'
  | 'type-to-edit'
  | 'toggle-collapse'
  | 'undo'
  | 'redo'
  | 'delete-node'
  | 'add-child-tab'
  | 'add-parent-shortcut'
  | 'add-child-enter'
  | 'add-sibling-enter'
  | 'drag-node';

type MindPerfOperationProbe = {
  id: number;
  op: MindPerfOperationKey;
  label: string;
  trigger: string;
  finishMode: 'flush' | 'draw' | 'edit-ready';
  startedAt: number;
  targetNodeId: string | null;
  selectedCount: number;
  nodeCountBefore: number;
  nodeCountAfter: number | null;
  commandName: string | null;
  mutationReason: string | null;
};

type MindPerfCameraFpsSession = {
  id: number;
  kind: 'pan' | 'zoom';
  trigger: 'wheel';
  startedAt: number;
  lastActivityAt: number;
  drawCount: number;
  firstDrawAt: number | null;
  lastDrawAt: number | null;
  totalDrawMs: number;
  maxDrawMs: number;
  minFps: number | null;
  maxFps: number | null;
  maxFrameGapMs: number | null;
  startScale: number;
  endScale: number;
  startTx: number;
  startTy: number;
  endTx: number;
  endTy: number;
  finishTimerId: number | null;
};

let mindPerfProbeSeq = 0;
let activeMindPerfProbe: MindPerfProbe | null = null;
let mindPerfOperationSeq = 0;
let activeMindPerfOperationProbe: MindPerfOperationProbe | null = null;
let mindPerfCameraFpsSeq = 0;
let activeMindPerfCameraFpsSession: MindPerfCameraFpsSession | null = null;
let pendingDragPerfStartContext: {
  startedAt: number;
  targetNodeId: string;
  selectedCount: number;
  pointerId: number | null;
} | null = null;
const MIND_PERF_CAMERA_FPS_IDLE_MS = 160;

function roundPerfMs(value: number | null | undefined) {
  return value == null || !Number.isFinite(value) ? null : Number(value.toFixed(2));
}

function roundPerfNumber(value: number | null | undefined, digits = 2) {
  return value == null || !Number.isFinite(value) ? null : Number(value.toFixed(digits));
}

function compactPerfData(data: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
}

function getMindPerfNodeCount() {
  return getCurrentMindNodeStatistics().nodeCount;
}

function getCurrentMindNodeStatistics() {
  const nodes = getMindNodes() ?? {};
  const roots = getMindRoots();
  const reachable = new Set<string>();
  const visible = new Set<string>();
  const visit = (nodeId: string, target: Set<string>, respectCollapsed: boolean) => {
    if (!nodeId || target.has(nodeId) || !nodes[nodeId]) return;
    target.add(nodeId);
    if (respectCollapsed && nodes[nodeId].collapsed === true) return;
    const children = Array.isArray(nodes[nodeId].children) ? nodes[nodeId].children : [];
    children.forEach((childId: string) => visit(childId, target, respectCollapsed));
  };
  roots.forEach((root: any) => {
    visit(root?.rootId, reachable, false);
    visit(root?.rootId, visible, true);
  });
  const totalNodeCount = Object.keys(nodes).length;
  return {
    nodeCount: reachable.size,
    reachableNodeCount: reachable.size,
    visibleNodeCount: visible.size,
    totalNodeCount,
    detachedNodeCount: Math.max(0, totalNodeCount - reachable.size),
  };
}

function getActiveMindPerfProbe() {
  return DEBUG_MIND_PERF_PROBE ? activeMindPerfProbe : null;
}

function getActiveMindPerfOperationProbe() {
  return DEBUG_MIND_PERF_OPERATION_SUMMARY ? activeMindPerfOperationProbe : null;
}

function scheduleMindPerfCameraFpsFinish(probe: MindPerfCameraFpsSession) {
  if (probe.finishTimerId != null) window.clearTimeout(probe.finishTimerId);
  probe.finishTimerId = window.setTimeout(() => {
    if (!activeMindPerfCameraFpsSession || activeMindPerfCameraFpsSession.id !== probe.id) return;
    finishMindPerfCameraFpsSession(probe, 'idle');
  }, MIND_PERF_CAMERA_FPS_IDLE_MS);
}

function finishMindPerfCameraFpsSession(
  probe: MindPerfCameraFpsSession,
  completedBy: 'idle' | 'switch' | 'unmount'
) {
  if (probe.finishTimerId != null) {
    window.clearTimeout(probe.finishTimerId);
    probe.finishTimerId = null;
  }
  probe.endScale = camera.value.scale;
  probe.endTx = camera.value.tx;
  probe.endTy = camera.value.ty;
  if (probe.kind === 'zoom' && cameraInteractionPreview.value?.kind === 'zoom') {
    cameraInteractionPreview.value = null;
    if (completedBy !== 'unmount') requestRender();
  }
  if (activeMindPerfCameraFpsSession?.id === probe.id) activeMindPerfCameraFpsSession = null;
  const sampledFrameCount = Math.max(0, probe.drawCount - 1);
  const activeDrawDurationMs = probe.firstDrawAt != null && probe.lastDrawAt != null
    ? probe.lastDrawAt - probe.firstDrawAt
    : null;
  const avgFps = sampledFrameCount > 0 && activeDrawDurationMs != null && activeDrawDurationMs > 0
    ? (sampledFrameCount * 1000) / activeDrawDurationMs
    : null;
  console.debug('[mind-perf][camera-fps]', compactPerfData({
    probeId: probe.id,
    op: probe.kind === 'pan' ? 'pan-fps' : 'zoom-fps',
    label: probe.kind === 'pan' ? '滑动 FPS' : '缩放 FPS',
    trigger: probe.trigger,
    totalMs: roundPerfMs(performance.now() - probe.startedAt),
    activeDrawDurationMs: roundPerfMs(activeDrawDurationMs),
    drawCount: probe.drawCount,
    sampledFrameCount,
    avgFps: roundPerfNumber(avgFps),
    minFps: roundPerfNumber(probe.minFps),
    maxFps: roundPerfNumber(probe.maxFps),
    avgDrawMs: roundPerfMs(probe.drawCount ? probe.totalDrawMs / probe.drawCount : null),
    maxDrawMs: roundPerfMs(probe.maxDrawMs),
    maxFrameGapMs: roundPerfMs(probe.maxFrameGapMs),
    scaleFrom: roundPerfNumber(probe.startScale, 3),
    scaleTo: roundPerfNumber(probe.endScale, 3),
    txDelta: roundPerfNumber(probe.endTx - probe.startTx),
    tyDelta: roundPerfNumber(probe.endTy - probe.startTy),
    completedBy,
  }));
}

function noteMindPerfCameraInteractionFrame(kind: 'pan' | 'zoom') {
  if (!DEBUG_MIND_PERF_CAMERA_FPS_SUMMARY) return;
  const now = performance.now();
  if (kind === 'zoom') {
    if (!cameraInteractionPreview.value) cameraInteractionPreview.value = { kind: 'zoom' };
  } else if (cameraInteractionPreview.value) {
    cameraInteractionPreview.value = null;
  }
  let probe = activeMindPerfCameraFpsSession;
  if (probe && probe.kind !== kind) {
    finishMindPerfCameraFpsSession(probe, 'switch');
    probe = null;
  }
  if (!probe) {
    probe = {
      id: ++mindPerfCameraFpsSeq,
      kind,
      trigger: 'wheel',
      startedAt: now,
      lastActivityAt: now,
      drawCount: 0,
      firstDrawAt: null,
      lastDrawAt: null,
      totalDrawMs: 0,
      maxDrawMs: 0,
      minFps: null,
      maxFps: null,
      maxFrameGapMs: null,
      startScale: camera.value.scale,
      endScale: camera.value.scale,
      startTx: camera.value.tx,
      startTy: camera.value.ty,
      endTx: camera.value.tx,
      endTy: camera.value.ty,
      finishTimerId: null,
    };
    activeMindPerfCameraFpsSession = probe;
  }
  probe.lastActivityAt = now;
  probe.endScale = camera.value.scale;
  probe.endTx = camera.value.tx;
  probe.endTy = camera.value.ty;
  scheduleMindPerfCameraFpsFinish(probe);
}

function noteMindPerfCameraDraw(drawMs: number) {
  if (!DEBUG_MIND_PERF_CAMERA_FPS_SUMMARY) return;
  const probe = activeMindPerfCameraFpsSession;
  if (!probe) return;
  const now = performance.now();
  probe.drawCount += 1;
  probe.totalDrawMs += drawMs;
  probe.maxDrawMs = Math.max(probe.maxDrawMs, drawMs);
  probe.endScale = camera.value.scale;
  probe.endTx = camera.value.tx;
  probe.endTy = camera.value.ty;
  if (probe.lastDrawAt != null) {
    const frameGapMs = now - probe.lastDrawAt;
    probe.maxFrameGapMs = probe.maxFrameGapMs == null ? frameGapMs : Math.max(probe.maxFrameGapMs, frameGapMs);
    if (frameGapMs > 0) {
      const fps = 1000 / frameGapMs;
      probe.minFps = probe.minFps == null ? fps : Math.min(probe.minFps, fps);
      probe.maxFps = probe.maxFps == null ? fps : Math.max(probe.maxFps, fps);
    }
  } else {
    probe.firstDrawAt = now;
  }
  probe.lastDrawAt = now;
}

function finishMindPerfOperationProbe(
  probe: MindPerfOperationProbe,
  completedBy: 'flush' | 'draw' | 'edit-ready' | 'fallback',
  extra?: Record<string, unknown>
) {
  probe.nodeCountAfter = getMindPerfNodeCount();
  if (activeMindPerfOperationProbe?.id === probe.id) activeMindPerfOperationProbe = null;
  console.debug('[mind-perf][op-total]', compactPerfData({
    probeId: probe.id,
    op: probe.op,
    label: probe.label,
    trigger: probe.trigger,
    totalMs: roundPerfMs(performance.now() - probe.startedAt),
    targetNodeId: probe.targetNodeId,
    selectedCount: probe.selectedCount,
    nodeCountBefore: probe.nodeCountBefore,
    nodeCountAfter: probe.nodeCountAfter,
    commandName: probe.commandName,
    mutationReason: probe.mutationReason,
    completedBy,
    ...extra,
  }));
}

function scheduleMindPerfOperationFlushFallback(probe: MindPerfOperationProbe) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const activeProbe = getActiveMindPerfOperationProbe();
      if (!activeProbe || activeProbe.id !== probe.id || activeProbe.finishMode !== 'flush' || activeProbe.mutationReason) return;
      finishMindPerfOperationProbe(activeProbe, 'fallback', { fallbackReason: 'no-mutation-flush' });
    });
  });
}

function beginMindPerfOperationProbe(options: {
  op: MindPerfOperationKey;
  label: string;
  trigger: string;
  finishMode: 'flush' | 'draw' | 'edit-ready';
  targetNodeId?: string | null;
  selectedCount?: number;
  commandName?: string | null;
  startedAt?: number;
}) {
  if (!DEBUG_MIND_PERF_OPERATION_SUMMARY) return null;
  activeMindPerfOperationProbe = {
    id: ++mindPerfOperationSeq,
    op: options.op,
    label: options.label,
    trigger: options.trigger,
    finishMode: options.finishMode,
    startedAt: options.startedAt ?? performance.now(),
    targetNodeId: options.targetNodeId ?? null,
    selectedCount: options.selectedCount ?? 0,
    nodeCountBefore: getMindPerfNodeCount(),
    nodeCountAfter: null,
    commandName: options.commandName ?? null,
    mutationReason: null,
  };
  if (options.finishMode === 'flush') scheduleMindPerfOperationFlushFallback(activeMindPerfOperationProbe);
  return activeMindPerfOperationProbe;
}

function cancelMindPerfOperationProbe() {
  activeMindPerfOperationProbe = null;
}

function setMindPerfOperationCommandName(commandName: string | null | undefined) {
  const probe = getActiveMindPerfOperationProbe();
  if (!probe) return;
  probe.commandName = commandName ?? null;
}

function noteMindPerfOperationMutationQueued(reason: string) {
  const probe = getActiveMindPerfOperationProbe();
  if (!probe || probe.finishMode !== 'flush') return;
  probe.mutationReason = reason;
}

function pushMindPerfAnchor(probe: MindPerfProbe, name: string, data?: Record<string, unknown>) {
  const compacted = data ? compactPerfData(data) : undefined;
  probe.anchors.push({
    name,
    sinceStartMs: roundPerfMs(performance.now() - probe.startedAt) ?? 0,
    ...(compacted && Object.keys(compacted).length ? { data: compacted } : {}),
  });
}

function beginAddNodePerfProbe(commandKind: string, targetNodeId: string | null, selectedCount: number) {
  if (!DEBUG_MIND_PERF_PROBE) return;
  const probe: MindPerfProbe = {
    id: ++mindPerfProbeSeq,
    op: 'add-node-enter',
    commandKind,
    commandName: null,
    targetNodeId,
    selectedCount,
    startedAt: performance.now(),
    nodeCountBefore: getMindPerfNodeCount(),
    nodeCountAfter: null,
    mutationReason: null,
    mutationQueuedAt: null,
    flushStartedAt: null,
    preFlushRequestRenderCount: 0,
    preFlushDrawCount: 0,
    preFlushDrawMs: 0,
    historyExecuteMs: null,
    commandDoMs: null,
    mutationQueueDelayMs: null,
    flushTotalMs: null,
    totalMs: null,
    redrawTotalMs: null,
    layoutRebuildMs: null,
    layoutMeasureMs: null,
    layoutMeasureCalls: null,
    layoutMeasureCacheHits: null,
    layoutSubtreeMs: null,
    layoutSubtreeCalls: null,
    layoutSubtreeCacheHits: null,
    layoutPlaceMs: null,
    layoutPlaceCalls: null,
    worldBoxesBuildMs: null,
    parentIndexBuildMs: null,
    changedNodeScanMs: null,
    changedNodeCount: null,
    descendantCountsMs: null,
    spatialIndexMs: null,
    edgeCacheMs: null,
    edgeAffectedParentCount: null,
    edgeTranslatedParentCount: null,
    edgesRebuildMs: null,
    drawMs: null,
    ensureVisibleMs: null,
    dragRootCount: null,
    pointerDownLeadMs: null,
    normalizeDragRootsMs: null,
    dragStartSetupMs: null,
    bootstrapRafDelayMs: null,
    bootstrapTextLayoutMs: null,
    dragStartToFollowVisibleMs: null,
    subtreeWarmupDelayMs: null,
    subtreeWarmupMs: null,
    dropResolveCount: 0,
    dropResolveTotalMs: 0,
    dropResolveMaxMs: null,
    buildMoveCommandMs: null,
    buildMoveSourceInfosMs: null,
    buildMoveParentSnapshotMs: null,
    buildMoveApplyMs: null,
    buildMoveChangedCheckMs: null,
    buildMoveHashMs: null,
    buildMoveCreateCommandMs: null,
    buildMoveAffectedParentCount: null,
    buildMoveAffectedChildrenTotal: null,
    buildMoveMaxChildrenCount: null,
    finalizeDropMs: null,
    releaseStartedAt: null,
    releaseToDropRenderedMs: null,
    finalDropTargetType: null,
    finalDropToParentId: null,
    finalDropToIndex: null,
    finishedReason: null,
    committed: false,
    anchors: [],
  };
  activeMindPerfProbe = probe;
  pushMindPerfAnchor(probe, 'keydown-enter', {
    commandKind,
    targetNodeId,
    selectedCount,
    nodeCountBefore: probe.nodeCountBefore,
  });
  console.debug('[mind-perf][add-node][start]', {
    probeId: probe.id,
    commandKind,
    targetNodeId,
    selectedCount,
    nodeCountBefore: probe.nodeCountBefore,
  });
}

function beginAddParentPerfProbe(commandKind: string, targetNodeId: string | null, selectedCount: number) {
  if (!DEBUG_MIND_PERF_PROBE) return;
  const probe: MindPerfProbe = {
    id: ++mindPerfProbeSeq,
    op: 'add-parent-shortcut',
    commandKind,
    commandName: null,
    targetNodeId,
    selectedCount,
    startedAt: performance.now(),
    nodeCountBefore: getMindPerfNodeCount(),
    nodeCountAfter: null,
    mutationReason: null,
    mutationQueuedAt: null,
    flushStartedAt: null,
    preFlushRequestRenderCount: 0,
    preFlushDrawCount: 0,
    preFlushDrawMs: 0,
    historyExecuteMs: null,
    commandDoMs: null,
    mutationQueueDelayMs: null,
    flushTotalMs: null,
    totalMs: null,
    redrawTotalMs: null,
    layoutRebuildMs: null,
    layoutMeasureMs: null,
    layoutMeasureCalls: null,
    layoutMeasureCacheHits: null,
    layoutSubtreeMs: null,
    layoutSubtreeCalls: null,
    layoutSubtreeCacheHits: null,
    layoutPlaceMs: null,
    layoutPlaceCalls: null,
    worldBoxesBuildMs: null,
    parentIndexBuildMs: null,
    changedNodeScanMs: null,
    changedNodeCount: null,
    descendantCountsMs: null,
    spatialIndexMs: null,
    edgeCacheMs: null,
    edgeAffectedParentCount: null,
    edgeTranslatedParentCount: null,
    edgesRebuildMs: null,
    drawMs: null,
    ensureVisibleMs: null,
    dragRootCount: null,
    pointerDownLeadMs: null,
    normalizeDragRootsMs: null,
    dragStartSetupMs: null,
    bootstrapRafDelayMs: null,
    bootstrapTextLayoutMs: null,
    dragStartToFollowVisibleMs: null,
    subtreeWarmupDelayMs: null,
    subtreeWarmupMs: null,
    dropResolveCount: 0,
    dropResolveTotalMs: 0,
    dropResolveMaxMs: null,
    buildMoveCommandMs: null,
    buildMoveSourceInfosMs: null,
    buildMoveParentSnapshotMs: null,
    buildMoveApplyMs: null,
    buildMoveChangedCheckMs: null,
    buildMoveHashMs: null,
    buildMoveCreateCommandMs: null,
    buildMoveAffectedParentCount: null,
    buildMoveAffectedChildrenTotal: null,
    buildMoveMaxChildrenCount: null,
    finalizeDropMs: null,
    releaseStartedAt: null,
    releaseToDropRenderedMs: null,
    finalDropTargetType: null,
    finalDropToParentId: null,
    finalDropToIndex: null,
    finishedReason: null,
    committed: false,
    anchors: [],
  };
  activeMindPerfProbe = probe;
  pushMindPerfAnchor(probe, 'keydown-add-parent', {
    commandKind,
    targetNodeId,
    selectedCount,
    nodeCountBefore: probe.nodeCountBefore,
  });
  console.debug('[mind-perf][add-parent][start]', {
    probeId: probe.id,
    commandKind,
    targetNodeId,
    selectedCount,
    nodeCountBefore: probe.nodeCountBefore,
  });
}

function cancelMindPerfProbe(reason: string) {
  const probe = getActiveMindPerfProbe();
  if (!probe) return;
  pushMindPerfAnchor(probe, 'probe-cancelled', { reason });
  if (activeMindPerfProbe?.id === probe.id) activeMindPerfProbe = null;
}

function noteMindPerfMutationQueued(
  reason: string,
  options?: { ensureVisibleCount?: number; invalidateCount?: number; addedNodeCount?: number }
) {
  const probe = getActiveMindPerfProbe();
  if (!probe) return;
  if (
    probe.op === 'add-node-enter' &&
    !['history:add-child', 'history:add-sibling', 'history:batch-add-child', 'history:batch-add-sibling'].includes(reason)
  ) {
    return;
  }
  if (
    probe.op === 'add-parent-shortcut' &&
    !['history:batch-add-parent', 'history:undo-batch-add-parent', 'history:redo-batch-add-parent'].includes(reason)
  ) {
    return;
  }
  if (
    probe.op === 'drag-node' &&
    !['history:move-subtrees', 'history:undo-move-subtrees', 'history:redo-move-subtrees'].includes(reason)
  ) {
    return;
  }
  probe.mutationReason = reason;
  probe.mutationQueuedAt = performance.now();
  pushMindPerfAnchor(probe, 'mutation-queued', {
    reason,
    ensureVisibleCount: options?.ensureVisibleCount,
    invalidateCount: options?.invalidateCount,
    addedNodeCount: options?.addedNodeCount,
  });
}

function noteMindPerfStep(name: string, data?: Record<string, unknown>) {
  const probe = getActiveMindPerfProbe();
  if (!probe) return;
  pushMindPerfAnchor(probe, name, data);
}

function beginDragPerfProbe(options: {
  targetNodeId: string | null;
  selectedCount: number;
  dragRootCount: number;
  pointerDownLeadMs: number | null;
}) {
  if (!DEBUG_MIND_PERF_PROBE) return null;
  const probe: MindPerfProbe = {
    id: ++mindPerfProbeSeq,
    op: 'drag-node',
    commandKind: null,
    commandName: null,
    targetNodeId: options.targetNodeId,
    selectedCount: options.selectedCount,
    startedAt: performance.now(),
    nodeCountBefore: getMindPerfNodeCount(),
    nodeCountAfter: null,
    mutationReason: null,
    mutationQueuedAt: null,
    flushStartedAt: null,
    preFlushRequestRenderCount: 0,
    preFlushDrawCount: 0,
    preFlushDrawMs: 0,
    historyExecuteMs: null,
    commandDoMs: null,
    mutationQueueDelayMs: null,
    flushTotalMs: null,
    totalMs: null,
    redrawTotalMs: null,
    layoutRebuildMs: null,
    layoutMeasureMs: null,
    layoutMeasureCalls: null,
    layoutMeasureCacheHits: null,
    layoutSubtreeMs: null,
    layoutSubtreeCalls: null,
    layoutSubtreeCacheHits: null,
    layoutPlaceMs: null,
    layoutPlaceCalls: null,
    worldBoxesBuildMs: null,
    parentIndexBuildMs: null,
    changedNodeScanMs: null,
    changedNodeCount: null,
    descendantCountsMs: null,
    spatialIndexMs: null,
    edgeCacheMs: null,
    edgeAffectedParentCount: null,
    edgeTranslatedParentCount: null,
    edgesRebuildMs: null,
    drawMs: null,
    ensureVisibleMs: null,
    dragRootCount: options.dragRootCount,
    pointerDownLeadMs: options.pointerDownLeadMs,
    normalizeDragRootsMs: null,
    dragStartSetupMs: null,
    bootstrapRafDelayMs: null,
    bootstrapTextLayoutMs: null,
    dragStartToFollowVisibleMs: null,
    subtreeWarmupDelayMs: null,
    subtreeWarmupMs: null,
    dropResolveCount: 0,
    dropResolveTotalMs: 0,
    dropResolveMaxMs: null,
    buildMoveCommandMs: null,
    buildMoveSourceInfosMs: null,
    buildMoveParentSnapshotMs: null,
    buildMoveApplyMs: null,
    buildMoveChangedCheckMs: null,
    buildMoveHashMs: null,
    buildMoveCreateCommandMs: null,
    buildMoveAffectedParentCount: null,
    buildMoveAffectedChildrenTotal: null,
    buildMoveMaxChildrenCount: null,
    finalizeDropMs: null,
    releaseStartedAt: null,
    releaseToDropRenderedMs: null,
    finalDropTargetType: null,
    finalDropToParentId: null,
    finalDropToIndex: null,
    finishedReason: null,
    committed: false,
    anchors: [],
  };
  activeMindPerfProbe = probe;
  pushMindPerfAnchor(probe, 'begin-dragging', {
    targetNodeId: options.targetNodeId,
    selectedCount: options.selectedCount,
    dragRootCount: options.dragRootCount,
    pointerDownLeadMs: roundPerfMs(options.pointerDownLeadMs),
    nodeCountBefore: probe.nodeCountBefore,
  });
  console.debug('[mind-perf][drag][start]', {
    probeId: probe.id,
    targetNodeId: options.targetNodeId,
    selectedCount: options.selectedCount,
    dragRootCount: options.dragRootCount,
    pointerDownLeadMs: roundPerfMs(options.pointerDownLeadMs),
    nodeCountBefore: probe.nodeCountBefore,
  });
  return probe;
}

function noteDragPerfStep(name: string, data?: Record<string, unknown>) {
  const probe = getActiveMindPerfProbe();
  if (!probe || probe.op !== 'drag-node') return;
  pushMindPerfAnchor(probe, name, data);
}

function noteDragDropResolve(resolveMs: number, data?: Record<string, unknown>) {
  const probe = getActiveMindPerfProbe();
  if (!probe || probe.op !== 'drag-node') return;
  probe.dropResolveCount += 1;
  probe.dropResolveTotalMs += resolveMs;
  probe.dropResolveMaxMs = probe.dropResolveMaxMs == null ? resolveMs : Math.max(probe.dropResolveMaxMs, resolveMs);
  if (probe.dropResolveCount === 1) {
    pushMindPerfAnchor(probe, 'drop-target-first-resolve', {
      resolveMs: roundPerfMs(resolveMs),
      ...data,
    });
  }
}

function finishPendingDragPerfProbe(reason: string, data?: Record<string, unknown>) {
  const probe = getActiveMindPerfProbe();
  if (!probe || probe.op !== 'drag-node') return;
  if (probe.mutationReason || probe.committed) return;
  probe.nodeCountAfter = getMindPerfNodeCount();
  probe.totalMs = performance.now() - probe.startedAt;
  probe.finishedReason = reason;
  pushMindPerfAnchor(probe, 'drag-finished', {
    reason,
    totalMs: roundPerfMs(probe.totalMs),
    ...data,
  });
  finishMindPerfProbe(probe);
}

function finishMindPerfProbe(probe: MindPerfProbe) {
  if (probe.op === 'drag-node') {
    console.debug('[mind-perf][drag][summary]', {
      probeId: probe.id,
      op: probe.op,
      commandName: probe.commandName,
      mutationReason: probe.mutationReason,
      targetNodeId: probe.targetNodeId,
      selectedCount: probe.selectedCount,
      dragRootCount: probe.dragRootCount,
      nodeCountBefore: probe.nodeCountBefore,
      nodeCountAfter: probe.nodeCountAfter,
      pointerDownLeadMs: roundPerfMs(probe.pointerDownLeadMs),
      normalizeDragRootsMs: roundPerfMs(probe.normalizeDragRootsMs),
      dragStartSetupMs: roundPerfMs(probe.dragStartSetupMs),
      bootstrapRafDelayMs: roundPerfMs(probe.bootstrapRafDelayMs),
      bootstrapTextLayoutMs: roundPerfMs(probe.bootstrapTextLayoutMs),
      dragStartToFollowVisibleMs: roundPerfMs(probe.dragStartToFollowVisibleMs),
      subtreeWarmupDelayMs: roundPerfMs(probe.subtreeWarmupDelayMs),
      subtreeWarmupMs: roundPerfMs(probe.subtreeWarmupMs),
      dropResolveCount: probe.dropResolveCount,
      dropResolveAvgMs: roundPerfMs(
        probe.dropResolveCount ? probe.dropResolveTotalMs / probe.dropResolveCount : null
      ),
      dropResolveMaxMs: roundPerfMs(probe.dropResolveMaxMs),
      buildMoveCommandMs: roundPerfMs(probe.buildMoveCommandMs),
      buildMoveSourceInfosMs: roundPerfMs(probe.buildMoveSourceInfosMs),
      buildMoveParentSnapshotMs: roundPerfMs(probe.buildMoveParentSnapshotMs),
      buildMoveApplyMs: roundPerfMs(probe.buildMoveApplyMs),
      buildMoveChangedCheckMs: roundPerfMs(probe.buildMoveChangedCheckMs),
      buildMoveHashMs: roundPerfMs(probe.buildMoveHashMs),
      buildMoveCreateCommandMs: roundPerfMs(probe.buildMoveCreateCommandMs),
      buildMoveAffectedParentCount: probe.buildMoveAffectedParentCount,
      buildMoveAffectedChildrenTotal: probe.buildMoveAffectedChildrenTotal,
      buildMoveMaxChildrenCount: probe.buildMoveMaxChildrenCount,
      finalizeDropMs: roundPerfMs(probe.finalizeDropMs),
      releaseToDropRenderedMs: roundPerfMs(probe.releaseToDropRenderedMs),
      dragCriticalPathMs: roundPerfMs(
        (probe.dragStartToFollowVisibleMs ?? 0) + (probe.releaseToDropRenderedMs ?? 0)
      ),
      finalDropTargetType: probe.finalDropTargetType,
      finalDropToParentId: probe.finalDropToParentId,
      finalDropToIndex: probe.finalDropToIndex,
      committed: probe.committed,
      finishedReason: probe.finishedReason,
      historyExecuteMs: roundPerfMs(probe.historyExecuteMs),
      commandDoMs: roundPerfMs(probe.commandDoMs),
      mutationQueueDelayMs: roundPerfMs(probe.mutationQueueDelayMs),
      preFlushRequestRenderCount: probe.preFlushRequestRenderCount,
      preFlushDrawCount: probe.preFlushDrawCount,
      preFlushDrawMs: roundPerfMs(probe.preFlushDrawMs),
      flushTotalMs: roundPerfMs(probe.flushTotalMs),
      totalMs: roundPerfMs(probe.totalMs),
      redrawTotalMs: roundPerfMs(probe.redrawTotalMs),
      layoutRebuildMs: roundPerfMs(probe.layoutRebuildMs),
      layoutMeasureMs: roundPerfMs(probe.layoutMeasureMs),
      layoutMeasureCalls: probe.layoutMeasureCalls,
      layoutMeasureCacheHits: probe.layoutMeasureCacheHits,
      layoutSubtreeMs: roundPerfMs(probe.layoutSubtreeMs),
      layoutSubtreeCalls: probe.layoutSubtreeCalls,
      layoutSubtreeCacheHits: probe.layoutSubtreeCacheHits,
      layoutPlaceMs: roundPerfMs(probe.layoutPlaceMs),
      layoutPlaceCalls: probe.layoutPlaceCalls,
      worldBoxesBuildMs: roundPerfMs(probe.worldBoxesBuildMs),
      parentIndexBuildMs: roundPerfMs(probe.parentIndexBuildMs),
      changedNodeScanMs: roundPerfMs(probe.changedNodeScanMs),
      changedNodeCount: probe.changedNodeCount,
      descendantCountsMs: roundPerfMs(probe.descendantCountsMs),
      spatialIndexMs: roundPerfMs(probe.spatialIndexMs),
      edgeCacheMs: roundPerfMs(probe.edgeCacheMs),
      edgeAffectedParentCount: probe.edgeAffectedParentCount,
      edgeTranslatedParentCount: probe.edgeTranslatedParentCount,
      edgesRebuildMs: roundPerfMs(probe.edgesRebuildMs),
      drawMs: roundPerfMs(probe.drawMs),
      ensureVisibleMs: roundPerfMs(probe.ensureVisibleMs),
      anchors: probe.anchors,
    });
  } else {
    const summaryLabel =
      probe.op === 'add-parent-shortcut' ? '[mind-perf][add-parent][summary]' : '[mind-perf][add-node][summary]';
    console.debug(summaryLabel, {
      probeId: probe.id,
      op: probe.op,
      commandKind: probe.commandKind,
      commandName: probe.commandName,
      mutationReason: probe.mutationReason,
      targetNodeId: probe.targetNodeId,
      selectedCount: probe.selectedCount,
      nodeCountBefore: probe.nodeCountBefore,
      nodeCountAfter: probe.nodeCountAfter,
      historyExecuteMs: roundPerfMs(probe.historyExecuteMs),
      commandDoMs: roundPerfMs(probe.commandDoMs),
      mutationQueueDelayMs: roundPerfMs(probe.mutationQueueDelayMs),
      preFlushRequestRenderCount: probe.preFlushRequestRenderCount,
      preFlushDrawCount: probe.preFlushDrawCount,
      preFlushDrawMs: roundPerfMs(probe.preFlushDrawMs),
      flushTotalMs: roundPerfMs(probe.flushTotalMs),
      totalMs: roundPerfMs(probe.totalMs),
      redrawTotalMs: roundPerfMs(probe.redrawTotalMs),
      layoutRebuildMs: roundPerfMs(probe.layoutRebuildMs),
      layoutMeasureMs: roundPerfMs(probe.layoutMeasureMs),
      layoutMeasureCalls: probe.layoutMeasureCalls,
      layoutMeasureCacheHits: probe.layoutMeasureCacheHits,
      layoutSubtreeMs: roundPerfMs(probe.layoutSubtreeMs),
      layoutSubtreeCalls: probe.layoutSubtreeCalls,
      layoutSubtreeCacheHits: probe.layoutSubtreeCacheHits,
      layoutPlaceMs: roundPerfMs(probe.layoutPlaceMs),
      layoutPlaceCalls: probe.layoutPlaceCalls,
      worldBoxesBuildMs: roundPerfMs(probe.worldBoxesBuildMs),
      parentIndexBuildMs: roundPerfMs(probe.parentIndexBuildMs),
      changedNodeScanMs: roundPerfMs(probe.changedNodeScanMs),
      changedNodeCount: probe.changedNodeCount,
      descendantCountsMs: roundPerfMs(probe.descendantCountsMs),
      spatialIndexMs: roundPerfMs(probe.spatialIndexMs),
      edgeCacheMs: roundPerfMs(probe.edgeCacheMs),
      edgeAffectedParentCount: probe.edgeAffectedParentCount,
      edgeTranslatedParentCount: probe.edgeTranslatedParentCount,
      edgesRebuildMs: roundPerfMs(probe.edgesRebuildMs),
      drawMs: roundPerfMs(probe.drawMs),
      ensureVisibleMs: roundPerfMs(probe.ensureVisibleMs),
      anchors: probe.anchors,
    });
  }
  if (activeMindPerfProbe?.id === probe.id) activeMindPerfProbe = null;
}

const SCROLLBAR_TRACK_PADDING = 6;
const SCROLLBAR_THUMB_MIN = 28;
const isScrollbarDragging = ref(false);
const SCROLLBAR_FIT_PADDING = 140;
const THUMB_RATIO_AT_MIN_SCALE = 0.25;
const THUMB_RATIO_AT_INITIAL_SCALE = 0.4;
const THUMB_RATIO_AT_MAX_SCALE = 0.5;
const DRAG_START_THRESHOLD_PX = 5;
const NODE_WIDTH_COMMIT_THRESHOLD_PX = 2;
const FAR_THRESHOLD_PX = 80;
const DROP_CHILD_ZONE_RATIO = 0.44;
const DROP_SIBLING_ZONE_PX = 18;
const AUTO_PAN_EDGE_ZONE_PX = 36;
const AUTO_PAN_BASE_SPEED_PX_PER_SEC = 320;
const DRAG_OVERLAY_LINE_HEIGHT_PX = 18;
const DRAG_OVERLAY_ROOT_GAP_PX = 12;
const DRAG_OVERLAY_OFFSET_X_PX = 12;
const DRAG_OVERLAY_OFFSET_Y_PX = 12;
const DRAG_OVERLAY_FONT = '14px system-ui, -apple-system, Segoe UI, sans-serif';
const overlayTextLayoutCache = new Map<string, {
  nodeId: string;
  text: string;
  lines: string[];
  lineHeightPx: number;
  font: string;
  color: string;
  maxWidthPx: number;
}>();
let dragOverlayBootstrapRafId: number | null = null;
let dragSubtreeWarmupTimer: number | null = null;

function lerp(from: number, to: number, ratio: number) {
  return from + (to - from) * ratio;
}

function getInitialFitScale() {
  const bounds = layoutBounds.value;
  if (!bounds) return 1;
  return fitScaleToViewport(bounds);
}

function getTargetThumbRatio() {
  const scale = camera.value.scale;
  const initialScale = getInitialFitScale();
  const minScale = getMinCameraScale();

  if (scale <= initialScale) {
    const range = Math.max(initialScale - minScale, 0.0001);
    const ratio = (scale - minScale) / range;
    return lerp(THUMB_RATIO_AT_MIN_SCALE, THUMB_RATIO_AT_INITIAL_SCALE, Math.min(1, Math.max(0, ratio)));
  }

  const range = Math.max(MAX_CAMERA_SCALE - initialScale, 0.0001);
  const ratio = (scale - initialScale) / range;
  return lerp(THUMB_RATIO_AT_INITIAL_SCALE, THUMB_RATIO_AT_MAX_SCALE, Math.min(1, Math.max(0, ratio)));
}

function buildScrollbarState(
  viewportSize: number,
  trackSize: number,
  minWorld: number,
  maxWorld: number,
  offset: number
) {
  if (trackSize <= 0) {
    return { visible: false, scrollable: false, thumbSize: 0, thumbOffset: 0, trackSize: 0, minOffset: 0, maxOffset: 0 };
  }

  const constraint = getAxisConstraint(minWorld, maxWorld, viewportSize, camera.value.scale);
  const scrollRange = constraint.maxOffset - constraint.minOffset;
  const targetThumbRatio = getTargetThumbRatio();
  const thumbSize = Math.max(
    SCROLLBAR_THUMB_MIN,
    Math.min(trackSize, trackSize * targetThumbRatio)
  );
  const travel = Math.max(0, trackSize - thumbSize);
  const ratio = scrollRange > 0 ? (constraint.maxOffset - offset) / scrollRange : 0.5;
  return {
    visible: true,
    scrollable: scrollRange > 0,
    thumbSize,
    thumbOffset: travel * Math.min(1, Math.max(0, ratio)),
    trackSize,
    minOffset: constraint.minOffset,
    maxOffset: constraint.maxOffset,
  };
}

const horizontalScrollbar = computed(() => {
  const bounds = getPaddedLayoutBounds(layoutBounds.value, camera.value.scale);
  if (!bounds) return { visible: false, scrollable: false, thumbSize: 0, thumbOffset: 0, trackSize: 0, minOffset: 0, maxOffset: 0 };

  const trackSize = Math.max(0, viewportW.value - SCROLLBAR_TRACK_PADDING * 2);
  return buildScrollbarState(viewportW.value, trackSize, bounds.minX, bounds.maxX, camera.value.tx);
});

const verticalScrollbar = computed(() => {
  const bounds = getPaddedLayoutBounds(layoutBounds.value, camera.value.scale);
  if (!bounds) return { visible: false, scrollable: false, thumbSize: 0, thumbOffset: 0, trackSize: 0, minOffset: 0, maxOffset: 0 };

  const trackSize = Math.max(0, viewportH.value - SCROLLBAR_TRACK_PADDING * 2);
  return buildScrollbarState(viewportH.value, trackSize, bounds.minY, bounds.maxY, camera.value.ty);
});

let scrollbarAxis: 'x' | 'y' | null = null;
let scrollbarStartClient = 0;
let scrollbarStartOffset = 0;
let suppressCanvasContextMenuUntil = 0;
const hasSavedViewport = ref(false);
const hasAppliedInitialFit = ref(false);
const NEW_NODE_TEXT = '新增主题';
const NODE_CLIPBOARD_MIME = 'application/x-mindnodes+json';
const NODE_CLIPBOARD_TEXT_PREFIX = '__MINDNODES__:';
const MARQUEE_START_THRESHOLD_PX = 5;
let mutationFlushRafId: number | null = null;
let pendingMutationReason = 'mutation';
let pendingMutationEnsureVisibleNodeIds = new Set<string>();
let pendingMutationResolvers: Array<{
  resolve: () => void;
  reject: (error: unknown) => void;
  release: () => void;
}> = [];
let pendingMutationShouldMarkDirty = false;
let pendingMutationSmoothEnsureVisible = false;
let cancelMindAiCameraAnimation: (() => void) | null = null;
let localDocWatchSuppressionHolds = 0;
let globalDragListenersActive = false;
let isFinalizingInteraction = false;
let pendingDocumentCloseResolver: ((allow: boolean) => void) | null = null;
let collapseTagHideTimer: number | null = null;
const closeDialogState = ref({
  visible: false,
  key: null as string | null,
  submitting: false,
});
const imagePreviewState = ref({
  visible: false,
  src: '',
  title: '',
});

const isDirty = computed(() => contentRevision.value !== lastSavedContentRevision.value);
const shouldConfirmClose = computed(() => isDirty.value || (!props.filePath && !getRemoteBinding(props.doc)));

function getFileDisplayName(filePath: string | null | undefined = props.filePath ?? null) {
  if (!filePath) {
    const remoteBinding = getRemoteBinding(props.doc);
    if (remoteBinding?.fileName) return remoteBinding.fileName;
    return '思维导图';
  }
  return String(filePath).split(/[\\/]/).filter(Boolean).pop() ?? '思维导图';
}

function emitSaveState(filePath: string | null | undefined = props.filePath ?? null) {
  emit('saveStateChange', {
    isDirty: isDirty.value,
    isSaving: isSaving.value,
    displayName: getFileDisplayName(filePath),
  });
}

function emitNodeCountState() {
  const primarySelectedId = getPrimarySelectedId();
  emit('nodeCountChange', {
    totalNodes: getMindPerfNodeCount(),
    selectedNodes: getVisibleSelectedNodeCount(),
    canCreateSummary: resolveSummaryCreationCandidates().length > 0,
    canCreateRelation: !relationDraft.value.active,
    canCreateBoundary: !!resolveBoundaryCreationCandidate(),
  });
}

let emitNodeCountRafId: number | null = null;
function scheduleNodeCountStateEmit() {
  if (emitNodeCountRafId != null) return;
  emitNodeCountRafId = requestAnimationFrame(() => {
    emitNodeCountRafId = null;
    emitNodeCountState();
  });
}

let syncStylePanelRafId: number | null = null;
function scheduleStylePanelSync() {
  if (syncStylePanelRafId != null) return;
  syncStylePanelRafId = requestAnimationFrame(() => {
    syncStylePanelRafId = null;
    syncStylePanelFromSelection();
  });
}

function pauseSelectionUiSyncForDrag() {
  let paused = false;
  if (emitNodeCountRafId != null) {
    cancelAnimationFrame(emitNodeCountRafId);
    emitNodeCountRafId = null;
    paused = true;
  }
  if (syncStylePanelRafId != null) {
    cancelAnimationFrame(syncStylePanelRafId);
    syncStylePanelRafId = null;
    paused = true;
  }
  if (paused) deferredSelectionUiSyncAfterDrag = true;
}

function resumeSelectionUiSyncAfterDrag() {
  if (!deferredSelectionUiSyncAfterDrag) return;
  deferredSelectionUiSyncAfterDrag = false;
  scheduleNodeCountStateEmit();
  scheduleStylePanelSync();
}

let selectionWatchSuppressionHolds = 0;
function holdSelectionWatchSuppression() {
  selectionWatchSuppressionHolds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    void nextTick().then(() => {
      selectionWatchSuppressionHolds = Math.max(0, selectionWatchSuppressionHolds - 1);
    });
  };
}

function isSelectionWatchSuppressed() {
  return selectionWatchSuppressionHolds > 0;
}

let pendingLayoutInvalidationNodeIds = new Set<string>();
let pendingAddedNodeInfos: Array<{ nodeId: string; parentId: string | null }> = [];
let pendingRemovedNodeIds = new Set<string>();
let pendingHiddenNodeIds = new Set<string>();
let pendingTouchedParentIds = new Set<string>();
let pendingRootAnchorSnapshots: Array<{ rootId: string; bodyRect: { x1: number; y1: number; x2: number; y2: number } }> = [];
let pendingReuseDescendantCounts = false;
let pendingReuseParentIndex = false;
let pendingForceFullEdgeRebuild = false;
let pendingTrustExistingNodeMeasureCache = false;
let pendingUseLayoutChangedNodeIds = false;
let pendingForceFullSubtreeHeight = false;
let pendingForceFullParentIndex = false;
let pendingForceFullDescendantCounts = false;
let pendingHasQueuedMutation = false;
let deferredSelectionUiSyncAfterDrag = false;

function markContentDirty() {
  contentRevision.value += 1;
}

type InteractionMode =
  | 'idle'
  | 'pointerDownBlank'
  | 'pointerDownOnNode'
  | 'pointerDownSecondary'
  | 'marqueeSelecting'
  | 'panningCanvas'
  | 'draggingNodes';

type DragCandidate = {
  selectionIds: string[];
  primaryDragRootId: string | null;
};

type InteractionState = {
  mode: InteractionMode;
  pointerId: number | null;
  downScreenX: number;
  downScreenY: number;
  downWorldX: number;
  downWorldY: number;
  lastScreenX: number;
  lastScreenY: number;
  lastWorldX: number;
  lastWorldY: number;
  hitNodeId: string | null;
  additiveSelection: boolean;
  baseSelectionIds: string[];
  shouldClearSelectionOnClick: boolean;
  dragCandidate: DragCandidate | null;
};

function createIdleInteractionState(): InteractionState {
  return {
    mode: 'idle',
    pointerId: null,
    downScreenX: 0,
    downScreenY: 0,
    downWorldX: 0,
    downWorldY: 0,
    lastScreenX: 0,
    lastScreenY: 0,
    lastWorldX: 0,
    lastWorldY: 0,
    hitNodeId: null,
    additiveSelection: false,
    baseSelectionIds: [],
    shouldClearSelectionOnClick: false,
    dragCandidate: null,
  };
}

const interactionState = ref<InteractionState>(createIdleInteractionState());

function getMindNodes() {
  if (!props.doc) return null;
  return getActiveMind(props.doc)?.nodes as Record<string, any> | null;
}

function getMindRoots() {
  if (!props.doc) return [] as any[];
  const roots = getActiveMind(props.doc)?.roots;
  return Array.isArray(roots) ? roots : [];
}

function getMindRelations() {
  if (!props.doc) return [] as any[];
  const relations = getActiveMind(props.doc)?.relations;
  return Array.isArray(relations) ? relations : [];
}

function createNodeId() {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `node-${crypto.randomUUID()}`
    : `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getRootNodeId() {
  return getActiveMind(props.doc)?.roots?.[0]?.rootId ?? null;
}

function getMindRootEntryByNodeId(nodeId: string | null | undefined) {
  if (!nodeId) return null;
  return getMindRoots().find((root: any) => root?.rootId === nodeId) ?? null;
}

function isFreeRootNode(nodeId: string | null | undefined) {
  return getMindRootEntryByNodeId(nodeId)?.rootKind === 'free';
}

function snapshotMindRootEntriesByNodeIds(nodeIds: Iterable<string>) {
  const requested = new Set(Array.from(nodeIds).filter(Boolean));
  if (!requested.size) return [] as Array<{ index: number; entry: any }>;
  return getMindRoots()
    .map((entry: any, index: number) => ({ index, entry: entry ? JSON.parse(JSON.stringify(entry)) : null }))
    .filter(({ entry }) => !!entry?.rootId && requested.has(entry.rootId));
}

function removeMindRootEntriesByNodeIds(rootEntries: any[], nodeIds: Iterable<string>) {
  const removingIds = new Set(Array.from(nodeIds).filter(Boolean));
  if (!removingIds.size) return Array.isArray(rootEntries) ? rootEntries : [];
  return (Array.isArray(rootEntries) ? rootEntries : []).filter((root: any) => !removingIds.has(root?.rootId));
}

function restoreMindRootEntries(rootEntries: any[], snapshots: Array<{ index: number; entry: any }>) {
  const nextRoots = Array.isArray(rootEntries) ? [...rootEntries] : [];
  snapshots.forEach(({ index, entry }) => {
    if (!entry?.rootId || nextRoots.some((root: any) => root?.rootId === entry.rootId)) return;
    nextRoots.splice(Math.min(index, nextRoots.length), 0, JSON.parse(JSON.stringify(entry)));
  });
  return nextRoots;
}

function isMainRootNode(nodeId: string | null | undefined) {
  return !!nodeId && nodeId === getRootNodeId();
}

function getNodeById(nodeId: string | null | undefined) {
  if (!nodeId) return null;
  const nodes = getMindNodes();
  return nodes?.[nodeId] ?? null;
}

function buildParentIndex(nodes: Record<string, any> | null | undefined) {
  const parentIndex = new Map<string, { parentId: string; index: number }>();
  if (!nodes) return parentIndex;
  for (const [parentId, parentNode] of Object.entries(nodes)) {
    const children = getStructuralChildIds(parentNode);
    children.forEach((childId, index) => {
      if (typeof childId === 'string' && childId) {
        parentIndex.set(childId, { parentId, index });
      }
    });
  }
  return parentIndex;
}

function updateParentIndexForAddedNodes(
  nodes: Record<string, any> | null | undefined,
  previousIndex: Map<string, { parentId: string; index: number }>,
  addedNodeInfos: Array<{ nodeId: string; parentId: string | null }>
) {
  const nextIndex = new Map(previousIndex);
  const touchedParentIds = new Set<string>();
  addedNodeInfos.forEach(({ parentId }) => {
    if (parentId) touchedParentIds.add(parentId);
  });
  touchedParentIds.forEach((parentId) => {
    const children = getStructuralChildIds(nodes?.[parentId]);
    children.forEach((childId: string, index: number) => {
      if (typeof childId === 'string' && childId) nextIndex.set(childId, { parentId, index });
    });
  });
  return nextIndex;
}

function updateParentIndexForRemovedNodes(
  nodes: Record<string, any> | null | undefined,
  previousIndex: Map<string, { parentId: string; index: number }>,
  touchedParentIds: Iterable<string>,
  removedNodeIds: Iterable<string>
) {
  const nextIndex = new Map(previousIndex);
  for (const nodeId of removedNodeIds) {
    if (nodeId) nextIndex.delete(nodeId);
  }
  const uniqueParentIds = new Set<string>();
  for (const parentId of touchedParentIds) {
    if (parentId) uniqueParentIds.add(parentId);
  }
  uniqueParentIds.forEach((parentId) => {
    const children = getStructuralChildIds(nodes?.[parentId]);
    children.forEach((childId: string, index: number) => {
      if (typeof childId === 'string' && childId) nextIndex.set(childId, { parentId, index });
    });
  });
  return nextIndex;
}

function updateParentIndexForTouchedParents(
  nodes: Record<string, any> | null | undefined,
  previousIndex: Map<string, { parentId: string; index: number }>,
  touchedParentIds: Iterable<string>
) {
  const nextIndex = new Map(previousIndex);
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const parentId of touchedParentIds) {
    if (parentId && !visited.has(parentId)) {
      visited.add(parentId);
      queue.push(parentId);
    }
  }
  while (queue.length) {
    const parentId = queue.pop()!;
    const children = getStructuralChildIds(nodes?.[parentId]);
    children.forEach((childId: string, index: number) => {
      if (typeof childId !== 'string' || !childId) return;
      const wasIndexed = nextIndex.has(childId);
      nextIndex.set(childId, { parentId, index });
      // Recursively index restored subtrees (e.g. Undo of Delete/Cut) whose grandchildren were removed from parentIndex.
      if (!wasIndexed && !visited.has(childId)) {
        const grandChildren = getStructuralChildIds(nodes?.[childId]);
        if (grandChildren.length) {
          visited.add(childId);
          queue.push(childId);
        }
      }
    });
  }
  return nextIndex;
}

function collectAncestorNodeIds(startNodeId: string | null | undefined) {
  const ids: string[] = [];
  let currentId = startNodeId ?? null;
  while (currentId) {
    ids.push(currentId);
    const parentInfo = parentIndexByNodeId.value.get(currentId);
    currentId = parentInfo?.parentId ?? null;
  }
  return ids;
}

function resolveRootNodeId(
  startNodeId: string | null | undefined,
  nextParentIndex: Map<string, { parentId: string; index: number }> = parentIndexByNodeId.value
) {
  let currentId = startNodeId ?? null;
  while (currentId) {
    const parentInfo = nextParentIndex.get(currentId);
    if (!parentInfo) return currentId;
    currentId = parentInfo.parentId;
  }
  return null;
}

function isSameWorldRect(a: { x1: number; y1: number; x2: number; y2: number } | undefined, b: { x1: number; y1: number; x2: number; y2: number } | undefined) {
  return !!a &&
    !!b &&
    a.x1 === b.x1 &&
    a.y1 === b.y1 &&
    a.x2 === b.x2 &&
    a.y2 === b.y2;
}

function getVisibleSelectedNodeCount() {
  const nodes = getMindNodes();
  if (!nodes) return 0;
  const hiddenByCollapsedCache = new Map<string, boolean>();

  const isHiddenByCollapsedAncestor = (nodeId: string): boolean => {
    if (hiddenByCollapsedCache.has(nodeId)) return hiddenByCollapsedCache.get(nodeId) ?? false;
    const parentInfo = parentIndexByNodeId.value.get(nodeId) ?? findParentAndIndex(nodeId);
    if (!parentInfo) {
      hiddenByCollapsedCache.set(nodeId, false);
      return false;
    }
    const parentNode = nodes[parentInfo.parentId];
    const hidden = !!parentNode?.collapsed || isHiddenByCollapsedAncestor(parentInfo.parentId);
    hiddenByCollapsedCache.set(nodeId, hidden);
    return hidden;
  };

  let count = 0;
  for (const nodeId of selectedIds.value) {
    if (!nodes[nodeId]) continue;
    if (!isHiddenByCollapsedAncestor(nodeId)) count += 1;
  }

  return count;
}

function getPrimarySelectedId() {
  if (primarySelectedNodeId.value && selectedIds.value.has(primarySelectedNodeId.value)) {
    return primarySelectedNodeId.value;
  }
  return selectedIds.value.values().next().value ?? null;
}

function setSelectedRelation(
  relationId: string | null,
  options?: { suppressRender?: boolean; suppressFocus?: boolean }
) {
  const changed =
    selectedRelationId.value !== relationId ||
    selectedBoundaryId.value != null ||
    allRelationsSelected.value ||
    allImagesSelected.value;
  selectedRelationId.value = relationId;
  selectedBoundaryId.value = null;
  allRelationsSelected.value = false;
  allImagesSelected.value = false;
  if (relationId) {
    const releaseSelectionWatchSuppression = holdSelectionWatchSuppression();
    selectedIds.value = new Set();
    primarySelectedNodeId.value = null;
    selectionAnchorNodeId.value = null;
    selectionAnchorByGroup.value = {};
    releaseSelectionWatchSuppression();
  }
  if (!options?.suppressFocus) focusViewportWithoutScroll();
  scheduleNodeCountStateEmit();
  if (changed && !options?.suppressRender) requestRender();
}

function setSelectedBoundary(
  boundaryId: string | null,
  options?: { suppressRender?: boolean; suppressFocus?: boolean }
) {
  const changed =
    selectedBoundaryId.value !== boundaryId ||
    selectedRelationId.value != null ||
    allRelationsSelected.value ||
    allImagesSelected.value ||
    (boundaryId != null && selectedIds.value.size > 0);
  selectedBoundaryId.value = boundaryId;
  if (boundaryId) {
    selectedRelationId.value = null;
    allRelationsSelected.value = false;
    allImagesSelected.value = false;
    const releaseSelectionWatchSuppression = holdSelectionWatchSuppression();
    selectedIds.value = new Set();
    primarySelectedNodeId.value = null;
    selectionAnchorNodeId.value = null;
    selectionAnchorByGroup.value = {};
    releaseSelectionWatchSuppression();
  }
  if (!options?.suppressFocus) focusViewportWithoutScroll();
  scheduleNodeCountStateEmit();
  if (changed && !options?.suppressRender) requestRender();
}

function setAllRelationsSelected(options?: { suppressRender?: boolean; suppressFocus?: boolean }) {
  const hasRelations = getMindRelations().length > 0;
  const changed =
    !allRelationsSelected.value ||
    selectedRelationId.value != null ||
    selectedBoundaryId.value != null ||
    allImagesSelected.value;
  selectedRelationId.value = null;
  selectedBoundaryId.value = null;
  allRelationsSelected.value = hasRelations;
  allImagesSelected.value = false;
  if (hasRelations) {
    const releaseSelectionWatchSuppression = holdSelectionWatchSuppression();
    selectedIds.value = new Set();
    primarySelectedNodeId.value = null;
    selectionAnchorNodeId.value = null;
    selectionAnchorByGroup.value = {};
    releaseSelectionWatchSuppression();
  }
  if (!options?.suppressFocus) focusViewportWithoutScroll();
  scheduleNodeCountStateEmit();
  if (changed && !options?.suppressRender) requestRender();
}

function clearRelationDraft(options?: { suppressRender?: boolean }) {
  const changed =
    relationDraft.value.active ||
    relationDraft.value.stage !== 'source' ||
    relationDraft.value.fromNodeId != null ||
    relationDraft.value.hoverTargetNodeId != null;
  relationDraft.value = {
    active: false,
    stage: 'source',
    fromNodeId: null,
    hoverTargetNodeId: null,
    cursorScreenX: 0,
    cursorScreenY: 0,
  };
  scheduleNodeCountStateEmit();
  if (changed && !options?.suppressRender) requestRender();
}

function createRelationPairKey(fromNodeId: string, toNodeId: string) {
  return [fromNodeId, toNodeId].sort().join('::');
}

function findRelationById(relationId: string | null | undefined) {
  if (!relationId) return null;
  return getMindRelations().find((relation: any) => relation?.id === relationId) ?? null;
}

function canUseNodeForRelation(nodeId: string | null | undefined) {
  if (!nodeId) return false;
  return !!getNodeById(nodeId);
}

function canStartRelationFromNode(nodeId: string | null | undefined) {
  return !!nodeId && canUseNodeForRelation(nodeId) && !editingSession.value;
}

function getExistingRelationBetween(nodeAId: string, nodeBId: string) {
  const pairKey = createRelationPairKey(nodeAId, nodeBId);
  return getMindRelations().find((relation: any) => {
    if (!relation?.fromNodeId || !relation?.toNodeId) return false;
    return createRelationPairKey(relation.fromNodeId, relation.toNodeId) === pairKey;
  }) ?? null;
}

function setSingleSelected(
  nodeId: string | null,
  options?: { anchorId?: string | null; preserveAnchor?: boolean; suppressRender?: boolean; suppressFocus?: boolean }
) {
  setSelection(nodeId ? [nodeId] : [], nodeId, options);
}

function getSelectedNodeIds() {
  return Array.from(selectedIds.value);
}

function buildSelectionPathFromParentIndex(
  nodeId: string,
  nextParentIndex: Map<string, { parentId: string; index: number }> = parentIndexByNodeId.value
) {
  const path: number[] = [];
  let currentId: string | null = nodeId;
  while (currentId) {
    const parentInfo = nextParentIndex.get(currentId);
    if (!parentInfo) break;
    path.unshift(parentInfo.index);
    currentId = parentInfo.parentId;
  }
  return path;
}

function getCachedSelectionTargetInfo(
  nodeId: string,
  nextParentIndex: Map<string, { parentId: string; index: number }> = parentIndexByNodeId.value
) {
  const nodes = getMindNodes();
  if (!nodes?.[nodeId]) return null;
  const parentInfo = nextParentIndex.get(nodeId);
  return {
    nodeId,
    parentId: parentInfo?.parentId ?? null,
    indexInParent: parentInfo?.index ?? -1,
    path: buildSelectionPathFromParentIndex(nodeId, nextParentIndex),
  };
}

function normalizeSelectionTargetsFromParentIndex(
  selectedNodeIds: Iterable<string>,
  options?: { allowRoot?: boolean; collapseToRootIfSelected?: boolean }
) {
  const nodes = getMindNodes();
  if (!nodes) return { finalTargets: [], filteredOutDescendantsCount: 0 };
  const nextParentIndex = parentIndexByNodeId.value;
  const rootNodeId = getRootNodeId();
  const allowRoot = options?.allowRoot ?? true;
  const collapseToRootIfSelected = options?.collapseToRootIfSelected ?? false;

  const uniqueIds = Array.from(new Set(selectedNodeIds)).filter((nodeId) => !!nodes[nodeId]);
  let candidateIds = uniqueIds;
  if (!allowRoot && rootNodeId) candidateIds = candidateIds.filter((nodeId) => nodeId !== rootNodeId);
  if (collapseToRootIfSelected && rootNodeId && candidateIds.includes(rootNodeId)) {
    candidateIds = [rootNodeId];
  }

  const candidateSet = new Set(candidateIds);
  const filteredIds: string[] = [];
  let filteredOutDescendantsCount = 0;

  for (const nodeId of candidateIds) {
    let currentId = nextParentIndex.get(nodeId)?.parentId ?? null;
    let shouldFilterOut = false;
    while (currentId) {
      if (candidateSet.has(currentId)) {
        shouldFilterOut = true;
        break;
      }
      currentId = nextParentIndex.get(currentId)?.parentId ?? null;
    }
    if (shouldFilterOut) {
      filteredOutDescendantsCount += 1;
      continue;
    }
    filteredIds.push(nodeId);
  }

  const finalTargets = filteredIds
    .map((nodeId) => getCachedSelectionTargetInfo(nodeId, nextParentIndex))
    .filter((value): value is SelectionTargetInfo => !!value)
    .sort(compareSelectionTargetInfo);

  return { finalTargets, filteredOutDescendantsCount };
}

const ROOT_SELECTION_GROUP_KEY = '__sheet-root__';
const BULK_SELECTION_GROUP_ANCHOR_LIMIT = 512;
const BULK_SELECTION_ACTIVE_VISUAL_LIMIT = 512;

function getRootSelectionIds() {
  const roots = getActiveMind(props.doc)?.roots;
  return Array.isArray(roots)
    ? roots.map((root: any) => root?.rootId).filter((value: unknown): value is string => typeof value === 'string' && value.length > 0)
    : [];
}

function getSelectionGroupKey(nodeId: string | null | undefined) {
  if (!nodeId) return null;
  const parentInfo = findParentAndIndex(nodeId);
  return parentInfo?.parentId ?? ROOT_SELECTION_GROUP_KEY;
}

function getGroupNodeIds(groupKey: string | null) {
  if (!groupKey) return [];
  if (groupKey === ROOT_SELECTION_GROUP_KEY) return getRootSelectionIds();
  const parentNode = getNodeById(groupKey);
  return getStructuralChildIds(parentNode);
}

function resolveSelectionGroupKeyFromParentIndex(
  nodeId: string | null | undefined,
  nextParentIndex: Map<string, { parentId: string; index: number }> = parentIndexByNodeId.value
) {
  if (!nodeId) return null;
  return nextParentIndex.get(nodeId)?.parentId ?? ROOT_SELECTION_GROUP_KEY;
}

function pruneSelectionAnchors(nextIdsSet: Set<string>) {
  const nextGroupAnchors: Record<string, string> = {};
  for (const [groupKey, anchorId] of Object.entries(selectionAnchorByGroup.value)) {
    if (nextIdsSet.has(anchorId)) nextGroupAnchors[groupKey] = anchorId;
  }
  selectionAnchorByGroup.value = nextGroupAnchors;
  if (selectionAnchorNodeId.value && !nextIdsSet.has(selectionAnchorNodeId.value)) {
    selectionAnchorNodeId.value = null;
  }
}

function setGroupAnchor(nodeId: string | null | undefined) {
  if (!nodeId) return;
  const groupKey = getSelectionGroupKey(nodeId);
  if (!groupKey) return;
  selectionAnchorByGroup.value = {
    ...selectionAnchorByGroup.value,
    [groupKey]: nodeId,
  };
}

function setSelection(
  nodeIds: Iterable<string>,
  primaryId?: string | null,
  options?: { anchorId?: string | null; preserveAnchor?: boolean; suppressRender?: boolean; suppressFocus?: boolean }
) {
  const releaseSelectionWatchSuppression = holdSelectionWatchSuppression();
  const nextIds = Array.from(new Set(nodeIds));
  const prevSelection = selectedIds.value;
  const nextIdsSet = new Set(nextIds);
  const nextPrimaryId =
    primaryId && nextIds.includes(primaryId) ? primaryId : nextIds[nextIds.length - 1] ?? null;
  const selectionChanged =
    prevSelection.size !== nextIdsSet.size || nextIds.some((nodeId) => !prevSelection.has(nodeId));
  const primaryChanged = primarySelectedNodeId.value !== nextPrimaryId;
  const relationSelectionChanged =
    selectedRelationId.value != null || selectedBoundaryId.value != null || allRelationsSelected.value;
  const imageSelectionChanged = allImagesSelected.value;
  if (selectedRelationId.value) selectedRelationId.value = null;
  if (selectedBoundaryId.value) selectedBoundaryId.value = null;
  if (allRelationsSelected.value) allRelationsSelected.value = false;
  if (allImagesSelected.value) allImagesSelected.value = false;
  selectedIds.value = nextIdsSet;
  primarySelectedNodeId.value = nextPrimaryId;
  if (!options?.suppressFocus) focusViewportWithoutScroll();
  pruneSelectionAnchors(nextIdsSet);
  if (!nextIds.length) {
    selectionAnchorNodeId.value = null;
    selectionAnchorByGroup.value = {};
    releaseSelectionWatchSuppression();
      if ((selectionChanged || primaryChanged || relationSelectionChanged || imageSelectionChanged) && !options?.suppressRender) requestRender();
      return;
  }
  const preservedAnchorId =
    options?.preserveAnchor && selectionAnchorNodeId.value && nextIdsSet.has(selectionAnchorNodeId.value)
      ? selectionAnchorNodeId.value
      : null;
  const explicitAnchorId =
    options && 'anchorId' in options && options.anchorId && nextIdsSet.has(options.anchorId)
      ? options.anchorId
      : null;
  selectionAnchorNodeId.value = preservedAnchorId ?? explicitAnchorId ?? nextPrimaryId;
  if (selectionAnchorNodeId.value) setGroupAnchor(selectionAnchorNodeId.value);
  if (nextPrimaryId) {
    const primaryGroupKey = getSelectionGroupKey(nextPrimaryId);
    if (primaryGroupKey && !selectionAnchorByGroup.value[primaryGroupKey]) {
      setGroupAnchor(nextPrimaryId);
    }
  }
  releaseSelectionWatchSuppression();
  if ((selectionChanged || primaryChanged || relationSelectionChanged || imageSelectionChanged) && !options?.suppressRender) requestRender();
  if (nextIds.length === 1 && nextPrimaryId) {
    dumpCanvasTextDiagnostics(nextPrimaryId, 'set-selection');
  }
}

function markNodePendingSpaceSelectAll(nodeId: string | null | undefined) {
  if (!nodeId) return;
  const next = new Set(newlyAddedNodeIdsPendingSpaceSelectAll.value);
  next.add(nodeId);
  newlyAddedNodeIdsPendingSpaceSelectAll.value = next;
}

function consumeNodePendingSpaceSelectAll(nodeId: string | null | undefined) {
  if (!nodeId) return false;
  if (!newlyAddedNodeIdsPendingSpaceSelectAll.value.has(nodeId)) return false;
  const next = new Set(newlyAddedNodeIdsPendingSpaceSelectAll.value);
  next.delete(nodeId);
  newlyAddedNodeIdsPendingSpaceSelectAll.value = next;
  return true;
}

function clearNodePendingSpaceSelectAll(nodeId: string | null | undefined) {
  if (!nodeId || !newlyAddedNodeIdsPendingSpaceSelectAll.value.has(nodeId)) return;
  const next = new Set(newlyAddedNodeIdsPendingSpaceSelectAll.value);
  next.delete(nodeId);
  newlyAddedNodeIdsPendingSpaceSelectAll.value = next;
}

function getSelectionAnchorId(targetNodeId?: string) {
  const targetGroupKey = getSelectionGroupKey(targetNodeId ?? null);
  if (targetGroupKey) {
    const groupAnchorId = selectionAnchorByGroup.value[targetGroupKey];
    if (groupAnchorId && selectedIds.value.has(groupAnchorId)) return groupAnchorId;
  }
  if (selectionAnchorNodeId.value && selectedIds.value.has(selectionAnchorNodeId.value)) {
    return selectionAnchorNodeId.value;
  }
  return getPrimarySelectedId();
}

function toggleNodeSelection(nodeId: string) {
  const nextSelection = new Set(selectedIds.value);
  if (nextSelection.has(nodeId)) {
    nextSelection.delete(nodeId);
    const nextIds = Array.from(nextSelection);
    const currentPrimary = getPrimarySelectedId();
    const nextPrimaryId =
      currentPrimary && nextSelection.has(currentPrimary) ? currentPrimary : nextIds[nextIds.length - 1] ?? null;
    const nextAnchorId =
      selectionAnchorNodeId.value && nextSelection.has(selectionAnchorNodeId.value)
        ? selectionAnchorNodeId.value
        : nextPrimaryId;
    setSelection(nextSelection, nextPrimaryId, { anchorId: nextAnchorId });
    return;
  }
  nextSelection.add(nodeId);
  setSelection(nextSelection, nodeId, { anchorId: nodeId });
}

function extendSelectionFromAnchor(targetNodeId: string) {
  const anchorId = getSelectionAnchorId(targetNodeId);
  if (!anchorId) {
    setSelection([targetNodeId], targetNodeId, { anchorId: targetNodeId });
    return;
  }
  const nextSelection = new Set(selectedIds.value);
  nextSelection.add(targetNodeId);
  const anchorGroupKey = getSelectionGroupKey(anchorId);
  const targetGroupKey = getSelectionGroupKey(targetNodeId);
  if (anchorGroupKey && targetGroupKey && anchorGroupKey === targetGroupKey) {
    const siblings = getGroupNodeIds(anchorGroupKey);
    const anchorIndex = siblings.indexOf(anchorId);
    const targetIndex = siblings.indexOf(targetNodeId);
    const startIndex = Math.min(anchorIndex, targetIndex);
    const endIndex = Math.max(anchorIndex, targetIndex);
    siblings.slice(startIndex, endIndex + 1).forEach((nodeId: any) => nextSelection.add(nodeId));
  }
  setSelection(nextSelection, targetNodeId, { anchorId, preserveAnchor: true });
  if (targetGroupKey && targetGroupKey !== anchorGroupKey) {
    setGroupAnchor(targetNodeId);
  }
}

function selectAllNodesInCurrentSheet() {
  const nodes = getMindNodes();
  const rootId = getRootNodeId();
  if (!nodes || !rootId || !nodes[rootId]) return;
  const selectedNodeIds = new Set<string>(collectSubtreeNodeIds(nodes, rootId));
  getMindRoots().forEach((root: any) => {
    if (root?.rootKind !== 'free' || typeof root.rootId !== 'string' || !nodes[root.rootId]) return;
    collectSubtreeNodeIds(nodes, root.rootId).forEach((nodeId) => selectedNodeIds.add(nodeId));
  });
  const allNodeIds = Array.from(selectedNodeIds);
  if (!allNodeIds.length) return;
  const currentPrimary = getPrimarySelectedId();
  const nextPrimaryId = currentPrimary && allNodeIds.includes(currentPrimary) ? currentPrimary : allNodeIds[allNodeIds.length - 1];
  setBulkSelectedNodeIds(allNodeIds, nextPrimaryId);
}

function collectLeafNodeIdsInCurrentSheet() {
  const nodes = getMindNodes();
  const rootId = getRootNodeId();
  if (!nodes || !rootId || !nodes[rootId]) return [];

  const leafNodeIds: string[] = [];
  const stack: string[] = [rootId];
  while (stack.length) {
    const nodeId = stack.pop() as string;
    const children = Array.isArray(nodes[nodeId]?.children) ? nodes[nodeId].children : [];
    if (!children.length) {
      leafNodeIds.push(nodeId);
      continue;
    }
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const childId = children[index];
      if (typeof childId === 'string' && childId) stack.push(childId);
    }
  }
  return leafNodeIds;
}

function buildBulkSelectionGroupAnchors(nodeIds: string[], primaryId: string | null) {
  if (!nodeIds.length) return {};
  const nextGroupAnchors: Record<string, string> = {};
  if (nodeIds.length > BULK_SELECTION_GROUP_ANCHOR_LIMIT) {
    const primaryGroupKey = resolveSelectionGroupKeyFromParentIndex(primaryId);
    if (primaryGroupKey && primaryId) nextGroupAnchors[primaryGroupKey] = primaryId;
    return nextGroupAnchors;
  }
  const nextParentIndex = parentIndexByNodeId.value;
  nodeIds.forEach((nodeId) => {
    const groupKey = resolveSelectionGroupKeyFromParentIndex(nodeId, nextParentIndex);
    if (groupKey && !nextGroupAnchors[groupKey]) nextGroupAnchors[groupKey] = nodeId;
  });
  const primaryGroupKey = resolveSelectionGroupKeyFromParentIndex(primaryId, nextParentIndex);
  if (primaryGroupKey && primaryId && !nextGroupAnchors[primaryGroupKey]) {
    nextGroupAnchors[primaryGroupKey] = primaryId;
  }
  return nextGroupAnchors;
}

function setBulkSelectedNodeIds(nodeIds: string[], primaryId: string | null) {
  setSelection(nodeIds, primaryId, { anchorId: primaryId, suppressRender: true });
  selectionAnchorByGroup.value = buildBulkSelectionGroupAnchors(nodeIds, primaryId);
  requestRender();
}

function selectAllLeafNodesInCurrentSheet() {
  const leafNodeIds = collectLeafNodeIdsInCurrentSheet();
  if (!leafNodeIds.length) return;

  const currentPrimary = getPrimarySelectedId();
  const nextPrimaryId = currentPrimary && leafNodeIds.includes(currentPrimary) ? currentPrimary : leafNodeIds[leafNodeIds.length - 1];
  setBulkSelectedNodeIds(leafNodeIds, nextPrimaryId);
}

function selectAllFreeTopicNodesInCurrentSheet() {
  const nodes = getMindNodes();
  if (!nodes) return;
  const selectedNodeIds = new Set<string>();
  getMindRoots().forEach((root: any) => {
    if (root?.rootKind !== 'free' || typeof root.rootId !== 'string' || !nodes[root.rootId]) return;
    collectSubtreeNodeIds(nodes, root.rootId).forEach((nodeId) => selectedNodeIds.add(nodeId));
  });
  const nodeIds = Array.from(selectedNodeIds);
  if (!nodeIds.length) return;
  setBulkSelectedNodeIds(nodeIds, nodeIds[nodeIds.length - 1] ?? null);
}

function collectAllSummaryNodeIdsInCurrentSheet() {
  const nodes = getMindNodes();
  if (!nodes) return [];
  return Object.keys(nodes).filter((nodeId) => isSummaryNode(nodes[nodeId]));
}

function selectAllSummaryNodesInCurrentSheet() {
  const nodes = getMindNodes();
  if (!nodes) return;
  const selectedNodeIds = new Set<string>();
  collectAllSummaryNodeIdsInCurrentSheet().forEach((summaryNodeId) => {
    collectSubtreeNodeIds(nodes, summaryNodeId).forEach((nodeId) => selectedNodeIds.add(nodeId));
  });
  const nodeIds = Array.from(selectedNodeIds);
  if (!nodeIds.length) return;
  setBulkSelectedNodeIds(nodeIds, nodeIds[nodeIds.length - 1] ?? null);
}

function selectAllImageNodesInCurrentSheet() {
  const nodes = getMindNodes();
  if (!nodes) return;
  const imageNodeIds = Object.keys(nodes).filter((nodeId) => !!getNodeImage(nodes[nodeId]));
  if (!imageNodeIds.length) return;
  const primaryId = imageNodeIds[imageNodeIds.length - 1] ?? null;
  setBulkSelectedNodeIds(imageNodeIds, primaryId);
  allImagesSelected.value = true;
  if (primaryId) {
    upsertImageInteraction({
      nodeId: primaryId,
      hovered: false,
      selected: true,
      resizing: false,
      handle: null,
      pointerId: null,
      startPointer: { xScreen: 0, yScreen: 0 },
      startSize: { w: 0, h: 0 },
      previewSize: null,
    });
  }
}

function getKeyboardNavigationBaseNodeId() {
  const nodes = getMindNodes();
  const selectedNodeIds = getSelectedNodeIds();
  if (!selectedNodeIds.length) return null;
  if (!nodes) return selectedNodeIds[0] ?? null;
  const sortedInfos = selectedNodeIds
    .map((nodeId) => getSelectionTargetInfo(nodes, nodeId))
    .filter((value): value is NonNullable<typeof value> => !!value)
    .sort(compareSelectionTargetInfo);
  return sortedInfos[0]?.nodeId ?? selectedNodeIds[0] ?? null;
}

function resolveKeyboardSiblingTarget(nodeId: string, delta: -1 | 1) {
  const groupKey = getSelectionGroupKey(nodeId);
  const siblingIds = getGroupNodeIds(groupKey);
  const currentIndex = siblingIds.indexOf(nodeId);
  if (currentIndex < 0) return null;
  const targetId = siblingIds[currentIndex + delta];
  return typeof targetId === 'string' && targetId.length > 0 ? targetId : null;
}

function resolveKeyboardParentTarget(nodeId: string) {
  return findParentAndIndex(nodeId)?.parentId ?? null;
}

function resolveKeyboardFirstChildTarget(nodeId: string) {
  const node = getNodeById(nodeId);
  if (node?.collapsed) return null;
  const childIds = Array.isArray(node?.children) ? node.children : [];
  const targetId = childIds.find((childId: unknown): childId is string => typeof childId === 'string' && childId.length > 0);
  return targetId ?? null;
}

function moveSelectionWithKeyboard(direction: 'up' | 'down' | 'left' | 'right') {
  const baseNodeId = getKeyboardNavigationBaseNodeId();
  if (!baseNodeId) return false;

  const nextNodeId =
    direction === 'up'
      ? resolveKeyboardSiblingTarget(baseNodeId, -1)
      : direction === 'down'
        ? resolveKeyboardSiblingTarget(baseNodeId, 1)
        : direction === 'left'
          ? resolveKeyboardParentTarget(baseNodeId)
          : resolveKeyboardFirstChildTarget(baseNodeId);

  if (!nextNodeId || nextNodeId === baseNodeId) return false;
  clearCollapseTagHideTimer();
  hoverNodeId.value = null;
  collapseTagHoverNodeId.value = null;
  collapseTagStickyNodeId.value = null;
  setSelection([], null);
  setSingleSelected(nextNodeId);
  ensureNodeVisible(nextNodeId);
  return true;
}

function getNodeImageDisplaySize(nodeId: string): ImageSize | null {
  const preview = imageInteraction.value;
  if (preview?.nodeId === nodeId && preview.previewSize) return preview.previewSize;
  const image = getNodeImage(getNodeById(nodeId));
  if (!image) return null;
  return { w: image.width, h: image.height };
}

function getNodeImageRect(nodeId: string) {
  const nodeRect = worldBoxes.value.get(nodeId);
  const imageSize = getNodeImageDisplaySize(nodeId);
  if (!nodeRect || !imageSize) return null;
  const node = getNodeById(nodeId);
  const bodyRect = getNodeBodyWorldRect(node, nodeRect);
  const miw = measureNodeMarkerRow(node).inlineWidth;
  const contentRect = miw > 0
    ? { x1: bodyRect.x1 + miw, y1: bodyRect.y1, x2: bodyRect.x2, y2: bodyRect.y2 }
    : bodyRect;
  return getNodeImageWorldRect(contentRect, imageSize);
}

function getNodeBodyRectForWidthInteraction(nodeId: string): NodeWidthPreviewRect | null {
  const preview = nodeWidthInteraction.value;
  if (preview?.nodeId === nodeId && preview.previewBodyRect) return preview.previewBodyRect;
  const node = getNodeById(nodeId);
  const nodeRect = worldBoxes.value.get(nodeId);
  if (!node || !nodeRect) return null;
  const bodyRect = getNodeBodyWorldRect(node, nodeRect);
  return {
    x: bodyRect.x1,
    y: bodyRect.y1,
    width: bodyRect.x2 - bodyRect.x1,
    height: bodyRect.y2 - bodyRect.y1,
  };
}

function updateNodeWidthCursor(
  screenX: number,
  screenY: number,
  target: ReturnType<typeof getPrimarySelectedNodeWidthTarget> = getPrimarySelectedNodeWidthTarget(screenX, screenY)
) {
  const current = nodeWidthInteraction.value;
  if (current?.resizing && current.handle) {
    setCanvasCursor(getNodeWidthResizeCursor());
    return;
  }
  if (!target) return;
  setCanvasCursor(getNodeWidthResizeCursor());
}

function clearNodeWidthInteraction(reason: string) {
  const current = nodeWidthInteraction.value;
  if (!current) return;
  if (current.pointerId != null) releasePointer(current.pointerId, reason);
  nodeWidthInteraction.value = null;
  setCanvasCursor('');
}

function upsertNodeWidthInteraction(
  patch: Partial<NodeWidthInteractionState> & Pick<NodeWidthInteractionState, 'nodeId'>
) {
  const current = nodeWidthInteraction.value;
  const base = current?.nodeId === patch.nodeId
    ? current
    : {
      nodeId: patch.nodeId,
      hovered: false,
      selected: false,
      resizing: false,
      handle: null,
      pointerId: null,
      startPointer: { xScreen: 0, yScreen: 0 },
      startBodyRect: null,
      previewBodyRect: null,
    } satisfies NodeWidthInteractionState;
  nodeWidthInteraction.value = { ...base, ...patch };
}

function getPrimarySelectedNodeWidthTarget(screenX: number, screenY: number) {
  if (editingSession.value) return null;
  const nodeId = getPrimarySelectedId();
  if (!nodeId || !selectedIds.value.has(nodeId)) return null;
  const bodyRect = getNodeBodyRectForWidthInteraction(nodeId);
  if (!bodyRect) return null;
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const outlineRect = inflateNodeWidthPreviewRect(
    bodyRect,
    NODE_WIDTH_OUTLINE_GAP_PX / Math.max(camera.value.scale, 0.0001)
  );
  const handle = hitTestNodeWidthHandle(worldPoint.x, worldPoint.y, outlineRect, camera.value.scale);
  if (!handle) return null;
  return { nodeId, bodyRect, outlineRect, handle };
}

function updateNodeWidthHover(screenX: number, screenY: number) {
  if (collapseTagHoverNodeId.value) return;
  if (editingSession.value) return;
  if (nodeWidthInteraction.value?.resizing) return;
  const target = getPrimarySelectedNodeWidthTarget(screenX, screenY);
  const current = nodeWidthInteraction.value;
  if (!target) {
    if (!current) return;
    if (current.selected) {
      nodeWidthInteraction.value = { ...current, hovered: false, handle: null };
      requestRender();
      return;
    }
    nodeWidthInteraction.value = null;
    requestRender();
    return;
  }
  updateNodeWidthCursor(screenX, screenY, target);
  if (
    current?.nodeId === target.nodeId &&
    current.hovered &&
    current.selected &&
    !current.resizing &&
    current.handle === target.handle &&
    current.pointerId == null
  ) {
    return;
  }
  upsertNodeWidthInteraction({
    nodeId: target.nodeId,
    hovered: true,
    selected: true,
    resizing: false,
    handle: target.handle,
    pointerId: null,
    startPointer: { xScreen: 0, yScreen: 0 },
    startBodyRect: null,
    previewBodyRect: null,
  });
  requestRender();
}

function getNodeResizableMinWidth(nodeId: string) {
  const node = getNodeById(nodeId);
  if (!node) return NODE_PADDING_X + 1;
  const richText = getNodeRichText(node);
  const image = getNodeImage(node);
  const markerIW = measureNodeMarkerRow(node).inlineWidth;
  return Math.max(
    getNodeMinimumWidth(node, richText, image),
    (image?.width ?? 0) + NODE_PADDING_X
  ) + markerIW;
}

function startNodeWidthResize(
  nodeId: string,
  handle: NodeWidthResizeHandle,
  pointerId: number,
  screenX: number,
  screenY: number
) {
  const bodyRect = getNodeBodyRectForWidthInteraction(nodeId);
  if (!bodyRect) return;
  capturePointer(pointerId, 'node-width-resize');
  setCanvasCursor(getNodeWidthResizeCursor());
  upsertNodeWidthInteraction({
    nodeId,
    hovered: true,
    selected: true,
    resizing: true,
    handle,
    pointerId,
    startPointer: { xScreen: screenX, yScreen: screenY },
    startBodyRect: { ...bodyRect },
    previewBodyRect: { ...bodyRect },
  });
  requestRender();
}

function updateNodeWidthResizePreview(screenX: number, screenY: number) {
  const current = nodeWidthInteraction.value;
  if (!current?.resizing || !current.handle || !current.startBodyRect) return;
  nodeWidthInteraction.value = {
    ...current,
    hovered: true,
    previewBodyRect: computeNodeWidthPreviewRect({
      handle: current.handle,
      startRect: current.startBodyRect,
      deltaScreenX: screenX - current.startPointer.xScreen,
      cameraScale: camera.value.scale,
      minWidth: getNodeResizableMinWidth(current.nodeId),
      maxWidth: NODE_W_HARD_MAX,
    }),
  };
  requestRender();
}

function hasCommittedNodeWidthResizeChange(state: NodeWidthInteractionState) {
  if (!state.startBodyRect || !state.previewBodyRect) return false;
  const widthDeltaScreen = Math.abs(state.previewBodyRect.width - state.startBodyRect.width) * camera.value.scale;
  const xDeltaScreen = Math.abs(state.previewBodyRect.x - state.startBodyRect.x) * camera.value.scale;
  return Math.max(widthDeltaScreen, xDeltaScreen) >= NODE_WIDTH_COMMIT_THRESHOLD_PX;
}

function finishNodeWidthResize(commit: boolean, reason: string) {
  const current = nodeWidthInteraction.value;
  if (!current) return;
  const nodeId = current.nodeId;
  const previewBodyRect = current.previewBodyRect;
  clearNodeWidthInteraction(reason);
  if (!commit || !previewBodyRect || !hasCommittedNodeWidthResizeChange(current)) {
    requestRender();
    return;
  }
  const resizeNode = getNodeById(nodeId);
  const resizeMarkerIW = measureNodeMarkerRow(resizeNode).inlineWidth;
  const nextContentWidth = Math.max(1, Math.round(previewBodyRect.width - NODE_PADDING_X - resizeMarkerIW));
  const command = createBatchNodePresentationCommand([nodeId], {
    name: 'BatchUpdateNodeWidthCommand',
    mutationReason: 'node-width-drag',
    includeStyle: true,
    updateDraftNode: (draftNode) => {
      const style = ensureNodeStyleContainers(draftNode);
      const textStyle = { ...(style.text ?? {}) };
      textStyle.widthPx = nextContentWidth;
      style.text = textStyle;
    },
  });
  if (!command) {
    requestRender();
    return;
  }
  executeCommand(command);
}

function getImageTargetAtScreenPoint(screenX: number, screenY: number) {
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const candidates = spatialIndex.queryPoint(worldPoint);
  let bestTarget: { nodeId: string; area: number } | null = null;
  for (const nodeId of candidates) {
    const imageRect = getNodeImageRect(nodeId);
    if (!pointInImageWorldRect(worldPoint.x, worldPoint.y, imageRect)) continue;
    const area = imageRect.width * imageRect.height;
    if (!bestTarget || area < bestTarget.area) {
      bestTarget = { nodeId, area };
    }
  }
  return bestTarget?.nodeId ?? null;
}

function openImagePreview(nodeId: string) {
  const image = getNodeImage(getNodeById(nodeId));
  if (!image?.src) return;
  imagePreviewState.value = {
    visible: true,
    src: image.src,
    title: getNodePlainText(getNodeById(nodeId)).trim(),
  };
}

function closeImagePreview() {
  imagePreviewState.value = {
    visible: false,
    src: '',
    title: '',
  };
}

function onSearchMarkerTileClick(markerKey: string) {
  if (searchMarkerKeys.value.includes(markerKey)) {
    searchMarkerKeys.value = searchMarkerKeys.value.filter((key) => key !== markerKey);
    return;
  }
  searchMarkerKeys.value = [...searchMarkerKeys.value, markerKey];
}

function onSearchLabelPillClick(label: string) {
  if (searchLabels.value.includes(label)) {
    searchLabels.value = searchLabels.value.filter((item) => item !== label);
    return;
  }
  searchLabels.value = [...searchLabels.value, label];
}

function getFreeLabelChipStyle(label: string): CSSProperties {
  const palette = resolveNodeLabelColor(label, false);
  return {
    backgroundColor: palette.bg,
    borderColor: palette.border,
    color: palette.text,
  };
}

function clearSearchTextQuery() {
  if (searchTextQueryDebounceTimerId != null) {
    window.clearTimeout(searchTextQueryDebounceTimerId);
    searchTextQueryDebounceTimerId = null;
  }
  searchTextQuery.value = '';
  searchResolvedTextQuery.value = '';
  selectedSearchResultNodeId.value = null;
  nextTick(() => {
    const input = document.getElementById('mind-search-text-input') as HTMLInputElement | null;
    input?.focus();
  });
}

function clearSearchMarkerKeys() {
  searchMarkerKeys.value = [];
  searchLabels.value = [];
}

function splitSearchHighlightSegments(text: string): Array<{ text: string; match: boolean }> {
  if (!text) return [];
  const rawQuery = searchResolvedTextQuery.value.trim();
  if (!rawQuery) return [{ text, match: false }];
  const lowerText = text.toLowerCase();
  const lowerQuery = rawQuery.toLowerCase();
  const segments: Array<{ text: string; match: boolean }> = [];
  let cursor = 0;
  while (cursor < text.length) {
    const idx = lowerText.indexOf(lowerQuery, cursor);
    if (idx === -1) {
      segments.push({ text: text.slice(cursor), match: false });
      break;
    }
    if (idx > cursor) {
      segments.push({ text: text.slice(cursor, idx), match: false });
    }
    segments.push({ text: text.slice(idx, idx + rawQuery.length), match: true });
    cursor = idx + rawQuery.length;
  }
  return segments;
}

async function stepSearchTextResult(delta: 1 | -1) {
  const list = searchTextResults.value;
  if (!list.length) return;
  const currentIdx = list.findIndex((item) => item.nodeId === selectedSearchResultNodeId.value);
  const nextIdx = currentIdx < 0
    ? (delta > 0 ? 0 : list.length - 1)
    : (currentIdx + delta + list.length) % list.length;
  const target = list[nextIdx];
  if (!target) return;
  await onSearchTextResultClick(target.nodeId);
  nextTick(() => {
    const activeEl = searchResultScrollRef.value?.querySelector('.search-result-item.is-active') as HTMLElement | null;
    activeEl?.scrollIntoView({ block: 'nearest' });
  });
}

function closeSearchExportDropdown() {
  searchExportDropdownOpen.value = false;
}

function toggleSearchExportDropdown() {
  if (isExportingSearchResults.value) return;
  searchExportDropdownOpen.value = !searchExportDropdownOpen.value;
}

function selectSearchExportFormat(format: SearchExportFormat) {
  searchExportFormat.value = format;
  closeSearchExportDropdown();
}

function onSearchExportDropdownPointerDown(event: PointerEvent) {
  const root = searchExportDropdownRef.value;
  const target = event.target as Node | null;
  if (!root || !target) return;
  if (root.contains(target)) return;
  closeSearchExportDropdown();
}

async function revealSearchTargetNode(nodeId: string) {
  const nodes = getMindNodes();
  if (!nodes?.[nodeId]) return;

  const collapsedAncestorIds = collectAncestorNodeIds(nodeId)
    .slice(1)
    .filter((ancestorId) => {
      const ancestorNode = nodes[ancestorId];
      const children = Array.isArray(ancestorNode?.children) ? ancestorNode.children : [];
      return !!ancestorNode?.collapsed && children.length > 0;
    });

  if (!collapsedAncestorIds.length) return;

  collapsedAncestorIds.forEach((ancestorId) => {
    nodes[ancestorId].collapsed = false;
  });

  await applyDocumentMutation('search-reveal-node', {
    ensureVisibleNodeId: nodeId,
    markDirty: false,
    invalidateSubtreeHeightNodeIds: Array.from(
      new Set(collapsedAncestorIds.flatMap((ancestorId) => collectAncestorNodeIds(ancestorId)))
    ),
    reuseDescendantCounts: true,
    reuseParentIndex: true,
    forceFullEdgeRebuild: true,
    trustExistingNodeMeasureCache: true,
    useLayoutChangedNodeIds: true,
  });
}

function resolveSearchFocusNodeId(nodeId: string) {
  return collectAncestorNodeIds(nodeId).find((candidateId) => worldBoxes.value.has(candidateId)) ?? null;
}

function centerNodeInViewport(nodeId: string) {
  const focusNodeId = resolveSearchFocusNodeId(nodeId) ?? nodeId;
  const rect = worldBoxes.value.get(focusNodeId);
  if (!rect) {
    ensureNodeVisible(focusNodeId);
    return;
  }

  const centerX = (rect.x1 + rect.x2) / 2;
  const centerY = (rect.y1 + rect.y2) / 2;

  setCamera({
    ...camera.value,
    tx: viewportW.value / 2 - centerX * camera.value.scale,
    ty: viewportH.value / 2 - centerY * camera.value.scale,
  });
  requestRender();
}

async function focusSearchResultNode(nodeId: string) {
  if (!getNodeById(nodeId)) return;
  if (editingSession.value && editingSession.value.nodeId !== nodeId) {
    commitEditingSession();
  }

  await revealSearchTargetNode(nodeId);
  clearCollapseTagHideTimer();
  hoverNodeId.value = null;
  collapseTagHoverNodeId.value = null;
  collapseTagStickyNodeId.value = null;
  setSingleSelected(nodeId, { suppressRender: true, suppressFocus: true });
  centerNodeInViewport(nodeId);
  focusViewportWithoutScroll();
}

async function onSearchTextResultClick(nodeId: string) {
  selectedSearchResultNodeId.value = nodeId;
  await focusSearchResultNode(nodeId);
}

function replaceSelectedSearchResult() {
  if (!canReplaceSelectedSearchResult.value || !selectedSearchResultNodeId.value) return;
  if (editingSession.value) commitEditingSession();
  const command = createSearchReplaceCommand([selectedSearchResultNodeId.value], searchReplaceText.value, selectedSearchResultNodeId.value);
  if (!command) {
    window.$toast?.({ title: '当前节点没有可替换的文本' });
    return;
  }
  executeCommand(command);
}

function replaceAllSearchResults() {
  if (!canReplaceAllSearchResults.value) return;
  if (editingSession.value) commitEditingSession();
  const targetNodeIds = searchTextResults.value.map((entry) => entry.nodeId);
  const command = createSearchReplaceCommand(targetNodeIds, searchReplaceText.value, selectedSearchResultNodeId.value);
  if (!command) {
    window.$toast?.({ title: '当前结果里没有可替换的文本' });
    return;
  }
  executeCommand(command);
}

function collectMarkerTargetNodeIds() {
  const nodes = getMindNodes();
  const targetIds = new Set<string>();
  if (!nodes) return targetIds;

  for (const nodeId of selectedIds.value) {
    const node = nodes[nodeId];
    if (!node) continue;
    targetIds.add(nodeId);
    if (node.collapsed) {
      for (const descendantId of collectSubtreeNodeIds(nodes, nodeId)) {
        targetIds.add(descendantId);
      }
    }
  }

  return targetIds;
}

function resolveContextMenuTargetNodeIds(clickedNodeId: string) {
  if (!selectedIds.value.has(clickedNodeId)) return [clickedNodeId];
  const normalized = normalizeSelectedTargets({
    allowRoot: true,
    collapseToRootIfSelected: true,
  });
  return normalized.finalTargets.map((target) => target.nodeId);
}

function getMainRootContextTargetNodeIds() {
  const rootNodeId = getRootNodeId();
  return rootNodeId ? [rootNodeId] : [];
}

function buildBlankSelectionMenuItem() {
  return {
    id: 'select',
    label: '选择',
    submenu: [
      { id: 'select-all-free-topics', label: '所有自由主题' },
      { id: 'select-all-relations', label: '所有连线' },
      { id: 'select-all-summaries', label: '所有概要' },
      { id: 'select-all-images', label: '所有图片' },
      { id: 'select-all-leaf-nodes', label: '所有叶子节点' },
    ],
  };
}

function applyBlankSelectionMenuAction(action: string) {
  if (action === 'select-all-free-topics') {
    selectAllFreeTopicNodesInCurrentSheet();
    return true;
  }
  if (action === 'select-all-relations') {
    setAllRelationsSelected();
    return true;
  }
  if (action === 'select-all-summaries') {
    selectAllSummaryNodesInCurrentSheet();
    return true;
  }
  if (action === 'select-all-images') {
    selectAllImageNodesInCurrentSheet();
    return true;
  }
  if (action === 'select-all-leaf-nodes') {
    selectAllLeafNodesInCurrentSheet();
    return true;
  }
  return false;
}

async function setCollapsedStateForSubtrees(targetNodeIds: string[], collapsed: boolean) {
  const command = createCollapsedStateCommand(targetNodeIds, collapsed, {
    name: collapsed ? 'CollapseSubtreesCommand' : 'ExpandSubtreesCommand',
  });
  executeCommand(command);
}

function ensureNodeStyleContainers(node: any) {
  if (!node.style) node.style = {};
  if (!node.style.shape) node.style.shape = {};
  if (!node.style.text) node.style.text = {};
  return node.style as NonNullable<typeof node.style>;
}

function cloneNodeStyleSnapshot(style: any) {
  return style == null ? style : JSON.parse(JSON.stringify(style));
}

function cloneNodeMarkersSnapshot(node: any) {
  if (!Object.prototype.hasOwnProperty.call(node ?? {}, 'markers')) return undefined;
  return Array.isArray(node?.markers) ? [...node.markers] : [];
}

function cloneNodeSecrecySnapshot(node: any) {
  if (!Object.prototype.hasOwnProperty.call(node ?? {}, 'secrecy')) return undefined;
  const secrecy = getNodeSecrecy(node);
  return secrecy ? JSON.parse(JSON.stringify(secrecy)) : null;
}

function createNodePresentationSnapshot(
  nodeId: string,
  node: any,
  options: { includeStyle?: boolean; includeMarkers?: boolean; includeSecrecy?: boolean; includeLexical?: boolean }
) {
  const snapshot: NodePresentationSnapshot = { nodeId };
  if (options.includeStyle) snapshot.style = cloneNodeStyleSnapshot(node?.style);
  if (options.includeMarkers) snapshot.markers = cloneNodeMarkersSnapshot(node);
  if (options.includeSecrecy) snapshot.secrecy = cloneNodeSecrecySnapshot(node);
  if (options.includeLexical) {
    snapshot.lexicalState = getNodeLexicalState(node);
    snapshot.richText = cloneRichText(getNodeRichText(node));
  }
  return snapshot;
}

function createNodePresentationDraft(
  node: any,
  options: { includeStyle?: boolean; includeMarkers?: boolean; includeSecrecy?: boolean; includeLexical?: boolean }
) {
  return {
    ...node,
    style: options.includeStyle ? cloneNodeStyleSnapshot(node?.style) : node?.style,
    markers: options.includeMarkers ? cloneNodeMarkersSnapshot(node) : node?.markers,
    secrecy: options.includeSecrecy ? cloneNodeSecrecySnapshot(node) : node?.secrecy,
    text: node?.text ? JSON.parse(JSON.stringify(node.text)) : node?.text,
    richText: options.includeLexical ? cloneRichText(getNodeRichText(node)) : node?.richText,
    textLexical: options.includeLexical ? getNodeLexicalState(node) : node?.textLexical,
  };
}

function isNodePresentationSnapshotEqual(a: NodePresentationSnapshot, b: NodePresentationSnapshot) {
  if (Object.prototype.hasOwnProperty.call(a, 'style') || Object.prototype.hasOwnProperty.call(b, 'style')) {
    if (JSON.stringify(a.style ?? null) !== JSON.stringify(b.style ?? null)) return false;
  }
  if (Object.prototype.hasOwnProperty.call(a, 'markers') || Object.prototype.hasOwnProperty.call(b, 'markers')) {
    if (JSON.stringify(a.markers ?? null) !== JSON.stringify(b.markers ?? null)) return false;
  }
  if (Object.prototype.hasOwnProperty.call(a, 'secrecy') || Object.prototype.hasOwnProperty.call(b, 'secrecy')) {
    if (JSON.stringify(a.secrecy ?? null) !== JSON.stringify(b.secrecy ?? null)) return false;
  }
  if (Object.prototype.hasOwnProperty.call(a, 'lexicalState') || Object.prototype.hasOwnProperty.call(b, 'lexicalState')) {
    if (!a.lexicalState || !b.lexicalState) return false;
    if (!isLexicalStateEqual(a.lexicalState, b.lexicalState)) return false;
  }
  if (Object.prototype.hasOwnProperty.call(a, 'richText') || Object.prototype.hasOwnProperty.call(b, 'richText')) {
    if (!a.richText || !b.richText) return false;
    if (!isRichTextEqual(a.richText, b.richText)) return false;
  }
  return true;
}

function createBatchNodePresentationCommand(
  targetIds: Iterable<string>,
  options: {
    name: string;
    mutationReason: string;
    includeStyle?: boolean;
    includeMarkers?: boolean;
    includeSecrecy?: boolean;
    includeLexical?: boolean;
    ensureVisible?: boolean;
    preserveRootAnchors?: boolean;
    updateDraftNode: (draftNode: any, nodeId: string) => void;
  }
): Command | null {
  const nodes = getMindNodes();
  if (!nodes) return null;
  const uniqueTargetIds = Array.from(new Set(targetIds)).filter((nodeId) => !!nodes[nodeId]);
  if (!uniqueTargetIds.length) return null;

  const beforeSnapshots = uniqueTargetIds.map((nodeId) =>
    createNodePresentationSnapshot(nodeId, nodes[nodeId], options)
  );
  const afterSnapshots = uniqueTargetIds.map((nodeId) => {
    const draftNode = createNodePresentationDraft(nodes[nodeId], options);
    options.updateDraftNode(draftNode, nodeId);
    return createNodePresentationSnapshot(nodeId, draftNode, options);
  });

  const changedIndexes = beforeSnapshots.reduce<number[]>((indexes, snapshot, index) => {
    if (!isNodePresentationSnapshotEqual(snapshot, afterSnapshots[index])) indexes.push(index);
    return indexes;
  }, []);
  if (!changedIndexes.length) return null;

  const filteredBeforeSnapshots = changedIndexes.map((index) => beforeSnapshots[index]);
  const filteredAfterSnapshots = changedIndexes.map((index) => afterSnapshots[index]);
  const changedNodeIds = changedIndexes.map((index) => uniqueTargetIds[index]);
  const selection = snapshotSelection();

  return createBatchUpdateNodePresentationCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      applyMutation: applyDocumentMutation,
      snapshotRootBodyAnchors,
    },
    {
      name: options.name,
      mutationReason: options.mutationReason,
      beforeSnapshots: filteredBeforeSnapshots,
      afterSnapshots: filteredAfterSnapshots,
      previousSelection: selection,
      nextSelection: selection,
      ensureVisibleNodeIds: options.ensureVisible === false ? [] : changedNodeIds,
      preserveRootAnchors: options.preserveRootAnchors,
    }
  );
}

function getThemePreviewPalette(scheme: MindColorScheme) {
  if (scheme.branches?.length) {
    return [scheme.root.fill, ...scheme.branches.flatMap((branch) => [branch.secondary.fill, branch.default.fill])];
  }
  return [scheme.root.fill, scheme.secondary.fill, scheme.default.fill];
}

function getThemeMiniBranches(scheme: MindColorScheme) {
  if (scheme.branches?.length) {
    return scheme.branches.slice(0, 4).map((branch) => ({
      secondary: branch.secondary.fill,
      leaf: branch.default.fill,
    }));
  }
  return [
    { secondary: scheme.secondary.fill, leaf: scheme.default.fill },
    { secondary: scheme.secondary.fill, leaf: scheme.default.fill },
    { secondary: scheme.secondary.fill, leaf: scheme.default.fill },
  ];
}

function getRoleFallbackFontSize(role: CustomThemeRoleKey) {
  if (role === 'root') return 36;
  if (role === 'secondary') return 18;
  return 14;
}

function createEditableLayerFromScheme(
  layer: MindColorSchemeLayerStyle,
  role: CustomThemeRoleKey
): EditableColorSchemeLayerStyle {
  return {
    fill: layer.fill,
    stroke: layer.stroke,
    textColor: layer.textColor,
    fillPreset: (layer.fillPreset ?? 'solid') as StyleFillPresetKey,
    borderPreset: (layer.borderPreset ?? 'clean') as StyleBorderPresetKey,
    strokeWidthPx: Number.isFinite(layer.strokeWidthPx) ? Number(layer.strokeWidthPx) : 2,
    fontSizePx: Number.isFinite(layer.fontSizePx) ? Number(layer.fontSizePx) : getRoleFallbackFontSize(role),
  };
}

function cloneEditableLayer(layer: EditableColorSchemeLayerStyle): EditableColorSchemeLayerStyle {
  return { ...layer };
}

function openCustomColorSchemeDialog(sourceScheme?: MindColorScheme) {
  const source = sourceScheme ?? getMindColorScheme('rainbow');
  customSchemeEditingKey.value = source.custom ? source.key : null;
  customSchemeName.value = source.custom ? source.name : '我的配色';
  customSchemeDraft.value = {
    root: createEditableLayerFromScheme(source.root, 'root'),
    secondary: createEditableLayerFromScheme(source.secondary, 'secondary'),
    default: createEditableLayerFromScheme(source.default, 'default'),
  };
  customSchemeActiveColorTarget.value = {
    root: 'fill',
    secondary: 'fill',
    default: 'fill',
  };
  customSchemeDialogOpen.value = true;
}

function closeCustomColorSchemeDialog() {
  customSchemeDialogOpen.value = false;
  customSchemeEditingKey.value = null;
}

function showCustomColorSchemeComingSoon() {
  window.$toast?.({ title: '测试阶段，敬请期待', type: 'info' });
}

function getCustomThemeActiveColor(role: CustomThemeRoleKey) {
  const target = customSchemeActiveColorTarget.value[role];
  return customSchemeDraft.value[role][target];
}

function setCustomThemeActiveColor(role: CustomThemeRoleKey, color: string) {
  const target = customSchemeActiveColorTarget.value[role];
  customSchemeDraft.value[role] = {
    ...customSchemeDraft.value[role],
    [target]: color,
  };
}

function setCustomThemeLayerValue<K extends keyof EditableColorSchemeLayerStyle>(
  role: CustomThemeRoleKey,
  key: K,
  value: EditableColorSchemeLayerStyle[K]
) {
  customSchemeDraft.value[role] = {
    ...customSchemeDraft.value[role],
    [key]: value,
  };
}

function buildCustomThemeFillPreviewStyle(layer: EditableColorSchemeLayerStyle): CSSProperties {
  const baseFillStyle = layer.fillPreset === 'none'
    ? getColorSwatchStyle('rgba(0, 0, 0, 0)')
    : getColorSwatchStyle(layer.fill);
  if (layer.fillPreset === 'solid' || layer.fillPreset === 'none') return baseFillStyle;

  const color = isTransparentColorValue(layer.fill) ? 'rgba(15, 23, 42, 0.28)' : layer.fill;
  if (layer.fillPreset === 'rough-cross') {
    return {
      backgroundColor: '#ffffff',
      backgroundImage:
        `repeating-linear-gradient(45deg, ${color} 0 2px, transparent 2px 7px), repeating-linear-gradient(-45deg, ${color} 0 2px, transparent 2px 7px)`,
    };
  }
  if (layer.fillPreset === 'rough-dots') {
    return {
      backgroundColor: '#ffffff',
      backgroundImage: `radial-gradient(circle, ${color} 0 2px, transparent 2px)`,
      backgroundSize: '8px 8px',
    };
  }
  return {
    backgroundColor: '#ffffff',
    backgroundImage: `repeating-linear-gradient(-24deg, transparent 0 5px, ${color} 5px 8px, transparent 8px 13px)`,
  };
}

function getCustomThemeLayerSampleStyle(role: CustomThemeRoleKey) {
  const layer = customSchemeDraft.value[role];
  const fillStyle = buildCustomThemeFillPreviewStyle(layer);
  return {
    ...fillStyle,
    borderColor: layer.borderPreset === 'none' ? 'transparent' : layer.stroke,
    borderStyle: layer.borderPreset === 'rough-dashed' ? 'dashed' : 'solid',
    color: layer.textColor,
    fontSize: `${Math.max(12, Math.min(32, layer.fontSizePx))}px`,
    borderWidth: layer.borderPreset === 'none' ? '0px' : `${Math.max(1, Math.min(8, layer.strokeWidthPx))}px`,
  };
}

function buildCustomColorSchemeFromDraft(): MindColorScheme {
  const name = customSchemeName.value.trim() || '我的配色';
  const key = customSchemeEditingKey.value ?? `custom:${Date.now().toString(36)}`;
  return {
    key,
    name,
    description: '本地自定义',
    root: cloneEditableLayer(customSchemeDraft.value.root),
    secondary: cloneEditableLayer(customSchemeDraft.value.secondary),
    default: cloneEditableLayer(customSchemeDraft.value.default),
    custom: true,
  };
}

function saveCustomColorScheme() {
  const scheme = buildCustomColorSchemeFromDraft();
  const nextSchemes = customSchemeEditingKey.value
    ? customColorSchemes.value.map((item) => (item.key === customSchemeEditingKey.value ? scheme : item))
    : [...customColorSchemes.value, scheme];
  saveCustomMindColorSchemes(nextSchemes);
  customColorSchemes.value = loadCustomMindColorSchemes();
  customSchemeDialogOpen.value = false;
  customSchemeEditingKey.value = null;
  onColorSchemeSelect(scheme.key);
}

function deleteCustomColorScheme(key: string) {
  const nextSchemes = customColorSchemes.value.filter((scheme) => scheme.key !== key);
  saveCustomMindColorSchemes(nextSchemes);
  customColorSchemes.value = loadCustomMindColorSchemes();
}

function buildColorSchemeBranchIndexMap() {
  const activeMind = getActiveMind(props.doc);
  const nodes = activeMind?.nodes ?? {};
  const branchIndexByNodeId = new Map<string, number | null>();
  const roots = Array.isArray(activeMind?.roots) ? activeMind.roots : [];

  roots.forEach((root: any) => {
    const rootId = typeof root?.rootId === 'string' ? root.rootId : null;
    if (!rootId || !nodes[rootId]) return;
    branchIndexByNodeId.set(rootId, null);
    const childIds = Array.isArray(nodes[rootId]?.children) ? nodes[rootId].children : [];
    childIds.forEach((childId: string, index: number) => {
      const stack = [childId];
      while (stack.length) {
        const currentId = stack.pop();
        if (typeof currentId !== 'string' || !nodes[currentId]) continue;
        branchIndexByNodeId.set(currentId, index);
        const currentChildren = Array.isArray(nodes[currentId]?.children) ? nodes[currentId].children : [];
        stack.push(...currentChildren);
      }
    });
  });

  Object.keys(nodes).forEach((nodeId) => {
    if (!branchIndexByNodeId.has(nodeId)) branchIndexByNodeId.set(nodeId, null);
  });

  return branchIndexByNodeId;
}

function applyColorSchemeStyleToDraftNode(
  draftNode: any,
  role: MindNodeRole,
  scheme: MindColorScheme,
  branchIndex: number | null
) {
  const layerStyle = getMindColorSchemeStyleForRole(scheme, role, { branchIndex });
  const style = ensureNodeStyleContainers(draftNode);
  const shape = { ...(style.shape ?? {}) };
  const text = { ...(style.text ?? {}) };

  shape.fill = layerStyle.fill;
  shape.stroke = layerStyle.stroke;
  shape.fillPreset = layerStyle.fillPreset ?? shape.fillPreset;
  shape.borderPreset = layerStyle.borderPreset ?? shape.borderPreset;
  if (Number.isFinite(layerStyle.strokeWidthPx)) shape.strokeWidthPx = Number(layerStyle.strokeWidthPx);
  text.color = layerStyle.textColor;
  if (Number.isFinite(layerStyle.fontSizePx)) text.fontSizePx = Number(layerStyle.fontSizePx);
  if (Number.isFinite(layerStyle.fontWeight)) text.fontWeight = Number(layerStyle.fontWeight);

  style.shape = shape;
  style.text = text;
  setNodeLexicalState(
    draftNode,
    updateLexicalStateTextMarks(getNodeLexicalState(draftNode), (marks) => {
      marks.color = layerStyle.textColor;
      if (Number.isFinite(layerStyle.fontSizePx)) marks.fontSize = Number(layerStyle.fontSizePx);
      if (Number.isFinite(layerStyle.fontWeight)) {
        if (Number(layerStyle.fontWeight) >= 700) marks.bold = true;
        else delete marks.bold;
      }
    })
  );
}

function createColorSchemeCommand(key: MindColorSchemeKey): Command | null {
  const activeMind = getActiveMind(props.doc);
  const nodes = activeMind?.nodes ?? {};
  const nodeIds = Object.keys(nodes);
  if (!props.doc || !nodeIds.length) return null;

  const scheme = getMindColorScheme(key);
  const previousSchemeKey = resolveMindDocumentColorSchemeKey(props.doc);
  const branchIndexByNodeId = buildColorSchemeBranchIndexMap();
  const selection = snapshotSelection();
  const nodeCommand = createBatchNodePresentationCommand(nodeIds, {
    name: 'ApplyMindColorSchemeCommand',
    mutationReason: 'mind-color-scheme',
    includeStyle: true,
    includeLexical: true,
    ensureVisible: false,
    updateDraftNode: (draftNode, nodeId) => {
      applyColorSchemeStyleToDraftNode(
        draftNode,
        getMindNodeRole(props.doc, nodeId),
        scheme,
        branchIndexByNodeId.get(nodeId) ?? null
      );
    },
  });

  if (!nodeCommand) return null;

  const setDocSchemeKey = (nextKey: MindColorSchemeKey) => {
    if (!props.doc) return;
    if (!props.doc.manifest || typeof props.doc.manifest !== 'object') {
      props.doc.manifest = {};
    }
    props.doc.manifest.colorSchemeKey = nextKey;
    clearMindNodeStyleCache();
  };

  return {
    name: 'ApplyMindColorSchemeCommand',
    do: () => {
      setDocSchemeKey(scheme.key);
      nodeCommand.do();
      setSelection(selection.ids, selection.primaryId);
      scheduleStylePanelSync();
    },
    undo: () => {
      setDocSchemeKey(previousSchemeKey);
      nodeCommand.undo();
      setSelection(selection.ids, selection.primaryId);
      scheduleStylePanelSync();
    },
    redo: () => {
      setDocSchemeKey(scheme.key);
      nodeCommand.redo();
      setSelection(selection.ids, selection.primaryId);
      scheduleStylePanelSync();
    },
  };
}

function onColorSchemeSelect(key: MindColorSchemeKey) {
  executeCommand(createColorSchemeCommand(key));
  focusViewportElementWithoutScroll();
}

function createEdgeStyleCommand(nextStyle: MindBranchEdgeStyle): Command | null {
  if (!props.doc) return null;
  const previousStyle = resolveMindEdgeStyle(props.doc);
  if (previousStyle === nextStyle) return null;
  const applyStyle = (style: MindBranchEdgeStyle, reason: string) => {
    setMindEdgeStyle(props.doc, style);
    void applyDocumentMutation(reason, { forceFullEdgeRebuild: true });
  };
  return {
    name: 'ChangeEdgeStyleCommand',
    do: () => applyStyle(nextStyle, 'history:edge-style'),
    undo: () => applyStyle(previousStyle, 'history:undo-edge-style'),
    redo: () => applyStyle(nextStyle, 'history:redo-edge-style'),
  };
}

function onEdgeStyleSelect(style: MindBranchEdgeStyle) {
  const command = createEdgeStyleCommand(style);
  if (command) executeCommand(command);
  focusViewportElementWithoutScroll();
}

function normalizeInlineMarks(marks: RichTextMarks | undefined) {
  if (!marks) return undefined;
  const nextMarks = { ...marks };
  for (const key of Object.keys(nextMarks) as Array<keyof RichTextMarks>) {
    if (nextMarks[key] == null || nextMarks[key] === false) delete nextMarks[key];
  }
  return Object.keys(nextMarks).length ? nextMarks : undefined;
}

function applyMarksToAllInlines(doc: RichTextDocument, updater: (marks: RichTextMarks) => void) {
  for (const block of doc.blocks) {
    for (const inline of block.inlines) {
      const marks = { ...(inline.marks ?? {}) };
      updater(marks);
      inline.marks = normalizeInlineMarks(marks);
    }
  }
}

function applyBooleanMarkToAllInlines(doc: RichTextDocument, key: 'bold' | 'italic' | 'underline' | 'strike', enabled: boolean) {
  applyMarksToAllInlines(doc, (marks) => {
    if (enabled) marks[key] = true;
    else delete marks[key];
  });
}

function applyValueMarkToAllInlines<K extends 'fontFamily' | 'fontSize' | 'color'>(
  doc: RichTextDocument,
  key: K,
  value: NonNullable<RichTextMarks[K]>
) {
  applyMarksToAllInlines(doc, (marks) => {
    marks[key] = value;
  });
}

async function applyShapeStyleToSelectedNodes(
  reason: string,
  updater: (shape: Record<string, any>, nodeId: string) => void
) {
  if (editingSession.value || !hasSelectedNodes.value) return;
  executeCommand(
    createBatchNodePresentationCommand(collectMarkerTargetNodeIds(), {
      name: 'BatchUpdateNodeShapeStyleCommand',
      mutationReason: reason,
      includeStyle: true,
      updateDraftNode: (draftNode, nodeId) => {
        const style = ensureNodeStyleContainers(draftNode);
        const shape = { ...(style.shape ?? {}) };
        updater(shape, nodeId);
        style.shape = shape;
      },
    })
  );
}

function withActiveLexicalRangeSelection(
  mutator: (selection: NonNullable<ReturnType<typeof $getSelection>>) => void,
  options?: { allowCollapsed?: boolean }
) {
  if (!editingSession.value) return false;
  let applied = false;
  lexicalEditorManager.getActiveEditor().update(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return;
    if (!options?.allowCollapsed && selection.isCollapsed()) return;
    applied = true;
    mutator(selection);
  });
  return applied;
}

function isTransparentColorValue(color: string | null | undefined) {
  if (!color) return false;
  const normalized = color.replace(/\s+/g, '').toLowerCase();
  return normalized === 'transparent' || normalized === 'rgba(0,0,0,0)' || normalized === 'rgba(255,255,255,0)';
}

function parseHexColor(color: string | null | undefined) {
  if (typeof color !== 'string') return null;
  const normalized = color.trim();
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(normalized);
  if (!match) return null;
  const raw = match[1].length === 3
    ? match[1].split('').map((char) => `${char}${char}`).join('')
    : match[1];
  return {
    r: Number.parseInt(raw.slice(0, 2), 16),
    g: Number.parseInt(raw.slice(2, 4), 16),
    b: Number.parseInt(raw.slice(4, 6), 16),
  };
}

function isAchromaticHexColor(color: string | null | undefined) {
  const rgb = parseHexColor(color);
  if (!rgb) return false;
  const max = Math.max(rgb.r, rgb.g, rgb.b);
  const min = Math.min(rgb.r, rgb.g, rgb.b);
  return max - min < 6 || max < 12 || min > 243;
}

function getSliderColorModel(color: string | null | undefined) {
  if (!color || isTransparentColorValue(color) || isAchromaticHexColor(color)) return '#ef4444';
  return color;
}

function normalizePickerColorValue(value: AcceptableValue | undefined) {
  return typeof value === 'string' ? value : null;
}

function isSameSwatchColor(a: string | null | undefined, b: string | null | undefined) {
  const norm = (v: string | null | undefined) => (v ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!norm(a) || !norm(b)) return false;
  if (isTransparentColorValue(a) && isTransparentColorValue(b)) return true;
  return norm(a) === norm(b);
}

function getColorSwatchStyle(color: string | null | undefined): CSSProperties {
  if (isTransparentColorValue(color)) {
    return {
      backgroundColor: '#ffffff',
      backgroundImage:
        'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
      backgroundSize: '8px 8px',
      backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0px',
    };
  }
  return { backgroundColor: color || '#ffffff' };
}

function getActiveLexicalToggleState(key: StyleTextToggleKey) {
  if (!editingSession.value) return textToggleState.value[key];
  let enabled = textToggleState.value[key];
  lexicalEditorManager.getActiveEditor().getEditorState().read(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return;
    enabled = selection.hasFormat(key === 'strike' ? 'strikethrough' : key);
  });
  return enabled;
}

async function applyTextStyleToSelectedNodes(
  reason: string,
  nonEditingUpdater: (lexicalState: SerializedLexicalEditorState, node: any) => SerializedLexicalEditorState,
  editingUpdater?: (selection: NonNullable<ReturnType<typeof $getSelection>>) => void,
  editingOptions?: { allowCollapsed?: boolean }
) {
  if (editingSession.value) {
    if (!editingUpdater) return;
    withActiveLexicalRangeSelection(editingUpdater, editingOptions);
    return;
  }
  if (!hasSelectedNodes.value) return;
  executeCommand(
    createBatchNodePresentationCommand(collectMarkerTargetNodeIds(), {
      name: 'BatchUpdateNodeTextStyleCommand',
      mutationReason: reason,
      includeStyle: true,
      includeLexical: true,
      updateDraftNode: (draftNode) => {
        const style = ensureNodeStyleContainers(draftNode);
        const lexicalState = getNodeLexicalState(draftNode);
        const textStyle = { ...(style.text ?? {}) };
        const nextLexicalState = nonEditingUpdater(lexicalState, textStyle);
        setNodeLexicalState(draftNode, nextLexicalState);
        style.text = textStyle;
      },
    })
  );
}

async function onFillPresetSelect(key: StyleFillPresetKey) {
  await applyShapeStyleToSelectedNodes('node-style-fill-preset', (shape) => {
    shape.fillPreset = mapFillPresetKeyToNodePreset(key);
  });
}

async function onFillColorSelect(value: AcceptableValue) {
  const color = normalizePickerColorValue(value);
  if (!color) return;
  await applyShapeStyleToSelectedNodes('node-style-fill-color', (shape) => {
    shape.fill = color;
  });
}

async function onBorderPresetSelect(key: StyleBorderPresetKey) {
  await applyShapeStyleToSelectedNodes('node-style-border-preset', (shape) => {
    shape.borderPreset = mapBorderPresetKeyToNodePreset(key);
  });
}

async function onBorderColorSelect(value: AcceptableValue) {
  const color = normalizePickerColorValue(value);
  if (!color) return;
  await applyShapeStyleToSelectedNodes('node-style-border-color', (shape) => {
    shape.stroke = color;
  });
}

async function onBorderWidthSelect(key: StyleBorderWidthKey) {
  await applyShapeStyleToSelectedNodes('node-style-border-width', (shape) => {
    shape.strokeWidthPx = mapBorderWidthKeyToStrokeWidth(key);
  });
}

async function onFontFamilySelect(key: StyleFontKey) {
  if (editingSession.value) return;
  const option = styleFontOptions.value.find((item) => item.key === key);
  if (!option) return;
  if (option.status === 'failed') {
    await retryMindFontDownload(key);
    return;
  }
  if (option.status !== 'ready') return;
  await applyTextStyleToSelectedNodes(
    'node-style-font-family',
    (lexicalState, textStyle) => {
      textStyle.fontFamily = option.fontFamily;
      return updateLexicalStateTextMarks(lexicalState, (marks) => {
        marks.fontFamily = option.fontFamily;
      });
    },
    (selection) => {
      $patchStyleText(selection, { 'font-family': option.fontFamily });
      selectedFontKey.value = key;
    }
  );
  scheduleStylePanelSync();
  focusViewportElementWithoutScroll();
}

async function onFontSizeSelect(size: number) {
  if (editingSession.value) return;
  await applyTextStyleToSelectedNodes(
    'node-style-font-size',
    (lexicalState, textStyle) => {
      textStyle.fontSizePx = size;
      return updateLexicalStateTextMarks(lexicalState, (marks) => {
        marks.fontSize = size;
      });
    },
    (selection) => {
      const displaySize = Math.max(0.0001, Number((size / editingBaseFontSizePx.value).toFixed(4)));
      $patchStyleText(selection, { 'font-size': `${displaySize}em` });
      selectedFontSize.value = resolveFontSizeValue(size);
    }
  );
}

async function onTextColorSelect(value: AcceptableValue) {
  const color = normalizePickerColorValue(value);
  if (!color) return;
  await applyTextStyleToSelectedNodes(
    'node-style-text-color',
    (lexicalState, textStyle) => {
      textStyle.color = color;
      return updateLexicalStateTextMarks(lexicalState, (marks) => {
        marks.color = color;
      });
    },
    (selection) => {
      $patchStyleText(selection, { color });
      selectedTextColor.value = color;
    }
  );
}

async function onTextToggleClick(key: StyleTextToggleKey) {
  const currentValue = textToggleState.value[key];
  const nextValue = !currentValue;
  if (editingSession.value) {
    if (key === 'bold' || key === 'italic') {
      lexicalEditorManager.getActiveEditor().update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        if (selection.isCollapsed()) {
          const hasFormat = selection.hasFormat(key);
          if (hasFormat !== nextValue) selection.formatText(key);
          return;
        }
        $forEachSelectedTextNode((node) => {
          const hasFormat = node.hasFormat(key);
          if (nextValue && !hasFormat) node.toggleFormat(key);
          if (!nextValue && hasFormat) node.toggleFormat(key);
        });
      });
    } else {
      lexicalEditorManager
        .getActiveEditor()
        .dispatchCommand(FORMAT_TEXT_COMMAND, key === 'strike' ? 'strikethrough' : key);
    }
    setTextToggleLocally(key, nextValue);
    return;
  }
  await applyTextStyleToSelectedNodes(
    `node-style-text-${key}`,
    (lexicalState, textStyle) => {
      if (key === 'bold') textStyle.fontWeight = nextValue ? 700 : 400;
      if (key === 'italic') textStyle.fontStyle = nextValue ? 'italic' : 'normal';
      return updateLexicalStateTextMarks(lexicalState, (marks) => {
        if (nextValue) marks[key] = true;
        else delete marks[key];
      });
    }
  );
}

async function onTextAlignSelect(key: StyleTextAlignKey) {
  await applyTextStyleToSelectedNodes(
    'node-style-text-align',
    (lexicalState, textStyle) => {
      textStyle.textAlign = key;
      return updateLexicalStateBlockAlign(lexicalState, key);
    },
    () => {
      lexicalEditorManager.getActiveEditor().dispatchCommand(FORMAT_ELEMENT_COMMAND, key);
      selectedTextAlign.value = key;
    }
  );
}

async function applyMarkerToSelectedNodes(markerKey: string) {
  if (!hasSelectedNodes.value) return;
  executeCommand(
    createBatchNodePresentationCommand(collectMarkerTargetNodeIds(), {
      name: 'BatchApplyNodeMarkerCommand',
      mutationReason: 'node-apply-marker',
      includeMarkers: true,
      ensureVisible: false,
      preserveRootAnchors: true,
      updateDraftNode: (draftNode) => {
        upsertNodeMarker(draftNode, markerKey);
      },
    })
  );
}

async function onMarkerTileClick(markerKey: string) {
  if (!hasSelectedNodes.value) return;
  executeCommand(
    createBatchNodePresentationCommand(collectMarkerTargetNodeIds(), {
      name: isMarkerDeleteMode.value ? 'BatchRemoveNodeMarkerCommand' : 'BatchApplyNodeMarkerCommand',
      mutationReason: isMarkerDeleteMode.value ? 'node-remove-marker' : 'node-apply-marker',
      includeMarkers: true,
      ensureVisible: false,
      preserveRootAnchors: true,
      updateDraftNode: (draftNode) => {
        if (isMarkerDeleteMode.value) removeNodeMarker(draftNode, markerKey);
        else upsertNodeMarker(draftNode, markerKey);
      },
    })
  );
}

function collectContextMarkerDeleteTargetNodeIds(fallbackNodeId: string) {
  const nodes = getMindNodes();
  if (!nodes) return [];
  const selectedNodeIds = Array.from(selectedIds.value).filter((nodeId) => !!nodes[nodeId]);
  if (selectedNodeIds.length) return selectedNodeIds;
  return nodes[fallbackNodeId] ? [fallbackNodeId] : [];
}

function deleteContextMarker(markerKey: string, fallbackNodeId: string) {
  executeCommand(
    createBatchNodePresentationCommand(collectContextMarkerDeleteTargetNodeIds(fallbackNodeId), {
      name: 'BatchRemoveNodeMarkerCommand',
      mutationReason: 'node-remove-marker',
      includeMarkers: true,
      ensureVisible: false,
      preserveRootAnchors: true,
      updateDraftNode: (draftNode) => {
        removeNodeMarker(draftNode, markerKey);
      },
    })
  );
}

async function clearSelectedNodeMarkers() {
  if (!hasSelectedNodes.value) return;
  executeCommand(
    createBatchNodePresentationCommand(collectMarkerTargetNodeIds(), {
      name: 'BatchClearNodeMarkersCommand',
      mutationReason: 'node-clear-markers',
      includeMarkers: true,
      ensureVisible: false,
      preserveRootAnchors: true,
      updateDraftNode: (draftNode) => {
        clearNodeMarkers(draftNode);
      },
    })
  );
}

function setCanvasCursor(cursor: string) {
  const canvas = canvasRef.value;
  if (!canvas) return;
  canvas.style.cursor = cursor;
}

function clearCollapseTagHideTimer() {
  if (collapseTagHideTimer != null) window.clearTimeout(collapseTagHideTimer);
  collapseTagHideTimer = null;
}

function keepCollapseTagVisible(nodeId: string | null) {
  clearCollapseTagHideTimer();
  collapseTagStickyNodeId.value = nodeId;
}

function scheduleCollapseTagHide() {
  clearCollapseTagHideTimer();
  if (!collapseTagStickyNodeId.value) return;
  collapseTagHideTimer = window.setTimeout(() => {
    collapseTagHideTimer = null;
    collapseTagStickyNodeId.value = null;
    requestRender();
  }, 140);
}

function updateImageCursor(
  screenX: number,
  screenY: number,
  target: ReturnType<typeof getPrimarySelectedImageTarget> = getPrimarySelectedImageTarget(screenX, screenY)
) {
  const current = imageInteraction.value;
  if (current?.resizing && current.handle) {
    setCanvasCursor(getResizeCursor(current.handle));
    return;
  }
  if (!target) {
    setCanvasCursor('');
    return;
  }
  if (target.handle && current?.nodeId === target.nodeId && current.selected) {
    setCanvasCursor(getResizeCursor(target.handle));
    return;
  }
  setCanvasCursor('pointer');
}

function clearImageInteraction(reason: string) {
  const current = imageInteraction.value;
  if (!current) return;
  if (current.pointerId != null) releasePointer(current.pointerId, reason);
  imageInteraction.value = null;
  setCanvasCursor('');
}

function upsertImageInteraction(patch: Partial<ImageInteractionState> & Pick<ImageInteractionState, 'nodeId'>) {
  const current = imageInteraction.value;
  const base = current?.nodeId === patch.nodeId
    ? current
    : {
      nodeId: patch.nodeId,
      hovered: false,
      selected: false,
      resizing: false,
      handle: null,
      pointerId: null,
      startPointer: { xScreen: 0, yScreen: 0 },
      startSize: { w: 0, h: 0 },
      previewSize: null,
    } satisfies ImageInteractionState;
  imageInteraction.value = { ...base, ...patch };
}

function getPrimarySelectedImageTarget(screenX: number, screenY: number) {
  if (editingSession.value) return null;
  const nodeId = getPrimarySelectedId();
  if (!nodeId || !selectedIds.value.has(nodeId)) return null;
  const baseImageRect = getNodeImageRect(nodeId);
  if (!baseImageRect) return null;
  const gapWorld = IMAGE_OUTLINE_GAP_PX / Math.max(camera.value.scale, 0.0001);
  const imageRect =
    imageInteraction.value?.nodeId === nodeId && imageInteraction.value.selected
      ? inflateImageWorldRect(baseImageRect, gapWorld)
      : baseImageRect;
  if (!imageRect) return null;
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const handle =
    imageInteraction.value?.nodeId === nodeId && imageInteraction.value.selected
      ? hitTestImageHandle(worldPoint.x, worldPoint.y, imageRect, camera.value.scale)
      : null;
  if (handle) return { nodeId, imageRect, handle };
  if (!pointInImageWorldRect(worldPoint.x, worldPoint.y, imageRect)) return null;
  return { nodeId, imageRect, handle: null as ImageResizeHandle | null };
}

function updateImageHover(screenX: number, screenY: number) {
  if (collapseTagHoverNodeId.value) {
    setCanvasCursor('pointer');
    const current = imageInteraction.value;
    if (current?.hovered && !current.resizing) {
      imageInteraction.value = { ...current, hovered: false };
      requestRender();
    }
    return;
  }
  if (editingSession.value) {
    setCanvasCursor('');
    return;
  }
  if (imageInteraction.value?.resizing) return;
  const target = getPrimarySelectedImageTarget(screenX, screenY);
  const current = imageInteraction.value;
  if (!target) {
    updateImageCursor(screenX, screenY, null);
    if (!current) return;
    if (current.selected) {
      if (!current.hovered) return;
      imageInteraction.value = { ...current, hovered: false };
      requestRender();
      return;
    }
    imageInteraction.value = null;
    requestRender();
    return;
  }
  updateImageCursor(screenX, screenY, target);
  const nextSelected = current?.nodeId === target.nodeId ? current.selected : false;
  const nextPreviewSize = current?.nodeId === target.nodeId ? current.previewSize : null;
  const nextStartPointer =
    current?.nodeId === target.nodeId ? current.startPointer : { xScreen: 0, yScreen: 0 };
  const nextStartSize =
    current?.nodeId === target.nodeId ? current.startSize : { w: 0, h: 0 };
  if (
    current?.nodeId === target.nodeId &&
    current.hovered &&
    current.selected === nextSelected &&
    !current.resizing &&
    current.handle == null &&
    current.pointerId == null &&
    current.previewSize === nextPreviewSize &&
    current.startPointer === nextStartPointer &&
    current.startSize === nextStartSize
  ) {
    return;
  }
  upsertImageInteraction({
    nodeId: target.nodeId,
    hovered: true,
    selected: nextSelected,
    resizing: false,
    handle: null,
    pointerId: null,
    previewSize: nextPreviewSize,
    startPointer: nextStartPointer,
    startSize: nextStartSize,
  });
  requestRender();
}

function startImageResize(nodeId: string, handle: ImageResizeHandle, pointerId: number, screenX: number, screenY: number) {
  const startSize = getNodeImageDisplaySize(nodeId);
  if (!startSize) return;
  capturePointer(pointerId, 'image-resize');
  setCanvasCursor(getResizeCursor(handle));
  upsertImageInteraction({
    nodeId,
    hovered: true,
    selected: true,
    resizing: true,
    handle,
    pointerId,
    startPointer: { xScreen: screenX, yScreen: screenY },
    startSize,
    previewSize: { ...startSize },
  });
  requestRender();
}

function updateImageResizePreview(screenX: number, screenY: number) {
  const current = imageInteraction.value;
  if (!current?.resizing || !current.handle) return;
  imageInteraction.value = {
    ...current,
    hovered: true,
    previewSize: computeImagePreviewSize({
      handle: current.handle,
      startSize: current.startSize,
      deltaScreenX: screenX - current.startPointer.xScreen,
      deltaScreenY: screenY - current.startPointer.yScreen,
      cameraScale: camera.value.scale,
    }),
  };
  requestRender();
}

function finishImageResize(commit: boolean, reason: string) {
  const current = imageInteraction.value;
  if (!current) return;
  const nodeId = current.nodeId;
  const previewSize = current.previewSize;
  clearImageInteraction(reason);
  if (!commit || !previewSize) {
    requestRender();
    return;
  }
  const node = getNodeById(nodeId);
  const image = getNodeImage(node);
  if (!node || !image) {
    requestRender();
    return;
  }
  const clampedSize = clampImageSize(previewSize);
  const nextWidth = Math.round(clampedSize.w);
  const nextHeight = Math.round(clampedSize.h);
  if (image.width === nextWidth && image.height === nextHeight) {
    upsertImageInteraction({
      nodeId,
      hovered: false,
      selected: true,
      resizing: false,
      handle: null,
      pointerId: null,
      startPointer: { xScreen: 0, yScreen: 0 },
      startSize: { w: nextWidth, h: nextHeight },
      previewSize: null,
    });
    requestRender();
    return;
  }
  executeCommand(
    createSetNodeImageSizeCommand(
      {
        getNodes: getMindNodes,
        setSelection,
        applyMutation: applyDocumentMutation,
      },
      {
        nodeId,
        beforeSize: { width: image.width, height: image.height },
        afterSize: { width: nextWidth, height: nextHeight },
        previousSelection: snapshotSelection(),
        nextSelection: { ids: [nodeId], primaryId: nodeId },
      }
    )
  );
  upsertImageInteraction({
    nodeId,
    hovered: false,
    selected: true,
    resizing: false,
    handle: null,
    pointerId: null,
    startPointer: { xScreen: 0, yScreen: 0 },
    startSize: { w: nextWidth, h: nextHeight },
    previewSize: null,
  });
}

function getSelectedImageNodeId() {
  if (allImagesSelected.value) return null;
  const current = imageInteraction.value;
  if (!current?.selected || current.resizing) return null;
  const node = getNodeById(current.nodeId);
  if (!getNodeImage(node)) return null;
  return current.nodeId;
}

function getAllSelectedImageNodeIds() {
  if (!allImagesSelected.value) return [];
  return getSelectedNodeIds().filter((nodeId) => !!getNodeImage(getNodeById(nodeId)));
}

function createDeleteSelectedImageCommand(
  nodeId: string,
  selectionSnapshot?: { previousSelection: SelectionSnapshot; nextSelection: SelectionSnapshot }
): Command | null {
  const node = getNodeById(nodeId);
  const beforeImage = cloneNodeImage(getNodeImage(node));
  if (!node || !beforeImage) return null;
  return createSetNodeImageCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      applyMutation: applyDocumentMutation,
    },
    {
      nodeId,
      beforeImage,
      afterImage: null,
      previousSelection: selectionSnapshot?.previousSelection ?? snapshotSelection(),
      nextSelection: selectionSnapshot?.nextSelection ?? { ids: [nodeId], primaryId: nodeId },
    }
  );
}

function createDeleteSelectedImagesCommand(nodeIds: string[]): Command | null {
  if (!nodeIds.length) return null;
  const previousSelection = snapshotSelection();
  const nextSelection = previousSelection;
  const command = createCommandSequence(
    'DeleteSelectedImagesCommand',
    nodeIds.map((nodeId) =>
      createDeleteSelectedImageCommand(nodeId, {
        previousSelection,
        nextSelection,
      })
    )
  );
  if (!command) return null;
  const hasImages = nodeIds.length > 0;
  return {
    name: 'DeleteSelectedImagesCommand',
    do: () => {
      command.do();
      clearImageInteraction('delete-selected-images');
      allImagesSelected.value = false;
    },
    undo: () => {
      command.undo();
      allImagesSelected.value = hasImages;
    },
    redo: () => {
      command.redo();
      clearImageInteraction('redo-delete-selected-images');
      allImagesSelected.value = false;
    },
  };
}

function deleteSelectedImage() {
  const selectedImageNodeIds = getAllSelectedImageNodeIds();
  if (selectedImageNodeIds.length) {
    const command = createDeleteSelectedImagesCommand(selectedImageNodeIds);
    if (!command) return false;
    stopEditingSession();
    executeCommand(command);
    return true;
  }
  const nodeId = getSelectedImageNodeId();
  if (!nodeId) return false;
  const command = createDeleteSelectedImageCommand(nodeId);
  if (!command) return false;
  clearImageInteraction('delete-selected-image');
  stopEditingSession();
  executeCommand(command);
  return true;
}

async function copyNodeImageToSystemClipboard(nodeId: string) {
  const image = getNodeImage(getNodeById(nodeId));
  if (!image?.src) return false;
  const resolveImageBlob = async () => {
    if (image.src.startsWith('data:')) {
      const commaIndex = image.src.indexOf(',');
      if (commaIndex < 0) return null;
      const header = image.src.slice(0, commaIndex);
      const mimeMatch = header.match(/^data:([^;]+)(;base64)?$/i);
      const mime = mimeMatch?.[1] || image.mime || 'image/png';
      const encoded = image.src.slice(commaIndex + 1);
      const binary = header.includes(';base64') ? atob(encoded) : decodeURIComponent(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      return new Blob([bytes], { type: mime });
    }
    const response = await fetch(image.src);
    return response.blob();
  };
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      const blob = await resolveImageBlob();
      if (!blob) return false;
      const mime = blob.type || image.mime || 'image/png';
      await navigator.clipboard.write([new ClipboardItem({ [mime]: blob })]);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function copySelectedImageToClipboard() {
  const nodeId = getSelectedImageNodeId();
  if (!nodeId) return false;
  const ok = await copyNodeImageToSystemClipboard(nodeId);
  if (ok) window.$toast?.({ title: '已复制图片到剪贴板', type: 'success' });
  return ok;
}

async function saveSelectedImageAs(targetNodeId?: string | null) {
  const nodeId = targetNodeId ?? getSelectedImageNodeId();
  if (!nodeId) return false;
  const node = getNodeById(nodeId);
  const image = getNodeImage(node);
  if (!image?.src) return false;
  try {
    let bytes: Uint8Array;
    if (image.src.startsWith('data:')) {
      const commaIdx = image.src.indexOf(',');
      if (commaIdx < 0) return false;
      const header = image.src.slice(0, commaIdx);
      const encoded = image.src.slice(commaIdx + 1);
      const binary = header.includes(';base64') ? atob(encoded) : decodeURIComponent(encoded);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    } else {
      const resp = await fetch(image.src);
      bytes = new Uint8Array(await resp.arrayBuffer());
    }
    const baseTitle = (getNodePlainText(node) || 'mind-image').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
    const ext = image.mime?.includes('jpeg') || image.mime?.includes('jpg')
      ? 'jpg'
      : image.mime?.includes('webp')
        ? 'webp'
        : image.mime?.includes('gif')
          ? 'gif'
          : 'png';
    if (typeof window.electronAPI?.amind?.exportPngDialog === 'function') {
      const result = await window.electronAPI.amind.exportPngDialog({
        defaultPath: `${baseTitle}.${ext}`,
        bytes,
      });
      if (result?.filePath) {
        window.$toast?.({ title: '图片已另存为本地文件', type: 'success' });
        return true;
      }
      return false;
    }
    const blob = new Blob([Uint8Array.from(bytes)], { type: image.mime || 'image/png' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseTitle}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  } catch (error) {
    console.error('[mind-save-image]', error);
    window.$toast?.({ title: '另存图片失败', type: 'error' });
    return false;
  }
}

function resetSelectedImageSize(targetNodeId?: string | null) {
  const nodeId = targetNodeId ?? getSelectedImageNodeId();
  if (!nodeId) return false;
  const node = getNodeById(nodeId);
  const image = getNodeImage(node);
  if (!node || !image) return false;
  const naturalW = Math.max(1, image.naturalWidth || image.width);
  const naturalH = Math.max(1, image.naturalHeight || image.height);
  const maxDim = Math.max(naturalW, naturalH);
  const scale = maxDim > 480 ? 480 / maxDim : 1;
  const clamped = clampImageSize({
    w: Math.max(1, Math.round(naturalW * scale)),
    h: Math.max(1, Math.round(naturalH * scale)),
  });
  if (Math.round(image.width) === Math.round(clamped.w) && Math.round(image.height) === Math.round(clamped.h)) {
    return true;
  }
  const afterImage: NonNullable<MindNodeImage> = {
    ...cloneNodeImage(image)!,
    width: clamped.w,
    height: clamped.h,
  };
  executeCommand(
    createSetNodeImageCommand(
      {
        getNodes: getMindNodes,
        setSelection,
        applyMutation: applyDocumentMutation,
      },
      {
        nodeId,
        beforeImage: cloneNodeImage(image),
        afterImage,
        previousSelection: snapshotSelection(),
        nextSelection: { ids: [nodeId], primaryId: nodeId },
      }
    )
  );
  clearImageInteraction('reset-image-size');
  return true;
}

function triggerLocalImagePicker(targetNodeIds: string[]) {
  if (!targetNodeIds.length) return;
  localImagePendingTargetIds.value = [...targetNodeIds];
  if (localImageInputRef.value) {
    localImageInputRef.value.value = '';
    localImageInputRef.value.click();
  }
}

async function onLocalImageFileChange(event: Event) {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0] ?? null;
  const targets = localImagePendingTargetIds.value.filter(Boolean);
  localImagePendingTargetIds.value = [];
  if (input) input.value = '';
  if (!file || !targets.length) return;
  try {
    if (editingSession.value && targets.includes(editingSession.value.nodeId)) {
      stopEditingSession();
    }
    const afterImage = await createPastedNodeImage(file);
    executeCommand(
      createCommandSequence(
        'InsertLocalImageCommand',
        targets.map((targetNodeId) => {
          const node = getNodeById(targetNodeId);
          if (!node) return null;
          return createSetNodeImageCommand(
            {
              getNodes: getMindNodes,
              setSelection,
              applyMutation: applyDocumentMutation,
            },
            {
              nodeId: targetNodeId,
              beforeImage: cloneNodeImage(getNodeImage(node)),
              afterImage: cloneNodeImage(afterImage),
              previousSelection: snapshotSelection(),
              nextSelection: { ids: [targetNodeId], primaryId: targetNodeId },
            }
          );
        })
      )
    );
  } catch (error) {
    console.error('[mind-insert-local-image]', error);
    window.$toast?.({ title: '插入本地图片失败', type: 'error' });
  }
}

const accessoryPopoverNodeTitle = computed(() => {
  const node = getNodeById(accessoryPopover.value.nodeId);
  return node ? getNodePlainText(node) || '未命名主题' : '';
});

const accessoryPopoverInitialValue = computed(() => {
  const node = getNodeById(accessoryPopover.value.nodeId);
  if (!node) return '';
  return accessoryPopover.value.mode === 'note' ? getNodeNote(node) : getNodeHref(node);
});

const hoveredAccessoryTooltipStyle = computed<CSSProperties>(() => {
  const info = hoveredAccessory.value;
  if (!info) return { display: 'none' };
  const left = Math.max(12, Math.min(info.screenX + 12, Math.max(12, viewportW.value - 290)));
  const top = Math.max(12, Math.min(info.screenY + 14, Math.max(12, viewportH.value - 130)));
  return {
    left: `${left}px`,
    top: `${top}px`,
  };
});

function openNodeExternalLink(url: string) {
  const safeUrl = url?.trim();
  if (!safeUrl || !/^(https?:\/\/|mailto:)/i.test(safeUrl)) return;
  if (typeof window.electronAPI?.openExternal === 'function') {
    window.electronAPI.openExternal(safeUrl);
    return;
  }
  window.open(safeUrl, '_blank', 'noopener,noreferrer');
}

function openAccessoryPopoverForNode(nodeId: string, mode: 'note' | 'link', anchor?: { x: number; y: number }) {
  const node = getNodeById(nodeId);
  if (!node) return;
  if (editingSession.value) commitEditingSession();
  let anchorX = anchor?.x ?? 200;
  let anchorY = anchor?.y ?? 160;
  if (!anchor) {
    const worldRect = worldBoxes.value.get(nodeId);
    const canvasRect = canvasRef.value?.getBoundingClientRect();
    if (worldRect && canvasRect) {
      const bottomRight = worldToScreen(camera.value, worldRect.x2, worldRect.y2);
      anchorX = canvasRect.left + bottomRight.x - 120;
      anchorY = canvasRect.top + bottomRight.y + 8;
    }
  }
  hoveredAccessory.value = null;
  accessoryPopover.value = {
    visible: true,
    mode,
    nodeId,
    anchorX,
    anchorY,
  };
}

function closeAccessoryPopover() {
  accessoryPopover.value = {
    ...accessoryPopover.value,
    visible: false,
  };
  focusViewportWithoutScroll();
}

function createUpdateNodeNoteCommand(nodeId: string, nextNote: string): Command | null {
  const node = getNodeById(nodeId);
  if (!node) return null;
  const beforeNote = getNodeNote(node);
  const afterNote = nextNote.trim() ? nextNote : '';
  if (beforeNote === afterNote) return null;
  const applyValue = (value: string, reason: string) => {
    const target = getNodeById(nodeId);
    if (!target) return;
    setNodeNote(target, value);
    void applyDocumentMutation(reason, {
      ensureVisibleNodeId: nodeId,
      invalidateSubtreeHeightNodeIds: collectAncestorNodeIds(nodeId),
      forceFullEdgeRebuild: true,
    });
  };
  return {
    name: 'UpdateNodeNoteCommand',
    do: () => applyValue(afterNote, 'history:update-node-note'),
    undo: () => applyValue(beforeNote, 'history:undo-update-node-note'),
    redo: () => applyValue(afterNote, 'history:redo-update-node-note'),
  };
}

function createUpdateNodeHrefCommand(nodeId: string, nextHref: string): Command | null {
  const node = getNodeById(nodeId);
  if (!node) return null;
  const beforeHref = getNodeHref(node);
  const afterHref = nextHref.trim();
  if (beforeHref === afterHref) return null;
  const applyValue = (value: string, reason: string) => {
    const target = getNodeById(nodeId);
    if (!target) return;
    setNodeHref(target, value);
    void applyDocumentMutation(reason, {
      ensureVisibleNodeId: nodeId,
      invalidateSubtreeHeightNodeIds: collectAncestorNodeIds(nodeId),
      forceFullEdgeRebuild: true,
    });
  };
  return {
    name: 'UpdateNodeHrefCommand',
    do: () => applyValue(afterHref, 'history:update-node-href'),
    undo: () => applyValue(beforeHref, 'history:undo-update-node-href'),
    redo: () => applyValue(afterHref, 'history:redo-update-node-href'),
  };
}

function onAccessoryPopoverSave(value: string) {
  const { nodeId, mode } = accessoryPopover.value;
  closeAccessoryPopover();
  const command =
    mode === 'note'
      ? createUpdateNodeNoteCommand(nodeId, value)
      : createUpdateNodeHrefCommand(nodeId, value);
  if (command) executeCommand(command);
}

function onAccessoryPopoverClear() {
  const { nodeId, mode } = accessoryPopover.value;
  closeAccessoryPopover();
  const command =
    mode === 'note'
      ? createUpdateNodeNoteCommand(nodeId, '')
      : createUpdateNodeHrefCommand(nodeId, '');
  if (command) executeCommand(command);
}

const drillBreadcrumbItems = computed(() => {
  const targetId = drillDownRootId.value;
  if (!targetId) return [] as Array<{ nodeId: string; title: string }>;
  const nodes = getMindNodes();
  if (!nodes?.[targetId]) return [];
  const chain: Array<{ nodeId: string; title: string }> = [];
  const visited = new Set<string>();
  let currentId: string | null = targetId;
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const node = nodes[currentId];
    if (!node) break;
    chain.unshift({
      nodeId: currentId,
      title: getNodePlainText(node) || '未命名主题',
    });
    const parentInfo = parentIndexByNodeId.value.get(currentId);
    currentId = parentInfo?.parentId ?? null;
  }
  return chain;
});

function enterDrillDown(nodeId: string) {
  const nodes = getMindNodes();
  if (!nodeId || !nodes?.[nodeId]) return;
  if (editingSession.value) commitEditingSession();
  const activeMind = getActiveMind(props.doc);
  const mainRootId = activeMind?.roots?.[0]?.rootId ?? null;
  if (nodeId === mainRootId && (activeMind?.roots?.length ?? 0) <= 1) {
    exitDrillDown();
    return;
  }
  if (drillDownRootId.value === nodeId) return;
  drillDownRootId.value = nodeId;
  setSingleSelected(nodeId, { suppressRender: true });
  void redrawAllInternal('drill-down-enter', { restoreViewport: false, forceFullEdgeRebuild: true }).then(() => {
    centerNodeInViewport(nodeId);
  });
}

function exitDrillDown() {
  const previousDrillId = drillDownRootId.value;
  if (!previousDrillId) return;
  if (editingSession.value) commitEditingSession();
  drillDownRootId.value = null;
  void redrawAllInternal('drill-down-exit', { restoreViewport: false, forceFullEdgeRebuild: true }).then(() => {
    if (previousDrillId && getNodeById(previousDrillId)) {
      setSingleSelected(previousDrillId, { suppressRender: true });
      centerNodeInViewport(previousDrillId);
    }
  });
}

function toggleDrillDownOnSelection() {
  const primaryId = getPrimarySelectedId();
  if (drillDownRootId.value && (!primaryId || primaryId === drillDownRootId.value)) {
    exitDrillDown();
    return;
  }
  if (primaryId) {
    enterDrillDown(primaryId);
  }
}

function toggleShortcutsModal() {
  shortcutsModalVisible.value = !shortcutsModalVisible.value;
}

const viewMode = ref<'canvas' | 'outliner'>('canvas');
const outlinerFocusToken = ref<{ nodeId: string; seq: number } | null>(null);
let outlinerFocusSeq = 0;

function requestOutlinerFocus(nodeId: string | null) {
  if (!nodeId) return;
  outlinerFocusSeq += 1;
  outlinerFocusToken.value = { nodeId, seq: outlinerFocusSeq };
}

function setViewMode(mode: 'canvas' | 'outliner') {
  if (viewMode.value === mode) return;
  if (editingSession.value) commitEditingSession();
  viewMode.value = mode;
  emit('viewModeChange', mode);
  if (mode === 'outliner') {
    const targetId = getPrimarySelectedId() ?? getActiveMind(props.doc)?.roots?.[0]?.rootId ?? null;
    requestOutlinerFocus(targetId);
  } else {
    void nextTick(() => {
      void redrawAllInternal('outliner-switch-to-canvas', { restoreViewport: false, forceFullEdgeRebuild: true });
      focusViewportWithoutScroll();
    });
  }
}

function toggleViewMode() {
  setViewMode(viewMode.value === 'canvas' ? 'outliner' : 'canvas');
}

function onOutlinerSelectNode(nodeId: string) {
  setSingleSelected(nodeId, { suppressRender: true, suppressFocus: true });
}

function onOutlinerCommitText(payload: { nodeId: string; text: string }) {
  const node = getNodeById(payload.nodeId);
  if (!node) return;
  const beforeRichText = cloneRichText(getNodeRichText(node));
  const beforePlain = getNodePlainText(node);
  if (payload.text === beforePlain) return;
  const afterRichText = cloneRichText(richTextFromPlain(payload.text));
  const apply = (nextRichText: RichTextDocument, reason: string) => {
    const current = getNodeById(payload.nodeId);
    if (!current) return;
    setNodeRichText(current, nextRichText);
    void applyDocumentMutation(reason, {
      invalidateSubtreeHeightNodeIds: [payload.nodeId, ...collectAncestorNodeIds(payload.nodeId)],
    });
  };
  executeCommand({
    name: 'OutlinerEditTextCommand',
    do: () => apply(afterRichText, 'history:outliner-edit'),
    undo: () => apply(beforeRichText, 'history:undo-outliner-edit'),
    redo: () => apply(afterRichText, 'history:redo-outliner-edit'),
  });
}

function onOutlinerAddSiblingAfter(nodeId: string) {
  const cmd = createAddSiblingCommand(nodeId);
  if (!cmd) return;
  executeCommand(cmd);
  requestOutlinerFocus(getPrimarySelectedId());
}

function onOutlinerAddChild(nodeId: string) {
  const cmd = createAddChildCommand(nodeId);
  if (!cmd) return;
  executeCommand(cmd);
  requestOutlinerFocus(getPrimarySelectedId());
}

function onOutlinerDeleteNode(payload: { nodeId: string; fallbackFocusId: string | null }) {
  const cmd = createDeleteCommand(payload.nodeId);
  if (!cmd) return;
  executeCommand(cmd);
  requestOutlinerFocus(payload.fallbackFocusId ?? getPrimarySelectedId());
}

function isDescendantOfNode(ancestorId: string, candidateId: string): boolean {
  const nodes = getMindNodes();
  if (!nodes) return false;
  const stack = [ancestorId];
  const visited = new Set<string>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === candidateId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const ch = nodes[cur]?.children;
    if (Array.isArray(ch)) stack.push(...ch);
  }
  return false;
}

function createOutlinerReparentCommand(
  sourceNodeId: string,
  targetParentId: string,
  insertIndex: number
): Command | null {
  const nodes = getMindNodes();
  if (!nodes || !nodes[sourceNodeId] || !nodes[targetParentId]) return null;
  if (sourceNodeId === targetParentId || isDescendantOfNode(sourceNodeId, targetParentId)) return null;
  const oldInfo = findParentAndIndex(sourceNodeId);
  if (!oldInfo) return null;
  const oldParentId = oldInfo.parentId;
  const oldParentNode = nodes[oldParentId];
  const newParentNode = nodes[targetParentId];
  if (!oldParentNode || !newParentNode) return null;
  const beforeOldChildren = Array.isArray(oldParentNode.children) ? [...oldParentNode.children] : [];
  const beforeNewChildren = Array.isArray(newParentNode.children) ? [...newParentNode.children] : [];
  const beforeNewCollapsed = !!newParentNode.collapsed;

  const afterOldChildren = beforeOldChildren.filter((id) => id !== sourceNodeId);
  const afterNewChildren =
    oldParentId === targetParentId
      ? (() => {
          const list = [...afterOldChildren];
          const clamped = Math.max(0, Math.min(insertIndex, list.length));
          list.splice(clamped, 0, sourceNodeId);
          return list;
        })()
      : (() => {
          const list = [...beforeNewChildren];
          const clamped = Math.max(0, Math.min(insertIndex, list.length));
          list.splice(clamped, 0, sourceNodeId);
          return list;
        })();

  if (
    oldParentId === targetParentId &&
    beforeOldChildren.length === afterNewChildren.length &&
    beforeOldChildren.every((id, idx) => id === afterNewChildren[idx])
  ) {
    return null;
  }

  const apply = (isUndo: boolean, reason: string) => {
    const currentNodes = getMindNodes();
    if (!currentNodes) return;
    const oldP = currentNodes[oldParentId];
    const newP = currentNodes[targetParentId];
    if (!oldP || !newP) return;
    if (isUndo) {
      oldP.children = [...beforeOldChildren];
      if (oldParentId !== targetParentId) {
        newP.children = [...beforeNewChildren];
        newP.collapsed = beforeNewCollapsed;
      }
    } else {
      if (oldParentId === targetParentId) {
        oldP.children = [...afterNewChildren];
      } else {
        oldP.children = [...afterOldChildren];
        newP.children = [...afterNewChildren];
        newP.collapsed = false;
      }
    }
    setSingleSelected(sourceNodeId, { suppressRender: true, suppressFocus: true });
    void applyDocumentMutation(reason, { forceFullEdgeRebuild: true });
    requestOutlinerFocus(sourceNodeId);
  };

  return {
    name: 'OutlinerReparentNodeCommand',
    do: () => apply(false, 'history:outliner-reparent'),
    undo: () => apply(true, 'history:undo-outliner-reparent'),
    redo: () => apply(false, 'history:redo-outliner-reparent'),
  };
}

function onOutlinerIndentNode(nodeId: string) {
  const nodes = getMindNodes();
  const info = findParentAndIndex(nodeId);
  if (!nodes || !info || info.index <= 0) return;
  const parentChildren = Array.isArray(nodes[info.parentId]?.children) ? nodes[info.parentId].children : [];
  const prevSiblingId = parentChildren[info.index - 1];
  if (!prevSiblingId || !nodes[prevSiblingId]) return;
  const targetLen = Array.isArray(nodes[prevSiblingId].children) ? nodes[prevSiblingId].children.length : 0;
  const cmd = createOutlinerReparentCommand(nodeId, prevSiblingId, targetLen);
  if (cmd) executeCommand(cmd);
}

function onOutlinerOutdentNode(nodeId: string) {
  const info = findParentAndIndex(nodeId);
  if (!info) return;
  const grandParentInfo = findParentAndIndex(info.parentId);
  if (!grandParentInfo) return;
  const cmd = createOutlinerReparentCommand(nodeId, grandParentInfo.parentId, grandParentInfo.index + 1);
  if (cmd) executeCommand(cmd);
}

function onOutlinerReorderNode(payload: { nodeId: string; direction: -1 | 1 }) {
  setSingleSelected(payload.nodeId, { suppressRender: true, suppressFocus: true });
  reorderSelectedSiblings(payload.direction);
  requestOutlinerFocus(payload.nodeId);
}

function onOutlinerMoveNode(payload: {
  sourceNodeId: string;
  targetNodeId: string;
  position: 'before' | 'inside' | 'after';
}) {
  const nodes = getMindNodes();
  if (!nodes) return;
  if (payload.position === 'inside') {
    const targetLen = Array.isArray(nodes[payload.targetNodeId]?.children)
      ? nodes[payload.targetNodeId].children.length
      : 0;
    const cmd = createOutlinerReparentCommand(payload.sourceNodeId, payload.targetNodeId, targetLen);
    if (cmd) executeCommand(cmd);
    return;
  }
  const targetInfo = findParentAndIndex(payload.targetNodeId);
  if (!targetInfo) return;
  const sourceInfo = findParentAndIndex(payload.sourceNodeId);
  let insertIndex = payload.position === 'before' ? targetInfo.index : targetInfo.index + 1;
  if (sourceInfo && sourceInfo.parentId === targetInfo.parentId && sourceInfo.index < insertIndex) {
    insertIndex -= 1;
  }
  const cmd = createOutlinerReparentCommand(payload.sourceNodeId, targetInfo.parentId, insertIndex);
  if (cmd) executeCommand(cmd);
}

function onOutlinerToggleCollapse(nodeId: string) {
  void toggleNodeCollapsed(nodeId);
}

function onOutlinerEditNote(payload: { nodeId: string; x: number; y: number }) {
  openAccessoryPopoverForNode(payload.nodeId, 'note', { x: payload.x, y: payload.y });
}

function onOutlinerEditLink(payload: { nodeId: string; x: number; y: number }) {
  openAccessoryPopoverForNode(payload.nodeId, 'link', { x: payload.x, y: payload.y });
}

function onOutlinerFocusInCanvas(nodeId: string) {
  setViewMode('canvas');
  void nextTick(() => {
    setSingleSelected(nodeId);
    centerNodeInViewport(nodeId);
  });
}

const relationFocusLabelToken = ref(0);
const relationHandleDrag = ref<{
  relationId: string;
  handle: 'cp1' | 'cp2';
  pointerId: number;
  beforeCp1: { dx: number; dy: number } | null;
  beforeCp2: { dx: number; dy: number } | null;
  startPoint: { x: number; y: number };
  endPoint: { x: number; y: number };
} | null>(null);

const summaryHandleDrag = ref<{
  parentId: string;
  summaryId: string;
  summaryNodeId: string;
  handle: SummaryHandleKind;
  pointerId: number;
  beforeStart: number;
  beforeEnd: number;
  currentStart: number;
  currentEnd: number;
} | null>(null);

const selectedRelationToolbarState = computed(() => {
  relationCacheVersion.value;
  camera.value;
  const relId = selectedRelationId.value;
  if (!relId || allRelationsSelected.value || editingSession.value || relationHandleDrag.value) {
    return {
      visible: false,
      anchorX: 0,
      anchorY: 0,
      label: '',
      lineStyle: 'dashed' as MindRelationLineStyle,
      arrowMode: 'end' as MindRelationArrowMode,
      color: '#4f46e5',
      hasCustomCurve: false,
    };
  }
  const geom = relationGeoms.value.get(relId);
  if (!geom) {
    return {
      visible: false,
      anchorX: 0,
      anchorY: 0,
      label: '',
      lineStyle: 'dashed' as MindRelationLineStyle,
      arrowMode: 'end' as MindRelationArrowMode,
      color: '#4f46e5',
      hasCustomCurve: false,
    };
  }
  const screen = worldToScreen(camera.value, geom.midPoint.x, geom.midPoint.y);
  return {
    visible: true,
    anchorX: screen.x,
    anchorY: screen.y,
    label: geom.label,
    lineStyle: geom.lineStyle,
    arrowMode: geom.arrowMode,
    color: geom.color,
    hasCustomCurve: geom.hasCustomCurve,
  };
});

type RelationPropPatch = {
  label?: string;
  lineStyle?: MindRelationLineStyle;
  arrowMode?: MindRelationArrowMode;
  color?: string;
  cp1Offset?: { dx: number; dy: number } | null;
  cp2Offset?: { dx: number; dy: number } | null;
};

function snapshotRelationEditableProps(rel: any): RelationPropPatch {
  return {
    label: typeof rel?.label === 'string' ? rel.label : '',
    lineStyle: rel?.lineStyle === 'solid' || rel?.lineStyle === 'dotted' ? rel.lineStyle : 'dashed',
    arrowMode: rel?.arrowMode === 'both' || rel?.arrowMode === 'none' ? rel.arrowMode : 'end',
    color: typeof rel?.color === 'string' && rel.color.trim() ? rel.color.trim() : '#4f46e5',
    cp1Offset:
      rel?.cp1Offset && Number.isFinite(rel.cp1Offset.dx) && Number.isFinite(rel.cp1Offset.dy)
        ? { dx: rel.cp1Offset.dx, dy: rel.cp1Offset.dy }
        : null,
    cp2Offset:
      rel?.cp2Offset && Number.isFinite(rel.cp2Offset.dx) && Number.isFinite(rel.cp2Offset.dy)
        ? { dx: rel.cp2Offset.dx, dy: rel.cp2Offset.dy }
        : null,
  };
}

function applyRelationEditableProps(rel: any, patch: RelationPropPatch) {
  if (!rel) return;
  if ('label' in patch) {
    const val = (patch.label ?? '').trim();
    if (val) rel.label = val;
    else delete rel.label;
  }
  if ('lineStyle' in patch && patch.lineStyle) {
    rel.lineStyle = patch.lineStyle;
  }
  if ('arrowMode' in patch && patch.arrowMode) {
    rel.arrowMode = patch.arrowMode;
  }
  if ('color' in patch && patch.color) {
    rel.color = patch.color;
  }
  if ('cp1Offset' in patch) {
    if (patch.cp1Offset) rel.cp1Offset = { dx: patch.cp1Offset.dx, dy: patch.cp1Offset.dy };
    else delete rel.cp1Offset;
  }
  if ('cp2Offset' in patch) {
    if (patch.cp2Offset) rel.cp2Offset = { dx: patch.cp2Offset.dx, dy: patch.cp2Offset.dy };
    else delete rel.cp2Offset;
  }
}

function createUpdateRelationPropsCommand(relationId: string, patch: RelationPropPatch): Command | null {
  const rel = findRelationById(relationId);
  if (!rel) return null;
  const before = snapshotRelationEditableProps(rel);
  const after: RelationPropPatch = {
    ...before,
    ...patch,
  };
  if (JSON.stringify(before) === JSON.stringify(after)) return null;
  const apply = (state: RelationPropPatch, reason: string) => {
    const current = findRelationById(relationId);
    if (!current) return;
    applyRelationEditableProps(current, state);
    setSelectedRelation(relationId, { suppressRender: true });
    void applyDocumentMutation(reason);
  };
  return {
    name: 'UpdateRelationPropsCommand',
    do: () => apply(after, 'history:update-relation'),
    undo: () => apply(before, 'history:undo-update-relation'),
    redo: () => apply(after, 'history:redo-update-relation'),
  };
}

function onSelectedRelationUpdateLabel(label: string) {
  if (!selectedRelationId.value) return;
  const cmd = createUpdateRelationPropsCommand(selectedRelationId.value, { label });
  if (cmd) executeCommand(cmd);
}

function onSelectedRelationUpdateStyle(patch: {
  lineStyle?: MindRelationLineStyle;
  arrowMode?: MindRelationArrowMode;
  color?: string;
}) {
  if (!selectedRelationId.value) return;
  const cmd = createUpdateRelationPropsCommand(selectedRelationId.value, patch);
  if (cmd) executeCommand(cmd);
}

function onSelectedRelationResetCurve() {
  if (!selectedRelationId.value) return;
  const cmd = createUpdateRelationPropsCommand(selectedRelationId.value, { cp1Offset: null, cp2Offset: null });
  if (cmd) executeCommand(cmd);
}

function onSelectedRelationDelete() {
  if (!selectedRelationId.value) return;
  executeCommand(createDeleteRelationCommand(selectedRelationId.value));
}

function findBoundaryById(boundaryId: string): { hostNodeId: string; boundary: MindBoundaryMeta } | null {
  const nodes = getMindNodes();
  if (!nodes || !boundaryId) return null;
  for (const [nodeId, node] of Object.entries(nodes)) {
    const list = getNodeBoundaries(node);
    const hit = list.find((item) => item.id === boundaryId);
    if (hit) return { hostNodeId: nodeId, boundary: hit };
  }
  return null;
}

const selectedBoundaryToolbarState = computed(() => {
  contentRevision.value;
  camera.value;
  const bId = selectedBoundaryId.value;
  if (!bId || editingSession.value) {
    return {
      visible: false,
      anchorX: 0,
      anchorY: 0,
      title: '',
      strokeColor: '#2563eb',
      borderStyle: 'dashed' as MindBoundaryBorderStyle,
    };
  }
  const nodes = getMindNodes() ?? {};
  const resolved = collectMindBoundaryRects(nodes, worldBoxes.value).find((item) => item.boundary.id === bId);
  if (!resolved) {
    return {
      visible: false,
      anchorX: 0,
      anchorY: 0,
      title: '',
      strokeColor: '#3b82f6',
      borderStyle: 'dashed' as MindBoundaryBorderStyle,
    };
  }
  const centerWorldX = (resolved.rect.x1 + resolved.rect.x2) / 2;
  const topWorldY = resolved.rect.y1;
  const screen = worldToScreen(camera.value, centerWorldX, topWorldY);
  return {
    visible: true,
    anchorX: screen.x,
    anchorY: screen.y,
    title: resolved.boundary.title ?? '',
    strokeColor: resolved.boundary.strokeColor ?? '#3b82f6',
    borderStyle: resolved.boundary.borderStyle ?? ('dashed' as MindBoundaryBorderStyle),
  };
});

type BoundaryCreationCandidate =
  | { hostNodeId: string; scope: 'self' }
  | { hostNodeId: string; scope: 'range'; startIndex: number; endIndex: number };

function resolveBoundaryCreationCandidate(): BoundaryCreationCandidate | null {
  const nodes = getMindNodes();
  if (!nodes || !selectedIds.value.size) return null;
  const selected = Array.from(selectedIds.value).filter((id) => !!nodes[id] && !isSummaryNode(nodes[id]));
  if (!selected.length) return null;
  if (selected.length === 1) {
    return { hostNodeId: selected[0], scope: 'self' };
  }
  const normalized = normalizeSelectedTargets({ allowRoot: true, collapseToRootIfSelected: false });
  const targets = normalized.finalTargets.filter((t) => !!t.parentId && t.indexInParent >= 0 && !isSummaryNode(nodes[t.nodeId]));
  if (!targets.length) return null;
  const parentIds = new Set(targets.map((t) => t.parentId!));
  if (parentIds.size !== 1) return null;
  const hostNodeId = targets[0].parentId!;
  const indexes = targets.map((t) => t.indexInParent);
  return {
    hostNodeId,
    scope: 'range',
    startIndex: Math.min(...indexes),
    endIndex: Math.max(...indexes),
  };
}

function findMatchingBoundary(candidate: BoundaryCreationCandidate): MindBoundaryMeta | null {
  const hostNode = getMindNodes()?.[candidate.hostNodeId];
  if (!hostNode) return null;
  const existing = getNodeBoundaries(hostNode);
  if (candidate.scope === 'self') {
    return existing.find((b) => b.scope === 'self') ?? null;
  }
  return (
    existing.find(
      (b) => b.scope === 'range' && b.startIndex === candidate.startIndex && b.endIndex === candidate.endIndex
    ) ?? null
  );
}

function createAddBoundaryCommand(candidate: BoundaryCreationCandidate): Command | null {
  const nodes = getMindNodes();
  const hostNode = nodes?.[candidate.hostNodeId];
  if (!hostNode) return null;
  const beforeBoundaries = getNodeBoundaries(hostNode);
  const preset = MIND_BOUNDARY_PRESETS[beforeBoundaries.length % MIND_BOUNDARY_PRESETS.length];
  const newBoundary: MindBoundaryMeta = {
    id: createNodeId(),
    scope: candidate.scope,
    startIndex: candidate.scope === 'range' ? candidate.startIndex : 0,
    endIndex: candidate.scope === 'range' ? candidate.endIndex : 0,
    title: '',
    strokeColor: preset.strokeColor,
    fillColor: preset.fillColor,
    borderStyle: 'dashed',
  };
  const afterBoundaries = [...beforeBoundaries, newBoundary];
  const prevSelection = snapshotSelection();
  const invalidateIds = [candidate.hostNodeId, ...collectAncestorNodeIds(candidate.hostNodeId)];

  return {
    name: 'AddBoundaryCommand',
    do: () => {
      const currentHost = getMindNodes()?.[candidate.hostNodeId];
      if (!currentHost) return;
      setNodeBoundaries(currentHost, afterBoundaries);
      setSelectedBoundary(newBoundary.id, { suppressRender: true });
      void applyDocumentMutation('history:add-boundary', {
        invalidateSubtreeHeightNodeIds: invalidateIds,
      });
    },
    undo: () => {
      const currentHost = getMindNodes()?.[candidate.hostNodeId];
      if (!currentHost) return;
      setNodeBoundaries(currentHost, beforeBoundaries);
      if (selectedBoundaryId.value === newBoundary.id) {
        selectedBoundaryId.value = null;
      }
      setSelection(prevSelection.ids, prevSelection.primaryId, { suppressRender: true });
      void applyDocumentMutation('history:undo-add-boundary', {
        invalidateSubtreeHeightNodeIds: invalidateIds,
      });
    },
  };
}

function createUpdateBoundaryCommand(
  boundaryId: string,
  patch: Partial<Pick<MindBoundaryMeta, 'title' | 'strokeColor' | 'fillColor' | 'borderStyle'>>
): Command | null {
  const found = findBoundaryById(boundaryId);
  if (!found) return null;
  const { hostNodeId, boundary } = found;
  const hostNode = getMindNodes()?.[hostNodeId];
  if (!hostNode) return null;
  const beforeBoundaries = getNodeBoundaries(hostNode);
  const nextBoundary: MindBoundaryMeta = {
    ...boundary,
    ...(typeof patch.title === 'string' ? { title: patch.title.trim().slice(0, 40) } : {}),
    ...(typeof patch.strokeColor === 'string' && patch.strokeColor.trim() ? { strokeColor: patch.strokeColor.trim() } : {}),
    ...(typeof patch.fillColor === 'string' && patch.fillColor.trim() ? { fillColor: patch.fillColor.trim() } : {}),
    ...(patch.borderStyle === 'solid' || patch.borderStyle === 'dashed' ? { borderStyle: patch.borderStyle } : {}),
  };
  const unchanged =
    nextBoundary.title === boundary.title &&
    nextBoundary.strokeColor === boundary.strokeColor &&
    nextBoundary.fillColor === boundary.fillColor &&
    nextBoundary.borderStyle === boundary.borderStyle;
  if (unchanged) return null;
  const afterBoundaries = beforeBoundaries.map((item) => (item.id === boundaryId ? nextBoundary : item));
  const invalidateIds = [hostNodeId, ...collectAncestorNodeIds(hostNodeId)];

  return {
    name: 'UpdateBoundaryCommand',
    do: () => {
      const currentHost = getMindNodes()?.[hostNodeId];
      if (!currentHost) return;
      setNodeBoundaries(currentHost, afterBoundaries);
      void applyDocumentMutation('history:update-boundary', {
        invalidateSubtreeHeightNodeIds: invalidateIds,
      });
    },
    undo: () => {
      const currentHost = getMindNodes()?.[hostNodeId];
      if (!currentHost) return;
      setNodeBoundaries(currentHost, beforeBoundaries);
      void applyDocumentMutation('history:undo-update-boundary', {
        invalidateSubtreeHeightNodeIds: invalidateIds,
      });
    },
  };
}

function createDeleteBoundaryCommand(boundaryId: string): Command | null {
  const found = findBoundaryById(boundaryId);
  if (!found) return null;
  const { hostNodeId } = found;
  const hostNode = getMindNodes()?.[hostNodeId];
  if (!hostNode) return null;
  const beforeBoundaries = getNodeBoundaries(hostNode);
  const afterBoundaries = beforeBoundaries.filter((item) => item.id !== boundaryId);
  const invalidateIds = [hostNodeId, ...collectAncestorNodeIds(hostNodeId)];

  return {
    name: 'DeleteBoundaryCommand',
    do: () => {
      const currentHost = getMindNodes()?.[hostNodeId];
      if (!currentHost) return;
      setNodeBoundaries(currentHost, afterBoundaries);
      if (selectedBoundaryId.value === boundaryId) {
        selectedBoundaryId.value = null;
      }
      void applyDocumentMutation('history:delete-boundary', {
        invalidateSubtreeHeightNodeIds: invalidateIds,
      });
    },
    undo: () => {
      const currentHost = getMindNodes()?.[hostNodeId];
      if (!currentHost) return;
      setNodeBoundaries(currentHost, beforeBoundaries);
      setSelectedBoundary(boundaryId, { suppressRender: true });
      void applyDocumentMutation('history:undo-delete-boundary', {
        invalidateSubtreeHeightNodeIds: invalidateIds,
      });
    },
  };
}

function onSelectedBoundaryUpdate(
  patch: Partial<Pick<MindBoundaryMeta, 'title' | 'strokeColor' | 'fillColor' | 'borderStyle'>>
) {
  if (!selectedBoundaryId.value) return;
  const cmd = createUpdateBoundaryCommand(selectedBoundaryId.value, patch);
  if (cmd) executeCommand(cmd);
}

function onSelectedBoundaryDelete() {
  if (!selectedBoundaryId.value) return;
  const cmd = createDeleteBoundaryCommand(selectedBoundaryId.value);
  if (cmd) executeCommand(cmd);
}

function createBoundaryFromCurrentSelection() {
  const candidate = resolveBoundaryCreationCandidate();
  if (!candidate) {
    window.$toast?.({ title: '请先选中单个主题或同级连续分支以添加外框', type: 'info' });
    return false;
  }
  const existing = findMatchingBoundary(candidate);
  if (existing) {
    setSelectedBoundary(existing.id);
    boundaryFocusTitleToken.value += 1;
    return true;
  }
  const cmd = createAddBoundaryCommand(candidate);
  if (!cmd) return false;
  executeCommand(cmd);
  return true;
}

function triggerHeaderBoundaryAction() {
  return createBoundaryFromCurrentSelection();
}

function openLabelPopoverForNode(nodeId: string, anchor?: { x: number; y: number }) {
  const node = getMindNodes()?.[nodeId];
  if (!node) return;
  let anchorX = anchor?.x ?? 0;
  let anchorY = anchor?.y ?? 0;
  if (!anchor) {
    const rect = worldBoxes.value.get(nodeId);
    const canvasEl = canvasRef.value;
    if (rect && canvasEl) {
      const canvasBounds = canvasEl.getBoundingClientRect();
      const screen = worldToScreen(camera.value, rect.x1, rect.y2);
      anchorX = canvasBounds.left + screen.x;
      anchorY = canvasBounds.top + screen.y + 8;
    } else {
      anchorX = Math.round(window.innerWidth / 2 - 170);
      anchorY = Math.round(window.innerHeight / 2 - 120);
    }
  }
  labelPopover.value = {
    visible: true,
    nodeId,
    anchorX,
    anchorY,
  };
}

function closeLabelPopover() {
  labelPopover.value = { ...labelPopover.value, visible: false };
}

function onOutlinerEditLabels(payload: { nodeId: string; x: number; y: number }) {
  setSingleSelected(payload.nodeId, { suppressFocus: true });
  openLabelPopoverForNode(payload.nodeId, { x: payload.x, y: payload.y });
}

function createUpdateNodeLabelsCommand(
  targetNodeIds: string[],
  computeNextLabels: (current: string[]) => string[],
  commandName = 'UpdateNodeLabelsCommand'
): Command | null {
  const nodes = getMindNodes();
  if (!nodes) return null;
  const validIds = Array.from(new Set(targetNodeIds)).filter((id) => !!nodes[id]);
  if (!validIds.length) return null;
  const beforeMap = new Map<string, string[]>();
  const afterMap = new Map<string, string[]>();
  let changed = false;
  for (const id of validIds) {
    const before = getNodeLabels(nodes[id]);
    const after = normalizeNodeLabels(computeNextLabels(before));
    beforeMap.set(id, before);
    afterMap.set(id, after);
    if (before.length !== after.length || before.some((v, idx) => v !== after[idx])) {
      changed = true;
    }
  }
  if (!changed) return null;
  const invalidateIds = Array.from(
    new Set(validIds.flatMap((id) => [id, ...collectAncestorNodeIds(id)]))
  );

  const applyMap = (map: Map<string, string[]>, reason: string) => {
    const currentNodes = getMindNodes();
    if (!currentNodes) return;
    for (const [id, labels] of map.entries()) {
      const node = currentNodes[id];
      if (node) setNodeLabels(node, labels);
    }
    void applyDocumentMutation(`history:${reason}`, {
      invalidateSubtreeHeightNodeIds: invalidateIds,
    });
  };

  return {
    name: commandName,
    do: () => applyMap(afterMap, 'update-node-labels'),
    undo: () => applyMap(beforeMap, 'undo-update-node-labels'),
  };
}

function onLabelPopoverUpdate(nextLabels: string[]) {
  if (!labelPopover.value.nodeId) return;
  const cmd = createUpdateNodeLabelsCommand([labelPopover.value.nodeId], () => nextLabels);
  if (cmd) executeCommand(cmd);
}

function addDraftLabelToSelectedNodes() {
  const cleaned = formatPanelLabelDraft.value.replace(/\s+/g, ' ').trim();
  if (!cleaned) return;
  const ids = getSelectedNodeIds();
  if (!ids.length) return;
  formatPanelLabelDraft.value = '';
  const cmd = createUpdateNodeLabelsCommand(ids, (cur) => [...cur, cleaned], 'AddNodeLabelCommand');
  if (cmd) executeCommand(cmd);
}

function removeLabelFromSelectedNodes(label: string) {
  const ids = getSelectedNodeIds();
  if (!ids.length) return;
  const cmd = createUpdateNodeLabelsCommand(ids, (cur) => cur.filter((item) => item !== label), 'RemoveNodeLabelCommand');
  if (cmd) executeCommand(cmd);
}

function addLabelToSelectedNodes(label: string) {
  const ids = getSelectedNodeIds();
  if (!ids.length) return;
  const cmd = createUpdateNodeLabelsCommand(ids, (cur) => [...cur, label], 'AddNodeLabelCommand');
  if (cmd) executeCommand(cmd);
}

function finishRelationHandleDrag(commit: boolean) {
  const drag = relationHandleDrag.value;
  if (!drag) return;
  relationHandleDrag.value = null;
  releasePointer(drag.pointerId, 'relation-handle-end');
  const rel = findRelationById(drag.relationId);
  if (!rel) return;
  const nextCp1 =
    rel.cp1Offset && Number.isFinite(rel.cp1Offset.dx) && Number.isFinite(rel.cp1Offset.dy)
      ? { dx: rel.cp1Offset.dx, dy: rel.cp1Offset.dy }
      : null;
  const nextCp2 =
    rel.cp2Offset && Number.isFinite(rel.cp2Offset.dx) && Number.isFinite(rel.cp2Offset.dy)
      ? { dx: rel.cp2Offset.dx, dy: rel.cp2Offset.dy }
      : null;
  applyRelationEditableProps(rel, { cp1Offset: drag.beforeCp1, cp2Offset: drag.beforeCp2 });
  if (!commit) {
    rebuildRelationCache(props.doc, worldBoxes.value);
    requestRender();
    return;
  }
  const cmd = createUpdateRelationPropsCommand(drag.relationId, { cp1Offset: nextCp1, cp2Offset: nextCp2 });
  if (cmd) {
    executeCommand(cmd);
  } else {
    rebuildRelationCache(props.doc, worldBoxes.value);
    requestRender();
  }
}

function createUpdateSummaryRangeCommand(
  parentId: string,
  summaryId: string,
  summaryNodeId: string,
  beforeStart: number,
  beforeEnd: number,
  afterStart: number,
  afterEnd: number
): Command | null {
  if (beforeStart === afterStart && beforeEnd === afterEnd) return null;
  const apply = (startIndex: number, endIndex: number, reason: string) => {
    const parentNode = getMindNodes()?.[parentId];
    if (!parentNode) return;
    const summaries = getNodeSummaries(parentNode).map((item) =>
      item.id === summaryId ? { ...item, startIndex, endIndex } : item
    );
    setNodeSummaries(parentNode, summaries);
    setSingleSelected(summaryNodeId, { suppressRender: true });
    void applyDocumentMutation(reason, { forceFullEdgeRebuild: true });
  };
  return {
    name: 'UpdateSummaryRangeCommand',
    do: () => apply(afterStart, afterEnd, 'history:update-summary-range'),
    undo: () => apply(beforeStart, beforeEnd, 'history:undo-update-summary-range'),
    redo: () => apply(afterStart, afterEnd, 'history:redo-update-summary-range'),
  };
}

function finishSummaryHandleDrag(commit: boolean) {
  const drag = summaryHandleDrag.value;
  if (!drag) return;
  summaryHandleDrag.value = null;
  releasePointer(drag.pointerId, 'summary-handle-end');
  const parentNode = getMindNodes()?.[drag.parentId];
  if (!parentNode) return;
  const restore = () => {
    const restored = getNodeSummaries(parentNode).map((item) =>
      item.id === drag.summaryId ? { ...item, startIndex: drag.beforeStart, endIndex: drag.beforeEnd } : item
    );
    setNodeSummaries(parentNode, restored);
  };
  restore();
  if (!commit || (drag.currentStart === drag.beforeStart && drag.currentEnd === drag.beforeEnd)) {
    void redrawAllInternal('summary-range-drag-cancel', { restoreViewport: false, forceFullEdgeRebuild: true });
    return;
  }
  const cmd = createUpdateSummaryRangeCommand(
    drag.parentId,
    drag.summaryId,
    drag.summaryNodeId,
    drag.beforeStart,
    drag.beforeEnd,
    drag.currentStart,
    drag.currentEnd
  );
  if (cmd) executeCommand(cmd);
}

function reorderSelectedSiblings(direction: -1 | 1) {
  const nodes = getMindNodes();
  const primaryId = getPrimarySelectedId();
  if (!nodes || !primaryId) return false;
  const selectedList = getSelectedNodeIds().filter((id) => !!nodes[id]);
  const targetInfos = selectedList
    .map((id) => getSelectionTargetInfo(nodes, id))
    .filter((info): info is NonNullable<typeof info> => !!info && !!info.parentId && !isSummaryNode(nodes[info.nodeId]));
  if (!targetInfos.length) return false;

  const byParent = new Map<string, number[]>();
  targetInfos.forEach((info) => {
    if (!info.parentId) return;
    const list = byParent.get(info.parentId) ?? [];
    list.push(info.indexInParent);
    byParent.set(info.parentId, list);
  });

  const beforeChildrenByParent: Record<string, string[]> = {};
  const afterChildrenByParent: Record<string, string[]> = {};
  const touchedParentIds: string[] = [];
  let movedAny = false;

  for (const [parentId, indices] of byParent.entries()) {
    const parentNode = nodes[parentId];
    const beforeChildren = Array.isArray(parentNode?.children) ? [...parentNode.children] : [];
    const afterChildren = [...beforeChildren];
    const sorted = [...new Set(indices)].sort((a, b) => (direction < 0 ? a - b : b - a));
    for (const idx of sorted) {
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= afterChildren.length) continue;
      if (sorted.includes(targetIdx)) continue;
      const [moved] = afterChildren.splice(idx, 1);
      afterChildren.splice(targetIdx, 0, moved);
      movedAny = true;
    }
    if (beforeChildren.some((id, i) => id !== afterChildren[i])) {
      beforeChildrenByParent[parentId] = beforeChildren;
      afterChildrenByParent[parentId] = afterChildren;
      touchedParentIds.push(parentId);
    }
  }
  if (!movedAny || !touchedParentIds.length) return false;

  const beforeSummariesByParent = snapshotSummariesByParent(touchedParentIds);
  const afterSummariesByParent = new Map<string, MindSummaryMeta[]>();
  touchedParentIds.forEach((parentId) => {
    afterSummariesByParent.set(
      parentId,
      remapSummariesByChildren(
        beforeSummariesByParent.get(parentId) ?? [],
        beforeChildrenByParent[parentId],
        afterChildrenByParent[parentId]
      )
    );
  });
  const summaryChange = createSummaryChangeForCommand(beforeSummariesByParent, afterSummariesByParent);
  const movingRootIds = targetInfos.map((info) => info.nodeId);
  const invalidateNodeIds = Array.from(
    new Set([...movingRootIds, ...touchedParentIds.flatMap((id) => collectAncestorNodeIds(id))])
  );
  executeCommand(
    createMoveSubtreesCommand(
      {
        getNodes: getMindNodes,
        setSelection,
        applyMutation: summaryChange.applyMutation,
      },
      {
        movingRootIds,
        beforeChildrenByParent,
        afterChildrenByParent,
        touchedParentIds,
        invalidateSubtreeHeightNodeIds: invalidateNodeIds,
        forceFullEdgeRebuild: true,
        previousSelection: snapshotSelection(),
        nextSelection: snapshotSelection(),
      }
    )
  );
  return true;
}

async function cutSelectedImageToClipboard() {
  const nodeId = getSelectedImageNodeId();
  if (!nodeId) return false;
  const copied = await copyNodeImageToSystemClipboard(nodeId);
  if (!copied) return false;
  return deleteSelectedImage();
}

function snapshotSelection(): SelectionSnapshot {
  return {
    ids: getSelectedNodeIds(),
    primaryId: getPrimarySelectedId(),
  };
}

function createCollapsedStateCommand(
  targetNodeIds: string[],
  collapsed: boolean,
  options?: {
    name?: string;
    nextSelection?: SelectionSnapshot;
    recursive?: boolean;
  }
): Command | null {
  if (!targetNodeIds.length) return null;
  const nodes = getMindNodes();
  if (!nodes) return null;

  const requestedTargetNodeIds = Array.from(new Set(targetNodeIds.filter(Boolean)));
  if (!requestedTargetNodeIds.length) return null;

  const recursive = options?.recursive !== false;

  if (editingSession.value) {
    const editingNodeId = editingSession.value.nodeId;
    const editingInsideTargets = requestedTargetNodeIds.some((targetNodeId) =>
      collectSubtreeNodeIds(nodes, targetNodeId).includes(editingNodeId)
    );
    if (editingInsideTargets) commitEditingSession();
  }

  const changedStateByNodeId = new Map<string, { before: boolean; after: boolean }>();
  for (const targetNodeId of requestedTargetNodeIds) {
    const nodeIdsToProcess = recursive
      ? collectSubtreeNodeIds(nodes, targetNodeId)
      : [targetNodeId];
    for (const currentNodeId of nodeIdsToProcess) {
      const currentNode = nodes[currentNodeId];
      const children = Array.isArray(currentNode?.children) ? currentNode.children : [];
      if (!currentNode || !children.length) continue;
      const before = !!currentNode.collapsed;
      const after = collapsed;
      if (before === after) continue;
      changedStateByNodeId.set(currentNodeId, { before, after });
    }
  }

  const changedCollapsedNodeIds = [...changedStateByNodeId.keys()];
  if (!changedCollapsedNodeIds.length) return null;

  const invalidateDescendantNodeIds = changedCollapsedNodeIds.flatMap((changedNodeId) =>
    collectSubtreeNodeIds(nodes, changedNodeId).filter((nodeId) => nodeId !== changedNodeId)
  );
  const invalidateAncestorNodeIds = changedCollapsedNodeIds.flatMap((changedNodeId) =>
    collectAncestorNodeIds(changedNodeId).filter(Boolean)
  );
  const invalidateSubtreeHeightNodeIds = Array.from(
    new Set([
      ...changedCollapsedNodeIds,
      ...invalidateDescendantNodeIds,
      ...invalidateAncestorNodeIds,
    ])
  );
  const hiddenNodeIdsForCollapsed = Array.from(
    new Set(
      changedCollapsedNodeIds.flatMap((changedNodeId) =>
        collectSubtreeNodeIds(nodes, changedNodeId).filter((nodeId) => nodeId !== changedNodeId)
      )
    )
  );

  const previousSelection = snapshotSelection();
  const nextSelection = options?.nextSelection ?? previousSelection;

  const applyCollapsedSnapshot = (
    snapshotType: 'before' | 'after',
    mutationReason: string,
    selection: SelectionSnapshot
  ) => {
    const currentNodes = getMindNodes();
    if (!currentNodes) return;
    changedStateByNodeId.forEach((state, currentNodeId) => {
      const currentNode = currentNodes[currentNodeId];
      if (!currentNode) return;
      currentNode.collapsed = snapshotType === 'after' ? state.after : state.before;
    });
    setSelection(selection.ids, selection.primaryId, { suppressRender: true, suppressFocus: true });
    const rootAnchorSnapshots = snapshotRootBodyAnchors(requestedTargetNodeIds);
    void applyDocumentMutation(mutationReason, {
      markDirty: false,
      invalidateSubtreeHeightNodeIds,
      hiddenNodeIds: (snapshotType === 'after' ? collapsed : !collapsed) ? hiddenNodeIdsForCollapsed : [],
      reuseDescendantCounts: true,
      reuseParentIndex: true,
      forceFullEdgeRebuild: true,
      trustExistingNodeMeasureCache: true,
      useLayoutChangedNodeIds: true,
      rootAnchorSnapshots,
    }).then(() => {
      requestedTargetNodeIds.forEach((targetNodeId) => ensureNodeViewportAnchorVisible(targetNodeId));
    });
  };

  return {
    name: options?.name ?? (collapsed ? 'CollapseNodesCommand' : 'ExpandNodesCommand'),
    do: () => applyCollapsedSnapshot('after', collapsed ? 'history:collapse-subtrees' : 'history:expand-subtrees', nextSelection),
    undo: () => applyCollapsedSnapshot('before', collapsed ? 'history:undo-collapse-subtrees' : 'history:undo-expand-subtrees', previousSelection),
    redo: () => applyCollapsedSnapshot('after', collapsed ? 'history:redo-collapse-subtrees' : 'history:redo-expand-subtrees', nextSelection),
  };
}

function resolveFallbackSelection(preferredId: string | null, parentId?: string | null) {
  const nodes = getMindNodes();
  if (!nodes) return null;
  if (preferredId && nodes[preferredId]) return preferredId;
  if (parentId && nodes[parentId]) return parentId;
  const rootId = getRootNodeId();
  return rootId && nodes[rootId] ? rootId : null;
}

const editingOverlayRootStyle = computed<CSSProperties>(() => {
  if (!editingSession.value) return { display: 'none' };
  return {};
});

const editingCanvasTopLeadingPx = computed(() => {
  const session = editingSession.value;
  const node = getNodeById(session?.nodeId);
  const canvas = canvasRef.value;
  if (!session || !node || !canvas) return 0;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;
  const liveStyleNode = { ...node, richText: editingDraftRichText.value };
  const textStyle = getNodeTextStyle(liveStyleNode, { doc: props.doc, nodeId: session.nodeId });
  return measureTextVerticalMetrics(ctx, {
    font: textStyle.canvasFontString,
    fontSizePx: textStyle.fontSizePx,
    lineHeightPx: textStyle.lineHeightPx,
  }).topLeadingPx;
});

const editingCanvasBaselineOffsetPx = computed(() => {
  const session = editingSession.value;
  const node = getNodeById(session?.nodeId);
  const canvas = canvasRef.value;
  if (!session || !node || !canvas) return 0;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;
  const liveStyleNode = { ...node, richText: editingDraftRichText.value };
  const textStyle = getNodeTextStyle(liveStyleNode, { doc: props.doc, nodeId: session.nodeId });
  return measureTextVerticalMetrics(ctx, {
    font: textStyle.canvasFontString,
    fontSizePx: textStyle.fontSizePx,
    lineHeightPx: textStyle.lineHeightPx,
  }).baselineOffsetPx;
});

/**
 * canvas 首行真实绘制基线相对文本框（shell）顶部的距离，
 * 以浮层【布局坐标系】（基准 px，缩放前）表达——浮层内部 translate 发生在 scale 之前。
 * = 吸附到设备像素后的首行绘制锚点（textBaseline='top'，与 useDraw 的 snapWorldToDevicePixel 一致）
 *   + 实测的「'top' 锚点 → 字母基线」距离（双 textBaseline 测量差值，见 measureTextVerticalMetrics）。
 */
const editingExpectedBaselinePx = computed(() => {
  const rect = editingScreenTextBoxRect.value;
  if (!rect) return 0;
  const scale = Math.max(camera.value.scale, 0.0001);
  const dpr = canvasDpr.value || 1;
  const glyphTopScreenY = rect.y + editingCanvasTopLeadingPx.value * scale;
  const snappedGlyphTopScreenY = Math.round(glyphTopScreenY * dpr) / dpr;
  return (snappedGlyphTopScreenY - rect.y) / scale + editingCanvasBaselineOffsetPx.value;
});

function getEditingTextBoxRectForNode(
  nodeId: string | null | undefined,
  preview = editingPreview.value
) {
  const node = getNodeById(nodeId);
  const worldRect = nodeId ? worldBoxes.value.get(nodeId) : null;
  if (!nodeId || !node || !worldRect) return null;
  const rect = getNodeBodyWorldRect(node, worldRect);
  const image = getNodeImage(node);
  const markerIW = measureNodeMarkerRow(node).inlineWidth;
  const accessoryIW = measureNodeAccessories(node).inlineWidth;
  const activePreview = preview?.nodeId === nodeId ? preview : null;
  if (activePreview) {
    const previewBodyRect = {
      x1: rect.x1,
      y1: rect.y1,
      x2: rect.x1 + activePreview.computedNodeW,
      y2: rect.y1 + activePreview.computedNodeH,
    };
    const styleContext = { doc: props.doc, nodeId, markerInlineWidth: markerIW + accessoryIW };
    const widthConstraint = resolveNodeContentWidthConstraint(node, editingDraftRichText.value, image, styleContext);
    const bodyTextWidth = Math.max(1, activePreview.computedNodeW - NODE_TEXT_INSET_X * 2 - markerIW - accessoryIW);
    // Keep image+text editor bounded by widthConstraint.maxWidth instead of blowing up to image.width,
    // and let auto-wrapped nodes align cleanly with the measured text width.
    const resolvedEditorWidth =
      image && bodyTextWidth > widthConstraint.maxWidth
        ? widthConstraint.maxWidth
        : bodyTextWidth;
    return {
      x: previewBodyRect.x1 + NODE_TEXT_INSET_X + markerIW,
      y: previewBodyRect.y1 + activePreview.textLineBoxTop,
      width: Math.max(1, resolvedEditorWidth),
      height: activePreview.textLineBoxHeight,
    };
  }
  const canvas = canvasRef.value;
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const textStyle = getNodeTextStyle(node, { doc: props.doc, nodeId });
  const richText = getNodeRichText(node);
  const styleContext = { doc: props.doc, nodeId, markerInlineWidth: markerIW + accessoryIW };
  const widthConstraint = resolveNodeContentWidthConstraint(node, richText, image, styleContext);
  const textLayout = measureNodeTextLayout(ctx, richText, editingTextLayoutCache, {
    maxWidth: widthConstraint.maxWidth,
    baseStyle: textStyle,
    minContentWidth: widthConstraint.minContentWidth,
  });
  const textGeometry = computeNodeTextGeometry(ctx, textLayout, textStyle, image);
  const bodyTextWidth = Math.max(1, rect.x2 - rect.x1 - NODE_TEXT_INSET_X * 2 - markerIW - accessoryIW);
  const resolvedEditorWidth =
    image && bodyTextWidth > widthConstraint.maxWidth
      ? widthConstraint.maxWidth
      : bodyTextWidth;
  return {
    x: rect.x1 + NODE_TEXT_INSET_X + markerIW,
    y: rect.y1 + textGeometry.textLineBoxTop,
    width: Math.max(1, resolvedEditorWidth),
    height: textGeometry.textLineBoxHeight,
  };
}

function ensureWorldBoxVisible(box: { x: number; y: number; width: number; height: number }, paddingPx = 32) {
  const topLeft = worldToScreen(camera.value, box.x, box.y);
  const bottomRight = worldToScreen(camera.value, box.x + box.width, box.y + box.height);
  const viewportRight = viewportW.value - paddingPx;
  const viewportBottom = viewportH.value - paddingPx;
  const boxWidth = bottomRight.x - topLeft.x;
  const boxHeight = bottomRight.y - topLeft.y;

  let dx = 0;
  if (boxWidth <= viewportW.value - paddingPx * 2) {
    if (topLeft.x < paddingPx) dx = paddingPx - topLeft.x;
    else if (bottomRight.x > viewportRight) dx = viewportRight - bottomRight.x;
  } else if (topLeft.x !== paddingPx) {
    dx = paddingPx - topLeft.x;
  }

  let dy = 0;
  if (boxHeight <= viewportH.value - paddingPx * 2) {
    if (topLeft.y < paddingPx) dy = paddingPx - topLeft.y;
    else if (bottomRight.y > viewportBottom) dy = viewportBottom - bottomRight.y;
  } else if (bottomRight.y > viewportBottom) {
    dy = viewportBottom - bottomRight.y;
  } else if (topLeft.y < paddingPx) {
    dy = paddingPx - topLeft.y;
  }

  if (dx === 0 && dy === 0) return;
  panByPixels(dx, dy);
  constrainToBounds();
  requestRender();
}

function ensureEditingPreviewBoxVisible(box: { x: number; y: number; width: number; height: number }, paddingPx = 32) {
  const topLeft = worldToScreen(camera.value, box.x, box.y);
  const bottomRight = worldToScreen(camera.value, box.x + box.width, box.y + box.height);
  const viewportRight = viewportW.value - paddingPx;
  const viewportBottom = viewportH.value - paddingPx;
  const boxWidth = bottomRight.x - topLeft.x;
  const boxHeight = bottomRight.y - topLeft.y;

  /**
   * 盒子超出视口（如粘贴大量内容）时的策略：
   * 已经覆盖视口 → 不平移（交给光标跟随定位）；只在视口内露白时做最小平移补齐。
   * 旧逻辑是每次重排都把盒子顶/左强制贴到 padding，会与光标跟随互相拉扯，
   * 造成视口反复跳动。
   */
  let dx = 0;
  if (boxWidth <= viewportW.value - paddingPx * 2) {
    if (topLeft.x < paddingPx) dx = paddingPx - topLeft.x;
    else if (bottomRight.x > viewportRight) dx = viewportRight - bottomRight.x;
  } else if (topLeft.x > paddingPx) {
    dx = paddingPx - topLeft.x;
  } else if (bottomRight.x < viewportRight) {
    dx = viewportRight - bottomRight.x;
  }

  let dy = 0;
  if (boxHeight <= viewportH.value - paddingPx * 2) {
    if (topLeft.y < paddingPx) dy = paddingPx - topLeft.y;
    else if (bottomRight.y > viewportBottom) dy = viewportBottom - bottomRight.y;
  } else if (topLeft.y > paddingPx) {
    dy = paddingPx - topLeft.y;
  } else if (bottomRight.y < viewportBottom) {
    dy = viewportBottom - bottomRight.y;
  }

  if (dx === 0 && dy === 0) return;
  panByPixels(dx, dy);
  constrainToBounds();
  requestRender();
}

function ensureWorldBoxEndVisible(box: { x: number; y: number; width: number; height: number }, paddingPx = 32) {
  const topLeft = worldToScreen(camera.value, box.x, box.y);
  const bottomRight = worldToScreen(camera.value, box.x + box.width, box.y + box.height);
  const viewportRight = viewportW.value - paddingPx;
  const viewportBottom = viewportH.value - paddingPx;
  const boxWidth = bottomRight.x - topLeft.x;

  let dx = 0;
  if (boxWidth <= viewportW.value - paddingPx * 2) {
    if (topLeft.x < paddingPx) dx = paddingPx - topLeft.x;
    else if (bottomRight.x > viewportRight) dx = viewportRight - bottomRight.x;
  } else if (topLeft.x !== paddingPx) {
    dx = paddingPx - topLeft.x;
  }

  let dy = 0;
  if (bottomRight.y > viewportBottom) {
    dy = viewportBottom - bottomRight.y;
  }

  if (dx === 0 && dy === 0) return;
  panByPixels(dx, dy);
  constrainToBounds();
  requestRender();
}

function getEditingCaretViewportRect() {
  const viewportEl = viewportRef.value;
  if (!viewportEl || !editingSession.value) return null;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const editorRoot = document.querySelector('.lexical-editor-root');
  const commonAncestor = range.commonAncestorContainer;
  const anchorNode = commonAncestor instanceof Element ? commonAncestor : commonAncestor.parentElement;
  if (!(editorRoot instanceof HTMLElement) || !anchorNode || !editorRoot.contains(anchorNode)) return null;

  let rect = range.getBoundingClientRect();
  if ((rect.width === 0 && rect.height === 0) || !Number.isFinite(rect.top)) {
    const fallbackRect = range.getClientRects()[0];
    if (fallbackRect) {
      rect = fallbackRect;
    } else {
      const selectionAnchor = selection.anchorNode instanceof Element
        ? selection.anchorNode
        : selection.anchorNode?.parentElement ?? null;
      const anchorRect = selectionAnchor instanceof HTMLElement
        ? selectionAnchor.getBoundingClientRect()
        : null;
      if (!anchorRect || !Number.isFinite(anchorRect.top)) return null;
      rect = anchorRect;
    }
  }

  const viewportRect = viewportEl.getBoundingClientRect();
  return {
    localLeft: rect.left - viewportRect.left,
    localRight: rect.right - viewportRect.left,
    localTop: rect.top - viewportRect.top,
    localBottom: rect.bottom - viewportRect.top,
  };
}

function isEditingCaretOutsideViewport(paddingPx = 32) {
  const rect = getEditingCaretViewportRect();
  if (!rect) return false;
  const viewportRight = viewportW.value - paddingPx;
  const viewportBottom = viewportH.value - paddingPx;
  return (
    rect.localLeft < paddingPx ||
    rect.localRight > viewportRight ||
    rect.localTop < paddingPx ||
    rect.localBottom > viewportBottom
  );
}

function ensureEditingCaretVisible(paddingPx = 32) {
  const rect = getEditingCaretViewportRect();
  if (!rect) return false;
  const viewportRight = viewportW.value - paddingPx;
  const viewportBottom = viewportH.value - paddingPx;

  let dx = 0;
  if (rect.localLeft < paddingPx) dx = paddingPx - rect.localLeft;
  else if (rect.localRight > viewportRight) dx = viewportRight - rect.localRight;

  let dy = 0;
  if (rect.localTop < paddingPx) dy = paddingPx - rect.localTop;
  else if (rect.localBottom > viewportBottom) dy = viewportBottom - rect.localBottom;

  if (dx === 0 && dy === 0) return false;
  panByPixels(dx, dy);
  constrainToBounds();
  requestRender();
  return true;
}

const editingTextBoxRect = computed(() => {
  const session = editingSession.value;
  return getEditingTextBoxRectForNode(session?.nodeId);
});

/**
 * 编辑浮层位置直接跟随当前 worldBox 派生的文本框。
 * 不再用 editingTextBoxAnchor 冻结进入编辑时的绝对世界坐标：
 * 编辑期间 scheduleEditingLayoutSync 会实时重排（节点长高时分支重新居中、
 * 节点世界坐标会移动），canvas 框随新布局走，冻结坐标会让文字滞留在旧位置
 * （表现为节点上方出现空白、文字与框错位）。与 canvas 同源取值即天然同步。
 */
const editingScreenTextBoxRect = computed(() => {
  const textBoxRect = editingTextBoxRect.value;
  if (!textBoxRect) return null;
  return {
    x: textBoxRect.x * camera.value.scale + camera.value.tx,
    y: textBoxRect.y * camera.value.scale + camera.value.ty,
    width: Math.max(1, textBoxRect.width * camera.value.scale),
    height: Math.max(1, textBoxRect.height * camera.value.scale),
  };
});

/**
 * 编辑浮层缩放策略：按【基准字号】排版 + transform: scale 整体缩放。
 *
 * 之前是 fontSize * scale 让浏览器在缩放后的字号重新排版，字体度量随字号
 * 非线性变化（取整/hinting），导致偏移量随 zoom 漂移、断行点与 canvas 不一致。
 * 现在 DOM 与 canvas 在同一像素字号（基准字号）下排版，再同倍缩放：
 * - 度量空间一致，断行/宽度天然对齐；
 * - 编辑中缩放只走合成器（不重排），性能更好。
 */
const editingEditorShellStyle = computed<CSSProperties>(() => {
  const session = editingSession.value;
  const node = getNodeById(session?.nodeId);
  const screenRect = editingScreenTextBoxRect.value;
  const worldRect = editingTextBoxRect.value;
  if (!session || !node || !screenRect || !worldRect) {
    return { display: 'none' };
  }
  const liveStyleNode = { ...node, richText: editingDraftRichText.value };
  const textStyle = getNodeTextStyle(liveStyleNode, { doc: props.doc, nodeId: session?.nodeId ?? null });
  const scale = Math.max(camera.value.scale, 0.0001);
  // 布局尺寸一律用世界（基准）px，视觉尺寸由 transform: scale 放大。
  // 世界坐标模型：shell 铺满整个节点文本区（不做视口高度钳制），
  // 超长内容的导航由相机平移（caret follow）负责，容器原生滚动被 scroll guard 禁止。
  const layoutWidthPx = Math.max(1, worldRect.width);
  const layoutHeightPx = Math.max(1, worldRect.height);
  // Preserve numeric non-bold weights (500/600); 700 bold is applied via Lexical `.lexical-text-bold`
  // so unbolding inside bold-default nodes still renders at 400.
  const shellFontWeight = textStyle.fontWeight >= 700 ? '400' : String(textStyle.fontWeight);

  return {
    position: 'absolute',
    left: `${screenRect.x}px`,
    top: `${screenRect.y}px`,
    width: `${layoutWidthPx}px`,
    height: `${layoutHeightPx}px`,
    transform: `scale(${scale})`,
    transformOrigin: '0 0',
    fontFamily: textStyle.fontFamily,
    fontSize: `${textStyle.fontSizePx}px`,
    fontWeight: shellFontWeight,
    fontStyle: 'normal',
    lineHeight: `${textStyle.lineHeightPx}px`,
    letterSpacing: `${textStyle.letterSpacingPx}px`,
    tabSize: '4',
    padding: '0',
    margin: '0',
    border: '0',
    outline: 'none',
    overflowX: 'visible',
    overflowY: 'visible',
    overscrollBehavior: 'contain',
    background: 'transparent',
    color: textStyle.color,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-all',
    overflowWrap: 'anywhere',
    textAlign: textStyle.textAlign,
    zIndex: '6',
    boxShadow: 'none',
    borderRadius: '0',
    boxSizing: 'content-box',
  };
});


// 校准样式同步改为基准字号：探针与 DOM 排版处于同一度量空间
const editingCalibrationStyle = computed(() => {
  const session = editingSession.value;
  const node = getNodeById(session?.nodeId);
  if (!session || !node) return null;
  const liveStyleNode = { ...node, richText: editingDraftRichText.value };
  const textStyle = getNodeTextStyle(liveStyleNode, { doc: props.doc, nodeId: session?.nodeId ?? null });
  return {
    fontFamily: textStyle.fontFamily,
    fontSizePx: textStyle.fontSizePx,
    fontWeight: textStyle.fontWeight,
    fontStyle: textStyle.fontStyle,
    lineHeightPx: textStyle.lineHeightPx,
    letterSpacingPx: textStyle.letterSpacingPx,
  };
});

const editingOverlayInnerTranslateYPx = computed(() => {
  return 0;
});

const TEXT_DIAGNOSTIC_STYLE_KEYS = [
  'font',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'color',
  'opacity',
  'text-align',
  'text-rendering',
  'font-kerning',
  'font-synthesis',
  'font-smooth',
  '-webkit-font-smoothing',
  '-moz-osx-font-smoothing',
  'white-space',
  'word-break',
  'overflow-wrap',
  'line-break',
  'text-size-adjust',
  '-webkit-text-size-adjust',
  'transform',
  'zoom',
  'filter',
] as const;

function cloneDiagnosticValue<T>(value: T): T | null {
  if (value == null) return value;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return null;
  }
}

function toPlainRect(
  rect:
    | DOMRect
    | { x?: number; y?: number; left?: number; top?: number; width: number; height: number }
    | null
    | undefined
) {
  if (!rect) return null;
  const x = typeof rect.x === 'number' ? rect.x : typeof rect.left === 'number' ? rect.left : 0;
  const y = typeof rect.y === 'number' ? rect.y : typeof rect.top === 'number' ? rect.top : 0;
  return {
    x,
    y,
    width: rect.width,
    height: rect.height,
  };
}

function serializeComputedStyle(style: CSSStyleDeclaration | null | undefined) {
  if (!style) return null;
  const textRelevant: Record<string, string> = {};
  TEXT_DIAGNOSTIC_STYLE_KEYS.forEach((key) => {
    textRelevant[key] = style.getPropertyValue(key);
  });
  return textRelevant;
}

function captureElementTextDiagnostics(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) return null;
  return {
    tagName: element.tagName.toLowerCase(),
    className: element.className,
    rect: toPlainRect(element.getBoundingClientRect()),
    computedTextStyle: serializeComputedStyle(window.getComputedStyle(element)),
  };
}

function findFirstTextNode(element: Node | null | undefined): Text | null {
  if (!element) return null;
  if (element instanceof Text) return element;
  const childNodes = Array.from(element.childNodes ?? []);
  for (const child of childNodes) {
    const found = findFirstTextNode(child);
    if (found && found.textContent && found.textContent.length > 0) return found;
  }
  return null;
}

function captureTextRangeDiagnostics(root: Element | null | undefined, reference: HTMLElement | null | undefined) {
  if (!(root instanceof HTMLElement)) return null;
  const textNode = findFirstTextNode(root);
  if (!textNode) return null;
  const range = document.createRange();
  range.selectNodeContents(textNode);
  const rangeRect = range.getBoundingClientRect();
  const referenceRect = reference?.getBoundingClientRect() ?? null;
  const rootRect = root.getBoundingClientRect();
  return {
    text: textNode.textContent ?? '',
    rect: toPlainRect(rangeRect),
    offsetFromReferenceTop: referenceRect ? rangeRect.top - referenceRect.top : null,
    offsetFromRootTop: rangeRect.top - rootRect.top,
  };
}

function parseFontFamilyStack(fontFamily: string | null | undefined) {
  return String(fontFamily ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function captureFontAvailability(fontFamily: string | null | undefined, fontSizePx: number | null | undefined) {
  if (typeof document === 'undefined' || !document.fonts || !fontFamily || !fontSizePx) return null;
  const stack = parseFontFamilyStack(fontFamily);
  const normalizedSize = Math.max(1, fontSizePx);
  return {
    stack,
    stackCheck: document.fonts.check(`${normalizedSize}px ${fontFamily}`),
    perFamily: stack.map((family) => ({
      family,
      available: document.fonts.check(`${normalizedSize}px ${family}`),
    })),
  };
}

function summarizeRichTextDiagnostics(doc: RichTextDocument) {
  return {
    blockCount: doc.blocks.length,
    blocks: doc.blocks.map((block, blockIndex) => ({
      blockIndex,
      align: block.align,
      inlineCount: block.inlines.length,
      text: block.inlines.map((inline) => inline.text).join(''),
      inlines: block.inlines.map((inline, inlineIndex) => ({
        inlineIndex,
        text: inline.text,
        marks: cloneDiagnosticValue(inline.marks ?? null),
      })),
    })),
  };
}

function summarizeLexicalStateDiagnostics(state: SerializedLexicalEditorState) {
  return {
    rootType: state.root?.type ?? null,
    childCount: Array.isArray(state.root?.children) ? state.root.children.length : 0,
    children: (state.root?.children ?? []).map((child, childIndex) => ({
      childIndex,
      type: child.type,
      format: child.format ?? null,
      textStyle: child.textStyle ?? null,
      childCount: Array.isArray(child.children) ? child.children.length : 0,
      textChildren: (child.children ?? [])
        .filter((grandChild) => grandChild.type === 'text')
        .map((grandChild, grandChildIndex) => ({
          grandChildIndex,
          text: grandChild.text ?? '',
          format: grandChild.format ?? null,
          style: grandChild.style ?? '',
        })),
    })),
  };
}

function buildCanvasTextDiagnostics(nodeId: string) {
  const node = getNodeById(nodeId);
  const canvas = canvasRef.value;
  const worldRect = worldBoxes.value.get(nodeId);
  if (!node || !canvas || !worldRect) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const role = getMindNodeRole(props.doc, nodeId);
  const defaultVisualStyle = getMindNodeDefaultVisualStyle(props.doc, nodeId);
  const textStyle = getNodeTextStyle(node, { doc: props.doc, nodeId });
  const richText = cloneRichText(getNodeRichText(node));
  const lexicalState = getNodeLexicalState(node);
  const widthConstraint = resolveNodeContentWidthConstraint(node, richText);
  const textLayout = measureNodeTextLayout(ctx, richText, undefined, {
    maxWidth: widthConstraint.maxWidth,
    baseStyle: textStyle,
    minContentWidth: widthConstraint.minContentWidth,
  });
  const image = getNodeImage(node);
  const textGeometry = computeNodeTextGeometry(ctx, textLayout, textStyle, image);
  const bodyRect = getNodeBodyWorldRect(node, worldRect);
  const textBoxRect = getEditingTextBoxRectForNode(nodeId);
  const verticalMetrics = measureTextVerticalMetrics(ctx, {
    font: textStyle.canvasFontString,
    fontSizePx: textStyle.fontSizePx,
    lineHeightPx: textStyle.lineHeightPx,
  });

  return {
    nodeId,
    role,
    zoom: camera.value.scale,
    canvasDpr: canvasDpr.value,
    windowDevicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : null,
    nodeTextState: {
      plainText: getNodePlainText(node),
      nodeStyleText: cloneDiagnosticValue(node.style?.text ?? null),
      richText,
      lexicalState,
    },
    defaultVisualStyle: cloneDiagnosticValue(defaultVisualStyle),
    effectiveBaseTextStyle: cloneDiagnosticValue(textStyle),
    worldRect: {
      x1: worldRect.x1,
      y1: worldRect.y1,
      x2: worldRect.x2,
      y2: worldRect.y2,
      width: worldRect.x2 - worldRect.x1,
      height: worldRect.y2 - worldRect.y1,
    },
    bodyRect: {
      x1: bodyRect.x1,
      y1: bodyRect.y1,
      x2: bodyRect.x2,
      y2: bodyRect.y2,
      width: bodyRect.x2 - bodyRect.x1,
      height: bodyRect.y2 - bodyRect.y1,
    },
    textBoxRect,
    textLayout: {
      lineCount: textLayout.lineCount,
      contentWidth: textLayout.contentWidth,
      contentHeight: textLayout.contentHeight,
      lineHeight: textLayout.lineHeight,
      lines: [...textLayout.lines],
      richLines: textLayout.richLines.map((line, lineIndex) => ({
        lineIndex,
        align: line.align,
        width: line.width,
        height: line.height,
        text: line.segments.map((segment) => segment.text).join(''),
        segments: line.segments.map((segment, segmentIndex) => ({
          segmentIndex,
          text: segment.text,
          width: segment.width,
          font: segment.font,
          fontSize: segment.fontSize,
          color: segment.color,
          marks: cloneDiagnosticValue(segment.marks ?? null),
        })),
      })),
    },
    textGeometry: cloneDiagnosticValue(textGeometry),
    verticalMetrics: cloneDiagnosticValue(verticalMetrics),
  };
}

function buildEditorTextDiagnostics(nodeId: string) {
  const shellEl = document.querySelector('.lexical-editor-shell');
  const rootEl = document.querySelector('.lexical-editor-root');
  const paragraphEl = rootEl instanceof HTMLElement ? rootEl.querySelector('p') : null;
  const spanEl = rootEl instanceof HTMLElement ? rootEl.querySelector('span') : null;
  const scaledCanvasTopLeadingPx = editingCanvasTopLeadingPx.value * camera.value.scale;
  const domTextTopOffsetPx = editingCalibrationStyle.value ? getDomTextTopOffset(editingCalibrationStyle.value) : null;
  const shellStyle = shellEl instanceof HTMLElement ? window.getComputedStyle(shellEl) : null;
  const shellFontSizePx = shellStyle ? Number.parseFloat(shellStyle.fontSize) : Number.NaN;
  const viewportRect = viewportRef.value?.getBoundingClientRect() ?? null;
  const canvasTextBoxPageTop =
    viewportRect && editingScreenTextBoxRect.value
      ? viewportRect.top + editingScreenTextBoxRect.value.y
      : null;
  const canvasGlyphPageTop =
    canvasTextBoxPageTop == null ? null : canvasTextBoxPageTop + scaledCanvasTopLeadingPx;
  const shellRangeProbe = captureTextRangeDiagnostics(shellEl, shellEl instanceof HTMLElement ? shellEl : null);
  return {
    nodeId,
    zoom: camera.value.scale,
    canvasDpr: canvasDpr.value,
    windowDevicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : null,
    editingSession: cloneDiagnosticValue(editingSession.value),
    editingOverlayRootStyle: cloneDiagnosticValue(editingOverlayRootStyle.value),
    editingEditorShellStyle: cloneDiagnosticValue(editingEditorShellStyle.value),
    editingCalibrationStyle: cloneDiagnosticValue(editingCalibrationStyle.value),
    editingOverlayInnerTranslateYPx: editingOverlayInnerTranslateYPx.value,
    editingCanvasTopLeadingPx: editingCanvasTopLeadingPx.value,
    editingScreenTextBoxRect: cloneDiagnosticValue(editingScreenTextBoxRect.value),
    alignmentProbe: {
      scaledCanvasTopLeadingPx,
      domTextTopOffsetPx,
      topLeadingDeltaPx:
        domTextTopOffsetPx == null ? null : scaledCanvasTopLeadingPx - domTextTopOffsetPx,
      overlayInnerTranslateYPx: editingOverlayInnerTranslateYPx.value,
      canMoveUpWithCurrentLogic:
        domTextTopOffsetPx == null ? null : scaledCanvasTopLeadingPx - domTextTopOffsetPx - 1 >= 0,
      actualDomGlyphOffsetFromShellTop: shellRangeProbe?.offsetFromReferenceTop ?? null,
      estimatedVsActualDomOffsetDeltaPx:
        domTextTopOffsetPx == null || shellRangeProbe?.offsetFromReferenceTop == null
          ? null
          : domTextTopOffsetPx - shellRangeProbe.offsetFromReferenceTop,
      canvasTextBoxPageTop,
      canvasGlyphPageTop,
    },
    fontAvailability: captureFontAvailability(
      shellStyle?.fontFamily ?? null,
      Number.isFinite(shellFontSizePx) ? shellFontSizePx : null
    ),
    editingStateSummary: {
      displayPlainText: getNodePlainText({ textLexical: editingDisplayLexicalState.value }),
      draftPlainText: getNodePlainText({ textLexical: editingDraftLexicalState.value }),
      displayLexical: summarizeLexicalStateDiagnostics(editingDisplayLexicalState.value),
      draftLexical: summarizeLexicalStateDiagnostics(editingDraftLexicalState.value),
      draftRichText: summarizeRichTextDiagnostics(editingDraftRichText.value),
    },
    styleProbes: {
      shell: captureElementTextDiagnostics(shellEl),
      root: captureElementTextDiagnostics(rootEl),
      firstParagraph: captureElementTextDiagnostics(paragraphEl),
      firstSpan: captureElementTextDiagnostics(spanEl),
    },
    textRangeProbe: {
      shell: shellRangeProbe,
      root: captureTextRangeDiagnostics(rootEl, shellEl instanceof HTMLElement ? shellEl : null),
      firstParagraph: captureTextRangeDiagnostics(paragraphEl, shellEl instanceof HTMLElement ? shellEl : null),
      firstSpan: captureTextRangeDiagnostics(spanEl, shellEl instanceof HTMLElement ? shellEl : null),
    },
  };
}

function logTextDiagnostics(label: string, snapshot: unknown) {
  console.groupCollapsed(label);
  console.log('snapshot', snapshot);
  console.log('json', JSON.stringify(snapshot, null, 2));
  console.groupEnd();
}

function logCompactTextDiagnostics(label: string, snapshot: any) {
  if (!snapshot || typeof snapshot !== 'object') return;
  const compact = {
    nodeId: snapshot.nodeId ?? null,
    zoom: snapshot.zoom ?? null,
    shellTop: snapshot.editingEditorShellStyle?.top ?? null,
    staticGlyphTop:
      typeof snapshot.textGeometry?.textGlyphTop === 'number'
        ? Number(snapshot.textGeometry.textGlyphTop.toFixed(3))
        : null,
    domOffset:
      typeof snapshot.alignmentProbe?.domTextTopOffsetPx === 'number'
        ? Number(snapshot.alignmentProbe.domTextTopOffsetPx.toFixed(3))
        : null,
    overlayInner:
      typeof snapshot.editingOverlayInnerTranslateYPx === 'number'
        ? Number(snapshot.editingOverlayInnerTranslateYPx.toFixed(3))
        : null,
    actualDomGlyphTop:
      typeof snapshot.alignmentProbe?.actualDomGlyphOffsetFromShellTop === 'number'
        ? Number(snapshot.alignmentProbe.actualDomGlyphOffsetFromShellTop.toFixed(3))
        : null,
  };
  console.info(`${label} compact`, compact);
}

function dumpCanvasTextDiagnostics(nodeId: string, reason: string) {
  if (!ENABLE_TEXT_ALIGNMENT_DIAGNOSTICS) return;
  const snapshot = buildCanvasTextDiagnostics(nodeId);
  if (!snapshot) return;
  logCompactTextDiagnostics(`[mind-text-diagnostics][canvas][${reason}] ${nodeId}`, snapshot);
  logTextDiagnostics(`[mind-text-diagnostics][canvas][${reason}] ${nodeId}`, snapshot);
}

function dumpEditorTextDiagnostics(nodeId: string, reason: string) {
  if (!ENABLE_TEXT_ALIGNMENT_DIAGNOSTICS || typeof document === 'undefined') return;
  const snapshot = buildEditorTextDiagnostics(nodeId);
  logCompactTextDiagnostics(`[mind-text-diagnostics][editor][${reason}] ${nodeId}`, snapshot);
  logTextDiagnostics(`[mind-text-diagnostics][editor][${reason}] ${nodeId}`, snapshot);
}

let editingRelayoutRafId: number | null = null;
let editingCaretFollowRafId: number | null = null;
let editingLayoutSyncRafId: number | null = null;
let editingLayoutMutatedSinceStart = false;
let editingRelayoutCount = 0;
let editingTextLayoutCache = new Map<string, ReturnType<typeof measureNodeTextLayout>>();

function clearEditingCaretFollow() {
  if (editingCaretFollowRafId != null) cancelAnimationFrame(editingCaretFollowRafId);
  editingCaretFollowRafId = null;
}

function scheduleEditingCaretFollow(paddingPx = 40, remainingAttempts = 3) {
  clearEditingCaretFollow();
  const run = () => {
    editingCaretFollowRafId = requestAnimationFrame(() => {
      editingCaretFollowRafId = null;
      void nextTick().then(() => {
        if (!editingSession.value) return;
        ensureEditingCaretVisible(paddingPx);
        if (remainingAttempts <= 1 || !isEditingCaretOutsideViewport(paddingPx)) return;
        remainingAttempts -= 1;
        run();
      });
    });
  };
  run();
}

function scheduleEditingLayoutSync() {
  if (editingLayoutSyncRafId != null) return;
  editingLayoutSyncRafId = requestAnimationFrame(() => {
    editingLayoutSyncRafId = null;
    const nodeId = editingSession.value?.nodeId;
    if (!nodeId) return;
    const previousWorldBoxes = worldBoxes.value;
    invalidateSubtreeHeightCache([nodeId, ...collectAncestorNodeIds(nodeId)]);
    rebuildLayout({ preserveSubtreeHeightCache: true });
    const nextWorldBoxes = buildWorldBoxes(props.doc, layoutLocal);
    worldBoxes.value = nextWorldBoxes;
    const changedNodeIds: string[] = [];
    for (const [changedNodeId, nextRect] of nextWorldBoxes.entries()) {
      if (!isSameWorldRect(previousWorldBoxes.get(changedNodeId), nextRect)) changedNodeIds.push(changedNodeId);
    }
    if (changedNodeIds.length) {
      editingLayoutMutatedSinceStart = true;
      spatialIndex.syncWithWorldBoxes(previousWorldBoxes, nextWorldBoxes);
      const nodes = getMindNodes();
      const affectedParents = new Map<string, string>();
      changedNodeIds.forEach((changedNodeId) => {
        if (nodes?.[changedNodeId]?.children?.length) {
          const rootId = resolveRootNodeId(changedNodeId);
          if (rootId) affectedParents.set(changedNodeId, rootId);
        }
        const parentInfo = parentIndexByNodeId.value.get(changedNodeId);
        if (!parentInfo?.parentId) return;
        const rootId = resolveRootNodeId(parentInfo.parentId);
        if (rootId) affectedParents.set(parentInfo.parentId, rootId);
      });
      rebuildEdgeCache(props.doc, nextWorldBoxes, {
        previousWorldBoxes,
        affectedParents: Array.from(affectedParents.entries()).map(([parentId, rootId]) => ({ parentId, rootId })),
        drillRootId: drillDownRootId.value,
      });
      rebuildRelationCache(props.doc, nextWorldBoxes);
    }
    const nextNodeRect = nextWorldBoxes.get(nodeId);
    if (editingWidthPreview.value?.nodeId === nodeId && nextNodeRect) {
      editingWidthPreview.value = {
        ...editingWidthPreview.value,
        baseNodeWidth: nextNodeRect.x2 - nextNodeRect.x1,
        deltaX: 0,
      };
    }
    requestRender();
  });
}

function syncEditingPreviewWidthOnly(nodeId: string, previousWidth: number, nextWidth: number) {
  void previousWidth;
  const preview = editingWidthPreview.value;
  if (!preview || preview.nodeId !== nodeId) return;
  const nextDeltaX = nextWidth - preview.baseNodeWidth;
  if (preview.deltaX === nextDeltaX) return;
  editingWidthPreview.value = {
    ...preview,
    deltaX: nextDeltaX,
  };
}

function clampNodeDimension(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function relayoutEditingPreviewNow() {
  const session = editingSession.value;
  const node = getNodeById(session?.nodeId);
  const canvas = canvasRef.value;
  if (!session || !node || !canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = getNodeImage(node);
  const liveRichText = editingDraftRichText.value;
  const liveStyleNode = { ...node, richText: liveRichText };
  const textStyle = getNodeTextStyle(liveStyleNode, { doc: props.doc, nodeId: session?.nodeId ?? null });
  const markerRow = measureNodeMarkerRow(node);
  const relayoutMarkerIW = markerRow.inlineWidth;
  const relayoutAccessoryIW = measureNodeAccessories(node).inlineWidth;
  const styleContext = { doc: props.doc, nodeId: session.nodeId, markerInlineWidth: relayoutMarkerIW + relayoutAccessoryIW };
  const widthConstraint = resolveNodeContentWidthConstraint(liveStyleNode, liveRichText, image, styleContext);
  const measuredLayout = measureNodeTextLayout(ctx, liveRichText, editingTextLayoutCache, {
    maxWidth: widthConstraint.maxWidth,
    baseStyle: textStyle,
    minContentWidth: widthConstraint.minContentWidth,
  });
  // Plan A: When live DOM metrics (e.g. Windows DirectWrite / custom fonts / mixed fontSize)
  // exceed Canvas's predicted text box, expand the editing preview box to hug the DOM text
  // so text never overflows or early-wraps outside the visible node boundary.
  const domMetrics = editingDomMetrics.value?.nodeId === session.nodeId ? editingDomMetrics.value : null;
  const effectiveContentWidth =
    domMetrics && widthConstraint.preferredContentWidth == null && domMetrics.width > measuredLayout.contentWidth + 1
      ? Math.min(widthConstraint.maxWidth, Math.ceil(domMetrics.width))
      : measuredLayout.contentWidth;
  const effectiveContentHeight =
    domMetrics && domMetrics.height > measuredLayout.contentHeight + 1
      ? Math.min(NODE_H_HARD_MAX, Math.ceil(domMetrics.height))
      : measuredLayout.contentHeight;
  const wasDomExpanded =
    effectiveContentWidth !== measuredLayout.contentWidth || effectiveContentHeight !== measuredLayout.contentHeight;
  const effectiveTextLayout = wasDomExpanded
    ? {
        ...measuredLayout,
        contentWidth: effectiveContentWidth,
        contentHeight: effectiveContentHeight,
      }
    : measuredLayout;
  const textGeometry = computeNodeTextGeometry(ctx, effectiveTextLayout, textStyle, image);
  const minNodeWidth = getNodeMinimumWidth(liveStyleNode, liveRichText, image, styleContext);
  const previousPreview = editingPreview.value?.nodeId === session.nodeId ? editingPreview.value : null;
  const labelRowMinW = measureNodeLabelRowWidth(ctx, node);
  let computedNodeW = clampNodeDimension(
    Math.max(
      Math.max(effectiveTextLayout.contentWidth, image?.width ?? 0) + NODE_PADDING_X + relayoutMarkerIW + relayoutAccessoryIW,
      labelRowMinW
    ),
    minNodeWidth,
    NODE_W_HARD_MAX
  );
  let computedNodeH = textGeometry.contentBoxTop + textGeometry.contentBoxHeight;
  if (computedNodeW > NODE_W_HARD_MAX || computedNodeH > NODE_H_HARD_MAX) {
    console.warn('node size clamped', { nodeId: session.nodeId, computedNodeW, computedNodeH });
    computedNodeW = Math.min(computedNodeW, NODE_W_HARD_MAX);
    computedNodeH = Math.min(computedNodeH, NODE_H_HARD_MAX);
  }

  editingPreview.value = {
    nodeId: session.nodeId,
    measuredTextW: effectiveTextLayout.contentWidth,
    measuredTextH: effectiveTextLayout.contentHeight,
    computedNodeW,
    computedNodeH,
    lineCount: measuredLayout.lineCount,
    textLineBoxTop: textGeometry.textLineBoxTop,
    textLineBoxHeight: textGeometry.textLineBoxHeight,
    wasDomExpanded,
  };
  editingRelayoutCount += 1;
  const lineCountChanged = !!previousPreview && previousPreview.lineCount !== measuredLayout.lineCount;
  const widthChanged = !previousPreview || previousPreview.computedNodeW !== computedNodeW;
  const heightChanged = !previousPreview || previousPreview.computedNodeH !== computedNodeH;
  const canUseWidthOnlyPreview = !Array.isArray(node.children) || node.children.length === 0;
  if (widthChanged && !heightChanged && previousPreview && canUseWidthOnlyPreview) {
    syncEditingPreviewWidthOnly(session.nodeId, previousPreview.computedNodeW, computedNodeW);
  } else if (widthChanged || heightChanged) {
    scheduleEditingLayoutSync();
  }
  const currentNodeRect = worldBoxes.value.get(session.nodeId);
  if (currentNodeRect) {
    ensureEditingPreviewBoxVisible(
      {
        x: currentNodeRect.x1,
        y: currentNodeRect.y1,
        width: computedNodeW,
        height: computedNodeH,
      },
      40
    );
  }
  requestRender();
  if (lineCountChanged || widthChanged) {
    scheduleEditingCaretFollow(40);
  }
  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-edit-input]', {
      nodeId: session.nodeId,
      textLen: getNodePlainText({ textLexical: editingDraftLexicalState.value }).length,
      measuredTextW: measuredLayout.contentWidth,
      measuredTextH: measuredLayout.contentHeight,
      computedNodeW,
      computedNodeH,
      relayoutCount: editingRelayoutCount,
    });
  }
}

function scheduleEditingPreviewRelayout() {
  if (editingRelayoutRafId != null) return;
  editingRelayoutRafId = requestAnimationFrame(() => {
    editingRelayoutRafId = null;
    relayoutEditingPreviewNow();
  });
}

function clearEditingPreviewLayout() {
  if (editingRelayoutRafId != null) cancelAnimationFrame(editingRelayoutRafId);
  editingRelayoutRafId = null;
  if (editingLayoutSyncRafId != null) cancelAnimationFrame(editingLayoutSyncRafId);
  editingLayoutSyncRafId = null;
  clearEditingCaretFollow();
  editingDomMetrics.value = null;
  editingTextLayoutCache = new Map();
  if (!editingPreview.value) return;
  editingPreview.value = null;
  requestRender();
}

function startEditing(
  nodeId: string,
  options?: {
    mode?: 'append' | 'replace';
    insertedText?: string;
    caretPlacement?: 'start' | 'end' | 'none';
    shouldFocusEditor?: boolean;
    selectAllText?: boolean;
  }
) {
  clearImageInteraction('start-text-editing');
  const node = getNodeById(nodeId);
  if (!node) return;
  const mode = options?.mode ?? 'append';
  const insertedText = options?.insertedText ?? '';
  const caretPlacement = options?.caretPlacement ?? 'end';
  const shouldFocusEditor = options?.shouldFocusEditor ?? true;
  const selectAllText = options?.selectAllText ?? false;
  clearNodePendingSpaceSelectAll(nodeId);
  const beforeRichText = cloneRichText(getNodeRichText(node));
  const beforeLexicalState = cloneLexicalState(getNodeLexicalState(node));
  editingTextLayoutCache = new Map();
  const nextLexicalState =
    mode === 'replace'
      ? createEditingLexicalStateForNode(props.doc, node, nodeId, richTextFromPlain(insertedText))
      : createEditingLexicalStateForNode(props.doc, node, nodeId, beforeRichText);
  const nextRichText = cloneRichText(
    createPersistedRichTextForNode(
      props.doc,
      node,
      nodeId,
      richTextFromLexicalState(nextLexicalState)
    )
  );
  const displayLexicalState = convertLexicalStateFontSizesToRelativeEm(
    nextLexicalState,
    Math.max(1, getNodeTextStyle(node, { doc: props.doc, nodeId }).fontSizePx)
  );
  editingDomMetrics.value = null;
  editingLayoutMutatedSinceStart = false;
  const currentRect = worldBoxes.value.get(nodeId);
  const editingMarkerIW = measureNodeMarkerRow(node).inlineWidth;
  const measureCtx = canvasRef.value?.getContext('2d') ?? null;
  const initialVisualLayout = measureCtx
    ? measureNodeVisualLayout(measureCtx, { ...node, richText: nextRichText }, editingTextLayoutCache, {
        doc: props.doc,
        nodeId,
        richText: nextRichText,
        collapseEmptyText: false,
      })
    : null;
  if (currentRect) ensureNodeVisible(nodeId);
  dumpCanvasTextDiagnostics(nodeId, 'start-editing-before-dom');
  editingSession.value = {
    nodeId,
    initialLexicalState: beforeLexicalState,
    initialRichText: beforeRichText,
    mode,
    caretPlacement,
  };
  editingDraftLexicalState.value = nextLexicalState;
  editingDraftRichText.value = nextRichText;
  editingDisplayLexicalState.value = displayLexicalState;
  editingNodeId.value = nodeId;
  startLexicalEditingSession(nodeId, displayLexicalState, mode, caretPlacement, shouldFocusEditor, { selectAllText });
  const nodes = getMindNodes();
  const editingSubtreeNodeIds = nodes ? collectSubtreeNodeIds(nodes, nodeId) : [];
  if (initialVisualLayout) {
    editingPreview.value = {
      nodeId,
      measuredTextW: initialVisualLayout.textLayout.contentWidth,
      measuredTextH: initialVisualLayout.textLayout.contentHeight,
      computedNodeW: initialVisualLayout.width,
      computedNodeH: initialVisualLayout.bodyHeight,
      lineCount: initialVisualLayout.textLayout.lineCount,
      textLineBoxTop: initialVisualLayout.textGeometry.textLineBoxTop,
      textLineBoxHeight: initialVisualLayout.textGeometry.textLineBoxHeight,
    };
  } else if (currentRect) {
    const currentBodyH = Math.max(NODE_LINE_HEIGHT, currentRect.y2 - currentRect.y1 - getNodeLabelBandHeight(node));
    editingPreview.value = {
      nodeId,
      measuredTextW: Math.max(1, currentRect.x2 - currentRect.x1 - NODE_PADDING_X - editingMarkerIW),
      measuredTextH: Math.max(NODE_LINE_HEIGHT, currentBodyH - NODE_TEXT_INSET_Y * 2),
      computedNodeW: currentRect.x2 - currentRect.x1,
      computedNodeH: currentBodyH,
      lineCount: 1,
      textLineBoxTop: NODE_TEXT_INSET_Y,
      textLineBoxHeight: Math.max(NODE_LINE_HEIGHT, currentBodyH - NODE_TEXT_INSET_Y * 2),
    };
  } else {
    editingPreview.value = null;
  }
  if (mode === 'replace' && initialVisualLayout && currentRect) {
    const prevW = currentRect.x2 - currentRect.x1;
    const prevH = currentRect.y2 - currentRect.y1;
    if (Math.abs(prevW - initialVisualLayout.width) > 0.5 || Math.abs(prevH - initialVisualLayout.height) > 0.5) {
      scheduleEditingLayoutSync();
    }
  }
  editingWidthPreview.value = currentRect && nodes
    ? {
      nodeId,
      baseNodeWidth: Math.ceil(currentRect.x2 - currentRect.x1),
      deltaX: 0,
      subtreeNodeIds: new Set(editingSubtreeNodeIds),
      affectedParentIds: new Set(
        editingSubtreeNodeIds.filter((subtreeNodeId) =>
          Array.isArray(nodes[subtreeNodeId]?.children) && nodes[subtreeNodeId].children.length > 0
        )
      ),
    }
    : null;
  requestRender();
  if (DEBUG_CANVAS_OVERLAY) console.debug('[mind-start-editing]', { nodeId, mode });
  void nextTick().then(() => {
    if (caretPlacement !== 'none') scheduleEditingCaretFollow(40, 5);
    requestAnimationFrame(() => {
      const operationProbe = getActiveMindPerfOperationProbe();
      if (operationProbe && operationProbe.finishMode === 'edit-ready' && operationProbe.targetNodeId === nodeId) {
        finishMindPerfOperationProbe(operationProbe, 'edit-ready', {
          mode,
        });
      }
      if (editingSession.value?.nodeId !== nodeId) return;
      dumpEditorTextDiagnostics(nodeId, `start-editing-${mode}`);
    });
    if (DEBUG_CANVAS_OVERLAY) {
      const overlayRoot = document.querySelector('.lexical-editor-root');
      const overlayStyle = overlayRoot instanceof HTMLElement ? window.getComputedStyle(overlayRoot) : null;
      console.debug('[mind-enter-editing]', {
        nodeId,
        mode,
        initialTextLen: getNodePlainText(node).length,
        appliedFont: getNodeTextStyle(node, { doc: props.doc, nodeId }),
        canvasFontString: getNodeTextStyle(node, { doc: props.doc, nodeId }).canvasFontString,
        overlayComputedStyle: overlayStyle
          ? {
            fontSize: overlayStyle.fontSize,
            fontWeight: overlayStyle.fontWeight,
            fontFamily: overlayStyle.fontFamily,
            lineHeight: overlayStyle.lineHeight,
          }
          : null,
      });
    }
  });
}

function stopEditingSession() {
  clearImageInteraction('stop-text-editing');
  isComposing.value = false;
  clearPendingDirectTypeSeed();
  editingSession.value = null;
  editingDraftLexicalState.value = getNodeLexicalState(null);
  editingDraftRichText.value = getNodeRichText(null);
  editingDisplayLexicalState.value = getNodeLexicalState(null);
  editingWidthPreview.value = null;
  editingNodeId.value = null;
  lexicalEditorManager.stopSession();
  clearEditingPreviewLayout();
  if (hasSelectedNodes.value) syncStylePanelFromSelection();
  else resetTextToggleState();
  focusViewportWithoutScroll();
  void nextTick().then(() => focusViewportWithoutScroll());
}

function commitEditingSession() {
  const session = editingSession.value;
  if (!session) return;
  const node = getNodeById(session.nodeId);
  if (!node) {
    stopEditingSession();
    return;
  }
  const freshestLexicalState = lexicalEditorManager.latestState.value ?? editingDraftLexicalState.value;
  const afterLexicalState = convertLexicalStateRelativeEmToPx(freshestLexicalState, editingBaseFontSizePx.value);
  const afterRichText = createPersistedRichTextForNode(
    props.doc,
    node,
    session.nodeId,
    richTextFromLexicalState(afterLexicalState)
  );
  dumpEditorTextDiagnostics(session.nodeId, 'commit-before-stop');
  logTextDiagnostics(`[mind-text-diagnostics][commit-rich-text] ${session.nodeId}`, {
    nodeId: session.nodeId,
    initialRichText: session.initialRichText,
    draftRichText: editingDraftRichText.value,
    freshestLexicalState,
    afterLexicalState,
    afterRichText,
  });
  if (isRichTextEqual(afterRichText, session.initialRichText)) {
    const needsLayoutRevert = editingLayoutMutatedSinceStart;
    editingLayoutMutatedSinceStart = false;
    stopEditingSession();
    setSingleSelected(session.nodeId);
    if (needsLayoutRevert) {
      void redrawAllInternal('editing-revert-nochange', { restoreViewport: false, forceFullEdgeRebuild: true });
    } else {
      requestRender();
    }
    requestAnimationFrame(() => dumpCanvasTextDiagnostics(session.nodeId, 'commit-nochange-after-render'));
    return;
  }
  executeCommand(
    createUpdateNodeLexicalStateCommand(
      {
        getNodes: getMindNodes,
        setSelection,
        applyMutation: applyDocumentMutation,
      },
      {
        nodeId: session.nodeId,
        beforeLexicalStateJSON: session.initialLexicalState,
        afterLexicalStateJSON: afterLexicalState,
        beforeRichText: getNodeRichText(node),
        afterRichText,
        previousSelection: snapshotSelection(),
        nextSelection: { ids: [session.nodeId], primaryId: session.nodeId },
      }
    )
  );
  editingLayoutMutatedSinceStart = false;
  stopEditingSession();
  requestAnimationFrame(() => dumpCanvasTextDiagnostics(session.nodeId, 'commit-after-render'));
}

function cancelEditingSession() {
  const session = editingSession.value;
  if (!session) return;
  const needsLayoutRevert = editingLayoutMutatedSinceStart;
  editingLayoutMutatedSinceStart = false;
  stopEditingSession();
  setSingleSelected(session.nodeId);
  if (needsLayoutRevert) {
    void redrawAllInternal('editing-cancel-revert', { restoreViewport: false, forceFullEdgeRebuild: true });
  } else {
    requestRender();
  }
}

function onLexicalEditorChange(state: SerializedLexicalEditorState) {
  const nextState = convertLexicalStateRelativeEmToPx(state, editingBaseFontSizePx.value);
  const session = editingSession.value;
  const node = getNodeById(session?.nodeId);
  editingDraftRichText.value = cloneRichText(
    createPersistedRichTextForNode(
      props.doc,
      node,
      session?.nodeId ?? null,
      richTextFromLexicalState(nextState)
    )
  );
  textToggleState.value = {
    bold: getActiveLexicalToggleState('bold'),
    italic: getActiveLexicalToggleState('italic'),
    underline: getActiveLexicalToggleState('underline'),
    strike: getActiveLexicalToggleState('strike'),
  };
  if (isLexicalStateEqual(nextState, editingDraftLexicalState.value)) return;
  editingDraftLexicalState.value = nextState;
  // Clear stale DOM metrics from the previous keystroke so deleting a newline or shortening
  // text shrinks the node height/width immediately on this frame instead of staying stuck.
  editingDomMetrics.value = null;
  scheduleEditingPreviewRelayout();
}

function setLastDeletedNodeId(nodeId: string | null) {
  editorDebugState.value.lastDeletedNodeId = nodeId;
}

function setLastPastedRootId(nodeId: string | null) {
  editorDebugState.value.lastPastedRootId = nodeId;
}

function setFilteredOutDescendantsCount(count: number) {
  editorDebugState.value.filteredOutDescendantsCount = count;
}

function resetCommandDebugState() {
  editorDebugState.value.rebuildCountInLastCommand = 0;
}

function queueEnsureVisibleNodeIds(nodeIds?: string[] | null) {
  if (!nodeIds?.length) return;
  for (const nodeId of nodeIds) {
    if (nodeId) pendingMutationEnsureVisibleNodeIds.add(nodeId);
  }
}

function holdLocalDocWatchSuppression() {
  localDocWatchSuppressionHolds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    requestAnimationFrame(() => {
      localDocWatchSuppressionHolds = Math.max(0, localDocWatchSuppressionHolds - 1);
    });
  };
}

function isLocalDocWatchSuppressed() {
  return localDocWatchSuppressionHolds > 0 || mutationFlushRafId != null || pendingMutationResolvers.length > 0;
}

async function flushScheduledDocumentMutation() {
  mutationFlushRafId = null;
  const ensureVisibleNodeIds = [...pendingMutationEnsureVisibleNodeIds];
  const reason = pendingMutationReason;
  const resolvers = pendingMutationResolvers;
  const shouldMarkDirty = pendingMutationShouldMarkDirty;
  const shouldSmoothEnsureVisible = pendingMutationSmoothEnsureVisible;
  const layoutInvalidationNodeIds = [...pendingLayoutInvalidationNodeIds];
  const addedNodeInfos = [...pendingAddedNodeInfos];
  const removedNodeIds = [...pendingRemovedNodeIds];
  const hiddenNodeIds = [...pendingHiddenNodeIds];
  const touchedParentIds = [...pendingTouchedParentIds];
  const rootAnchorSnapshots = [...pendingRootAnchorSnapshots];
  const reuseDescendantCounts = !pendingForceFullDescendantCounts && pendingReuseDescendantCounts;
  const reuseParentIndex = !pendingForceFullParentIndex && pendingReuseParentIndex;
  const forceFullEdgeRebuild = pendingForceFullEdgeRebuild;
  const trustExistingNodeMeasureCache = pendingTrustExistingNodeMeasureCache;
  const useLayoutChangedNodeIds = !pendingForceFullEdgeRebuild && pendingUseLayoutChangedNodeIds;
  const preserveSubtreeHeightCache = !pendingForceFullSubtreeHeight && layoutInvalidationNodeIds.length > 0;
  const effectiveAddedNodeInfos = pendingForceFullParentIndex ? [] : addedNodeInfos;
  const effectiveRemovedNodeIds = pendingForceFullParentIndex ? [] : removedNodeIds;
  const effectiveTouchedParentIds = pendingForceFullParentIndex ? [] : touchedParentIds;
  pendingMutationEnsureVisibleNodeIds = new Set();
  pendingMutationResolvers = [];
  pendingMutationReason = 'mutation';
  pendingMutationShouldMarkDirty = false;
  pendingMutationSmoothEnsureVisible = false;
  pendingLayoutInvalidationNodeIds = new Set();
  pendingAddedNodeInfos = [];
  pendingRemovedNodeIds = new Set();
  pendingHiddenNodeIds = new Set();
  pendingTouchedParentIds = new Set();
  pendingRootAnchorSnapshots = [];
  pendingReuseDescendantCounts = false;
  pendingReuseParentIndex = false;
  pendingForceFullEdgeRebuild = false;
  pendingTrustExistingNodeMeasureCache = false;
  pendingUseLayoutChangedNodeIds = false;
  pendingForceFullSubtreeHeight = false;
  pendingForceFullParentIndex = false;
  pendingForceFullDescendantCounts = false;
  pendingHasQueuedMutation = false;

  try {
  const perfProbe = getActiveMindPerfProbe();
  const shouldProfileProbeFlush = !!perfProbe && perfProbe.mutationReason === reason;
  const flushStartedAt = shouldProfileProbeFlush ? performance.now() : 0;
  if (perfProbe && shouldProfileProbeFlush) {
    perfProbe.flushStartedAt = flushStartedAt;
    perfProbe.mutationQueueDelayMs = flushStartedAt - (perfProbe.mutationQueuedAt ?? perfProbe.startedAt);
    pushMindPerfAnchor(perfProbe, 'mutation-flush-start', {
      reason,
      queueDelayMs: roundPerfMs(perfProbe.mutationQueueDelayMs),
      ensureVisibleCount: ensureVisibleNodeIds.length,
      invalidateCount: layoutInvalidationNodeIds.length,
      addedNodeCount: addedNodeInfos.length,
    });
  }

  editorDebugState.value.rebuildCountInLastCommand += 1;
  const metrics = await redrawAllInternal(reason, {
    restoreViewport: false,
    preserveSubtreeHeightCache,
    invalidateSubtreeHeightNodeIds: preserveSubtreeHeightCache ? layoutInvalidationNodeIds : [],
    addedNodeInfos: effectiveAddedNodeInfos,
    removedNodeIds: effectiveRemovedNodeIds,
    hiddenNodeIds,
    touchedParentIds: effectiveTouchedParentIds,
    rootAnchorSnapshots,
    reuseDescendantCounts,
    reuseParentIndex,
    forceFullEdgeRebuild,
    trustExistingNodeMeasureCache,
    useLayoutChangedNodeIds,
  });
  const ensureVisibleStartedAt = performance.now();
  if (ensureVisibleNodeIds.length) {
    if (shouldSmoothEnsureVisible) smoothEnsureNodeVisible(ensureVisibleNodeIds[ensureVisibleNodeIds.length - 1]);
    else ensureNodesVisible(ensureVisibleNodeIds);
  }
  const ensureVisibleMs = performance.now() - ensureVisibleStartedAt;
  if (shouldMarkDirty) markContentDirty();

  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-rebuild-flush]', {
      reason,
      layoutRebuildMs: Number(metrics.layoutRebuildMs.toFixed(2)),
      edgesRebuildMs: Number(metrics.edgesRebuildMs.toFixed(2)),
      roughDrawableRegenCount: null,
      totalMs: Number(metrics.totalMs.toFixed(2)),
      ensureVisibleNodeIds,
    });
  }

  if (perfProbe && shouldProfileProbeFlush) {
    perfProbe.nodeCountAfter = getMindPerfNodeCount();
    perfProbe.flushTotalMs = performance.now() - flushStartedAt;
    perfProbe.totalMs = performance.now() - perfProbe.startedAt;
    if (perfProbe.op === 'drag-node' && perfProbe.releaseStartedAt != null) {
      perfProbe.releaseToDropRenderedMs = performance.now() - perfProbe.releaseStartedAt;
    }
    perfProbe.redrawTotalMs = metrics.totalMs;
    perfProbe.layoutRebuildMs = metrics.layoutRebuildMs;
    perfProbe.layoutMeasureMs = metrics.layoutMeasureMs;
    perfProbe.layoutMeasureCalls = metrics.layoutMeasureCalls;
    perfProbe.layoutMeasureCacheHits = metrics.layoutMeasureCacheHits;
    perfProbe.layoutSubtreeMs = metrics.layoutSubtreeMs;
    perfProbe.layoutSubtreeCalls = metrics.layoutSubtreeCalls;
    perfProbe.layoutSubtreeCacheHits = metrics.layoutSubtreeCacheHits;
    perfProbe.layoutPlaceMs = metrics.layoutPlaceMs;
    perfProbe.layoutPlaceCalls = metrics.layoutPlaceCalls;
    perfProbe.worldBoxesBuildMs = metrics.worldBoxesBuildMs;
    perfProbe.parentIndexBuildMs = metrics.parentIndexBuildMs;
    perfProbe.changedNodeScanMs = metrics.changedNodeScanMs;
    perfProbe.changedNodeCount = metrics.changedNodeCount;
    perfProbe.descendantCountsMs = metrics.descendantCountsMs;
    perfProbe.spatialIndexMs = metrics.spatialIndexMs;
    perfProbe.edgeCacheMs = metrics.edgeCacheMs;
    perfProbe.edgeAffectedParentCount = metrics.edgeAffectedParentCount;
    perfProbe.edgeTranslatedParentCount = metrics.edgeTranslatedParentCount;
    perfProbe.edgesRebuildMs = metrics.edgesRebuildMs;
    perfProbe.drawMs = metrics.drawMs;
    perfProbe.ensureVisibleMs = ensureVisibleMs;
    perfProbe.finishedReason = reason;
    pushMindPerfAnchor(perfProbe, 'mutation-flush-end', {
      flushTotalMs: roundPerfMs(perfProbe.flushTotalMs),
      totalMs: roundPerfMs(perfProbe.totalMs),
      redrawTotalMs: roundPerfMs(perfProbe.redrawTotalMs),
      nodeCountAfter: perfProbe.nodeCountAfter,
    });
  }

  const operationProbe = getActiveMindPerfOperationProbe();
  if (
    operationProbe &&
    operationProbe.finishMode === 'flush' &&
    (!operationProbe.mutationReason || operationProbe.mutationReason === reason)
  ) {
    finishMindPerfOperationProbe(operationProbe, 'flush');
  }

  resolvers.forEach((resolver) => resolver.resolve());
  if (perfProbe && shouldProfileProbeFlush) finishMindPerfProbe(perfProbe);
  } catch (error) {
    resolvers.forEach((resolver) => resolver.reject(error));
    throw error;
  } finally {
    resolvers.forEach((resolver) => resolver.release());
  }
}

async function applyDocumentMutation(
  reason: string,
    options?: {
      ensureVisibleNodeId?: string | null;
      ensureVisibleNodeIds?: string[];
      smoothEnsureVisible?: boolean;
      markDirty?: boolean;
      invalidateSubtreeHeightNodeIds?: string[];
      addedNodeInfo?: { nodeId: string; parentId: string | null };
      addedNodeInfos?: Array<{ nodeId: string; parentId: string | null }>;
      removedNodeIds?: string[];
      hiddenNodeIds?: string[];
      touchedParentIds?: string[];
      reuseDescendantCounts?: boolean;
      reuseParentIndex?: boolean;
      forceFullEdgeRebuild?: boolean;
      trustExistingNodeMeasureCache?: boolean;
      useLayoutChangedNodeIds?: boolean;
      flushImmediately?: boolean;
      rootAnchorSnapshots?: Array<{ rootId: string; bodyRect: { x1: number; y1: number; x2: number; y2: number } }>;
  }
) {
  clearMindNodeStyleCache(props.doc);
  const releaseDocWatchSuppression = holdLocalDocWatchSuppression();
  pendingMutationReason = reason;
  pendingMutationShouldMarkDirty = pendingMutationShouldMarkDirty || options?.markDirty !== false;
  pendingMutationSmoothEnsureVisible = pendingMutationSmoothEnsureVisible || options?.smoothEnsureVisible === true;
  queueEnsureVisibleNodeIds(options?.ensureVisibleNodeIds);
  queueEnsureVisibleNodeIds(options?.ensureVisibleNodeId ? [options.ensureVisibleNodeId] : []);
  if (options?.invalidateSubtreeHeightNodeIds?.length) {
    options.invalidateSubtreeHeightNodeIds.forEach((nodeId) => {
      if (nodeId) pendingLayoutInvalidationNodeIds.add(nodeId);
    });
  }
  if (options?.addedNodeInfo?.nodeId) {
    pendingAddedNodeInfos.push(options.addedNodeInfo);
  }
  if (options?.addedNodeInfos?.length) {
    options.addedNodeInfos.forEach((item) => {
      if (item?.nodeId) pendingAddedNodeInfos.push(item);
    });
  }
  if (options?.removedNodeIds?.length) {
    options.removedNodeIds.forEach((nodeId) => {
      if (nodeId) pendingRemovedNodeIds.add(nodeId);
    });
  }
  if (options?.hiddenNodeIds?.length) {
    options.hiddenNodeIds.forEach((nodeId) => {
      if (nodeId) pendingHiddenNodeIds.add(nodeId);
    });
  }
  if (options?.touchedParentIds?.length) {
    options.touchedParentIds.forEach((parentId) => {
      if (parentId) pendingTouchedParentIds.add(parentId);
    });
  }
  if (options?.rootAnchorSnapshots?.length) {
    const mergedByRootId = new Map(pendingRootAnchorSnapshots.map((snapshot) => [snapshot.rootId, snapshot]));
    options.rootAnchorSnapshots.forEach((snapshot) => {
      if (snapshot?.rootId) mergedByRootId.set(snapshot.rootId, snapshot);
    });
    pendingRootAnchorSnapshots = [...mergedByRootId.values()];
  }
  // Conservative coalescing: if ANY queued mutation requires a full rebuild of a derived cache,
  // disable incremental/reuse fast paths for the entire coalesced frame so full-rebuild commands
  // (like Paste / Undo / BatchDeleteMixed) are never poisoned by another mutation's opt-in flags.
  const hasScopedSubtreeInvalidation = Boolean(options?.invalidateSubtreeHeightNodeIds?.length);
  const hasScopedParentIndex = Boolean(
    options?.reuseParentIndex ||
      options?.removedNodeIds?.length ||
      options?.touchedParentIds?.length ||
      options?.addedNodeInfo?.nodeId ||
      options?.addedNodeInfos?.length
  );
  const hasScopedDescendantCounts = Boolean(
    options?.reuseDescendantCounts || options?.addedNodeInfo?.nodeId || options?.addedNodeInfos?.length
  );
  const hasScopedEdgeRebuild = Boolean(
    !options?.forceFullEdgeRebuild &&
      (options?.useLayoutChangedNodeIds ||
        options?.touchedParentIds?.length ||
        options?.addedNodeInfo?.nodeId ||
        options?.addedNodeInfos?.length)
  );
  if (!hasScopedSubtreeInvalidation) pendingForceFullSubtreeHeight = true;
  if (!hasScopedParentIndex) pendingForceFullParentIndex = true;
  if (!hasScopedDescendantCounts) pendingForceFullDescendantCounts = true;
  if (!hasScopedEdgeRebuild) pendingForceFullEdgeRebuild = true;

  if (!pendingHasQueuedMutation) {
    pendingHasQueuedMutation = true;
    pendingReuseDescendantCounts = !!options?.reuseDescendantCounts;
    pendingReuseParentIndex = !!options?.reuseParentIndex;
    pendingTrustExistingNodeMeasureCache = !!options?.trustExistingNodeMeasureCache;
    pendingUseLayoutChangedNodeIds = !!options?.useLayoutChangedNodeIds;
  } else {
    pendingReuseDescendantCounts = pendingReuseDescendantCounts && !!options?.reuseDescendantCounts;
    pendingReuseParentIndex = pendingReuseParentIndex && !!options?.reuseParentIndex;
    pendingTrustExistingNodeMeasureCache =
      pendingTrustExistingNodeMeasureCache && !!options?.trustExistingNodeMeasureCache;
    pendingUseLayoutChangedNodeIds = pendingUseLayoutChangedNodeIds && !!options?.useLayoutChangedNodeIds;
  }
  pendingForceFullEdgeRebuild = pendingForceFullEdgeRebuild || !!options?.forceFullEdgeRebuild;
  noteMindPerfMutationQueued(reason, {
    ensureVisibleCount: options?.ensureVisibleNodeId ? 1 : options?.ensureVisibleNodeIds?.length ?? 0,
    invalidateCount: options?.invalidateSubtreeHeightNodeIds?.length ?? 0,
    addedNodeCount: (options?.addedNodeInfo?.nodeId ? 1 : 0) + (options?.addedNodeInfos?.length ?? 0),
  });
  noteMindPerfOperationMutationQueued(reason);

  return await new Promise<void>((resolve, reject) => {
    pendingMutationResolvers.push({ resolve, reject, release: releaseDocWatchSuppression });
    if (options?.flushImmediately === true) {
      if (mutationFlushRafId != null) cancelAnimationFrame(mutationFlushRafId);
      mutationFlushRafId = null;
      void flushScheduledDocumentMutation().catch((error) => {
        console.error('[mind-mutation-flush] immediate flush failed', error);
      });
      return;
    }
    if (mutationFlushRafId != null) return;
    mutationFlushRafId = requestAnimationFrame(() => {
      void flushScheduledDocumentMutation().catch((error) => {
        console.error('[mind-mutation-flush] scheduled flush failed', error);
      });
    });
  });
}

async function flushPendingDocumentMutation() {
  if (mutationFlushRafId == null && pendingMutationResolvers.length === 0) return;
  if (mutationFlushRafId != null) {
    cancelAnimationFrame(mutationFlushRafId);
  }
  await flushScheduledDocumentMutation();
}

function resolveNewChildRole(parentId: string | null | undefined): MindNodeRole {
  if (!parentId) return 'default';
  return getMindNodeRole(props.doc, parentId) === 'root' ? 'secondary' : 'default';
}

function createNodeRecord(
  nodeId: string,
  initialText = NEW_NODE_TEXT,
  role: MindNodeRole = 'default',
  options?: { parentId?: string | null; insertIndex?: number }
) {
  const lexicalState = lexicalStateFromPlainText(initialText);
  return {
    id: nodeId,
    text: { plain: initialText },
    richText: richTextFromLexicalState(lexicalState),
    textLexical: lexicalState,
    style: createInitialNodeStyleForInsert({
      role,
      doc: props.doc,
      parentId: options?.parentId ?? null,
      insertIndex: options?.insertIndex ?? 0,
    }),
    children: [],
    images: [],
    image: null,
  };
}

function createSummaryNodeRecord(nodeId: string, parentId: string, insertIndex: number) {
  const node = createNodeRecord(nodeId, SUMMARY_DEFAULT_TEXT, 'default', { parentId, insertIndex });
  node.nodeKind = 'summary';
  node.style = {
    shape: {
      ...(node.style?.shape ?? {}),
      fill: '#F49D00',
      stroke: '#111111',
      fillPreset: 'solid',
      borderPreset: 'clean',
      strokeWidthPx: 2,
    },
    text: {
      ...(node.style?.text ?? {}),
      color: '#111111',
      fontWeight: 400,
      fontStyle: 'normal',
    },
  };
  return node;
}

function createFreeTopicNodeRecord(nodeId: string) {
  return createNodeRecord(nodeId, FREE_TOPIC_DEFAULT_TEXT, 'root');
}

function createFreeRootCommandAt(position: { x: number; y: number }) {
  const activeMind = getActiveMind(props.doc);
  const nodes = getMindNodes();
  if (!activeMind || !nodes) return { command: null, newNodeId: null as string | null };
  const previousSelection = snapshotSelection();
  const newNodeId = createNodeId();
  const newRoot = {
    rootId: newNodeId,
    pos: { x: position.x, y: position.y },
    layout: { direction: 'right' as const, hGap: DEFAULT_ROOT_H_GAP, vGap: DEFAULT_ROOT_V_GAP },
    rootKind: 'free' as const,
  };

  const applyRootState = (selection: SelectionSnapshot, reason: string) => {
    const currentMind = getActiveMind(props.doc);
    const currentNodes = getMindNodes();
    if (!currentMind || !currentNodes) return;
    currentMind.roots = Array.isArray(currentMind.roots) ? currentMind.roots : [];
    if (!currentNodes[newNodeId]) {
      currentNodes[newNodeId] = createFreeTopicNodeRecord(newNodeId);
    }
    if (!currentMind.roots.some((root: any) => root?.rootId === newNodeId)) {
      currentMind.roots.push({
        ...newRoot,
        pos: { ...newRoot.pos },
        layout: { ...newRoot.layout },
      });
    }
    setSelection(selection.ids, selection.primaryId, { suppressRender: true });
    void applyDocumentMutation(reason, {
      ensureVisibleNodeId: newNodeId,
      addedNodeInfo: { nodeId: newNodeId, parentId: null },
      reuseDescendantCounts: true,
      reuseParentIndex: true,
      trustExistingNodeMeasureCache: true,
      useLayoutChangedNodeIds: true,
    });
  };

  const restorePreviousSelection = () => {
    const currentNodes = getMindNodes();
    if (!currentNodes) return;
    const nextIds = previousSelection.ids.filter((nodeId) => !!currentNodes[nodeId]);
    const nextPrimaryId = resolveFallbackSelection(previousSelection.primaryId);
    setSelection(nextIds.length ? nextIds : (nextPrimaryId ? [nextPrimaryId] : []), nextPrimaryId, {
      suppressRender: true,
      suppressFocus: true,
    });
  };

  const command: Command = {
    name: 'CreateFreeRootCommand',
    do: () => {
      applyRootState({ ids: [newNodeId], primaryId: newNodeId }, 'history:create-free-root');
    },
    undo: () => {
      const currentMind = getActiveMind(props.doc);
      const currentNodes = getMindNodes();
      if (!currentMind || !currentNodes) return;
      currentMind.roots = Array.isArray(currentMind.roots)
        ? currentMind.roots.filter((root: any) => root?.rootId !== newNodeId)
        : [];
      delete currentNodes[newNodeId];
      editingNodeId.value = null;
      restorePreviousSelection();
      void applyDocumentMutation('history:undo-create-free-root', {
        removedNodeIds: [newNodeId],
        reuseDescendantCounts: true,
        reuseParentIndex: true,
        trustExistingNodeMeasureCache: true,
        useLayoutChangedNodeIds: true,
      });
    },
    redo: () => {
      applyRootState({ ids: [newNodeId], primaryId: newNodeId }, 'history:redo-create-free-root');
    },
  };

  return { command, newNodeId };
}

function createDeleteFreeRootCommand(targetNodeId: string): Command | null {
  const activeMind = getActiveMind(props.doc);
  const nodes = getMindNodes();
  if (!activeMind || !nodes || !isFreeRootNode(targetNodeId)) return null;
  const deletedSnapshot = createSubtreeSnapshot(nodes, targetNodeId);
  if (!deletedSnapshot) return null;
  const previousSelection = snapshotSelection();
  const previousRootIndex = getMindRoots().findIndex((root: any) => root?.rootId === targetNodeId);
  if (previousRootIndex < 0) return null;
  const previousRoot = getMindRoots()[previousRootIndex];
  const deletedNodeIdSet = new Set(deletedSnapshot.nodeIds);
  const survivingSelectedIds = previousSelection.ids.filter((nodeId) => !deletedNodeIdSet.has(nodeId) && !!nodes[nodeId]);
  const nextSelectionId =
    (previousSelection.primaryId && !deletedNodeIdSet.has(previousSelection.primaryId) ? previousSelection.primaryId : null) ??
    survivingSelectedIds[survivingSelectedIds.length - 1] ??
    null;

  const restorePreviousSelection = () => {
    const currentNodes = getMindNodes();
    if (!currentNodes) return;
    const nextIds = previousSelection.ids.filter((nodeId) => !!currentNodes[nodeId]);
    const nextPrimaryId = resolveFallbackSelection(previousSelection.primaryId);
    setSelection(nextIds.length ? nextIds : (nextPrimaryId ? [nextPrimaryId] : []), nextPrimaryId, {
      suppressRender: true,
      suppressFocus: true,
    });
  };

  return {
    name: 'DeleteFreeRootCommand',
    do: () => {
      const currentMind = getActiveMind(props.doc);
      const currentNodes = getMindNodes();
      if (!currentMind || !currentNodes) return;
      currentMind.roots = Array.isArray(currentMind.roots)
        ? currentMind.roots.filter((root: any) => root?.rootId !== targetNodeId)
        : [];
      removeSubtreeSnapshot(currentNodes, deletedSnapshot);
      setLastDeletedNodeId?.(targetNodeId);
      setSingleSelected(nextSelectionId, { suppressRender: true });
      void applyDocumentMutation('history:delete-free-root', {
        ensureVisibleNodeId: nextSelectionId,
        removedNodeIds: deletedSnapshot.nodeIds,
        reuseDescendantCounts: true,
        reuseParentIndex: true,
        trustExistingNodeMeasureCache: true,
        useLayoutChangedNodeIds: true,
      });
    },
    undo: () => {
      const currentMind = getActiveMind(props.doc);
      const currentNodes = getMindNodes();
      if (!currentMind || !currentNodes) return;
      currentMind.roots = Array.isArray(currentMind.roots) ? currentMind.roots : [];
      if (!currentMind.roots.some((root: any) => root?.rootId === previousRoot.rootId)) {
        currentMind.roots.splice(previousRootIndex, 0, JSON.parse(JSON.stringify(previousRoot)));
      }
      insertSubtreeSnapshot(currentNodes, deletedSnapshot);
      restorePreviousSelection();
      void applyDocumentMutation('history:undo-delete-free-root', {
        ensureVisibleNodeId: targetNodeId,
        forceFullEdgeRebuild: true,
      });
    },
    redo: () => {
      const currentMind = getActiveMind(props.doc);
      const currentNodes = getMindNodes();
      if (!currentMind || !currentNodes) return;
      currentMind.roots = Array.isArray(currentMind.roots)
        ? currentMind.roots.filter((root: any) => root?.rootId !== targetNodeId)
        : [];
      removeSubtreeSnapshot(currentNodes, deletedSnapshot);
      setSingleSelected(nextSelectionId, { suppressRender: true });
      void applyDocumentMutation('history:redo-delete-free-root', {
        ensureVisibleNodeId: nextSelectionId,
        removedNodeIds: deletedSnapshot.nodeIds,
        reuseDescendantCounts: true,
        reuseParentIndex: true,
        trustExistingNodeMeasureCache: true,
        useLayoutChangedNodeIds: true,
      });
    },
  };
}

function createCommandSequence(name: string, commands: Array<Command | null | undefined>): Command | null {
  const validCommands = commands.filter((command): command is Command => !!command);
  if (!validCommands.length) return null;
  if (validCommands.length === 1) return validCommands[0];
  return {
    name,
    do: () => {
      validCommands.forEach((command) => command.do());
    },
    undo: () => {
      [...validCommands].reverse().forEach((command) => command.undo());
    },
    redo: () => {
      validCommands.forEach((command) => (command.redo ?? command.do)());
    },
  };
}

function createCreateRelationCommand(fromNodeId: string, toNodeId: string): Command | null {
  if (!canUseNodeForRelation(fromNodeId) || !canUseNodeForRelation(toNodeId) || fromNodeId === toNodeId) return null;
  if (getExistingRelationBetween(fromNodeId, toNodeId)) return null;
  const activeMind = getActiveMind(props.doc);
  if (!activeMind) return null;
  const relationId = createNodeId();
  const relationRecord = {
    id: relationId,
    fromNodeId,
    toNodeId,
    style: null,
    label: null,
  };
  const applyInsert = (reason: string) => {
    const currentMind = getActiveMind(props.doc);
    if (!currentMind) return;
    currentMind.relations = Array.isArray(currentMind.relations) ? currentMind.relations : [];
    if (!currentMind.relations.some((relation: any) => relation?.id === relationId)) {
      currentMind.relations.push(JSON.parse(JSON.stringify(relationRecord)));
    }
    setSelectedRelation(relationId, { suppressRender: true });
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: [fromNodeId, toNodeId],
      markDirty: true,
    });
  };
  const applyDelete = (reason: string) => {
    const currentMind = getActiveMind(props.doc);
    if (!currentMind) return;
    currentMind.relations = Array.isArray(currentMind.relations)
      ? currentMind.relations.filter((relation: any) => relation?.id !== relationId)
      : [];
    if (selectedRelationId.value === relationId) {
      setSelectedRelation(null, { suppressRender: true });
    }
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: [fromNodeId, toNodeId],
      markDirty: true,
    });
  };
  return {
    name: 'CreateRelationCommand',
    do: () => applyInsert('history:create-relation'),
    undo: () => applyDelete('history:undo-create-relation'),
    redo: () => applyInsert('history:redo-create-relation'),
  };
}

function createDeleteRelationCommand(relationId: string): Command | null {
  const activeMind = getActiveMind(props.doc);
  const relation = Array.isArray(activeMind?.relations)
    ? activeMind.relations.find((item: any) => item?.id === relationId)
    : null;
  if (!relation) return null;
  const relationSnapshot = JSON.parse(JSON.stringify(relation));
  const affectedNodeIds = [relationSnapshot.fromNodeId, relationSnapshot.toNodeId].filter(Boolean);
  const applyDelete = (reason: string) => {
    const currentMind = getActiveMind(props.doc);
    if (!currentMind) return;
    currentMind.relations = Array.isArray(currentMind.relations)
      ? currentMind.relations.filter((item: any) => item?.id !== relationId)
      : [];
    if (selectedRelationId.value === relationId) {
      setSelectedRelation(null, { suppressRender: true });
    }
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: affectedNodeIds,
      markDirty: true,
    });
  };
  const applyRestore = (reason: string) => {
    const currentMind = getActiveMind(props.doc);
    if (!currentMind) return;
    currentMind.relations = Array.isArray(currentMind.relations) ? currentMind.relations : [];
    if (!currentMind.relations.some((item: any) => item?.id === relationId)) {
      currentMind.relations.push(JSON.parse(JSON.stringify(relationSnapshot)));
    }
    setSelectedRelation(relationId, { suppressRender: true });
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: affectedNodeIds,
      markDirty: true,
    });
  };
  return {
    name: 'DeleteRelationCommand',
    do: () => applyDelete('history:delete-relation'),
    undo: () => applyRestore('history:undo-delete-relation'),
    redo: () => applyDelete('history:redo-delete-relation'),
  };
}

function createDeleteAllRelationsCommand(): Command | null {
  const relations = getMindRelations();
  if (!relations.length) return null;
  const relationSnapshots = JSON.parse(JSON.stringify(relations));
  const relationIds = new Set<string>(relationSnapshots.map((relation: any) => relation.id).filter(Boolean));
  const affectedNodeIds = Array.from(
    new Set(
      relationSnapshots.flatMap((relation: any) => [relation?.fromNodeId, relation?.toNodeId]).filter(Boolean)
    )
  );
  const applyDelete = (reason: string) => {
    const currentMind = getActiveMind(props.doc);
    if (!currentMind) return;
    currentMind.relations = [];
    setSelectedRelation(null, { suppressRender: true });
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: affectedNodeIds,
      markDirty: true,
    });
  };
  const applyRestore = (reason: string) => {
    const currentMind = getActiveMind(props.doc);
    if (!currentMind) return;
    currentMind.relations = Array.isArray(currentMind.relations) ? currentMind.relations : [];
    relationSnapshots.forEach((relation: any) => {
      if (!currentMind.relations.some((item: any) => item?.id === relation.id)) {
        currentMind.relations.push(JSON.parse(JSON.stringify(relation)));
      }
    });
    allRelationsSelected.value = relationIds.size > 0;
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: affectedNodeIds,
      markDirty: true,
    });
  };
  return {
    name: 'DeleteAllRelationsCommand',
    do: () => applyDelete('history:delete-all-relations'),
    undo: () => applyRestore('history:undo-delete-all-relations'),
    redo: () => applyDelete('history:redo-delete-all-relations'),
  };
}

function createDeleteRelationsForNodeIdsCommand(nodeIds: Iterable<string>): Command | null {
  const deletedNodeIdSet = new Set(Array.from(nodeIds).filter(Boolean));
  if (!deletedNodeIdSet.size) return null;
  const relations = getMindRelations();
  const affectedRelations = relations.filter(
    (relation: any) =>
      deletedNodeIdSet.has(relation?.fromNodeId) || deletedNodeIdSet.has(relation?.toNodeId)
  );
  if (!affectedRelations.length) return null;
  const relationSnapshots = JSON.parse(JSON.stringify(affectedRelations));
  const affectedRelationIds = new Set<string>(relationSnapshots.map((relation: any) => relation.id).filter(Boolean));
  const applyDelete = (reason: string) => {
    const currentMind = getActiveMind(props.doc);
    if (!currentMind) return;
    currentMind.relations = Array.isArray(currentMind.relations)
      ? currentMind.relations.filter((relation: any) => !affectedRelationIds.has(relation?.id))
      : [];
    if (selectedRelationId.value && affectedRelationIds.has(selectedRelationId.value)) {
      setSelectedRelation(null, { suppressRender: true });
    }
    void applyDocumentMutation(reason, { markDirty: true });
  };
  const applyRestore = (reason: string) => {
    const currentMind = getActiveMind(props.doc);
    if (!currentMind) return;
    currentMind.relations = Array.isArray(currentMind.relations) ? currentMind.relations : [];
    relationSnapshots.forEach((relation: any) => {
      if (!currentMind.relations.some((item: any) => item?.id === relation.id)) {
        currentMind.relations.push(JSON.parse(JSON.stringify(relation)));
      }
    });
    void applyDocumentMutation(reason, { markDirty: true });
  };
  return {
    name: 'DeleteAttachedRelationsCommand',
    do: () => applyDelete('history:delete-attached-relations'),
    undo: () => applyRestore('history:undo-delete-attached-relations'),
    redo: () => applyDelete('history:redo-delete-attached-relations'),
  };
}

function createBatchDeleteFreeRootSelectionCommand(targetNodeIds: string[]): Command | null {
  const nodes = getMindNodes();
  const currentRoots = getMindRoots();
  if (!nodes || !targetNodeIds.length || !currentRoots.length) return null;
  const uniqueRootIds = Array.from(new Set(targetNodeIds)).filter((nodeId) => isFreeRootNode(nodeId));
  if (!uniqueRootIds.length) return null;
  const snapshots = uniqueRootIds
    .map((rootId) => {
      const snapshot = createSubtreeSnapshot(nodes, rootId);
      const rootIndex = currentRoots.findIndex((root: any) => root?.rootId === rootId);
      const rootEntry = rootIndex >= 0 ? currentRoots[rootIndex] : null;
      if (!snapshot || !rootEntry) return null;
      return {
        rootId,
        snapshot,
        rootIndex,
        rootEntry: JSON.parse(JSON.stringify(rootEntry)),
      };
    })
    .filter((value): value is NonNullable<typeof value> => !!value)
    .sort((a, b) => a.rootIndex - b.rootIndex);
  if (!snapshots.length) return null;

  const previousSelection = snapshotSelection();
  const removedNodeIds = snapshots.flatMap(({ snapshot }) => snapshot.nodeIds);
  const removedNodeIdSet = new Set(removedNodeIds);
  const survivingSelectedIds = previousSelection.ids.filter((nodeId) => !removedNodeIdSet.has(nodeId) && !!nodes[nodeId]);
  const nextSelectionId =
    (previousSelection.primaryId && !removedNodeIdSet.has(previousSelection.primaryId) ? previousSelection.primaryId : null) ??
    survivingSelectedIds[survivingSelectedIds.length - 1] ??
    getRootNodeId();

  const restorePreviousSelection = () => {
    const currentNodes = getMindNodes();
    if (!currentNodes) return;
    const nextIds = previousSelection.ids.filter((nodeId) => !!currentNodes[nodeId]);
    const nextPrimaryId = resolveFallbackSelection(previousSelection.primaryId);
    setSelection(nextIds.length ? nextIds : (nextPrimaryId ? [nextPrimaryId] : []), nextPrimaryId, {
      suppressRender: true,
      suppressFocus: true,
    });
  };

  const applyDelete = (reason: string) => {
    const activeMind = getActiveMind(props.doc);
    const currentNodes = getMindNodes();
    if (!activeMind || !currentNodes) return;
    activeMind.roots = Array.isArray(activeMind.roots)
      ? activeMind.roots.filter((root: any) => !snapshots.some((item) => item.rootId === root?.rootId))
      : [];
    snapshots.forEach(({ snapshot }) => removeSubtreeSnapshot(currentNodes, snapshot));
    setLastDeletedNodeId?.(snapshots[snapshots.length - 1]?.rootId ?? null);
    setSingleSelected(nextSelectionId, { suppressRender: true });
    void applyDocumentMutation(reason, {
      ensureVisibleNodeId: nextSelectionId,
      removedNodeIds,
      reuseDescendantCounts: true,
      reuseParentIndex: true,
      trustExistingNodeMeasureCache: true,
      useLayoutChangedNodeIds: true,
    });
  };

  const applyRestore = (reason: string) => {
    const activeMind = getActiveMind(props.doc);
    const currentNodes = getMindNodes();
    if (!activeMind || !currentNodes) return;
    activeMind.roots = Array.isArray(activeMind.roots) ? activeMind.roots : [];
    snapshots.forEach(({ rootEntry, rootIndex, snapshot }) => {
      if (!activeMind.roots.some((root: any) => root?.rootId === rootEntry.rootId)) {
        activeMind.roots.splice(Math.min(rootIndex, activeMind.roots.length), 0, JSON.parse(JSON.stringify(rootEntry)));
      }
      insertSubtreeSnapshot(currentNodes, snapshot);
    });
    restorePreviousSelection();
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: uniqueRootIds,
      forceFullEdgeRebuild: true,
    });
  };

  return {
    name: 'BatchDeleteFreeRootsCommand',
    do: () => applyDelete('history:batch-delete-free-roots'),
    undo: () => applyRestore('history:undo-batch-delete-free-roots'),
    redo: () => applyDelete('history:redo-batch-delete-free-roots'),
  };
}

function getDocumentTitleForSave(docSnapshot: any = props.doc) {
  const activeMind = getActiveMind(docSnapshot);
  const rootId = typeof activeMind?.roots?.[0]?.rootId === 'string' ? activeMind.roots[0].rootId : null;
  const rootNode = rootId && activeMind?.nodes ? activeMind.nodes[rootId] : null;
  const rootTitle = getNodePlainText(rootNode).trim();
  const manifestTitle = typeof docSnapshot?.manifest?.title === 'string' ? docSnapshot.manifest.title.trim() : '';
  return rootTitle || manifestTitle || '中心主题';
}

async function buildRemoteUploadFile(fileName: string) {
  if (!props.docId) {
    throw new Error('当前文档不存在，无法上传远程 amind');
  }
  const payload = await window.electronAPI.amind.buildUploadPayload({
    docId: props.docId,
    fallbackFileName: ensureAmindFileName(fileName, getDocumentTitleForSave()),
  });
  const bytes = payload?.bytes ? new Uint8Array(payload.bytes) : null;
  if (!bytes?.length) {
    throw new Error('生成远程 amind 文件失败');
  }
  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  return {
    file: blob,
    fileName: ensureAmindFileName(fileName, payload?.fileName || getDocumentTitleForSave()),
    savedAt: typeof payload?.savedAt === 'string' ? payload.savedAt : null,
    title: typeof payload?.title === 'string' ? payload.title : null,
  };
}

async function refreshRemoteBindingAfterUpload(binding: MindRemoteBinding) {
  const response: any = await ApiCheckProjectFileExists({
    project: binding.projectId,
    folder: binding.folder,
    name: binding.fileName,
  });
  if (response?.result === 0 || !response?.data) {
    return binding;
  }
  return buildRemoteBindingFromTarget({
    projectId: binding.projectId,
    projectName: binding.projectName,
    folder: response.data.folder ?? binding.folder,
    fileId: response.data.id ?? binding.fileId,
    fileName: response.data.name ?? binding.fileName,
    filePath: response.data.path ?? binding.filePath,
    boundAt: binding.boundAt,
  }) ?? binding;
}

async function saveRemoteDocument(
  binding: MindRemoteBinding,
  saveOptions?: { skipRemoteExistsCheck?: boolean }
) {
  const createRemoteBindingInvalidError = (message: string) => {
    const error = new Error(message);
    (error as Error & { remoteBindingInvalid?: boolean }).remoteBindingInvalid = true;
    return error;
  };
  if (!saveOptions?.skipRemoteExistsCheck) {
    const existsResponse: any = await ApiCheckProjectFileExists({
      project: binding.projectId,
      folder: binding.folder,
      name: binding.fileName,
    });
    if (existsResponse?.result === 0) {
      throw createRemoteBindingInvalidError(
        existsResponse?.data || existsResponse?.msg || '原绑定远程文件当前无法访问，已自动解除绑定'
      );
    }
    if (!existsResponse?.data?.exists) {
      throw createRemoteBindingInvalidError('原绑定远程文件已不存在，已自动解除绑定');
    }
  }

  const remoteFile = await buildRemoteUploadFile(binding.fileName);
  const formData = new FormData();
  formData.append('files', remoteFile.file, remoteFile.fileName);
  const response: any = await ApiUploadProjectEntries(formData, {
    project: binding.projectId,
    folder: binding.folder,
  });
  if (response?.result === 0) {
    const error = new Error(response?.data || response?.msg || '保存远程 amind 失败');
    const message = `${response?.data || response?.msg || ''}`;
    if (message.includes('不存在') || message.includes('无权限') || message.includes('权限') || message.includes('not exist')) {
      (error as Error & { remoteBindingInvalid?: boolean }).remoteBindingInvalid = true;
    }
    throw error;
  }
  const nextBinding = await refreshRemoteBindingAfterUpload(binding);
  setRemoteBinding(props.doc, nextBinding);
  return {
    savedAt: remoteFile.savedAt,
    title: remoteFile.title,
  };
}

const AUTO_DRAFT_DEBOUNCE_MS = 2000;
let autoDraftTimerId: number | null = null;
let lastDraftSavedRevision = -1;

function clearAutoDraftTimer() {
  if (autoDraftTimerId != null) {
    window.clearTimeout(autoDraftTimerId);
    autoDraftTimerId = null;
  }
}

async function flushRecoveryDraftNow() {
  clearAutoDraftTimer();
  const docId = props.docId;
  const doc = props.doc;
  if (!docId || !doc || !isDirty.value) return false;
  const rev = contentRevision.value;
  if (lastDraftSavedRevision === rev) return true;
  try {
    ensureMindRoots(doc);
    writeViewportToDoc();
    const plain = toPlainDoc(doc);
    await window.electronAPI.amind.recoverySaveDraft?.({
      docId,
      doc: plain,
      title: getDocumentTitleForSave(doc),
    });
    lastDraftSavedRevision = rev;
    return true;
  } catch (error) {
    console.warn('[mind-recovery] auto-draft save failed', error);
    return false;
  }
}

async function applyRestoredDraft(nextDoc: any) {
  if (!nextDoc || typeof nextDoc !== 'object' || !props.doc) return false;
  if (editingSession.value) cancelEditingSession();
  clearPersistTimer();
  clearAutoDraftTimer();
  clearImageInteraction('apply-restored-draft');
  clearDragTransient('apply-restored-draft');
  clearMarqueeTransient('apply-restored-draft');
  clearRelationDraft({ suppressRender: true });
  resetInteractionToIdle('apply-restored-draft');
  hoverNodeId.value = null;
  collapseTagHoverNodeId.value = null;
  collapseTagStickyNodeId.value = null;
  setSelection([], null);
  setSelectedRelation(null, { suppressRender: true });

  const releaseDocWatchSuppression = holdLocalDocWatchSuppression();
  try {
    for (const key of Object.keys(props.doc)) {
      delete props.doc[key];
    }
    Object.assign(props.doc, nextDoc);
    ensureMindRoots(props.doc);
    history.clear();
    contentRevision.value = Math.max(contentRevision.value, lastSavedContentRevision.value) + 1;
    lastDraftSavedRevision = contentRevision.value;
    saveError.value = null;
    await redrawAllInternal('apply-restored-draft', { restoreViewport: true });
  } finally {
    releaseDocWatchSuppression();
  }
  emitSaveState(props.filePath ?? null);
  emitNodeCountState();
  syncStylePanelFromSelection();
  requestRender();
  return true;
}

async function reloadFromDisk() {
  const docId = props.docId;
  if (!docId || !props.doc) return false;
  try {
    if (editingSession.value) cancelEditingSession();
    clearPersistTimer();
    clearAutoDraftTimer();
    clearImageInteraction('reload-from-disk');
    clearDragTransient('reload-from-disk');
    clearMarqueeTransient('reload-from-disk');
    clearRelationDraft({ suppressRender: true });
    resetInteractionToIdle('reload-from-disk');
    hoverNodeId.value = null;
    collapseTagHoverNodeId.value = null;
    collapseTagStickyNodeId.value = null;
    setSelection([], null);
    setSelectedRelation(null, { suppressRender: true });

    const reloaded = await window.electronAPI.amind.reloadFromDisk?.({ docId });
    if (!reloaded?.ok || !reloaded?.doc) return false;

    const releaseDocWatchSuppression = holdLocalDocWatchSuppression();
    try {
      for (const key of Object.keys(props.doc)) {
        delete props.doc[key];
      }
      Object.assign(props.doc, reloaded.doc);
      ensureMindRoots(props.doc);
      history.clear();
      contentRevision.value += 1;
      lastSavedContentRevision.value = contentRevision.value;
      lastDraftSavedRevision = -1;
      saveError.value = null;
      if (typeof reloaded.filePath === 'string') {
        emit('filePathChange', reloaded.filePath);
      }
      emit('docReloaded', {
        doc: props.doc,
        filePath: reloaded.filePath ?? props.filePath ?? null,
      });
      await redrawAllInternal('reload-from-disk', { restoreViewport: true });
    } finally {
      releaseDocWatchSuppression();
    }
    emitSaveState(reloaded.filePath ?? props.filePath ?? null);
    emitNodeCountState();
    syncStylePanelFromSelection();
    requestRender();
    return true;
  } catch (error) {
    console.error('[mind-reload-from-disk]', error);
    const message = error instanceof Error ? error.message : '从磁盘重新加载失败';
    if (typeof window.$toast === 'function') {
      window.$toast({ title: message, type: 'error' });
    } else {
      window.alert(message);
    }
    return false;
  }
}

const { saveDocument, saveDocumentAs } = useSaveFlow({
  getDoc: () => props.doc,
  getDocId: () => props.docId,
  getFilePath: () => props.filePath ?? null,
  getDocumentTitleForSave,
  clearPersistTimer,
  hasEditingSession: () => !!editingSession.value,
  commitEditingSession,
  flushPendingDocumentMutation,
  writeViewportToDoc,
  emitFilePathChange: (value) => emit('filePathChange', value),
  emitSaveState,
  isSaving,
  saveError,
  contentRevision,
  lastSavedContentRevision,
  reloadFromDisk,
  getRemoteBinding: () => getRemoteBinding(props.doc),
  saveRemoteDocument,
  clearRemoteBindingOnFailure: async () => {
    const currentBinding = getRemoteBinding(props.doc);
    if (!currentBinding) return false;
    // Only clear the stale remote binding; never touch the local filePath binding here.
    setRemoteBinding(props.doc, null);
    await applyDocumentMutation('remote-binding-cleared-after-save-failure', { markDirty: false });
    emitSaveState();
    return true;
  },
});

function getDocumentTitleForExport(docSnapshot: any = props.doc) {
  return getDocumentTitleForSave(docSnapshot) || '思维导图';
}

function sanitizeExportBaseName(raw: string) {
  return raw
    .replace(/\s+/g, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .trim() || '思维导图';
}

function getLocalFileBaseName(filePath: string | null | undefined = props.filePath ?? null) {
  const fileName = getFileDisplayName(filePath);
  return fileName.replace(/\.[^.]+$/u, '').trim();
}

function getExportXmindBaseName(docSnapshot: any = props.doc, filePath: string | null | undefined = props.filePath ?? null) {
  const localFileBaseName = getLocalFileBaseName(filePath);
  if (localFileBaseName) return sanitizeExportBaseName(localFileBaseName);
  return sanitizeExportBaseName(getDocumentTitleForSave(docSnapshot) || getDocumentTitleForExport(docSnapshot));
}

function getSearchResultsExportBaseName() {
  const suffix = searchPanelTab.value === 'text' ? '搜索结果' : '标记结果';
  return sanitizeExportBaseName(`${getDocumentTitleForExport()}-${suffix}`);
}

function collectAncestorNodeIdsFromIndex(
  startNodeId: string | null | undefined,
  nextParentIndex: Map<string, { parentId: string; index: number }>
) {
  const ids: string[] = [];
  let currentId = startNodeId ?? null;
  while (currentId) {
    ids.push(currentId);
    const parentInfo = nextParentIndex.get(currentId);
    currentId = parentInfo?.parentId ?? null;
  }
  return ids;
}

function buildSearchResultsExportDoc(resultNodeIds: string[]) {
  if (!props.doc) return null;
  const exportDoc = toPlainDoc(props.doc);
  ensureMultiMindDoc(exportDoc);
  const activeMind = getActiveMind(exportDoc);
  if (!activeMind) return null;
  const nodes = activeMind.nodes as Record<string, any> | null | undefined;
  if (!nodes) return null;
  const parentIndex = buildParentIndex(nodes);
  const includedNodeIds = new Set<string>();
  for (const nodeId of resultNodeIds) {
    if (!nodes[nodeId]) continue;
    collectAncestorNodeIdsFromIndex(nodeId, parentIndex).forEach((ancestorId) => includedNodeIds.add(ancestorId));
    collectSubtreeNodeIds(nodes, nodeId).forEach((descendantId) => includedNodeIds.add(descendantId));
  }
  const rootId = typeof activeMind.roots?.[0]?.rootId === 'string' ? activeMind.roots[0].rootId : null;
  if (rootId && nodes[rootId]) includedNodeIds.add(rootId);
  if (!includedNodeIds.size || (rootId && !includedNodeIds.has(rootId))) return null;

  const nextNodes: Record<string, any> = {};
  for (const nodeId of includedNodeIds) {
    const node = nodes[nodeId];
    if (!node) continue;
    const clonedNode = JSON.parse(JSON.stringify(node));
    const children = Array.isArray(clonedNode.children) ? clonedNode.children : [];
    clonedNode.children = children.filter((childId: string) => typeof childId === 'string' && includedNodeIds.has(childId));
    nextNodes[nodeId] = clonedNode;
  }
  if (rootId && !nextNodes[rootId]) return null;

  const exportTitle = `${getDocumentTitleForExport()} - ${searchPanelTab.value === 'text' ? '搜索结果' : '标记结果'}`;
  activeMind.nodes = nextNodes;
  activeMind.title = exportTitle;
  activeMind.roots = Array.isArray(activeMind.roots)
    ? activeMind.roots.filter((root: any) => typeof root?.rootId === 'string' && !!nextNodes[root.rootId])
    : [];
  activeMind.view = {
    ...(activeMind.view ?? {}),
    viewport: {},
  };
  const activeMindId = typeof activeMind.id === 'string' && activeMind.id ? activeMind.id : 'mind-1';
  exportDoc.mind = {
    ...(exportDoc.mind ?? {}),
    activeMindId,
    order: [activeMindId],
    minds: {
      [activeMindId]: activeMind,
    },
  };
  exportDoc.manifest = {
    ...(exportDoc.manifest ?? {}),
    title: exportTitle,
  };
  return exportDoc;
}

async function exportPlainDocAsXmind(doc: any, defaultPath: string) {
  const thumbnailBytes = await exportMindPreviewPng(doc).catch(() => null);
  const result = await window.electronAPI.amind.exportXmindDocDialog({
    doc,
    defaultPath,
    thumbnailBytes: thumbnailBytes ?? undefined,
  });
  return !!result?.filePath;
}

async function exportPlainDocAsAmind(doc: any, defaultPath: string) {
  const result = await window.electronAPI.amind.exportAmindDialog({
    doc,
    defaultPath,
  });
  return !!result?.filePath;
}

async function exportCurrentSearchResults() {
  if (!props.doc || isSaving.value || !canExportCurrentSearchResults.value) return false;
  closeSearchExportDropdown();
  const resultNodeIds = Array.from(
    new Set(
      currentSearchResults.value
        .map((entry) => entry.nodeId)
        .filter((nodeId) => typeof nodeId === 'string' && !!getNodeById(nodeId))
    )
  );
  if (!resultNodeIds.length) {
    window.$toast?.({ title: '当前搜索结果没有可导出的节点', type: 'error' });
    return false;
  }
  isExportingSearchResults.value = true;
  try {
    clearPersistTimer();
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    const exportDoc = buildSearchResultsExportDoc(resultNodeIds);
    if (!exportDoc) {
      window.$toast?.({ title: '构建导出文档失败', type: 'error' });
      return false;
    }
    const defaultPath = `${getSearchResultsExportBaseName()}.${searchExportFormat.value === 'xmind' ? 'xmind' : 'amind'}`;
    const exported = searchExportFormat.value === 'xmind'
      ? await exportPlainDocAsXmind(exportDoc, defaultPath)
      : await exportPlainDocAsAmind(exportDoc, defaultPath);
    if (!exported) return false;
    window.$toast?.({ title: '导出完成' });
    return true;
  } catch (error) {
    console.error('[mind-export-search-results]', error);
    window.$toast?.({
      title: error instanceof Error ? error.message : '导出搜索结果失败',
      type: 'error',
    });
    return false;
  } finally {
    isExportingSearchResults.value = false;
  }
}

async function exportXmind() {
  if (!props.doc || !props.docId || isSaving.value) return false;
  try {
    clearPersistTimer();
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    ensureMultiMindDoc(props.doc);
    writeViewportToDoc();
    const plain = toPlainDoc(props.doc);
    await window.electronAPI.amind.docUpdate({ docId: props.docId, doc: plain });
    const defaultPath = `${getExportXmindBaseName(plain, props.filePath)}.xmind`;
    const thumbnailBytes = await exportMindPreviewPng(plain).catch(() => null);
    const result = await window.electronAPI.amind.exportXmindDialog({
      docId: props.docId,
      defaultPath,
      thumbnailBytes: thumbnailBytes ?? undefined,
    });
    if (result?.filePath && result?.skippedUnreachableNodes > 0) {
      window.$toast?.({
        title: `已跳过 ${result.skippedUnreachableNodes} 个历史残留节点并导出 XMind`,
        type: 'success',
      });
    }
    return !!result?.filePath;
  } catch (error) {
    console.error('[mind-export-xmind]', error);
    const title = error instanceof Error ? error.message : '导出 XMind 失败';
    window.$toast({ title, type: 'error' });
    return false;
  }
}

async function exportMarkdown() {
  if (!props.doc || !props.docId || isSaving.value) return false;
  try {
    clearPersistTimer();
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    ensureMultiMindDoc(props.doc);
    writeViewportToDoc();
    const plain = toPlainDoc(props.doc);
    await window.electronAPI.amind.docUpdate({ docId: props.docId, doc: plain });
    const defaultPath = `${getExportXmindBaseName(plain, props.filePath)}.md`;
    const result = await window.electronAPI.amind.exportMarkdownDialog({
      docId: props.docId,
      defaultPath,
    });
    return !!result?.filePath;
  } catch (error) {
    console.error('[mind-export-markdown]', error);
    const title = error instanceof Error ? error.message : '导出 Markdown 失败';
    window.$toast({ title, type: 'error' });
    return false;
  }
}

async function exportJson() {
  if (!props.doc || !props.docId || isSaving.value) return false;
  try {
    clearPersistTimer();
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    ensureMultiMindDoc(props.doc);
    writeViewportToDoc();
    const plain = toPlainDoc(props.doc);
    await window.electronAPI.amind.docUpdate({ docId: props.docId, doc: plain });
    const defaultPath = `${getExportXmindBaseName(plain, props.filePath)}.json`;
    const result = await window.electronAPI.amind.exportJsonDialog({
      docId: props.docId,
      defaultPath,
    });
    return !!result?.filePath;
  } catch (error) {
    console.error('[mind-export-json]', error);
    const title = error instanceof Error ? error.message : '导出 JSON 失败';
    window.$toast({ title, type: 'error' });
    return false;
  }
}

async function exportPng() {
  if (!props.doc || !props.docId) return false;
  try {
    clearPersistTimer();
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    ensureMindRoots(props.doc);
    const rendered = await exportMindHighResPng(props.doc, { dpr: 2 });
    if (!rendered?.bytes?.length) {
      window.$toast?.({ title: '生成高清图片失败', type: 'error' });
      return false;
    }
    const defaultPath = `${getExportXmindBaseName(props.doc, props.filePath)}.png`;
    const result = await window.electronAPI.amind.exportPngDialog({
      defaultPath,
      bytes: rendered.bytes,
    });
    if (result?.filePath) {
      window.$toast?.({ title: '已导出高清 PNG 图片', type: 'success' });
      return true;
    }
    return false;
  } catch (error) {
    console.error('[mind-export-png]', error);
    const title = error instanceof Error ? error.message : '导出 PNG 失败';
    window.$toast?.({ title, type: 'error' });
    return false;
  }
}

async function exportSvg(rootNodeId?: string | null) {
  if (!props.doc) return false;
  try {
    clearPersistTimer();
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    ensureMindRoots(props.doc);
    const rendered = await exportMindSvg(props.doc, { rootNodeId: rootNodeId ?? undefined });
    if (!rendered?.svg) {
      window.$toast?.({ title: '生成 SVG 矢量图失败', type: 'error' });
      return false;
    }
    const branchTitle = rootNodeId ? (getNodePlainText(getNodeById(rootNodeId)) || '分支').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) : null;
    const defaultPath = `${branchTitle || getExportXmindBaseName(props.doc, props.filePath)}.svg`;
    if (typeof window.electronAPI?.amind?.exportSvgDialog === 'function') {
      try {
        const result = await window.electronAPI.amind.exportSvgDialog({
          defaultPath,
          svg: rendered.svg,
        });
        if (result?.filePath) {
          window.$toast?.({ title: '已导出 SVG 矢量图', type: 'success' });
          return true;
        }
        return false;
      } catch (ipcErr) {
        const msg = ipcErr instanceof Error ? ipcErr.message : String(ipcErr);
        if (!msg.includes('No handler registered')) throw ipcErr;
      }
    }
    const blob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultPath;
    a.click();
    URL.revokeObjectURL(url);
    window.$toast?.({ title: '已导出 SVG 矢量图', type: 'success' });
    return true;
  } catch (error) {
    console.error('[mind-export-svg]', error);
    window.$toast?.({ title: error instanceof Error ? error.message : '导出 SVG 失败', type: 'error' });
    return false;
  }
}

async function exportPdf(rootNodeId?: string | null) {
  if (!props.doc) return false;
  try {
    clearPersistTimer();
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    ensureMindRoots(props.doc);
    const rendered = await exportMindSvg(props.doc, { rootNodeId: rootNodeId ?? undefined });
    if (!rendered?.svg) {
      window.$toast?.({ title: '生成 PDF 文档失败', type: 'error' });
      return false;
    }
    const branchTitle = rootNodeId ? (getNodePlainText(getNodeById(rootNodeId)) || '分支').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) : null;
    const defaultPath = `${branchTitle || getExportXmindBaseName(props.doc, props.filePath)}.pdf`;
    if (typeof window.electronAPI?.amind?.exportPdfDialog === 'function') {
      try {
        const result = await window.electronAPI.amind.exportPdfDialog({
          defaultPath,
          svg: rendered.svg,
          width: rendered.width,
          height: rendered.height,
        });
        if (result?.filePath) {
          window.$toast?.({ title: '已导出 PDF 文档', type: 'success' });
          return true;
        }
        return false;
      } catch (ipcErr) {
        const msg = ipcErr instanceof Error ? ipcErr.message : String(ipcErr);
        if (msg.includes('No handler registered')) {
          window.$toast?.({ title: '请先重启桌面端应用以启用 PDF 矢量打印能力', type: 'error' });
          return false;
        }
        throw ipcErr;
      }
    }
    window.$toast?.({ title: '当前环境不支持直接导出 PDF', type: 'error' });
    return false;
  } catch (error) {
    console.error('[mind-export-pdf]', error);
    window.$toast?.({ title: error instanceof Error ? error.message : '导出 PDF 失败', type: 'error' });
    return false;
  }
}

async function exportBranchAs(nodeId: string, format: 'png' | 'svg' | 'pdf' | 'xmind' | 'markdown') {
  if (!props.doc || !nodeId) return false;
  const safeBase = (getNodePlainText(getNodeById(nodeId)) || '分支')
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .slice(0, 40) || '分支';
  if (format === 'svg') return exportSvg(nodeId);
  if (format === 'pdf') return exportPdf(nodeId);
  try {
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    if (format === 'png') {
      const rendered = await exportMindHighResPng(props.doc, { rootNodeId: nodeId, dpr: 2 });
      if (!rendered?.bytes?.length) {
        window.$toast?.({ title: '生成分支 PNG 失败', type: 'error' });
        return false;
      }
      const result = await window.electronAPI.amind.exportPngDialog({
        defaultPath: `${safeBase}.png`,
        bytes: rendered.bytes,
      });
      if (result?.filePath) {
        window.$toast?.({ title: '已导出分支 PNG 图片', type: 'success' });
        return true;
      }
      return false;
    }
    const branchDoc = buildBranchSubtreeDoc(props.doc, nodeId);
    if (!branchDoc) return false;
    if (format === 'xmind') {
      const exported = await exportPlainDocAsXmind(branchDoc, `${safeBase}.xmind`);
      if (exported) window.$toast?.({ title: '已导出分支 XMind', type: 'success' });
      return exported;
    }
    if (format === 'markdown') {
      const result = await window.electronAPI.amind.exportMarkdownDocDialog({
        doc: branchDoc,
        defaultPath: `${safeBase}.md`,
      });
      if (result?.filePath) {
        window.$toast?.({ title: '已导出分支 Markdown', type: 'success' });
        return true;
      }
      return false;
    }
    return false;
  } catch (error) {
    console.error('[mind-export-branch]', error);
    window.$toast?.({ title: error instanceof Error ? error.message : '导出分支失败', type: 'error' });
    return false;
  }
}

async function writePngViaWebClipboard(bytes: Uint8Array) {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    return false;
  }
  const pngBlob = new Blob([Uint8Array.from(bytes)], { type: 'image/png' });
  const writeOnce = () => navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
  try {
    if (!document.hasFocus()) {
      window.focus();
      await new Promise((resolve) => window.setTimeout(resolve, 60));
    }
    await writeOnce();
    return true;
  } catch (error) {
    // Native context menu dismissal can momentarily blur the window; refocus and retry once.
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      window.focus();
      await new Promise((resolve) => window.setTimeout(resolve, 100));
      await writeOnce();
      return true;
    }
    throw error;
  }
}

async function copyBranchAsImage(nodeId: string) {
  if (!props.doc || !nodeId) return false;
  try {
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    const rendered = await exportMindHighResPng(props.doc, { rootNodeId: nodeId, dpr: 2 });
    if (!rendered?.bytes?.length) {
      window.$toast?.({ title: '生成分支图片失败', type: 'error' });
      return false;
    }
    let copied = false;
    if (typeof window.electronAPI?.mindClipboard?.writePngImage === 'function') {
      copied = await window.electronAPI.mindClipboard.writePngImage({
        bytes: rendered.bytes,
      });
    }
    if (!copied) {
      copied = await writePngViaWebClipboard(rendered.bytes);
    }
    if (copied) {
      window.$toast?.({ title: '已复制分支图片到剪贴板', type: 'success' });
      return true;
    }
    window.$toast?.({ title: '写入剪贴板失败', type: 'error' });
    return false;
  } catch (error) {
    console.error('[mind-copy-branch-image]', error);
    const title = error instanceof Error ? error.message : '复制分支图片失败';
    window.$toast?.({ title, type: 'error' });
    return false;
  }
}

function resetTransientBeforeBoardChange(reason: string) {
  if (editingSession.value) commitEditingSession();
  drillDownRootId.value = null;
  closeAccessoryPopover();
  hoveredAccessory.value = null;
  clearPersistTimer();
  writeViewportToDoc();
  clearImageInteraction(reason);
  clearDragTransient(reason);
  clearMarqueeTransient(reason);
  clearRelationDraft({ suppressRender: true });
  resetInteractionToIdle(reason);
  hoverNodeId.value = null;
  collapseTagHoverNodeId.value = null;
  collapseTagStickyNodeId.value = null;
  setSelection([], null);
  setSelectedRelation(null, { suppressRender: true });
}

async function addMindBoard(title?: string) {
  if (!props.doc) return false;
  resetTransientBeforeBoardChange('add-mind-board');
  const releaseDocWatchSuppression = holdLocalDocWatchSuppression();
  const result = addMindBoardToDoc(props.doc, { title, maxBoards: MAX_MIND_BOARDS });
  if (!result.ok) {
    releaseDocWatchSuppression();
    if (result.reason === 'limit') {
      window.$toast?.({ title: `最多支持 ${MAX_MIND_BOARDS} 个画板（兼容 XMind 导出）`, type: 'warning' });
    }
    return false;
  }
  history.clear();
  try {
    await applyDocumentMutation('mind-board-add');
    await redrawAllInternal('mind-board-add', { restoreViewport: true });
  } finally {
    releaseDocWatchSuppression();
  }
  emitSaveState();
  emitNodeCountState();
  syncStylePanelFromSelection();
  requestRender();
  return true;
}

async function duplicateMindBoard(boardId: string) {
  if (!props.doc || !boardId) return false;
  resetTransientBeforeBoardChange('duplicate-mind-board');
  const releaseDocWatchSuppression = holdLocalDocWatchSuppression();
  const result = duplicateMindBoardInDoc(props.doc, boardId, { maxBoards: MAX_MIND_BOARDS });
  if (!result.ok) {
    releaseDocWatchSuppression();
    if (result.reason === 'limit') {
      window.$toast?.({ title: `最多支持 ${MAX_MIND_BOARDS} 个画板（兼容 XMind 导出）`, type: 'warning' });
    }
    return false;
  }
  history.clear();
  try {
    await applyDocumentMutation('mind-board-duplicate');
    await redrawAllInternal('mind-board-duplicate', { restoreViewport: true });
  } finally {
    releaseDocWatchSuppression();
  }
  emitSaveState();
  emitNodeCountState();
  syncStylePanelFromSelection();
  requestRender();
  return true;
}

async function deleteMindBoard(boardId: string, options: { skipConfirm?: boolean } = {}) {
  if (!props.doc || !boardId) return false;
  ensureMultiMindDoc(props.doc);
  if ((props.doc?.mind?.order?.length ?? 0) <= 1) {
    window.$toast?.({ title: '至少保留 1 个画板', type: 'warning' });
    return false;
  }
  const board = props.doc?.mind?.minds?.[boardId];
  if (!board) return false;
  const nodeCount = board?.nodes && typeof board.nodes === 'object' ? Object.keys(board.nodes).length : 0;
  if (!options.skipConfirm && nodeCount > 1) {
    const confirmed = window.confirm(`确定要删除画板「${board.title || '未命名画板'}」（含 ${nodeCount} 个主题）吗？删除后无法撤销。`);
    if (!confirmed) return false;
  }
  resetTransientBeforeBoardChange('delete-mind-board');
  const releaseDocWatchSuppression = holdLocalDocWatchSuppression();
  const result = deleteMindBoardFromDoc(props.doc, boardId);
  if (!result.ok) {
    releaseDocWatchSuppression();
    return false;
  }
  history.clear();
  try {
    await applyDocumentMutation('mind-board-delete');
    await redrawAllInternal('mind-board-delete', { restoreViewport: true });
  } finally {
    releaseDocWatchSuppression();
  }
  emitSaveState();
  emitNodeCountState();
  syncStylePanelFromSelection();
  requestRender();
  return true;
}

async function switchMindBoard(boardId: string) {
  if (!props.doc) return false;
  const activeBoardId = getActiveMind(props.doc)?.id ?? null;
  if (!boardId || boardId === activeBoardId) return true;

  if (editingSession.value) commitEditingSession();
  drillDownRootId.value = null;
  closeAccessoryPopover();
  hoveredAccessory.value = null;
  clearPersistTimer();
  writeViewportToDoc();
  clearImageInteraction('switch-mind-board');
  clearDragTransient('switch-mind-board');
  clearMarqueeTransient('switch-mind-board');
  resetInteractionToIdle('switch-mind-board');
  hoverNodeId.value = null;
  collapseTagHoverNodeId.value = null;
  collapseTagStickyNodeId.value = null;
  setSelection([], null);

  const releaseDocWatchSuppression = holdLocalDocWatchSuppression();
  const switched = setActiveMindId(props.doc, boardId);
  if (!switched) {
    releaseDocWatchSuppression();
    return false;
  }

  emitSaveState();
  try {
    await redrawAllInternal('switch-mind-board', { restoreViewport: true });
  } finally {
    releaseDocWatchSuppression();
  }
  emitNodeCountState();
  syncStylePanelFromSelection();
  requestRender();
  return true;
}

async function renameMindBoard(boardId: string, title: string) {
  if (!props.doc) return false;
  ensureMultiMindDoc(props.doc);
  const board = props.doc?.mind?.minds?.[boardId];
  const normalizedTitle = title.trim();
  if (!board || !normalizedTitle) return false;
  if (board.title === normalizedTitle) return true;
  board.title = normalizedTitle;
  await applyDocumentMutation('mind-board-rename');
  return await saveDocument();
}

async function updateRemoteBindingState(binding: MindRemoteBinding | null) {
  if (!props.doc) return false;
  setRemoteBinding(props.doc, binding);
  await applyDocumentMutation('remote-binding-update');
  emitSaveState();
  return true;
}

async function saveToRemoteBindingTarget(binding: MindRemoteBinding) {
  if (!props.doc || !props.docId) return false;
  const previousBinding = getRemoteBinding(props.doc);
  try {
    clearPersistTimer();
    if (editingSession.value) commitEditingSession();
    await flushPendingDocumentMutation();
    ensureMindRoots(props.doc);
    props.doc.manifest = props.doc.manifest || {};
    props.doc.manifest.title = getDocumentTitleForSave();
    writeViewportToDoc();
    const plain = toPlainDoc(props.doc);
    await window.electronAPI.amind.docUpdate({ docId: props.docId, doc: plain });
    const result = await saveRemoteDocument(binding, { skipRemoteExistsCheck: true });
    if (props.doc?.manifest) {
      if (typeof result?.savedAt === 'string' && result.savedAt) {
        props.doc.manifest.updatedAt = result.savedAt;
      }
      if (typeof result?.title === 'string' && result.title) {
        props.doc.manifest.title = result.title;
      }
    }
    lastSavedContentRevision.value = Math.max(lastSavedContentRevision.value, contentRevision.value);
    saveError.value = null;
    emitSaveState();
    return true;
  } catch (error) {
    setRemoteBinding(props.doc, previousBinding);
    emitSaveState();
    const message = error instanceof Error ? error.message : '保存远程 amind 失败';
    saveError.value = message;
    console.error('[mind-save-to-remote-binding-target]', error);
    window.alert(message);
    return false;
  }
}

function refreshSaveStatePresentation() {
  emitSaveState();
}

function triggerHeaderBranchAction() {
  const primarySelectedId = getPrimarySelectedId();
  if (!primarySelectedId) return false;
  const selectedNodeIds = getSelectedNodeIds();
  const selectedCount = selectedIds.value.size;
  if (selectedCount >= 2) {
    const nodes = getMindNodes() ?? {};
    const targetInfos = selectedNodeIds
      .map((nodeId) => getSelectionTargetInfo(nodes, nodeId))
      .filter((value): value is NonNullable<typeof value> => !!value)
      .sort(compareSelectionTargetInfo);
    const siblingTargetIds = targetInfos
      .filter((info) => info.parentId != null)
      .map((info) => info.nodeId);
    const command = siblingTargetIds.length
      ? createBatchAddSiblingSelectionCommand(siblingTargetIds)
      : createBatchAddChildSelectionCommand(selectedNodeIds);
    if (!command) return false;
    executeCommand(command);
    return true;
  }
  const parentInfo = findParentAndIndex(primarySelectedId);
  const command = parentInfo ? createAddSiblingCommand(primarySelectedId) : createAddChildCommand(primarySelectedId);
  if (!command) return false;
  executeCommand(command);
  return true;
}

function triggerHeaderChildBranchAction() {
  const primarySelectedId = getPrimarySelectedId();
  if (!primarySelectedId) return false;
  const selectedNodeIds = getSelectedNodeIds();
  const command = selectedIds.value.size >= 2
    ? createBatchAddChildSelectionCommand(Array.from(new Set(selectedNodeIds)))
    : createAddChildCommand(primarySelectedId);
  if (!command) return false;
  executeCommand(command);
  return true;
}

function triggerHeaderSummaryAction() {
  const candidates = resolveSummaryCreationCandidates();
  const command = createAddSummariesCommand(candidates);
  if (!command) return false;
  executeCommand(command);
  return true;
}

function startRelationDraftFromNode(nodeId: string) {
  if (!canStartRelationFromNode(nodeId)) return false;
  const cursor = resolveCurrentDraftCursorScreenPosition();
  setSingleSelected(nodeId, { suppressRender: true });
  setSelectedRelation(null, { suppressRender: true });
  relationDraft.value = {
    active: true,
    stage: 'target',
    fromNodeId: nodeId,
    hoverTargetNodeId: null,
    cursorScreenX: cursor.x,
    cursorScreenY: cursor.y,
  };
  scheduleNodeCountStateEmit();
  requestRender();
  return true;
}

function startRelationDraftWithoutSource() {
  const cursor = resolveCurrentDraftCursorScreenPosition();
  setSelectedRelation(null, { suppressRender: true });
  relationDraft.value = {
    active: true,
    stage: 'source',
    fromNodeId: null,
    hoverTargetNodeId: null,
    cursorScreenX: cursor.x,
    cursorScreenY: cursor.y,
  };
  scheduleNodeCountStateEmit();
  requestRender();
  return true;
}

function finalizeRelationDraftAtTarget(targetNodeId: string | null | undefined) {
  const fromNodeId = relationDraft.value.fromNodeId;
  if (!relationDraft.value.active || !fromNodeId) {
    clearRelationDraft();
    return false;
  }
  if (!targetNodeId || targetNodeId === fromNodeId || !canUseNodeForRelation(targetNodeId)) {
    clearRelationDraft();
    return false;
  }
  const command = createCreateRelationCommand(fromNodeId, targetNodeId);
  clearRelationDraft({ suppressRender: true });
  if (!command) {
    requestRender();
    return false;
  }
  executeCommand(command);
  return true;
}

function triggerHeaderRelationAction() {
  const primarySelectedId = getPrimarySelectedId();
  if (relationDraft.value.active) return false;
  if (!primarySelectedId) return startRelationDraftWithoutSource();
  return startRelationDraftFromNode(primarySelectedId);
}

function createFreeRootAtScreenPoint(screenX: number, screenY: number) {
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const { command, newNodeId } = createFreeRootCommandAt(worldPoint);
  if (!command || !newNodeId) return null;
  executeCommand(command);
  return newNodeId;
}

function resolveCurrentDraftCursorScreenPosition() {
  const canvas = canvasRef.value;
  const pointer = lastGlobalPointerClient;
  if (canvas && pointer) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: pointer.x - rect.left,
      y: pointer.y - rect.top,
    };
  }
  return {
    x: viewportW.value / 2,
    y: viewportH.value / 2,
  };
}

function zoomTo(scale: number) {
  const nextScale = clampScale(scale, getMinCameraScale(), MAX_CAMERA_SCALE);
  zoomAtViewportPoint(viewportW.value / 2, viewportH.value / 2, nextScale);
  requestRender();
  schedulePersistViewport();
}

function fitToCanvas() {
  if (!layoutBounds.value) return;
  fitAndCenterCamera(layoutBounds.value);
  requestRender();
  schedulePersistViewport();
}

function centerOnRoot() {
  const activeMind = getActiveMind(props.doc);
  const mainRootId = activeMind?.roots?.[0]?.rootId ?? null;
  const rootRect = mainRootId ? worldBoxes.value.get(mainRootId) : null;
  if (rootRect && viewportW.value > 0 && viewportH.value > 0) {
    const targetScale = 1;
    const centerX = (rootRect.x1 + rootRect.x2) / 2;
    const centerY = (rootRect.y1 + rootRect.y2) / 2;
    setCamera({
      scale: targetScale,
      tx: viewportW.value / 2 - centerX * targetScale,
      ty: viewportH.value / 2 - centerY * targetScale,
    });
  } else if (layoutBounds.value) {
    centerCamera(1, layoutBounds.value);
  }
  requestRender();
  schedulePersistViewport();
}

function onMinimapNavigate(payload: { worldX: number; worldY: number }) {
  if (viewportW.value <= 0 || viewportH.value <= 0) return;
  const s = camera.value.scale;
  setCamera({
    scale: s,
    tx: viewportW.value / 2 - payload.worldX * s,
    ty: viewportH.value / 2 - payload.worldY * s,
  });
  requestRender();
}

function onMinimapNavigateEnd() {
  schedulePersistViewport();
}

function expandToLevel(level: number | 'all') {
  const activeMind = getActiveMind(props.doc);
  const nodes = getMindNodes();
  if (!activeMind || !nodes) return false;
  if (editingSession.value) commitEditingSession();

  const changedStateByNodeId = new Map<string, { before: boolean; after: boolean }>();
  const visited = new Set<string>();
  const rootIds: string[] = Array.isArray(activeMind.roots)
    ? activeMind.roots.map((r: any) => r?.rootId).filter((id: any): id is string => typeof id === 'string' && !!nodes[id])
    : [];

  const traverse = (nodeId: string, depth: number) => {
    if (!nodeId || visited.has(nodeId)) return;
    visited.add(nodeId);
    const node = nodes[nodeId];
    if (!node) return;
    const children = Array.isArray(node.children) ? node.children : [];
    if (children.length > 0) {
      const before = !!node.collapsed;
      const after = level === 'all' ? false : depth >= level;
      if (before !== after) {
        changedStateByNodeId.set(nodeId, { before, after });
      }
      for (const childId of children) {
        traverse(childId, depth + 1);
      }
    }
  };

  for (const rootId of rootIds) {
    traverse(rootId, 0);
  }

  if (!changedStateByNodeId.size) return false;
  const previousSelection = snapshotSelection();
  const changedIds = [...changedStateByNodeId.keys()];
  const invalidateIds = Array.from(
    new Set([
      ...changedIds,
      ...changedIds.flatMap((id) => collectSubtreeNodeIds(nodes, id)),
      ...changedIds.flatMap((id) => collectAncestorNodeIds(id)),
    ])
  );

  const applyLevelSnapshot = (which: 'before' | 'after', reason: string) => {
    const currentNodes = getMindNodes();
    if (!currentNodes) return;
    changedStateByNodeId.forEach((state, nodeId) => {
      const target = currentNodes[nodeId];
      if (!target) return;
      target.collapsed = which === 'after' ? state.after : state.before;
    });
    setSelection(previousSelection.ids, previousSelection.primaryId, { suppressRender: true, suppressFocus: true });
    const rootAnchorSnapshots = snapshotRootBodyAnchors(rootIds);
    void applyDocumentMutation(reason, {
      markDirty: false,
      invalidateSubtreeHeightNodeIds: invalidateIds,
      reuseDescendantCounts: true,
      reuseParentIndex: true,
      rootAnchorSnapshots,
    });
  };

  executeCommand({
    name: `ExpandToLevel(${level})`,
    do: () => applyLevelSnapshot('after', 'expand-to-level'),
    undo: () => applyLevelSnapshot('before', 'undo-expand-to-level'),
    redo: () => applyLevelSnapshot('after', 'redo-expand-to-level'),
  });
  return true;
}

watch(() => camera.value.scale, (s) => { emit('scaleChange', s); });

defineExpose({
  saveDocument,
  saveDocumentAs,
  reloadFromDisk,
  applyRestoredDraft,
  flushRecoveryDraftNow,
  exportXmind,
  exportMarkdown,
  exportJson,
  exportPng,
  exportSvg,
  exportPdf,
  copyBranchAsImage,
  switchMindBoard,
  renameMindBoard,
  addMindBoard,
  duplicateMindBoard,
  deleteMindBoard,
  updateRemoteBindingState,
  saveToRemoteBindingTarget,
  refreshSaveStatePresentation,
  triggerHeaderBranchAction,
  triggerHeaderChildBranchAction,
  triggerHeaderRelationAction,
  triggerHeaderSummaryAction,
  triggerHeaderBoundaryAction,
  zoomTo,
  fitToCanvas,
  centerOnRoot,
  expandToLevel,
  toggleShortcutsModal,
  setViewMode,
  toggleViewMode,
  handleMindMcpRequest,
  needsCloseConfirmation: () => shouldConfirmClose.value,
  requestDocumentClose,
});

function findParentAndIndexFromNodes(nodeId: string) {
  const nodes = getMindNodes();
  if (!nodes?.[nodeId]) return null;
  for (const [parentId, parentNode] of Object.entries(nodes)) {
    const children = getStructuralChildIds(parentNode);
    const index = children.indexOf(nodeId);
    if (index >= 0) return { parentId, index };
  }
  return null;
}

function findParentAndIndex(nodeId: string) {
  return parentIndexByNodeId.value.get(nodeId) ?? findParentAndIndexFromNodes(nodeId) ?? null;
}

function getNodeRootId(nodeId: string) {
  const nodes = getMindNodes();
  if (!nodes?.[nodeId]) return null;
  let currentId = nodeId;
  while (true) {
    const parentInfo = findParentAndIndex(currentId);
    if (!parentInfo) return currentId;
    currentId = parentInfo.parentId;
  }
}

function getNodeLabel(nodeId: string) {
  return getNodePlainText(getNodeById(nodeId)) || '新增主题';
}

function getDragOverlayTextLayout(nodeId: string, text: string) {
  const node = getNodeById(nodeId);
  const richText = getNodeRichText(node);
  const image = getNodeImage(node);
  const textStyle = getNodeTextStyle(node, { doc: props.doc, nodeId });
  const widthConstraint = resolveNodeContentWidthConstraint(node, richText, image);
  const cacheKey = [
    nodeId,
    text,
    textStyle.canvasFontString || DRAG_OVERLAY_FONT,
    textStyle.color,
    textStyle.lineHeightPx,
    widthConstraint.maxWidth,
    widthConstraint.minContentWidth,
  ].join(':');
  const cached = overlayTextLayoutCache.get(cacheKey);
  if (cached) return cached;

  const canvas = canvasRef.value;
  const ctx = canvas?.getContext('2d');
  if (!ctx) {
    const fallback = {
      nodeId,
      text,
      lines: text.split('\n'),
      lineHeightPx: DRAG_OVERLAY_LINE_HEIGHT_PX,
      font: textStyle.canvasFontString || DRAG_OVERLAY_FONT,
      color: textStyle.color || '#111827',
      maxWidthPx: widthConstraint.maxWidth,
    };
    overlayTextLayoutCache.set(cacheKey, fallback);
    return fallback;
  }

  const layout = measureNodeTextLayout(ctx, richText, undefined, {
    maxWidth: widthConstraint.maxWidth,
    baseStyle: textStyle,
    minContentWidth: widthConstraint.minContentWidth,
  });

  const cachedLayout = {
    nodeId,
    text,
    lines: layout.lines,
    lineHeightPx: layout.lineHeight,
    font: textStyle.canvasFontString || DRAG_OVERLAY_FONT,
    color: textStyle.color || '#111827',
    maxWidthPx: widthConstraint.maxWidth,
  };
  overlayTextLayoutCache.set(cacheKey, cachedLayout);
  return cachedLayout;
}

function normalizeDragRootsFromIds(nodeIds: string[]) {
  const nodes = getMindNodes();
  if (!nodes) {
    return {
      finalTargets: [],
      rootId: null,
      invalidReason: 'missingNodes',
      filteredOutDescendantsCount: 0,
      dragKind: 'subtree' as const,
    };
  }
  const nextParentIndex = parentIndexByNodeId.value;
  const rootNodeId = getRootNodeId();
  const uniqueIds = Array.from(new Set(nodeIds)).filter((nodeId) => !!nodes[nodeId] && nodeId !== rootNodeId);
  if (!uniqueIds.length) {
    return {
      finalTargets: [],
      rootId: null,
      invalidReason: 'rootNotDraggable',
      filteredOutDescendantsCount: 0,
      dragKind: 'subtree' as const,
    };
  }
  if (uniqueIds.some((nodeId) => isSummaryNode(nodes[nodeId]))) {
    return {
      finalTargets: [],
      rootId: null,
      invalidReason: 'summaryNotDraggable',
      filteredOutDescendantsCount: 0,
      dragKind: 'subtree' as const,
    };
  }
  if (uniqueIds.length === 1) {
    const onlyTarget = getCachedSelectionTargetInfo(uniqueIds[0], nextParentIndex);
    const onlyRootId = resolveRootNodeId(uniqueIds[0], nextParentIndex);
    if (!onlyTarget || !onlyRootId) {
      return {
        finalTargets: [],
        rootId: null,
        invalidReason: 'rootNotDraggable',
        filteredOutDescendantsCount: 0,
        dragKind: 'subtree' as const,
      };
    }
    const dragKind = onlyTarget.nodeId === onlyRootId && isFreeRootNode(onlyTarget.nodeId) ? 'free-root' : 'subtree';
    return {
      finalTargets: [onlyTarget],
      rootId: onlyRootId,
      invalidReason: null,
      filteredOutDescendantsCount: 0,
      dragKind,
    };
  }

  const candidateSet = new Set(uniqueIds);
  const filteredIds: string[] = [];
  let filteredOutDescendantsCount = 0;
  for (const nodeId of uniqueIds) {
    let currentId = nextParentIndex.get(nodeId)?.parentId ?? null;
    let shouldFilterOut = false;
    while (currentId) {
      if (candidateSet.has(currentId)) {
        shouldFilterOut = true;
        break;
      }
      currentId = nextParentIndex.get(currentId)?.parentId ?? null;
    }
    if (shouldFilterOut) {
      filteredOutDescendantsCount += 1;
      continue;
    }
    filteredIds.push(nodeId);
  }

  const finalTargets = filteredIds
    .map((nodeId) => getCachedSelectionTargetInfo(nodeId, nextParentIndex))
    .filter((value): value is NonNullable<ReturnType<typeof getCachedSelectionTargetInfo>> => !!value)
    .sort(compareSelectionTargetInfo);

  const rootIds = Array.from(new Set(finalTargets.map((target) => resolveRootNodeId(target.nodeId, nextParentIndex)).filter(Boolean)));
  if (!finalTargets.length) {
    return {
      finalTargets: [],
      rootId: null,
      invalidReason: 'rootNotDraggable',
      filteredOutDescendantsCount,
      dragKind: 'subtree' as const,
    };
  }
  if (rootIds.length !== 1) {
    return {
      finalTargets: [],
      rootId: null,
      invalidReason: 'crossRoot',
      filteredOutDescendantsCount,
      dragKind: 'subtree' as const,
    };
  }
  if (finalTargets.some((target) => isRootNode(target.nodeId))) {
    return {
      finalTargets: [],
      rootId: null,
      invalidReason: 'rootNotDraggable',
      filteredOutDescendantsCount,
      dragKind: 'subtree' as const,
    };
  }
  return {
    finalTargets,
    rootId: rootIds[0] ?? null,
    invalidReason: null,
    filteredOutDescendantsCount,
    dragKind: 'subtree' as const,
  };
}

function collectDraggedSubtreeIds(rootIds: string[]) {
  const nodes = getMindNodes();
  const collected = new Set<string>();
  if (!nodes) return collected;
  for (const rootId of rootIds) {
    for (const nodeId of collectSubtreeNodeIds(nodes, rootId)) {
      collected.add(nodeId);
    }
  }
  return collected;
}

function collectDraggedDescendantIds(rootIds: string[]) {
  const collected = collectDraggedSubtreeIds(rootIds);
  for (const rootId of rootIds) {
    collected.delete(rootId);
  }
  return collected;
}

function setDragState(next: Partial<DragDropState>) {
  dragState.value = {
    ...dragState.value,
    ...next,
  };
}

function cloneDropTarget(target: DragDropTarget | null) {
  return target ? { ...target } : null;
}

function cancelPendingDragBootstrap() {
  if (dragOverlayBootstrapRafId != null) cancelAnimationFrame(dragOverlayBootstrapRafId);
  dragOverlayBootstrapRafId = null;
  if (dragSubtreeWarmupTimer != null) clearTimeout(dragSubtreeWarmupTimer);
  dragSubtreeWarmupTimer = null;
}

function isSameOrderedNodeIds(a: string[], b: string[]) {
  return a.length === b.length && a.every((nodeId, index) => nodeId === b[index]);
}

function isNodeInsideDraggedTree(nodeId: string, currentDrag: DragDropState, dragRootIdSet: Set<string>) {
  if (currentDrag.draggedSubtreeNodeIds.has(nodeId) || dragRootIdSet.has(nodeId)) return true;
  let currentId: string | null = nodeId;
  while (currentId) {
    const parentInfo = findParentAndIndex(currentId);
    if (!parentInfo) return false;
    if (dragRootIdSet.has(parentInfo.parentId)) return true;
    if (currentDrag.draggedSubtreeNodeIds.has(parentInfo.parentId)) return true;
    currentId = parentInfo.parentId;
  }
  return false;
}

function scheduleDragBootstrap(dragRoots: string[], dragKind: DragDropState['dragKind']) {
  const scheduledProbe = getActiveMindPerfProbe();
  const scheduledDragProbeId = scheduledProbe?.op === 'drag-node' ? scheduledProbe.id : null;
  const bootstrapQueuedAt = scheduledDragProbeId != null ? performance.now() : 0;
  cancelPendingDragBootstrap();
  dragOverlayBootstrapRafId = requestAnimationFrame(() => {
    dragOverlayBootstrapRafId = null;
    if (!dragState.value.isDragging || !isSameOrderedNodeIds(dragState.value.dragRoots, dragRoots)) return;

    const activeProbe = getActiveMindPerfProbe();
    const bootstrapProbe =
      activeProbe && activeProbe.id === scheduledDragProbeId && activeProbe.op === 'drag-node' ? activeProbe : null;
    if (bootstrapProbe) {
      bootstrapProbe.bootstrapRafDelayMs = performance.now() - bootstrapQueuedAt;
    }

    const textLayoutStartedAt = performance.now();
    const dragRootTextLayouts = dragRoots.map((nodeId) => getDragOverlayTextLayout(nodeId, getNodeLabel(nodeId)));
    const bootstrapTextLayoutMs = performance.now() - textLayoutStartedAt;
    setDragState({
      dragRootTextLayouts,
    });
    if (bootstrapProbe) {
      bootstrapProbe.bootstrapTextLayoutMs = bootstrapTextLayoutMs;
      pushMindPerfAnchor(bootstrapProbe, 'drag-bootstrap-ready', {
        bootstrapRafDelayMs: roundPerfMs(bootstrapProbe.bootstrapRafDelayMs),
        bootstrapTextLayoutMs: roundPerfMs(bootstrapTextLayoutMs),
        dragRootCount: dragRoots.length,
      });
    }

    if (dragKind === 'free-root') {
      updateFreeRootDragPreview(dragState.value.cursorScreenX, dragState.value.cursorScreenY);
    } else {
      updateDragDropTarget(dragState.value.cursorScreenX, dragState.value.cursorScreenY);
    }

    const subtreeWarmupQueuedAt = performance.now();
    dragSubtreeWarmupTimer = window.setTimeout(() => {
      dragSubtreeWarmupTimer = null;
      if (!dragState.value.isDragging || !isSameOrderedNodeIds(dragState.value.dragRoots, dragRoots)) return;
      const subtreeWarmupStartedAt = performance.now();
      const draggedSubtreeNodeIds =
        dragKind === 'free-root' ? collectDraggedDescendantIds(dragRoots) : collectDraggedSubtreeIds(dragRoots);
      dragState.value.blockedDropNodeIds.forEach((nodeId) => draggedSubtreeNodeIds.add(nodeId));
      const subtreeWarmupMs = performance.now() - subtreeWarmupStartedAt;
      setDragState({
        draggedSubtreeNodeIds,
      });
      const warmupProbe = getActiveMindPerfProbe();
      if (warmupProbe && warmupProbe.id === scheduledDragProbeId && warmupProbe.op === 'drag-node') {
        warmupProbe.subtreeWarmupDelayMs = subtreeWarmupStartedAt - subtreeWarmupQueuedAt;
        warmupProbe.subtreeWarmupMs = subtreeWarmupMs;
        pushMindPerfAnchor(warmupProbe, 'drag-subtree-warmup', {
          subtreeWarmupDelayMs: roundPerfMs(warmupProbe.subtreeWarmupDelayMs),
          subtreeWarmupMs: roundPerfMs(subtreeWarmupMs),
          draggedSubtreeNodeCount: draggedSubtreeNodeIds.size,
        });
      }
      requestRender();
    }, 0);
  });
}

function updateFreeRootDragPreview(screenX: number, screenY: number) {
  if (!dragState.value.isDragging || dragState.value.dragKind !== 'free-root') return;
  if (dragState.value.freeRootBasePosX == null || dragState.value.freeRootBasePosY == null) return;
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const { target, invalidReason } = resolveDropTarget(screenX, screenY);
  setDragState({
    cursorScreenX: screenX,
    cursorScreenY: screenY,
    previewWorldOffsetX: worldPoint.x - interactionState.value.downWorldX,
    previewWorldOffsetY: worldPoint.y - interactionState.value.downWorldY,
    dropTarget: target,
    lastValidDropTarget: target && !invalidReason ? cloneDropTarget(target) : null,
    invalidReason,
  });
  requestRender();
}

function hashChildrenMap(childrenByParent: Record<string, string[]>) {
  return Object.entries(childrenByParent)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([parentId, children]) => `${parentId}:${children.join(',')}`)
    .join('|');
}

function logInteractionTransition(reason: string, nextMode: InteractionMode, details?: Record<string, unknown>) {
  if (!DEBUG_CANVAS_OVERLAY) return;
  console.debug('[mind-interaction]', {
    reason,
    from: interactionState.value.mode,
    to: nextMode,
    pointerId: interactionState.value.pointerId,
    ...details,
  });
}

function setInteractionState(next: Partial<InteractionState>) {
  interactionState.value = {
    ...interactionState.value,
    ...next,
  };
}

function transitionInteraction(reason: string, nextMode: InteractionMode, next: Partial<InteractionState> = {}) {
  logInteractionTransition(reason, nextMode, next);
  interactionState.value = {
    ...interactionState.value,
    ...next,
    mode: nextMode,
  };
}

function resetDragState() {
  dragState.value = {
    isDragging: false,
    dragKind: 'subtree',
    dragRoots: [],
    dragRootTexts: [],
    dragRootTextLayouts: [],
    primaryDragRootId: null,
    rootId: null,
    draggedSubtreeNodeIds: new Set(),
    previewWorldOffsetX: 0,
    previewWorldOffsetY: 0,
    freeRootBasePosX: null,
    freeRootBasePosY: null,
    cursorScreenX: 0,
    cursorScreenY: 0,
    dropTarget: null,
    lastValidDropTarget: null,
    invalidReason: null,
    filteredOutDescendantsCount: 0,
    autoPanActive: false,
    autoPanVelocityX: 0,
    autoPanVelocityY: 0,
  };
}

function distanceScreenToRect(sx: number, sy: number, rect: { x1: number; y1: number; x2: number; y2: number }) {
  const dx = sx < rect.x1 ? rect.x1 - sx : sx > rect.x2 ? sx - rect.x2 : 0;
  const dy = sy < rect.y1 ? rect.y1 - sy : sy > rect.y2 ? sy - rect.y2 : 0;
  return Math.hypot(dx, dy);
}

function resolveDropTarget(screenX: number, screenY: number): { target: DragDropTarget | null; invalidReason: string | null } {
  const currentDrag = dragState.value;
  const nodes = getMindNodes();
  if (!currentDrag.isDragging || !nodes) return { target: null, invalidReason: null };
  const dragRootIdSet = new Set(currentDrag.dragRoots);
  const blockedDropNodeIds = currentDrag.blockedDropNodeIds;

  const worldRadius = FAR_THRESHOLD_PX / Math.max(camera.value.scale, 0.0001);
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const candidates = spatialIndex.queryRect({
    x1: worldPoint.x - worldRadius,
    y1: worldPoint.y - worldRadius,
    x2: worldPoint.x + worldRadius,
    y2: worldPoint.y + worldRadius,
  });

  let bestTarget: DragDropTarget | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let invalidReason: string | null = 'tooFar';

  for (const nodeId of candidates) {
    const rect = worldBoxes.value.get(nodeId);
    if (!rect) continue;
    const pointerInsideCandidate = pointInRect(worldPoint, rect);
    if (isNodeInsideDraggedTree(nodeId, currentDrag, dragRootIdSet)) {
      if (pointerInsideCandidate) invalidReason = 'intoDescendant';
      continue;
    }
    if (isBlockedByCompleteSummaryDrag(nodeId, blockedDropNodeIds)) {
      if (pointerInsideCandidate) invalidReason = 'summaryTrailingDescendantBlocked';
      continue;
    }
    const topLeft = worldToScreen(camera.value, rect.x1, rect.y1);
    const bottomRight = worldToScreen(camera.value, rect.x2, rect.y2);
    const screenRect = { x1: topLeft.x, y1: topLeft.y, x2: bottomRight.x, y2: bottomRight.y };
    const distance = distanceScreenToRect(screenX, screenY, screenRect);
    if (distance > FAR_THRESHOLD_PX || distance > bestDistance) continue;

    const screenHeight = screenRect.y2 - screenRect.y1;
    const siblingZone = Math.min(DROP_SIBLING_ZONE_PX, screenHeight * 0.28);
    const topBoundary = screenRect.y1 + siblingZone;
    const bottomBoundary = screenRect.y2 - siblingZone;
    const parentInfo = findParentAndIndex(nodeId);

    let candidate: DragDropTarget | null = null;
    if (screenY < topBoundary) {
      if (!parentInfo) {
        invalidReason = 'rootSiblingUnsupported';
        continue;
      }
      if (isNodeInsideDraggedTree(parentInfo.parentId, currentDrag, dragRootIdSet)) {
        invalidReason = 'intoDescendant';
        continue;
      }
      if (isBlockedByCompleteSummaryDrag(parentInfo.parentId, blockedDropNodeIds)) {
        invalidReason = 'summaryTrailingDescendantBlocked';
        continue;
      }
      candidate = {
        type: 'sibling-before',
        targetNodeId: nodeId,
        toParentId: parentInfo.parentId,
        toIndex: parentInfo.index,
      };
    } else if (screenY > bottomBoundary) {
      if (!parentInfo) {
        invalidReason = 'rootSiblingUnsupported';
        continue;
      }
      if (isNodeInsideDraggedTree(parentInfo.parentId, currentDrag, dragRootIdSet)) {
        invalidReason = 'intoDescendant';
        continue;
      }
      if (isBlockedByCompleteSummaryDrag(parentInfo.parentId, blockedDropNodeIds)) {
        invalidReason = 'summaryTrailingDescendantBlocked';
        continue;
      }
      candidate = {
        type: 'sibling-after',
        targetNodeId: nodeId,
        toParentId: parentInfo.parentId,
        toIndex: parentInfo.index + 1,
      };
    } else {
      if (isBlockedByCompleteSummaryDrag(nodeId, blockedDropNodeIds)) {
        invalidReason = 'summaryTrailingDescendantBlocked';
        continue;
      }
      candidate = {
        type: 'child',
        targetNodeId: nodeId,
        toParentId: nodeId,
        toIndex: Array.isArray(nodes[nodeId]?.children) ? nodes[nodeId].children.length : 0,
      };
    }

    bestTarget = candidate;
    bestDistance = distance;
    invalidReason = null;
  }

  return { target: bestTarget, invalidReason };
}

function updateDragDropTarget(screenX: number, screenY: number) {
  const probe = getActiveMindPerfProbe();
  const resolveStartedAt = probe?.op === 'drag-node' ? performance.now() : 0;
  const { target, invalidReason } = resolveDropTarget(screenX, screenY);
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  if (probe?.op === 'drag-node') {
    noteDragDropResolve(performance.now() - resolveStartedAt, {
      targetType: target?.type ?? null,
      invalidReason,
    });
  }
  setDragState({
    cursorScreenX: screenX,
    cursorScreenY: screenY,
    previewWorldOffsetX: worldPoint.x - interactionState.value.downWorldX,
    previewWorldOffsetY: worldPoint.y - interactionState.value.downWorldY,
    dropTarget: target,
    lastValidDropTarget:
      target && !invalidReason
        ? cloneDropTarget(target)
        : !invalidReason || invalidReason === 'tooFar' || invalidReason === 'pointerStateLost'
          ? dragState.value.lastValidDropTarget
          : null,
    invalidReason,
  });
  requestRender();
}

function computeAutoPanVelocity(screenCoord: number, viewportSize: number) {
  // ratio 截断到 1：指针拖出窗口（坐标为负/超界）时速度封顶在基准值，不会无限加速
  if (screenCoord < AUTO_PAN_EDGE_ZONE_PX) {
    const ratio = Math.min(1, 1 - screenCoord / AUTO_PAN_EDGE_ZONE_PX);
    return AUTO_PAN_BASE_SPEED_PX_PER_SEC * Math.pow(ratio, 1.4);
  }
  if (screenCoord > viewportSize - AUTO_PAN_EDGE_ZONE_PX) {
    const ratio = Math.min(1, 1 - (viewportSize - screenCoord) / AUTO_PAN_EDGE_ZONE_PX);
    return -AUTO_PAN_BASE_SPEED_PX_PER_SEC * Math.pow(ratio, 1.4);
  }
  return 0;
}

function stopAutoPanLoop() {
  if (autoPanRafId != null) cancelAnimationFrame(autoPanRafId);
  autoPanRafId = null;
  autoPanLastAt = 0;
}

function tickAutoPan(now: number) {
  autoPanRafId = null;
  if (!dragState.value.isDragging) return;

  if (!autoPanLastAt) autoPanLastAt = now;
  const dt = Math.min(0.05, (now - autoPanLastAt) / 1000);
  autoPanLastAt = now;

  const vx = computeAutoPanVelocity(dragState.value.cursorScreenX, viewportW.value);
  const vy = computeAutoPanVelocity(dragState.value.cursorScreenY, viewportH.value);
  const active = Math.abs(vx) > 0 || Math.abs(vy) > 0;
  setDragState({
    autoPanActive: active,
    autoPanVelocityX: vx,
    autoPanVelocityY: vy,
  });

  if (active) {
    panByPixels(vx * dt, vy * dt);
    if (dragState.value.dragKind === 'free-root') {
      updateFreeRootDragPreview(dragState.value.cursorScreenX, dragState.value.cursorScreenY);
    } else {
      updateDragDropTarget(dragState.value.cursorScreenX, dragState.value.cursorScreenY);
    }
  }

  autoPanRafId = requestAnimationFrame(tickAutoPan);
}

function startAutoPanLoop() {
  stopAutoPanLoop();
  autoPanRafId = requestAnimationFrame(tickAutoPan);
}

/**
 * 框选边缘自动平移：拖拽框选时指针靠近视口边缘，按接近程度平移相机，
 * 配合 useMarquee 的世界坐标锚定起点，视口移动即可框到更多内容。
 * 速度曲线与节点拖拽的 autoPan 一致（越靠边越快，1.4 次方缓动）。
 */
let marqueeAutoPanRafId: number | null = null;
let marqueeAutoPanLastAt = 0;

function stopMarqueeAutoPanLoop() {
  if (marqueeAutoPanRafId != null) cancelAnimationFrame(marqueeAutoPanRafId);
  marqueeAutoPanRafId = null;
  marqueeAutoPanLastAt = 0;
}

function tickMarqueeAutoPan(now: number) {
  marqueeAutoPanRafId = null;
  if (interactionState.value.mode !== 'marqueeSelecting' || !isMarquee.value) {
    marqueeAutoPanLastAt = 0;
    return;
  }

  if (!marqueeAutoPanLastAt) marqueeAutoPanLastAt = now;
  const dt = Math.min(0.05, (now - marqueeAutoPanLastAt) / 1000);
  marqueeAutoPanLastAt = now;

  const cursorX = interactionState.value.lastScreenX;
  const cursorY = interactionState.value.lastScreenY;
  const vx = computeAutoPanVelocity(cursorX, viewportW.value);
  const vy = computeAutoPanVelocity(cursorY, viewportH.value);

  if (Math.abs(vx) > 0 || Math.abs(vy) > 0) {
    // panByPixels 内部走 constrainCamera，滚到内容边界会自然停下
    panByPixels(vx * dt, vy * dt);
    // 相机变了，指针没动选区也要重算（起点是世界坐标，屏幕端由 tick 重新换算）
    updateMarqueeSelection({ x: cursorX, y: cursorY });
    requestRender();
  }

  marqueeAutoPanRafId = requestAnimationFrame(tickMarqueeAutoPan);
}

function startMarqueeAutoPanLoop() {
  stopMarqueeAutoPanLoop();
  marqueeAutoPanRafId = requestAnimationFrame(tickMarqueeAutoPan);
}

function buildMoveCommand(dropTarget: DragDropTarget): {
  command: Command | null;
  reason: string | null;
  changed: boolean;
  beforeHash: string | null;
  afterHash: string | null;
} {
  const activeProbe = getActiveMindPerfProbe();
  const dragProbe = activeProbe?.op === 'drag-node' ? activeProbe : null;
  const nodes = getMindNodes();
  if (!nodes) return { command: null, reason: 'missingNodes', changed: false, beforeHash: null, afterHash: null };
  const isFreeRootDrag = dragState.value.dragKind === 'free-root';
  const movingRootIds = dragState.value.dragRoots;
  if (!movingRootIds.length) return { command: null, reason: 'pointerStateLost', changed: false, beforeHash: null, afterHash: null };
  if (isFreeRootDrag) {
    const freeRootId = movingRootIds[0];
    if (!freeRootId || !isFreeRootNode(freeRootId)) {
      return { command: null, reason: 'pointerStateLost', changed: false, beforeHash: null, afterHash: null };
    }
    const activeMind = getActiveMind(props.doc);
    const rootEntries = Array.isArray(activeMind?.roots) ? activeMind.roots : [];
    const previousRootIndex = rootEntries.findIndex((root: any) => root?.rootId === freeRootId);
    if (previousRootIndex < 0) {
      return { command: null, reason: 'pointerStateLost', changed: false, beforeHash: null, afterHash: null };
    }
    const previousRootEntry = JSON.parse(JSON.stringify(rootEntries[previousRootIndex]));
    const beforeChildren = Array.isArray(nodes[dropTarget.toParentId]?.children) ? nodes[dropTarget.toParentId].children : [];
    const afterChildren = [...beforeChildren];
    const adjustedToIndex = Math.max(0, Math.min(dropTarget.toIndex, afterChildren.length));
    afterChildren.splice(adjustedToIndex, 0, freeRootId);
    const beforeChildrenByParent = { [dropTarget.toParentId]: [...beforeChildren] };
    const afterChildrenByParent = { [dropTarget.toParentId]: afterChildren };
    const beforeHash = hashChildrenMap(beforeChildrenByParent);
    const afterHash = hashChildrenMap(afterChildrenByParent);
    if (beforeHash === afterHash) {
      return { command: null, reason: 'noopSameIndex', changed: false, beforeHash, afterHash };
    }
    const beforeSummariesByParent = snapshotSummariesByParent([dropTarget.toParentId]);
    const afterSummariesByParent = new Map<string, MindSummaryMeta[]>();
    afterSummariesByParent.set(
      dropTarget.toParentId,
      remapSummariesByChildren(
        beforeSummariesByParent.get(dropTarget.toParentId) ?? [],
        beforeChildren,
        afterChildren
      )
    );
    const summaryChange = createSummaryChangeForCommand(beforeSummariesByParent, afterSummariesByParent);
    const command = createMoveSubtreesCommand(
      {
        getNodes: getMindNodes,
        setSelection,
        applyMutation: summaryChange.applyMutation,
      },
      {
        movingRootIds: [freeRootId],
        beforeChildrenByParent,
        afterChildrenByParent,
        touchedParentIds: [dropTarget.toParentId],
        invalidateSubtreeHeightNodeIds: Array.from(new Set([freeRootId, ...collectAncestorNodeIds(dropTarget.toParentId)])),
        forceFullEdgeRebuild: true,
        previousSelection: snapshotSelection(),
        nextSelection: {
          ids: [freeRootId],
          primaryId: freeRootId,
        },
        applyDoState: (currentNodes) => {
          void currentNodes;
          const currentMind = getActiveMind(props.doc);
          if (!currentMind) return;
          currentMind.roots = Array.isArray(currentMind.roots)
            ? currentMind.roots.filter((root: any) => root?.rootId !== freeRootId)
            : [];
          summaryChange.apply();
        },
        applyUndoState: (currentNodes) => {
          const currentMind = getActiveMind(props.doc);
          if (!currentMind) return;
          currentMind.roots = Array.isArray(currentMind.roots) ? currentMind.roots : [];
          if (!currentMind.roots.some((root: any) => root?.rootId === previousRootEntry.rootId)) {
            currentMind.roots.splice(
              Math.min(previousRootIndex, currentMind.roots.length),
              0,
              JSON.parse(JSON.stringify(previousRootEntry))
            );
          }
          summaryChange.undo();
        },
      }
    );
    return {
      command,
      reason: null,
      changed: true,
      beforeHash,
      afterHash,
    };
  }

  const sourceInfosStartedAt = dragProbe ? performance.now() : 0;
  const sourceInfos = movingRootIds
    .map((nodeId) => {
      const parentInfo = findParentAndIndex(nodeId);
      if (!parentInfo) return null;
      return { nodeId, fromParentId: parentInfo.parentId, fromIndex: parentInfo.index };
    })
    .filter((value): value is NonNullable<typeof value> => !!value)
    .sort((a, b) => {
      if (a.fromParentId !== b.fromParentId) {
        const aInfo = getSelectionTargetInfo(nodes, a.nodeId);
        const bInfo = getSelectionTargetInfo(nodes, b.nodeId);
        return compareSelectionTargetInfo(aInfo!, bInfo!);
      }
      return b.fromIndex - a.fromIndex;
    });
  const buildMoveSourceInfosMs = dragProbe ? performance.now() - sourceInfosStartedAt : 0;
  if (!sourceInfos.length) return { command: null, reason: 'pointerStateLost', changed: false, beforeHash: null, afterHash: null };

  const parentSnapshotStartedAt = dragProbe ? performance.now() : 0;
  const affectedParentIds = Array.from(new Set([...sourceInfos.map((info) => info.fromParentId), dropTarget.toParentId]));
  const invalidateSubtreeHeightNodeIds = Array.from(
    new Set(affectedParentIds.flatMap((parentId) => collectAncestorNodeIds(parentId)))
  );
  const beforeChildrenByParent = Object.fromEntries(
    affectedParentIds.map((parentId) => [parentId, [...(Array.isArray(nodes[parentId]?.children) ? nodes[parentId].children : [])]])
  );
  const afterChildrenByParent = Object.fromEntries(
    affectedParentIds.map((parentId) => [parentId, [...beforeChildrenByParent[parentId]]])
  ) as Record<string, string[]>;
  const buildMoveParentSnapshotMs = dragProbe ? performance.now() - parentSnapshotStartedAt : 0;
  const affectedChildrenCounts = affectedParentIds.map((parentId) => beforeChildrenByParent[parentId]?.length ?? 0);
  const buildMoveAffectedChildrenTotal = affectedChildrenCounts.reduce((sum, count) => sum + count, 0);
  const buildMoveMaxChildrenCount = affectedChildrenCounts.length ? Math.max(...affectedChildrenCounts) : 0;

  const applyStartedAt = dragProbe ? performance.now() : 0;
  for (const info of sourceInfos) {
    const siblings = afterChildrenByParent[info.fromParentId];
    const actualIndex = siblings.indexOf(info.nodeId);
    if (actualIndex >= 0) siblings.splice(actualIndex, 1);
  }

  let adjustedToIndex = dropTarget.toIndex;
  if (dropTarget.toParentId in afterChildrenByParent) {
    const removedBefore = sourceInfos.filter(
      (info) => info.fromParentId === dropTarget.toParentId && info.fromIndex < dropTarget.toIndex
    ).length;
    adjustedToIndex -= removedBefore;
  }
  adjustedToIndex = Math.max(0, Math.min(adjustedToIndex, afterChildrenByParent[dropTarget.toParentId].length));
  afterChildrenByParent[dropTarget.toParentId].splice(adjustedToIndex, 0, ...movingRootIds);
  const buildMoveApplyMs = dragProbe ? performance.now() - applyStartedAt : 0;

  const changedCheckStartedAt = dragProbe ? performance.now() : 0;
  const changed = affectedParentIds.some((parentId) => {
    const before = beforeChildrenByParent[parentId];
    const after = afterChildrenByParent[parentId];
    return before.length !== after.length || before.some((value, index) => after[index] !== value);
  });
  const buildMoveChangedCheckMs = dragProbe ? performance.now() - changedCheckStartedAt : 0;
  const hashStartedAt = dragProbe ? performance.now() : 0;
  const beforeHash = hashChildrenMap(beforeChildrenByParent);
  const afterHash = hashChildrenMap(afterChildrenByParent);
  const buildMoveHashMs = dragProbe ? performance.now() - hashStartedAt : 0;
  if (dragProbe) {
    dragProbe.buildMoveSourceInfosMs = buildMoveSourceInfosMs;
    dragProbe.buildMoveParentSnapshotMs = buildMoveParentSnapshotMs;
    dragProbe.buildMoveApplyMs = buildMoveApplyMs;
    dragProbe.buildMoveChangedCheckMs = buildMoveChangedCheckMs;
    dragProbe.buildMoveHashMs = buildMoveHashMs;
    dragProbe.buildMoveAffectedParentCount = affectedParentIds.length;
    dragProbe.buildMoveAffectedChildrenTotal = buildMoveAffectedChildrenTotal;
    dragProbe.buildMoveMaxChildrenCount = buildMoveMaxChildrenCount;
  }
  if (!changed) {
    if (dragProbe) {
      pushMindPerfAnchor(dragProbe, 'build-move-command-breakdown', {
        buildMoveSourceInfosMs: roundPerfMs(buildMoveSourceInfosMs),
        buildMoveParentSnapshotMs: roundPerfMs(buildMoveParentSnapshotMs),
        buildMoveApplyMs: roundPerfMs(buildMoveApplyMs),
        buildMoveChangedCheckMs: roundPerfMs(buildMoveChangedCheckMs),
        buildMoveHashMs: roundPerfMs(buildMoveHashMs),
        buildMoveAffectedParentCount: affectedParentIds.length,
        buildMoveAffectedChildrenTotal,
        buildMoveMaxChildrenCount,
        changed: false,
      });
    }
    return {
      command: null,
      reason:
        sourceInfos.every((info) => info.fromParentId === dropTarget.toParentId)
          ? 'noopSameIndex'
          : 'noopInsideBlock',
      changed: false,
      beforeHash,
      afterHash,
    };
  }

  const createCommandStartedAt = dragProbe ? performance.now() : 0;
  const previousMovingRootEntries = snapshotMindRootEntriesByNodeIds(movingRootIds);
  const beforeSummariesByParent = snapshotSummariesByParent(affectedParentIds);
  const completeSummaryDragInfos = collectCompleteSummaryDragInfos(movingRootIds, beforeChildrenByParent);
  const afterSummariesByParent = new Map<string, MindSummaryMeta[]>();
  affectedParentIds.forEach((parentId) => {
    afterSummariesByParent.set(
      parentId,
      remapSummariesByChildren(
        beforeSummariesByParent.get(parentId) ?? [],
        beforeChildrenByParent[parentId] ?? [],
        afterChildrenByParent[parentId] ?? []
      )
    );
  });
  completeSummaryDragInfos.forEach((info) => {
    if (info.sourceParentId === dropTarget.toParentId) return;
    const nextChildren = afterChildrenByParent[dropTarget.toParentId] ?? [];
    const nextIndexes = info.coveredNodeIds
      .map((childId) => nextChildren.indexOf(childId))
      .filter((index) => index >= 0)
      .sort((a, b) => a - b);
    if (!nextIndexes.length) return;
    const currentTargetSummaries = afterSummariesByParent.get(dropTarget.toParentId) ?? [];
    currentTargetSummaries.push({
      ...info.summary,
      startIndex: nextIndexes[0],
      endIndex: nextIndexes[nextIndexes.length - 1],
    });
    afterSummariesByParent.set(dropTarget.toParentId, currentTargetSummaries);
  });
  const summaryChange = createSummaryChangeForCommand(beforeSummariesByParent, afterSummariesByParent);
  const command = createMoveSubtreesCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      applyMutation: summaryChange.applyMutation,
    },
    {
      movingRootIds,
      beforeChildrenByParent,
      afterChildrenByParent,
      touchedParentIds: affectedParentIds,
      invalidateSubtreeHeightNodeIds: Array.from(new Set([...invalidateSubtreeHeightNodeIds, ...movingRootIds])),
      forceFullEdgeRebuild:
        previousMovingRootEntries.length > 0 ||
        sourceInfos.some(
          (info) => resolveRootNodeId(info.fromParentId) !== resolveRootNodeId(dropTarget.toParentId)
        ),
      previousSelection: snapshotSelection(),
      nextSelection: {
        ids: movingRootIds,
        primaryId: dragState.value.primaryDragRootId ?? movingRootIds[movingRootIds.length - 1] ?? null,
      },
      applyDoState: (currentNodes) => {
        const currentMind = getActiveMind(props.doc);
        if (currentMind && previousMovingRootEntries.length) {
          currentMind.roots = removeMindRootEntriesByNodeIds(currentMind.roots, movingRootIds);
        }
        summaryChange.apply();
      },
      applyUndoState: (currentNodes) => {
        const currentMind = getActiveMind(props.doc);
        if (currentMind && previousMovingRootEntries.length) {
          currentMind.roots = restoreMindRootEntries(currentMind.roots, previousMovingRootEntries);
        }
        summaryChange.undo();
      },
    }
  );
  const buildMoveCreateCommandMs = dragProbe ? performance.now() - createCommandStartedAt : 0;
  if (dragProbe) {
    dragProbe.buildMoveCreateCommandMs = buildMoveCreateCommandMs;
    pushMindPerfAnchor(dragProbe, 'build-move-command-breakdown', {
      buildMoveSourceInfosMs: roundPerfMs(buildMoveSourceInfosMs),
      buildMoveParentSnapshotMs: roundPerfMs(buildMoveParentSnapshotMs),
      buildMoveApplyMs: roundPerfMs(buildMoveApplyMs),
      buildMoveChangedCheckMs: roundPerfMs(buildMoveChangedCheckMs),
      buildMoveHashMs: roundPerfMs(buildMoveHashMs),
      buildMoveCreateCommandMs: roundPerfMs(buildMoveCreateCommandMs),
      buildMoveAffectedParentCount: affectedParentIds.length,
      buildMoveAffectedChildrenTotal,
      buildMoveMaxChildrenCount,
      changed: true,
    });
  }
  return {
    command,
    reason: null,
    changed: true,
    beforeHash,
    afterHash,
  };
}

function buildMoveRootsToFreeTopicsCommand(): {
  command: Command | null;
  reason: string | null;
  changed: boolean;
  beforeHash: string | null;
  afterHash: string | null;
} {
  const nodes = getMindNodes();
  const activeMind = getActiveMind(props.doc);
  if (!nodes || !activeMind) {
    return { command: null, reason: 'missingNodes', changed: false, beforeHash: null, afterHash: null };
  }
  const movingRootIds = dragState.value.dragRoots;
  if (!movingRootIds.length) {
    return { command: null, reason: 'pointerStateLost', changed: false, beforeHash: null, afterHash: null };
  }

  const sourceInfos = movingRootIds
    .map((nodeId) => {
      const parentInfo = findParentAndIndex(nodeId);
      if (!parentInfo) return null;
      return { nodeId, fromParentId: parentInfo.parentId, fromIndex: parentInfo.index };
    })
    .filter((value): value is NonNullable<typeof value> => !!value)
    .sort((a, b) => {
      if (a.fromParentId !== b.fromParentId) {
        const aInfo = getSelectionTargetInfo(nodes, a.nodeId);
        const bInfo = getSelectionTargetInfo(nodes, b.nodeId);
        return compareSelectionTargetInfo(aInfo!, bInfo!);
      }
      return b.fromIndex - a.fromIndex;
    });
  if (!sourceInfos.length) {
    return { command: null, reason: 'pointerStateLost', changed: false, beforeHash: null, afterHash: null };
  }

  const sourceParentIds = Array.from(new Set(sourceInfos.map((info) => info.fromParentId)));
  const invalidateSubtreeHeightNodeIds = Array.from(
    new Set(sourceParentIds.flatMap((parentId) => collectAncestorNodeIds(parentId)))
  );
  const previousMovingRootEntries = snapshotMindRootEntriesByNodeIds(movingRootIds);
  const beforeChildrenByParent = Object.fromEntries(
    sourceParentIds.map((parentId) => [parentId, [...(Array.isArray(nodes[parentId]?.children) ? nodes[parentId].children : [])]])
  );
  const afterChildrenByParent = Object.fromEntries(
    sourceParentIds.map((parentId) => [parentId, [...beforeChildrenByParent[parentId]]])
  ) as Record<string, string[]>;

  for (const info of sourceInfos) {
    const siblings = afterChildrenByParent[info.fromParentId];
    const actualIndex = siblings.indexOf(info.nodeId);
    if (actualIndex >= 0) siblings.splice(actualIndex, 1);
  }

  const changed = sourceParentIds.some((parentId) => {
    const before = beforeChildrenByParent[parentId];
    const after = afterChildrenByParent[parentId];
    return before.length !== after.length || before.some((value, index) => after[index] !== value);
  });
  const beforeHash = hashChildrenMap(beforeChildrenByParent);
  const afterHash = hashChildrenMap(afterChildrenByParent);
  if (!changed) {
    return { command: null, reason: 'noopSameIndex', changed: false, beforeHash, afterHash };
  }

  const beforeSummariesByParent = snapshotSummariesByParent(sourceParentIds);
  const afterSummariesByParent = new Map<string, MindSummaryMeta[]>();
  sourceParentIds.forEach((parentId) => {
    afterSummariesByParent.set(
      parentId,
      remapSummariesByChildren(
        beforeSummariesByParent.get(parentId) ?? [],
        beforeChildrenByParent[parentId] ?? [],
        afterChildrenByParent[parentId] ?? []
      )
    );
  });

  const dragWorldPoint = screenToWorld(camera.value, dragState.value.cursorScreenX, dragState.value.cursorScreenY);
  const deltaWorldX = dragWorldPoint.x - interactionState.value.downWorldX;
  const deltaWorldY = dragWorldPoint.y - interactionState.value.downWorldY;
  const freeRootEntries = movingRootIds.map((nodeId) => {
    const rect = worldBoxes.value.get(nodeId);
    const baseX = rect?.x1 ?? dragWorldPoint.x;
    const baseY = rect?.y1 ?? dragWorldPoint.y;
    return {
      rootId: nodeId,
      pos: {
        x: baseX + deltaWorldX,
        y: baseY + deltaWorldY,
      },
      layout: { direction: 'right' as const, hGap: DEFAULT_ROOT_H_GAP, vGap: DEFAULT_ROOT_V_GAP },
      rootKind: 'free' as const,
    };
  });

  const summaryChange = createSummaryChangeForCommand(beforeSummariesByParent, afterSummariesByParent);
  const command = createMoveSubtreesCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      applyMutation: summaryChange.applyMutation,
    },
    {
      movingRootIds,
      beforeChildrenByParent,
      afterChildrenByParent,
      touchedParentIds: sourceParentIds,
      invalidateSubtreeHeightNodeIds,
      forceFullEdgeRebuild: true,
      previousSelection: snapshotSelection(),
      nextSelection: {
        ids: movingRootIds,
        primaryId: dragState.value.primaryDragRootId ?? movingRootIds[movingRootIds.length - 1] ?? null,
      },
      applyDoState: (currentNodes) => {
        const currentMind = getActiveMind(props.doc);
        if (!currentMind) return;
        currentMind.roots = removeMindRootEntriesByNodeIds(currentMind.roots, movingRootIds);
        freeRootEntries.forEach((rootEntry) => {
          if (!currentMind.roots.some((root: any) => root?.rootId === rootEntry.rootId)) {
            currentMind.roots.push(JSON.parse(JSON.stringify(rootEntry)));
          }
        });
        summaryChange.apply();
      },
      applyUndoState: (currentNodes) => {
        const currentMind = getActiveMind(props.doc);
        if (!currentMind) return;
        currentMind.roots = restoreMindRootEntries(
          removeMindRootEntriesByNodeIds(currentMind.roots, movingRootIds),
          previousMovingRootEntries
        );
        summaryChange.undo();
      },
    }
  );

  return {
    command,
    reason: null,
    changed: true,
    beforeHash,
    afterHash,
  };
}

function getPointerScreenPoint(event: Pick<PointerEvent, 'clientX' | 'clientY'>) {
  const canvas = canvasRef.value;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function syncDragPreviewToReleasePoint(event: Pick<PointerEvent, 'clientX' | 'clientY'>) {
  if (interactionState.value.mode !== 'draggingNodes' || !dragState.value.isDragging) return;
  const screenPoint = getPointerScreenPoint(event);
  if (!screenPoint) return;
  if (dragState.value.dragKind === 'free-root') {
    updateFreeRootDragPreview(screenPoint.x, screenPoint.y);
  } else {
    updateDragDropTarget(screenPoint.x, screenPoint.y);
  }
}

function capturePointer(pointerId: number, reason: string) {
  const canvas = canvasRef.value;
  if (!canvas?.setPointerCapture) return false;
  try {
    canvas.setPointerCapture(pointerId);
    return true;
  } catch (error) {
    if (DEBUG_CANVAS_OVERLAY) {
      console.debug('[mind-pointer-capture-failed]', { reason, pointerId, error });
    }
    return false;
  }
}

function releasePointer(pointerId: number | null, reason: string) {
  const canvas = canvasRef.value;
  if (!canvas || pointerId == null || !canvas.releasePointerCapture) return;
  try {
    if (canvas.hasPointerCapture?.(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
  } catch (error) {
    if (DEBUG_CANVAS_OVERLAY) {
      console.debug('[mind-pointer-release-failed]', { reason, pointerId, error });
    }
  }
}

function clearDragTransient(reason?: string) {
  stopAutoPanLoop();
  cancelPendingDragBootstrap();
  const ghostCleared = dragState.value.draggedSubtreeNodeIds.size > 0;
  resetDragState();
  resumeSelectionUiSyncAfterDrag();
  if (DEBUG_CANVAS_OVERLAY && reason) {
    console.debug('[mind-drag-clear]', { reason, ghostCleared });
  }
  requestRender();
}

function clearMarqueeTransient(reason?: string) {
  stopMarqueeAutoPanLoop();
  cancelMarqueeSelection(reason);
}

function resetInteractionToIdle(reason: string, options?: { releaseCapture?: boolean }) {
  logInteractionTransition(reason, 'idle');
  const previousMode = interactionState.value.mode;
  const pointerId = interactionState.value.pointerId;
  if (previousMode === 'pointerDownSecondary' || previousMode === 'panningCanvas') {
    setCanvasCursor('');
  }
  interactionState.value = createIdleInteractionState();
  pendingDragPerfStartContext = null;
  if (options?.releaseCapture !== false) releasePointer(pointerId, reason);
}

function addGlobalDragListeners() {
  if (globalDragListenersActive) return;
  window.addEventListener('pointerup', onGlobalPointerUp, true);
  window.addEventListener('mouseup', onGlobalMouseUp, true);
  window.addEventListener('pointercancel', onGlobalPointerCancel, true);
  window.addEventListener('blur', onWindowBlur, true);
  document.addEventListener('visibilitychange', onVisibilityChange);
  globalDragListenersActive = true;
}

function removeGlobalDragListeners() {
  if (!globalDragListenersActive) return;
  window.removeEventListener('pointerup', onGlobalPointerUp, true);
  window.removeEventListener('mouseup', onGlobalMouseUp, true);
  window.removeEventListener('pointercancel', onGlobalPointerCancel, true);
  window.removeEventListener('blur', onWindowBlur, true);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  globalDragListenersActive = false;
}

function cancelInteraction(reason: string) {
  if (interactionState.value.mode === 'marqueeSelecting') {
    clearMarqueeTransient(reason);
  }
  if (interactionState.value.mode === 'draggingNodes') {
    clearDragTransient(reason);
    finishPendingDragPerfProbe(reason);
    cancelMindPerfOperationProbe();
  }
  removeGlobalDragListeners();
  resetInteractionToIdle(reason);
  requestRender();
}

function beginDragging(screenX: number, screenY: number) {
  const candidate = interactionState.value.dragCandidate;
  if (!candidate) return;
  const dragStartedAt = performance.now();
  const normalizeStartedAt = performance.now();
  const normalized = normalizeDragRootsFromIds(candidate.selectionIds);
  const normalizeDragRootsMs = performance.now() - normalizeStartedAt;
  setFilteredOutDescendantsCount(normalized.filteredOutDescendantsCount);
  if (normalized.invalidReason || !normalized.finalTargets.length) {
    pendingDragPerfStartContext = null;
    resetInteractionToIdle(normalized.invalidReason ?? 'node-not-draggable');
    requestRender();
    return;
  }
  const dragRoots = normalized.finalTargets.map((target) => target.nodeId);
  const dragKind: DragDropState['dragKind'] =
    dragRoots.length === 1 && isFreeRootNode(dragRoots[0] ?? null) ? 'free-root' : normalized.dragKind;
  const freeRootEntry = dragKind === 'free-root' ? getMindRootEntryByNodeId(dragRoots[0] ?? null) : null;
  const blockedDropNodeIds = collectCompleteSummaryBlockedNodeIds(dragRoots);
  const draggedSubtreeNodeIds =
    dragKind === 'free-root' ? collectDraggedDescendantIds(dragRoots) : collectDraggedSubtreeIds(dragRoots);
  blockedDropNodeIds.forEach((nodeId) => draggedSubtreeNodeIds.add(nodeId));
  beginMindPerfOperationProbe({
    op: 'drag-node',
    label: '拖拽移动节点',
    trigger: 'pointer-drag',
    finishMode: 'flush',
    targetNodeId: candidate.primaryDragRootId ?? dragRoots[dragRoots.length - 1] ?? null,
    selectedCount: candidate.selectionIds.length,
    startedAt: pendingDragPerfStartContext?.startedAt ?? dragStartedAt,
  });
  const probe = beginDragPerfProbe({
    targetNodeId: candidate.primaryDragRootId ?? dragRoots[dragRoots.length - 1] ?? pendingDragPerfStartContext?.targetNodeId ?? null,
    selectedCount: candidate.selectionIds.length,
    dragRootCount: dragRoots.length,
    pointerDownLeadMs: pendingDragPerfStartContext ? dragStartedAt - pendingDragPerfStartContext.startedAt : null,
  });
  pendingDragPerfStartContext = null;
  if (probe) {
    probe.normalizeDragRootsMs = normalizeDragRootsMs;
    noteDragPerfStep('normalize-drag-roots', {
      normalizeDragRootsMs: roundPerfMs(normalizeDragRootsMs),
      dragRootCount: dragRoots.length,
      filteredOutDescendantsCount: normalized.filteredOutDescendantsCount,
      rootId: normalized.rootId,
      dragKind,
    });
  }
  const pointerId = interactionState.value.pointerId;
  const captureSuccess = pointerId != null ? capturePointer(pointerId, 'begin-dragging') : false;
  cancelPendingDragBootstrap();
  pauseSelectionUiSyncForDrag();
  setDragState({
    isDragging: true,
    dragKind,
    dragRoots,
    dragRootTexts: dragRoots.map(getNodeLabel),
    dragRootTextLayouts: [],
    primaryDragRootId: candidate.primaryDragRootId ?? dragRoots[dragRoots.length - 1] ?? null,
    rootId: normalized.rootId,
    draggedSubtreeNodeIds,
    blockedDropNodeIds,
    previewWorldOffsetX: 0,
    previewWorldOffsetY: 0,
    freeRootBasePosX: dragKind === 'free-root' ? (freeRootEntry?.pos?.x ?? 0) : null,
    freeRootBasePosY: dragKind === 'free-root' ? (freeRootEntry?.pos?.y ?? 0) : null,
    cursorScreenX: screenX,
    cursorScreenY: screenY,
    dropTarget: null,
    lastValidDropTarget: null,
    invalidReason: null,
    filteredOutDescendantsCount: normalized.filteredOutDescendantsCount,
    autoPanActive: false,
    autoPanVelocityX: 0,
    autoPanVelocityY: 0,
  });
  transitionInteraction('begin-dragging', 'draggingNodes', {
    lastScreenX: screenX,
    lastScreenY: screenY,
  });
  addGlobalDragListeners();
  setCanvasCursor('grabbing');
  if (dragKind === 'free-root') updateFreeRootDragPreview(screenX, screenY);
  else requestRender();
  if (probe) {
    probe.dragStartSetupMs = performance.now() - dragStartedAt;
    noteDragPerfStep('drag-state-ready', {
      dragStartSetupMs: roundPerfMs(probe.dragStartSetupMs),
      captureSuccess,
      pointerId,
      globalListenersActive: globalDragListenersActive,
      dragRoots,
    });
  }
  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-drag-start]', {
      pointerId,
      captureSuccess,
      globalListenersActive: globalDragListenersActive,
      dragRoots,
    });
  }
  scheduleDragBootstrap(dragRoots, dragKind);
  startAutoPanLoop();
}

function startMarqueeFromInteraction(screenX: number, screenY: number) {
  startMarqueeSelection(
    { x: interactionState.value.downScreenX, y: interactionState.value.downScreenY },
    { x: screenX, y: screenY },
    {
      additiveSelection: interactionState.value.additiveSelection,
      baseSelectionIds: interactionState.value.baseSelectionIds,
    }
  );
  transitionInteraction('begin-marquee', 'marqueeSelecting', {
    lastScreenX: screenX,
    lastScreenY: screenY,
  });
  startMarqueeAutoPanLoop();
}

function beginCanvasPanning(screenX: number, screenY: number) {
  suppressCanvasContextMenuUntil = performance.now() + 400;
  transitionInteraction('begin-canvas-pan', 'panningCanvas', {
    lastScreenX: screenX,
    lastScreenY: screenY,
  });
  addGlobalDragListeners();
  setCanvasCursor('grabbing');
}

function panCanvasFromPointerDelta(deltaX: number, deltaY: number) {
  setCanvasCursor('grabbing');
  if (deltaX === 0 && deltaY === 0) return;
  panByPixels(deltaX, deltaY);
  requestRender();
  schedulePersistViewport();
}

function finalizeDrop(reason = 'pointerup') {
  const startedAt = performance.now();
  const probe = getActiveMindPerfProbe();
  const dragProbe = probe?.op === 'drag-node' ? probe : null;
  if (dragProbe) dragProbe.releaseStartedAt = startedAt;
  const isFreeRootDrag = dragState.value.dragKind === 'free-root';
  const currentPreviewHasDropTarget = !!dragState.value.dropTarget;
  const canUseLastValidTarget =
    !isFreeRootDrag &&
    !dragState.value.dropTarget &&
    !!dragState.value.lastValidDropTarget &&
    (!dragState.value.invalidReason || dragState.value.invalidReason === 'pointerStateLost');
  const stableTarget = dragState.value.dropTarget ?? (canUseLastValidTarget ? dragState.value.lastValidDropTarget : null);
  const effectiveInvalidReason = stableTarget ? null : dragState.value.invalidReason ?? 'tooFar';
  const isExplicitlyForbiddenFreeDrop =
    effectiveInvalidReason === 'intoDescendant' || effectiveInvalidReason === 'summaryTrailingDescendantBlocked';
  const canDropToFreeTopic =
    !isFreeRootDrag &&
    !stableTarget &&
    !isExplicitlyForbiddenFreeDrop;
  const buildMoveCommandStartedAt = dragProbe ? performance.now() : 0;
  const result = isFreeRootDrag && !stableTarget
    ? (() => {
        const freeRootId = dragState.value.primaryDragRootId;
        const baseX = dragState.value.freeRootBasePosX;
        const baseY = dragState.value.freeRootBasePosY;
        if (!freeRootId || baseX == null || baseY == null) {
          return { command: null, reason: 'pointerStateLost', changed: false, beforeHash: null, afterHash: null };
        }
        const afterPos = {
          x: baseX + dragState.value.previewWorldOffsetX,
          y: baseY + dragState.value.previewWorldOffsetY,
        };
        const moved = afterPos.x !== baseX || afterPos.y !== baseY;
        return {
          command: moved
            ? createMoveFreeRootCommand(
                {
                  getMind: () => getActiveMind(props.doc),
                  setSelection,
                  applyMutation: applyDocumentMutation,
                },
                {
                  rootId: freeRootId,
                  beforePos: { x: baseX, y: baseY },
                  afterPos,
                  previousSelection: snapshotSelection(),
                  nextSelection: snapshotSelection(),
                }
              )
            : null,
          reason: moved ? null : 'noopSamePosition',
          changed: moved,
          beforeHash: `${baseX},${baseY}`,
          afterHash: `${afterPos.x},${afterPos.y}`,
        };
      })()
    : stableTarget && !effectiveInvalidReason
      ? buildMoveCommand(stableTarget)
      : canDropToFreeTopic
        ? buildMoveRootsToFreeTopicsCommand()
        : {
            command: null,
            reason: effectiveInvalidReason,
            changed: false,
            beforeHash: null,
            afterHash: null,
          };
  const shouldFallbackToFreeTopic =
    !result.command &&
    !isFreeRootDrag &&
    !currentPreviewHasDropTarget &&
    !isExplicitlyForbiddenFreeDrop &&
    result.reason !== 'missingNodes' &&
    result.reason !== 'pointerStateLost';
  const finalResult = shouldFallbackToFreeTopic ? buildMoveRootsToFreeTopicsCommand() : result;
  if (dragProbe) {
    dragProbe.buildMoveCommandMs = performance.now() - buildMoveCommandStartedAt;
    dragProbe.finalDropTargetType = stableTarget?.type ?? null;
    dragProbe.finalDropToParentId = stableTarget?.toParentId ?? null;
    dragProbe.finalDropToIndex = stableTarget?.toIndex ?? null;
    pushMindPerfAnchor(dragProbe, 'build-move-command', {
      buildMoveCommandMs: roundPerfMs(dragProbe.buildMoveCommandMs),
      chosenDropTargetType: stableTarget?.type ?? null,
      toParentId: stableTarget?.toParentId ?? null,
      toIndex: stableTarget?.toIndex ?? null,
      invalidReason: finalResult.reason,
      changed: finalResult.changed,
    });
  }
  const isNoOp = !finalResult.command;
  const rebuildScheduled = !isNoOp;

  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-drag-pointerup]', {
      reason,
      hasPreview:
        !!dragState.value.dropTarget ||
        (!!dragState.value.lastValidDropTarget &&
          (!dragState.value.invalidReason || dragState.value.invalidReason === 'tooFar')),
      currentDropTargetType: dragState.value.dropTarget?.type ?? null,
      lastValidDropTargetType: dragState.value.lastValidDropTarget?.type ?? null,
      chosenDropTargetType: stableTarget?.type ?? null,
      movingRootIds: dragState.value.dragRoots,
      toParentId: stableTarget?.toParentId ?? null,
      toIndex: stableTarget?.toIndex ?? null,
      invalidReason: finalResult.reason,
      isNoOp,
      noOpReason: isNoOp ? finalResult.reason : null,
      executeCalled: !isNoOp,
      rebuildScheduled,
      computedBeforeAfterChanged: finalResult.changed,
      beforeHash: finalResult.beforeHash,
      afterHash: finalResult.afterHash,
      fallbackToFreeTopic: shouldFallbackToFreeTopic,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
    });
  }

  if (dragProbe && !isNoOp) {
    dragProbe.committed = true;
  }
  clearDragTransient(reason);
  if (isNoOp) {
    if (dragProbe) {
      dragProbe.finalizeDropMs = performance.now() - startedAt;
      dragProbe.releaseToDropRenderedMs = dragProbe.releaseStartedAt
        ? performance.now() - dragProbe.releaseStartedAt
        : dragProbe.finalizeDropMs;
      finishPendingDragPerfProbe(finalResult.reason ?? reason, {
        finalizeDropMs: roundPerfMs(dragProbe.finalizeDropMs),
        releaseToDropRenderedMs: roundPerfMs(dragProbe.releaseToDropRenderedMs),
        noOpReason: finalResult.reason,
        });
      }
    const operationProbe = getActiveMindPerfOperationProbe();
    if (operationProbe?.op === 'drag-node') {
      finishMindPerfOperationProbe(operationProbe, 'fallback', {
        fallbackReason: finalResult.reason ?? reason,
      });
    }
    return;
  }
  if (dragProbe) {
    dragProbe.finalizeDropMs = performance.now() - startedAt;
    pushMindPerfAnchor(dragProbe, 'drag-command-dispatched', {
      finalizeDropMs: roundPerfMs(dragProbe.finalizeDropMs),
      commandName: finalResult.command.name,
      chosenDropTargetType: stableTarget?.type ?? null,
    });
  }
  executeCommand(finalResult.command);
}

function finalizeInteraction(
  reason: string,
  options: { commitDrag?: boolean; eventSource?: 'canvas' | 'global' | 'system' } = {}
) {
  if (isFinalizingInteraction) return;
  const mode = interactionState.value.mode;
  if (mode === 'idle') return;

  isFinalizingInteraction = true;
  try {
    if (DEBUG_CANVAS_OVERLAY) {
      console.debug('[mind-finalize-interaction]', {
        reason,
        mode,
        eventSource: options.eventSource ?? 'system',
        pointerId: interactionState.value.pointerId,
        globalListenersActive: globalDragListenersActive,
      });
    }

    if (mode === 'pointerDownBlank') {
      if (interactionState.value.shouldClearSelectionOnClick) {
        setSelection([], null);
      }
    } else if (mode === 'pointerDownSecondary') {
      focusViewportWithoutScroll();
    } else if (mode === 'marqueeSelecting') {
      stopMarqueeAutoPanLoop();
      finishMarqueeSelection();
    } else if (mode === 'panningCanvas') {
      suppressCanvasContextMenuUntil = performance.now() + 300;
      focusViewportWithoutScroll();
    } else if (mode === 'draggingNodes') {
      if (options.commitDrag === false) {
        clearDragTransient(reason);
        finishPendingDragPerfProbe(reason, {
          eventSource: options.eventSource ?? 'system',
        });
      } else {
        finalizeDrop(reason);
      }
    } else if (mode === 'pointerDownOnNode') {
      if (interactionState.value.hitNodeId && selectedIds.value.size > 1) {
        setSingleSelected(interactionState.value.hitNodeId);
      }
      focusViewportWithoutScroll();
      requestRender();
    }

    removeGlobalDragListeners();
    resetInteractionToIdle(reason);
    requestRender();
  } finally {
    isFinalizingInteraction = false;
  }
}

function computeSelectionAfterDelete(parentId: string, siblingIds: string[], indexInParent: number) {
  const nextSiblingId = siblingIds[indexInParent + 1] ?? null;
  if (nextSiblingId) return nextSiblingId;
  const previousSiblingId = siblingIds[indexInParent - 1] ?? null;
  if (previousSiblingId) return previousSiblingId;
  return parentId;
}

function createDeleteMutationOptions(targets: Array<{ parentId: string; deletedSnapshot: MindSubtreeSnapshot }>) {
  const touchedParentIds = Array.from(new Set(targets.map((target) => target.parentId).filter(Boolean)));
  const invalidateSubtreeHeightNodeIds = Array.from(
    new Set(touchedParentIds.flatMap((parentId) => collectAncestorNodeIds(parentId)).filter(Boolean))
  );
  const removedNodeIds = Array.from(
    new Set(targets.flatMap((target) => target.deletedSnapshot.nodeIds).filter(Boolean))
  );
  return {
    invalidateSubtreeHeightNodeIds,
    removedNodeIds,
    touchedParentIds,
    trustExistingNodeMeasureCache: true,
    useLayoutChangedNodeIds: true,
  };
}

function isRootNode(nodeId: string) {
  return !!getMindRootEntryByNodeId(nodeId);
}

function formatCurrentDateLabel() {
  const now = new Date();
  const year = now.getFullYear();
  const month = `${now.getMonth() + 1}`.padStart(2, '0');
  const day = `${now.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildRootSecrecyValue(level: 'top-secret' | 'confidential' | 'secret', durationYears?: number): MindNodeSecrecy {
  if (level === 'secret') {
    return {
      level,
      durationYears:
        durationYears == null
          ? null
          : Math.min(10, Math.max(1, Math.round(durationYears))),
    };
  }
  if (level === 'confidential') {
    return {
      level,
    };
  }
  return {
    level,
    markedAt: formatCurrentDateLabel(),
  };
}

function cloneRootSecrecyValue(secrecy: MindNodeSecrecy | null | undefined) {
  return secrecy ? JSON.parse(JSON.stringify(secrecy)) as MindNodeSecrecy : null;
}

function createRootSecrecyCommand(
  rootNodeId: string,
  nextSecrecy: MindNodeSecrecy | null,
  options: { name: string; mutationReason: string }
): Command | null {
  const nodes = getMindNodes();
  const node = nodes?.[rootNodeId];
  if (!node) return null;
  const previousSecrecy = cloneRootSecrecyValue(getNodeSecrecy(node));
  const targetSecrecy = cloneRootSecrecyValue(nextSecrecy);
  if (JSON.stringify(previousSecrecy ?? null) === JSON.stringify(targetSecrecy ?? null)) return null;
  const selection = snapshotSelection();

  const applySecrecy = (secrecy: MindNodeSecrecy | null, reason: string) => {
    const currentNodes = getMindNodes();
    const currentNode = currentNodes?.[rootNodeId];
    if (!currentNode) return;
    setNodeSecrecy(currentNode, secrecy);
    setSelection(selection.ids, selection.primaryId);
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: [rootNodeId],
      markDirty: true,
    });
  };

  return {
    name: options.name,
    do: () => applySecrecy(targetSecrecy, options.mutationReason),
    undo: () => applySecrecy(previousSecrecy, `undo-${options.mutationReason}`),
    redo: () => applySecrecy(targetSecrecy, `redo-${options.mutationReason}`),
  };
}

function buildRootSecrecyMenuItem(rootNodeId: string) {
  const nodes = getMindNodes();
  const rootNode = nodes?.[rootNodeId];
  if (!rootNode) return null;
  const currentLabel = formatNodeSecrecyLabel(getNodeSecrecy(rootNode));
  return {
    id: 'secrecy-level',
    label: '保密级别设置',
    submenu: [
      { id: 'secrecy-top-secret', label: '绝密' },
      { id: 'secrecy-confidential', label: '机密' },
      {
        id: 'secrecy-secret',
        label: '秘密',
        submenu: [
          { id: 'secrecy-secret-none', label: '秘密▲' },
          ...Array.from({ length: 10 }, (_, index) => {
            const years = index + 1;
            return {
              id: `secrecy-secret-${years}`,
              label: formatNodeSecrecyLabel({ level: 'secret', durationYears: years }),
            };
          }),
        ],
      },
      ...(currentLabel ? [{ id: 'secrecy-clear', label: `清除当前密级（${currentLabel}）` }] : []),
    ],
  };
}

function applyRootSecrecyAction(rootNodeId: string, action: string | null) {
  if (!action) return;
  if (action === 'secrecy-clear') {
    const command = createRootSecrecyCommand(rootNodeId, null, {
      name: 'ClearRootSecrecyCommand',
      mutationReason: 'clear-root-secrecy',
    });
    executeCommand(command);
    return;
  }

  if (action === 'secrecy-secret-none') {
    executeCommand(createRootSecrecyCommand(rootNodeId, buildRootSecrecyValue('secret'), {
      name: 'SetRootSecrecyCommand',
      mutationReason: 'set-root-secrecy',
    }));
    return;
  }

  if (action.startsWith('secrecy-secret-')) {
    const durationYears = Number(action.slice('secrecy-secret-'.length));
    executeCommand(createRootSecrecyCommand(rootNodeId, buildRootSecrecyValue('secret', durationYears), {
      name: 'SetRootSecrecyCommand',
      mutationReason: 'set-root-secrecy',
    }));
    return;
  }

  if (action === 'secrecy-confidential') {
    executeCommand(createRootSecrecyCommand(rootNodeId, buildRootSecrecyValue('confidential'), {
      name: 'SetRootSecrecyCommand',
      mutationReason: 'set-root-secrecy',
    }));
    return;
  }

  if (action === 'secrecy-top-secret') {
    executeCommand(createRootSecrecyCommand(rootNodeId, buildRootSecrecyValue('top-secret'), {
      name: 'SetRootSecrecyCommand',
      mutationReason: 'set-root-secrecy',
    }));
  }
}

type SummaryCreationCandidate = {
  parentId: string;
  startIndex: number;
  endIndex: number;
};

function resolveSummaryCreationCandidates() {
  const nodes = getMindNodes();
  const rootNodeId = getRootNodeId();
  if (!nodes || !rootNodeId) return [] as SummaryCreationCandidate[];
  if (selectedIds.value.has(rootNodeId)) return [] as SummaryCreationCandidate[];
  if (Array.from(selectedIds.value).some((nodeId) => isSummaryNode(nodes[nodeId]))) {
    return [] as SummaryCreationCandidate[];
  }
  const normalized = normalizeSelectedTargets({ allowRoot: true, collapseToRootIfSelected: false });
  const groups = new Map<string, SelectionTargetInfo[]>();
  for (const target of normalized.finalTargets) {
    if (!target.parentId || target.indexInParent < 0) continue;
    if (isSummaryNode(nodes[target.nodeId])) continue;
    const nextGroup = groups.get(target.parentId) ?? [];
    nextGroup.push(target);
    groups.set(target.parentId, nextGroup);
  }
  const candidates: SummaryCreationCandidate[] = [];
  for (const [parentId, targets] of groups.entries()) {
    const parentNode = nodes[parentId];
    if (!parentNode) continue;
    const indexes = targets.map((target) => target.indexInParent).filter((index) => index >= 0);
    if (!indexes.length) continue;
    const startIndex = Math.min(...indexes);
    const endIndex = Math.max(...indexes);
    if (hasSummaryRange(parentNode, startIndex, endIndex)) continue;
    const coveredNodeIds = getRegularChildIds(parentNode).slice(startIndex, endIndex + 1);
    if (!coveredNodeIds.length) continue;
    candidates.push({ parentId, startIndex, endIndex });
  }
  return candidates.sort((a, b) => {
    if (a.parentId !== b.parentId) return a.parentId.localeCompare(b.parentId);
    if (a.startIndex !== b.startIndex) return a.startIndex - b.startIndex;
    return a.endIndex - b.endIndex;
  });
}

function canCreateSummaryFromCurrentSelection(hitId: string) {
  if (!selectedIds.value.has(hitId)) return false;
  return resolveSummaryCreationCandidates().length > 0;
}

function createAddSummariesCommand(candidates: SummaryCreationCandidate[]): Command | null {
  const nodes = getMindNodes();
  if (!nodes || !candidates.length) return null;
  const previousSelection = snapshotSelection();
  const createdSummaryNodeIds: string[] = [];
  const createdNodes = new Map<string, any>();
  const parentIds = Array.from(new Set(candidates.map((candidate) => candidate.parentId)));
  const beforeSummariesByParent = new Map<string, MindSummaryMeta[]>();
  const afterSummariesByParent = new Map<string, MindSummaryMeta[]>();

  for (const parentId of parentIds) {
    beforeSummariesByParent.set(parentId, getNodeSummaries(nodes[parentId]));
    afterSummariesByParent.set(parentId, getNodeSummaries(nodes[parentId]));
  }

  for (const candidate of candidates) {
    const summaryNodeId = createNodeId();
    const summaryId = createNodeId();
    createdSummaryNodeIds.push(summaryNodeId);
    createdNodes.set(summaryNodeId, createSummaryNodeRecord(summaryNodeId, candidate.parentId, candidate.endIndex + 1));
    const nextSummaries = afterSummariesByParent.get(candidate.parentId) ?? [];
    nextSummaries.push({
      id: summaryId,
      summaryNodeId,
      startIndex: candidate.startIndex,
      endIndex: candidate.endIndex,
    });
    afterSummariesByParent.set(candidate.parentId, nextSummaries);
  }

  const invalidateNodeIds = Array.from(
    new Set(
      createdSummaryNodeIds.flatMap((summaryNodeId) => [summaryNodeId, ...collectAncestorNodeIds(summaryNodeId)])
        .concat(parentIds.flatMap((parentId) => [parentId, ...collectAncestorNodeIds(parentId)]))
    )
  );

  const applySummaries = (
    targetSummariesByParent: Map<string, MindSummaryMeta[]>,
    reason: string,
    options: { restoreSelection?: boolean } = {}
  ) => {
    const currentNodes = getMindNodes();
    if (!currentNodes) return;
    if (!options.restoreSelection) {
      createdNodes.forEach((node, nodeId) => {
        currentNodes[nodeId] = JSON.parse(JSON.stringify(node));
      });
    } else {
      createdSummaryNodeIds.forEach((nodeId) => {
        delete currentNodes[nodeId];
      });
    }
    for (const parentId of parentIds) {
      const parentNode = currentNodes[parentId];
      if (!parentNode) continue;
      setNodeSummaries(parentNode, targetSummariesByParent.get(parentId) ?? []);
    }
    if (options.restoreSelection) {
      setSelection(previousSelection.ids, previousSelection.primaryId, { suppressFocus: true });
    } else {
      setSelection(createdSummaryNodeIds, createdSummaryNodeIds[0] ?? null, { suppressFocus: true });
    }
    void applyDocumentMutation(reason, {
      ensureVisibleNodeIds: options.restoreSelection ? previousSelection.ids : createdSummaryNodeIds,
      touchedParentIds: parentIds,
      removedNodeIds: options.restoreSelection ? createdSummaryNodeIds : undefined,
      invalidateSubtreeHeightNodeIds: invalidateNodeIds,
      forceFullEdgeRebuild: true,
    });
  };

  return {
    name: 'AddSummaryCommand',
    do: () => applySummaries(afterSummariesByParent, 'history:add-summary'),
    undo: () => applySummaries(beforeSummariesByParent, 'history:undo-add-summary', { restoreSelection: true }),
    redo: () => applySummaries(afterSummariesByParent, 'history:redo-add-summary'),
  };
}

function createSummaryFromCurrentSelection() {
  const candidates = resolveSummaryCreationCandidates();
  if (!candidates.length) {
    window.$toast?.({ title: '当前选区无法生成概要', type: 'info' });
    return;
  }
  executeCommand(createAddSummariesCommand(candidates));
}

function adjustSummariesForSiblingInsert(
  summaries: MindSummaryMeta[],
  insertIndex: number
): MindSummaryMeta[] {
  return summaries.map((summary) => {
    if (insertIndex <= summary.startIndex) {
      return {
        ...summary,
        startIndex: summary.startIndex + 1,
        endIndex: summary.endIndex + 1,
      };
    }
    if (insertIndex <= summary.endIndex + 1) {
      return {
        ...summary,
        endIndex: summary.endIndex + 1,
      };
    }
    return { ...summary };
  });
}


type CompleteSummaryDragInfo = {
  sourceParentId: string;
  summary: MindSummaryMeta;
  coveredNodeIds: string[];
  trailingSiblingNodeIds: string[];
};

function collectCompleteSummaryDragInfos(
  movingRootIds: Iterable<string>,
  beforeChildrenByParent?: Record<string, string[]>
): CompleteSummaryDragInfo[] {
  const nodes = getMindNodes();
  if (!nodes) return [];
  const movingRootIdSet = new Set(Array.from(movingRootIds).filter(Boolean));
  if (!movingRootIdSet.size) return [];
  const sourceParentIds = beforeChildrenByParent
    ? Object.keys(beforeChildrenByParent)
    : Array.from(
        new Set(
          [...movingRootIdSet]
            .map((nodeId) => findParentAndIndex(nodeId)?.parentId ?? null)
            .filter((parentId): parentId is string => !!parentId)
        )
      );
  const infos: CompleteSummaryDragInfo[] = [];
  sourceParentIds.forEach((parentId) => {
    const parentNode = nodes[parentId];
    if (!parentNode) return;
    const beforeChildren = beforeChildrenByParent?.[parentId] ?? getRegularChildIds(parentNode);
    getNodeSummaries(parentNode).forEach((summary) => {
      const coveredNodeIds = beforeChildren.slice(summary.startIndex, summary.endIndex + 1).filter(Boolean);
      if (!coveredNodeIds.length || !coveredNodeIds.every((childId) => movingRootIdSet.has(childId))) return;
      infos.push({
        sourceParentId: parentId,
        summary: { ...summary },
        coveredNodeIds,
        trailingSiblingNodeIds: beforeChildren.slice(summary.endIndex + 1).filter(Boolean),
      });
    });
  });
  return infos;
}

function isNodeWithinAnySubtree(
  nodeId: string,
  ancestorNodeIds: Iterable<string>,
  nextParentIndex: Map<string, { parentId: string; index: number }> = parentIndexByNodeId.value
) {
  const ancestorIdSet = new Set(Array.from(ancestorNodeIds).filter(Boolean));
  if (!ancestorIdSet.size) return false;
  let currentId: string | null = nodeId;
  while (currentId) {
    if (ancestorIdSet.has(currentId)) return true;
    currentId = nextParentIndex.get(currentId)?.parentId ?? null;
  }
  return false;
}

function collectCompleteSummaryBlockedNodeIds(
  movingRootIds: Iterable<string>,
  beforeChildrenByParent?: Record<string, string[]>
) {
  const nodes = getMindNodes();
  const blockedNodeIds = new Set<string>();
  if (!nodes) return blockedNodeIds;
  const summaryInfos = collectCompleteSummaryDragInfos(movingRootIds, beforeChildrenByParent);
  summaryInfos.forEach((info) => {
    collectSubtreeNodeIds(nodes, info.summary.summaryNodeId).forEach((nodeId) => blockedNodeIds.add(nodeId));
  });
  return blockedNodeIds;
}

function isBlockedByCompleteSummaryDrag(
  targetNodeId: string,
  blockedNodeIds: Set<string>
) {
  return blockedNodeIds.has(targetNodeId);
}

function wrapSummaryTransition(change: ReturnType<typeof createSummaryTransition>) {
  return {
    apply: () => change.apply(getActiveMind(props.doc)),
    undo: () => change.undo(getActiveMind(props.doc)),
    applyMutation: (reason: string, options?: Parameters<typeof applyDocumentMutation>[1]) => applyDocumentMutation(reason, {
      ...options,
      removedNodeIds: [...new Set([...(options?.removedNodeIds || []), ...change.removedNodeIds])],
      ...(change.hasRemovedSummaries ? { forceFullEdgeRebuild: true } : {}),
    }),
  };
}

function createSummaryChangeForCommand(before: Map<string, MindSummaryMeta[]>, after: Map<string, MindSummaryMeta[]>) {
  return wrapSummaryTransition(createSummaryTransition(getActiveMind(props.doc), before, after));
}

function snapshotSummariesByParent(parentIds: Iterable<string>) {
  const nodes = getMindNodes();
  const snapshots = new Map<string, MindSummaryMeta[]>();
  for (const parentId of parentIds) {
    if (!parentId || !nodes?.[parentId]) continue;
    snapshots.set(parentId, getNodeSummaries(nodes[parentId]));
  }
  return snapshots;
}

function applySummarySnapshotsByParent(target: Map<string, MindSummaryMeta[]>, nodes: Record<string, any> | null | undefined) {
  if (!nodes) return;
  for (const [parentId, summaries] of target.entries()) {
    const parentNode = nodes[parentId];
    if (!parentNode) continue;
    setNodeSummaries(parentNode, summaries);
  }
}

function findSummaryHostInfo(summaryNodeId: string) {
  const nodes = getMindNodes();
  if (!nodes?.[summaryNodeId]) return null;
  for (const [parentId, parentNode] of Object.entries(nodes)) {
    const summaries = getNodeSummaries(parentNode);
    const summaryIndex = summaries.findIndex((summary) => summary.summaryNodeId === summaryNodeId);
    if (summaryIndex < 0) continue;
    return {
      parentId,
      summaries,
      summary: summaries[summaryIndex],
      summaryIndex,
    };
  }
  return null;
}

function createClipboardStateFromSnapshots(
  snapshots: ReturnType<typeof createSubtreeSnapshot>[],
  sourceNodeIds: string[]
): InternalClipboardState {
  const items = snapshots
    .map((snapshot) => {
      if (!snapshot) return null;
      const rootNode = snapshot.nodes[snapshot.rootId];
      if (!isSummaryNode(rootNode)) return snapshot;
      const normalizedSnapshot = JSON.parse(JSON.stringify(snapshot)) as MindSubtreeSnapshot;
      if (normalizedSnapshot.nodes[normalizedSnapshot.rootId]) {
        delete normalizedSnapshot.nodes[normalizedSnapshot.rootId].nodeKind;
      }
      return normalizedSnapshot;
    })
    .filter((value): value is NonNullable<typeof value> => !!value);
  if (!items.length) {
    return {
      type: 'empty',
      itemCount: 0,
      totalNodeCount: 0,
      items: [],
    };
  }
  return {
    type: items.length === 1 ? 'single-subtree' : 'multi-subtree',
    itemCount: items.length,
    totalNodeCount: items.reduce((sum, item) => sum + item.nodeCount, 0),
    items,
    createdAt: Date.now(),
    sourceNodeIds,
  };
}

function serializeNodeClipboardPayload(clipboardState: InternalClipboardState) {
  return JSON.stringify({
    kind: 'mindnodes-clipboard',
    version: 1,
    clipboardState,
  });
}

function deserializeNodeClipboardPayload(raw: string | null | undefined): InternalClipboardState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.kind !== 'mindnodes-clipboard' || parsed?.version !== 1) return null;
    const clipboardState = parsed.clipboardState as InternalClipboardState | undefined;
    if (!clipboardState || clipboardState.type === 'empty' || !Array.isArray(clipboardState.items)) return null;
    return clipboardState;
  } catch {
    return null;
  }
}

function getNodeClipboardFallbackText(clipboardState: InternalClipboardState) {
  return `${NODE_CLIPBOARD_TEXT_PREFIX}${serializeNodeClipboardPayload(clipboardState)}`;
}

function normalizeNodePlainTextForSystemClipboard(text: string) {
  return text.replace(/[\r\n]+/g, ' ').replace(/\t/g, ' ').replace(/\s+/g, ' ').trim();
}

function buildSystemClipboardTextFromSnapshot(snapshot: MindSubtreeSnapshot) {
  const lines: string[] = [];
  const nodes = snapshot.nodes ?? {};

  const visit = (nodeId: string, depth: number) => {
    const node = nodes[nodeId];
    if (!node) return;
    const children = getStructuralChildIds(node);
    if (isSummaryNode(node)) {
      children.forEach((childId) => visit(childId, depth));
      return;
    }
    const plainText = normalizeNodePlainTextForSystemClipboard(getNodePlainText(node));
    const nextDepth = plainText ? depth + 1 : depth;
    if (plainText) {
      lines.push(`${'\t'.repeat(Math.max(0, depth))}${plainText}`);
    }
    children.forEach((childId) => visit(childId, nextDepth));
  };

  visit(snapshot.rootId, 0);
  return lines.join('\n');
}

function getNodeClipboardSystemText(clipboardState: InternalClipboardState) {
  const blocks = clipboardState.items
    .map((snapshot) => buildSystemClipboardTextFromSnapshot(snapshot))
    .filter((text) => !!text);
  return blocks.join('\n');
}

async function syncClipboardStateToSystemClipboard(clipboardState: InternalClipboardState) {
  if (clipboardState.type === 'empty') return;
  const plainText = getNodeClipboardSystemText(clipboardState);
  lastCopiedNodeClipboardPlainText = plainText || null;
  const payload = serializeNodeClipboardPayload(clipboardState);
  if (window.electronAPI?.mindClipboard?.writeNodeClipboard) {
    const success = await window.electronAPI.mindClipboard.writeNodeClipboard({ text: plainText, payload });
    if (success) return;
  }
  await tools.copyText(plainText);
}

function parseClipboardNodePayload(clipboardData: DataTransfer | null | undefined) {
  if (!clipboardData) return null;
  const mimePayload = deserializeNodeClipboardPayload(clipboardData.getData(NODE_CLIPBOARD_MIME));
  if (mimePayload) return mimePayload;
  const plainText = clipboardData.getData('text/plain');
  if (!plainText.startsWith(NODE_CLIPBOARD_TEXT_PREFIX)) return null;
  return deserializeNodeClipboardPayload(plainText.slice(NODE_CLIPBOARD_TEXT_PREFIX.length));
}

async function readElectronNodeClipboardPayload() {
  if (!window.electronAPI?.mindClipboard?.readNodeClipboard) return null;
  const raw = await window.electronAPI.mindClipboard.readNodeClipboard();
  return deserializeNodeClipboardPayload(raw);
}

function getNativeSelectedText() {
  if (typeof window === 'undefined') return '';
  const selection = window.getSelection?.();
  if (!selection || selection.isCollapsed) return '';
  return selection.toString().trim();
}

function clearNodeClipboardStateForNativeCopy() {
  clearInternalClipboard();
  lastCopiedNodeClipboardPlainText = null;
  requestRender();
}

function normalizeSelectedTargets(options?: { allowRoot?: boolean; collapseToRootIfSelected?: boolean }) {
  const result = normalizeSelectionTargetsFromParentIndex(getSelectedNodeIds(), options);
  setFilteredOutDescendantsCount(result.filteredOutDescendantsCount);
  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-normalize-selection]', {
      before: getSelectedNodeIds(),
      after: result.finalTargets.map((target) => ({
        nodeId: target.nodeId,
        parentId: target.parentId,
        indexInParent: target.indexInParent,
      })),
      filteredOutDescendantsCount: result.filteredOutDescendantsCount,
    });
  }
  return result;
}

function performCopy(nodeIds?: string[]) {
  const nodes = getMindNodes();
  if (!nodes) return;
  const targetIds = nodeIds ?? [getPrimarySelectedId()].filter((value): value is string => !!value);
  const snapshots = targetIds.map((nodeId) => createSubtreeSnapshot(nodes, nodeId));
  const clipboardState = createClipboardStateFromSnapshots(snapshots, targetIds);
  setInternalClipboard(clipboardState);
  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-copy-subtree]', {
      nodeIds: targetIds,
      itemCount: clipboardState.itemCount,
      totalNodeCount: clipboardState.totalNodeCount,
    });
  }
  requestRender();
}

function onWindowCopy(event: ClipboardEvent) {
  if (isTextEditingActive(event.target)) return;
  if (getNativeSelectedText()) {
    clearNodeClipboardStateForNativeCopy();
    return;
  }
  if (allImagesSelected.value) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  const selectedImageNodeId = getSelectedImageNodeId();
  if (selectedImageNodeId) {
    event.preventDefault();
    event.stopPropagation();
    void copySelectedImageToClipboard();
    return;
  }
  const normalized = normalizeSelectedTargets({
    allowRoot: true,
    collapseToRootIfSelected: true,
  });
  if (!normalized.finalTargets.length) return;
  setFilteredOutDescendantsCount(normalized.filteredOutDescendantsCount);
  const targetIds = normalized.finalTargets.map((target) => target.nodeId);
  performCopy(targetIds);
  const clipboardState = getInternalClipboard();
  if (clipboardState.type === 'empty') return;
  const systemClipboardText = getNodeClipboardSystemText(clipboardState);
  lastCopiedNodeClipboardPlainText = systemClipboardText || null;
  const serializedPayload = serializeNodeClipboardPayload(clipboardState);
  event.preventDefault();
  event.stopPropagation();
  event.clipboardData?.setData(NODE_CLIPBOARD_MIME, serializedPayload);
  event.clipboardData?.setData('text/plain', systemClipboardText);
  if (window.electronAPI?.mindClipboard?.writeNodeClipboard) {
    void window.electronAPI.mindClipboard.writeNodeClipboard({
      text: systemClipboardText,
      payload: serializedPayload,
    });
  }
}

function createDeleteCommand(targetNodeId: string): Command | null {
  if (isMainRootNode(targetNodeId)) return null;
  const nodes = getMindNodes();
  if (!nodes) return null;
  const relatedRelationsDeleteCommand = createDeleteRelationsForNodeIdsCommand(collectSubtreeNodeIds(nodes, targetNodeId));
  if (isFreeRootNode(targetNodeId)) {
    return createCommandSequence('DeleteFreeRootWithRelationsCommand', [
      relatedRelationsDeleteCommand,
      createDeleteFreeRootCommand(targetNodeId),
    ]);
  }
  if (isSummaryNode(nodes[targetNodeId])) {
    const summaryHost = findSummaryHostInfo(targetNodeId);
    if (!summaryHost) return null;
    const deletedSnapshot = createSubtreeSnapshot(nodes, targetNodeId);
    if (!deletedSnapshot) return null;
    const siblingIds = getStructuralChildIds(nodes[summaryHost.parentId]);
    const previousSelectionId = getPrimarySelectedId();
    const nextSelectionId = computeSelectionAfterDelete(
      summaryHost.parentId,
      siblingIds,
      Math.max(0, siblingIds.indexOf(targetNodeId))
    );
    const deleteMutationOptions = createDeleteMutationOptions([{ parentId: summaryHost.parentId, deletedSnapshot }]);
    const summaryDeleteCommand: Command = {
      name: 'DeleteSummaryCommand',
      do: () => {
        const currentNodes = getMindNodes();
        const currentParent = currentNodes?.[summaryHost.parentId];
        if (!currentNodes || !currentParent) return;
        removeSubtreeSnapshot(currentNodes, deletedSnapshot);
        setNodeSummaries(
          currentParent,
          summaryHost.summaries.filter((summary) => summary.id !== summaryHost.summary.id)
        );
        setLastDeletedNodeId?.(targetNodeId);
        setSingleSelected(nextSelectionId);
        void applyDocumentMutation('history:delete-summary', {
          ensureVisibleNodeId: nextSelectionId,
          invalidateSubtreeHeightNodeIds: deleteMutationOptions.invalidateSubtreeHeightNodeIds,
          removedNodeIds: deleteMutationOptions.removedNodeIds,
          touchedParentIds: [summaryHost.parentId],
          trustExistingNodeMeasureCache: deleteMutationOptions.trustExistingNodeMeasureCache,
          useLayoutChangedNodeIds: deleteMutationOptions.useLayoutChangedNodeIds,
        });
      },
      undo: () => {
        const currentNodes = getMindNodes();
        const currentParent = currentNodes?.[summaryHost.parentId];
        if (!currentNodes || !currentParent) return;
        insertSubtreeSnapshot(currentNodes, deletedSnapshot);
        setNodeSummaries(currentParent, summaryHost.summaries);
        setSingleSelected(previousSelectionId);
        void applyDocumentMutation('history:undo-delete-summary', {
          ensureVisibleNodeId: previousSelectionId,
          invalidateSubtreeHeightNodeIds: deleteMutationOptions.invalidateSubtreeHeightNodeIds,
          touchedParentIds: [summaryHost.parentId],
          trustExistingNodeMeasureCache: deleteMutationOptions.trustExistingNodeMeasureCache,
          useLayoutChangedNodeIds: deleteMutationOptions.useLayoutChangedNodeIds,
        });
      },
      redo: () => {
        const currentNodes = getMindNodes();
        const currentParent = currentNodes?.[summaryHost.parentId];
        if (!currentNodes || !currentParent) return;
        removeSubtreeSnapshot(currentNodes, deletedSnapshot);
        setNodeSummaries(
          currentParent,
          summaryHost.summaries.filter((summary) => summary.id !== summaryHost.summary.id)
        );
        setSingleSelected(nextSelectionId);
        void applyDocumentMutation('history:redo-delete-summary', {
          ensureVisibleNodeId: nextSelectionId,
          invalidateSubtreeHeightNodeIds: deleteMutationOptions.invalidateSubtreeHeightNodeIds,
          removedNodeIds: deleteMutationOptions.removedNodeIds,
          touchedParentIds: [summaryHost.parentId],
          trustExistingNodeMeasureCache: deleteMutationOptions.trustExistingNodeMeasureCache,
          useLayoutChangedNodeIds: deleteMutationOptions.useLayoutChangedNodeIds,
        });
      },
    };
    return createCommandSequence('DeleteSummaryWithRelationsCommand', [relatedRelationsDeleteCommand, summaryDeleteCommand]);
  }
  const parentInfo = findParentAndIndex(targetNodeId);
  if (!parentInfo) return null;

  const { parentId, index } = parentInfo;
  const parentNode = nodes[parentId];
  if (!parentNode) return null;

  const deletedSnapshot = createSubtreeSnapshot(nodes, targetNodeId);
  if (!deletedSnapshot) return null;

  const siblingIds = Array.isArray(parentNode.children) ? [...parentNode.children] : [];
  const previousSelectionId = getPrimarySelectedId();
  const nextSelectionId = computeSelectionAfterDelete(parentId, siblingIds, index);
  const deleteMutationOptions = createDeleteMutationOptions([{ parentId, deletedSnapshot }]);
  const beforeSummaries = getNodeSummaries(parentNode);
  const beforeChildren = getRegularChildIds(parentNode);
  const afterChildren = beforeChildren.filter((childId) => childId !== targetNodeId);
  const afterSummaries = remapSummariesByChildren(beforeSummaries, beforeChildren, afterChildren);
  const summaryChange = createSummaryChangeForCommand(new Map([[parentId, beforeSummaries]]), new Map([[parentId, afterSummaries]]));

  const subtreeDeleteCommand = createDeleteSubtreeCommand(
    {
      getNodes: getMindNodes,
      setSingleSelected,
      applyMutation: summaryChange.applyMutation,
      setLastDeletedNodeId,
      debugEnabled: DEBUG_CANVAS_OVERLAY,
    },
    {
      targetNodeId,
      parentId,
      indexInParent: index,
      deletedSnapshot,
      previousSelectionId,
      nextSelectionId,
      deleteMutationOptions,
      applyDoState: summaryChange.apply,
      applyUndoState: summaryChange.undo,
    }
  );
  return createCommandSequence('DeleteNodeWithRelationsCommand', [relatedRelationsDeleteCommand, subtreeDeleteCommand]);
}

function createBatchAddChildSelectionCommand(targetNodeIds: string[]): Command | null {
  if (!targetNodeIds.length) return null;
  const nodes = getMindNodes();
  if (!nodes) return null;
  const newNodeIds = targetNodeIds.map(() => createNodeId());
  const roleByNodeId = Object.fromEntries(
    newNodeIds.map((nodeId, index) => [nodeId, resolveNewChildRole(targetNodeIds[index])])
  );
  const childInsertContextByNodeId = new Map<string, { parentId: string; insertIndex: number }>();
  const nextInsertIndexByParentId = new Map<string, number>();
  newNodeIds.forEach((nodeId, index) => {
    const parentId = targetNodeIds[index];
    const initialInsertIndex =
      nextInsertIndexByParentId.get(parentId) ??
      (Array.isArray(nodes[parentId]?.children) ? nodes[parentId].children.length : 0);
    childInsertContextByNodeId.set(nodeId, { parentId, insertIndex: initialInsertIndex });
    nextInsertIndexByParentId.set(parentId, initialInsertIndex + 1);
  });
  return createBatchAddChildCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      startEditing: (nodeId: string) => markNodePendingSpaceSelectAll(nodeId),
      applyMutation: applyDocumentMutation,
      createNodeRecord: (nodeId: string) =>
        createNodeRecord(
          nodeId,
          NEW_NODE_TEXT,
          roleByNodeId[nodeId] ?? 'default',
          childInsertContextByNodeId.get(nodeId)
        ),
    },
    {
      parentIds: targetNodeIds,
      newNodeIds,
      previousSelection: snapshotSelection(),
    }
  );
}

function createBatchAddSiblingSelectionCommand(
  targetNodeIds: string[],
  options?: { insertBefore?: boolean }
): Command | null {
  const nodes = getMindNodes();
  if (!nodes || !targetNodeIds.length) return null;
  const insertBefore = !!options?.insertBefore;

  const targetInfos = targetNodeIds
    .map((nodeId) => findParentAndIndex(nodeId))
    .map((parentInfo, index) =>
      parentInfo
        ? {
            nodeId: targetNodeIds[index],
            parentId: parentInfo.parentId,
            indexInParent: parentInfo.index,
            insertIndex: insertBefore ? parentInfo.index : parentInfo.index + 1,
          }
        : null
    )
    .filter(
      (value): value is { nodeId: string; parentId: string; indexInParent: number; insertIndex: number } => !!value
    )
    .sort((a, b) => {
      if (a.parentId !== b.parentId) {
        const aInfo = getSelectionTargetInfo(nodes, a.nodeId);
        const bInfo = getSelectionTargetInfo(nodes, b.nodeId);
        return compareSelectionTargetInfo(aInfo!, bInfo!);
      }
      return b.indexInParent - a.indexInParent;
    });

  if (!targetInfos.length) return null;
  const newNodeIdsByTargetId = Object.fromEntries(targetInfos.map((target) => [target.nodeId, createNodeId()]));
  const roleByNewNodeId = Object.fromEntries(
    targetInfos.map((target) => [
      newNodeIdsByTargetId[target.nodeId],
      getMindNodeRole(props.doc, target.nodeId),
    ])
  );
  const siblingInsertContextByNodeId = new Map<string, { parentId: string; insertIndex: number }>();
  targetInfos.forEach((target) => {
    siblingInsertContextByNodeId.set(newNodeIdsByTargetId[target.nodeId], {
      parentId: target.parentId,
      insertIndex: target.insertIndex,
    });
  });
  const selectionOrder = targetNodeIds.map((nodeId) => newNodeIdsByTargetId[nodeId]).filter(Boolean);

  if (DEBUG_CANVAS_OVERLAY) {
    console.debug(
      '[mind-batch-add-sibling-order]',
      targetInfos.map((target) => ({
        nodeId: target.nodeId,
        parentId: target.parentId,
        indexInParent: target.indexInParent,
      }))
    );
  }

  const touchedParentIds = Array.from(new Set(targetInfos.map((target) => target.parentId)));
  const beforeSummariesByParent = snapshotSummariesByParent(touchedParentIds);
  const afterSummariesByParent = new Map<string, MindSummaryMeta[]>();
  touchedParentIds.forEach((parentId) => {
    const targetInsertIndexes = targetInfos
      .filter((target) => target.parentId === parentId)
      .map((target) => target.insertIndex);
    let nextSummaries = beforeSummariesByParent.get(parentId) ?? [];
    for (const insertIndex of targetInsertIndexes) {
      nextSummaries = adjustSummariesForSiblingInsert(nextSummaries, insertIndex);
    }
    afterSummariesByParent.set(parentId, nextSummaries);
  });

  return createBatchAddSiblingCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      startEditing: (nodeId: string) => markNodePendingSpaceSelectAll(nodeId),
      applyMutation: applyDocumentMutation,
      createNodeRecord: (nodeId: string) =>
        createNodeRecord(
          nodeId,
          NEW_NODE_TEXT,
          roleByNewNodeId[nodeId] ?? 'default',
          siblingInsertContextByNodeId.get(nodeId)
        ),
    },
    {
      targetsForMutation: targetInfos,
      newNodeIdsByTargetId,
      addedNodeIdsInSelectionOrder: selectionOrder,
      previousSelection: snapshotSelection(),
      applyDoState: (currentNodes) => applySummarySnapshotsByParent(afterSummariesByParent, currentNodes),
      applyUndoState: (currentNodes) => applySummarySnapshotsByParent(beforeSummariesByParent, currentNodes),
    }
  );
}

function createBatchAddParentSelectionCommand(targetInfosInput: SelectionTargetInfo[]): Command | null {
  const nodes = getMindNodes();
  if (!nodes || !targetInfosInput.length) return null;

  const shouldProfileAddParent = DEBUG_MIND_PERF_PROBE && getActiveMindPerfProbe()?.op === 'add-parent-shortcut';
  const resolveTargetInfosStartedAt = shouldProfileAddParent ? performance.now() : 0;
  const targetInfos = targetInfosInput.filter((value): value is SelectionTargetInfo => !!value && !!value.parentId);
  if (shouldProfileAddParent) {
    noteMindPerfStep('resolve-target-infos', {
      targetNodeCount: targetInfosInput.length,
      targetInfoCount: targetInfos.length,
      resolveTargetInfosMs: roundPerfMs(performance.now() - resolveTargetInfosStartedAt),
      reusedNormalizedTargetInfos: true,
    });
  }

  if (!targetInfos.length) return null;

  const groupByParentStartedAt = shouldProfileAddParent ? performance.now() : 0;
  const groupsByParentId = new Map<
    string,
    {
      parentId: string;
      firstOrder: number;
      childIds: string[];
      indices: number[];
      newParentId: string;
      role: MindNodeRole;
    }
  >();

  targetInfos.forEach((info, orderIndex) => {
    if (!info.parentId) return;
    const existing = groupsByParentId.get(info.parentId);
    if (existing) {
      existing.childIds.push(info.nodeId);
      existing.indices.push(info.indexInParent);
      return;
    }
    groupsByParentId.set(info.parentId, {
      parentId: info.parentId,
      firstOrder: orderIndex,
      childIds: [info.nodeId],
      indices: [info.indexInParent],
      newParentId: createNodeId(),
      role: getMindNodeRole(props.doc, info.nodeId),
    });
  });
  if (shouldProfileAddParent) {
    noteMindPerfStep('group-targets-by-parent', {
      groupedParentCount: groupsByParentId.size,
      groupTargetsByParentMs: roundPerfMs(performance.now() - groupByParentStartedAt),
    });
  }

  const finalizeGroupsStartedAt = shouldProfileAddParent ? performance.now() : 0;
  const groups = Array.from(groupsByParentId.values())
    .sort((a, b) => a.firstOrder - b.firstOrder)
    .map((group) => {
      const parentChildren = Array.isArray(nodes[group.parentId]?.children) ? [...nodes[group.parentId].children] : [];
      const childIdSet = new Set(group.childIds);
      const orderedChildIds = parentChildren.filter((childId) => childIdSet.has(childId));
      const remainingChildren = parentChildren.filter((childId) => !childIdSet.has(childId));
      const insertIndex = Math.min(...group.indices);
      const afterChildren = [...remainingChildren];
      afterChildren.splice(insertIndex, 0, group.newParentId);
      return {
        parentId: group.parentId,
        childIds: orderedChildIds,
        beforeChildren: parentChildren,
        afterChildren,
        newParentId: group.newParentId,
        insertIndex,
        role: group.role,
      };
    })
    .filter((group) => group.childIds.length > 0);
  if (shouldProfileAddParent) {
    noteMindPerfStep('finalize-parent-groups', {
      groupCount: groups.length,
      wrappedChildCount: groups.reduce((sum, group) => sum + group.childIds.length, 0),
      finalizeParentGroupsMs: roundPerfMs(performance.now() - finalizeGroupsStartedAt),
    });
  }

  if (!groups.length) return null;

  const newParentIds = groups.map((group) => group.newParentId);
  const touchedParentIds = Array.from(new Set(groups.flatMap((group) => [group.parentId, group.newParentId]).filter(Boolean)));
  const invalidateSubtreeHeightNodeIds = Array.from(
    new Set(
      groups.flatMap((group) => [group.newParentId, ...group.childIds, ...collectAncestorNodeIds(group.parentId)]).filter(Boolean)
    )
  );
  if (shouldProfileAddParent) {
    noteMindPerfStep('prepare-incremental-mutation-options', {
      touchedParentCount: touchedParentIds.length,
      invalidateCount: invalidateSubtreeHeightNodeIds.length,
    });
  }
  const createCommandStartedAt = shouldProfileAddParent ? performance.now() : 0;
  const command = createBatchAddParentCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      applyMutation: applyDocumentMutation,
      createNodeRecord: (nodeId: string) =>
        createNodeRecord(
          nodeId,
          NEW_NODE_TEXT,
          groups.find((group) => group.newParentId === nodeId)?.role ?? 'default',
          (() => {
            const group = groups.find((item) => item.newParentId === nodeId);
            return group ? { parentId: group.parentId, insertIndex: group.insertIndex } : undefined;
          })()
        ),
    },
    {
      groups: groups.map(({ role: _role, ...group }) => group),
      insertMutationOptions: {
        ensureVisibleNodeIds: newParentIds,
        invalidateSubtreeHeightNodeIds,
        touchedParentIds,
        trustExistingNodeMeasureCache: true,
        useLayoutChangedNodeIds: true,
      },
      previousSelection: snapshotSelection(),
      nextSelection: {
        ids: newParentIds,
        primaryId: newParentIds[newParentIds.length - 1] ?? null,
      },
    }
  );
  if (shouldProfileAddParent) {
    noteMindPerfStep('create-batch-add-parent-command', {
      createCommandMs: roundPerfMs(performance.now() - createCommandStartedAt),
      newParentCount: newParentIds.length,
    });
  }
  return command;
}

type ParsedPasteTextLine = {
  text: string;
  level: number;
  markers?: string[];
};

function measurePasteLineIndent(rawLine: string) {
  const leadingWhitespace = rawLine.match(/^[\t ]*/)?.[0] ?? '';
  let column = 0;
  for (const char of leadingWhitespace) {
    if (char === '\t') column += 4 - (column % 4);
    else column += 1;
  }
  return column;
}

function parseMarkdownPasteLine(rawLine: string): {
  text: string;
  headingLevel: number | null;
  indentColumn: number;
  markers?: string[];
} {
  const indentColumn = measurePasteLineIndent(rawLine);
  let trimmed = rawLine.trim();
  const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
  if (headingMatch) {
    return {
      text: headingMatch[2].trim(),
      headingLevel: headingMatch[1].length,
      indentColumn,
    };
  }
  let markers: string[] | undefined;
  const checkboxMatch = /^(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*)$/.exec(trimmed);
  if (checkboxMatch) {
    if (checkboxMatch[1].toLowerCase() === 'x') {
      markers = ['task:100'];
    }
    trimmed = checkboxMatch[2].trim();
    return { text: trimmed, headingLevel: null, indentColumn, markers };
  }
  const listMatch = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(trimmed);
  if (listMatch) {
    trimmed = listMatch[1].trim();
  }
  return { text: trimmed, headingLevel: null, indentColumn, markers };
}

function parseIndentedPasteTextLines(plainText: string): ParsedPasteTextLine[] {
  const rawLines = plainText.split(/\r\n|\n|\r/).filter((line) => line.trim().length > 0);
  const indentStack: number[] = [];
  let minHeadingLevel = Number.POSITIVE_INFINITY;
  let currentHeadingDepth = -1;
  const parsedRaw = rawLines.map((rawLine) => parseMarkdownPasteLine(rawLine));
  for (const entry of parsedRaw) {
    if (entry.headingLevel != null && entry.headingLevel < minHeadingLevel) {
      minHeadingLevel = entry.headingLevel;
    }
  }
  const hasHeadings = Number.isFinite(minHeadingLevel);

  return parsedRaw
    .filter((entry) => entry.text.length > 0)
    .map((entry) => {
      if (entry.headingLevel != null) {
        currentHeadingDepth = entry.headingLevel - minHeadingLevel;
        indentStack.length = 0;
        return {
          text: entry.text,
          level: Math.max(0, currentHeadingDepth),
        };
      }
      const indentColumn = entry.indentColumn;
      if (!indentStack.length) {
        indentStack.push(indentColumn);
      } else if (indentColumn > indentStack[indentStack.length - 1]) {
        indentStack.push(indentColumn);
      } else {
        while (indentStack.length > 1 && indentColumn < indentStack[indentStack.length - 1]) {
          indentStack.pop();
        }
        if (indentColumn !== indentStack[indentStack.length - 1]) {
          indentStack[indentStack.length - 1] = indentColumn;
        }
      }
      const listBaseOffset = hasHeadings && currentHeadingDepth >= 0 ? currentHeadingDepth + 1 : 0;
      return {
        text: entry.text,
        level: Math.max(0, listBaseOffset + indentStack.length - 1),
        markers: entry.markers,
      };
    });
}

function createPasteTextLinesCommand(targetParentId: string, lines: ParsedPasteTextLine[]): Command | null {
  if (!lines.length) return null;
  const nodes = getMindNodes();
  const parentChildrenCount = Array.isArray(nodes?.[targetParentId]?.children) ? nodes?.[targetParentId]?.children.length : 0;
  const newNodeIds = lines.map(() => createNodeId());
  const lineByNodeId = Object.fromEntries(newNodeIds.map((nodeId, index) => [nodeId, lines[index]?.text ?? NEW_NODE_TEXT]));
  const markersByNodeId = Object.fromEntries(newNodeIds.map((nodeId, index) => [nodeId, lines[index]?.markers]));
  const insertContextByNodeId = new Map<string, { parentId: string; insertIndex: number }>();
  const parentIds: string[] = [];
  newNodeIds.forEach((nodeId, index) => {
    const line = lines[index];
    let parentId = targetParentId;
    for (let previousIndex = index - 1; previousIndex >= 0; previousIndex -= 1) {
      if ((lines[previousIndex]?.level ?? 0) < line.level) {
        parentId = newNodeIds[previousIndex];
        break;
      }
    }
    const previousSiblingCount = lines
      .slice(0, index)
      .filter((previousLine, previousIndex) => previousLine.level === line.level && parentIds[previousIndex] === parentId)
      .length;
    insertContextByNodeId.set(nodeId, {
      parentId,
      insertIndex: parentId === targetParentId ? parentChildrenCount + previousSiblingCount : previousSiblingCount,
    });
    parentIds.push(parentId);
  });
  return createBatchAddChildCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      startEditing: () => undefined,
      applyMutation: applyDocumentMutation,
      createNodeRecord: (nodeId: string) => {
        const record = createNodeRecord(
          nodeId,
          lineByNodeId[nodeId] ?? NEW_NODE_TEXT,
          resolveNewChildRole(insertContextByNodeId.get(nodeId)?.parentId ?? targetParentId),
          insertContextByNodeId.get(nodeId)
        );
        const markers = markersByNodeId[nodeId];
        if (Array.isArray(markers) && markers.length) {
          (record as any).markers = [...markers];
        }
        return record;
      },
    },
    {
      parentIds,
      newNodeIds,
      previousSelection: snapshotSelection(),
    }
  );
}

function getPasteTargetNodeIds() {
  const editingNodeId = editingSession.value?.nodeId;
  if (editingNodeId) return [editingNodeId];
  const selectedNodeIds = getSelectedNodeIds().filter(Boolean);
  if (selectedNodeIds.length) return selectedNodeIds;
  const primarySelectedId = getPrimarySelectedId();
  return primarySelectedId ? [primarySelectedId] : [];
}

function createMultiTargetPasteTextLinesCommand(targetParentIds: string[], lines: ParsedPasteTextLine[]): Command | null {
  if (!targetParentIds.length || !lines.length) return null;
  return createCommandSequence(
    'MultiTargetPasteTextLinesCommand',
    targetParentIds.map((targetParentId) => createPasteTextLinesCommand(targetParentId, lines))
  );
}

function createBatchDeleteSelectionCommand(targetNodeIds: string[]): Command | null {
  const nodes = getMindNodes();
  if (!nodes || !targetNodeIds.length) return null;
  const relatedRelationsDeleteCommand = createDeleteRelationsForNodeIdsCommand(
    targetNodeIds.flatMap((nodeId) => collectSubtreeNodeIds(nodes, nodeId))
  );
  const freeRootIds = targetNodeIds.filter((nodeId) => isFreeRootNode(nodeId));
  const regularTargetNodeIds = targetNodeIds.filter((nodeId) => !isFreeRootNode(nodeId));
  const freeRootDeleteCommand = freeRootIds.length ? createBatchDeleteFreeRootSelectionCommand(freeRootIds) : null;
  if (!regularTargetNodeIds.length) {
    return createCommandSequence('BatchDeleteRelationsAndFreeRootsCommand', [
      relatedRelationsDeleteCommand,
      freeRootDeleteCommand,
    ]);
  }

  const selectionOrderInfos = regularTargetNodeIds
    .map((nodeId) => getSelectionTargetInfo(nodes, nodeId))
    .filter((value): value is NonNullable<typeof value> => !!value)
    .sort(compareSelectionTargetInfo);
  const primaryDeleteTarget = selectionOrderInfos[selectionOrderInfos.length - 1] ?? null;

  const targetsForMutation = selectionOrderInfos
    .map((info) => {
      if (!info.parentId) return null;
      const deletedSnapshot = createSubtreeSnapshot(nodes, info.nodeId);
      if (!deletedSnapshot) return null;
      return {
        nodeId: info.nodeId,
        parentId: info.parentId,
        indexInParent: info.indexInParent,
        deletedSnapshot,
        skipParentChildrenMutation: isSummaryNode(nodes[info.nodeId]),
      };
    })
    .filter((value): value is NonNullable<typeof value> => !!value)
    .sort((a, b) => {
      if (a.parentId !== b.parentId) {
        const aInfo = getSelectionTargetInfo(nodes, a.nodeId);
        const bInfo = getSelectionTargetInfo(nodes, b.nodeId);
        return compareSelectionTargetInfo(aInfo!, bInfo!);
      }
      return b.indexInParent - a.indexInParent;
    });

  if (!targetsForMutation.length) return freeRootDeleteCommand;

  const primaryParent = primaryDeleteTarget?.parentId ? nodes[primaryDeleteTarget.parentId] : null;
  const siblingIds = primaryParent ? getStructuralChildIds(primaryParent) : [];
  const nextSelectionId =
    primaryDeleteTarget?.parentId != null
      ? computeSelectionAfterDelete(primaryDeleteTarget.parentId, siblingIds, primaryDeleteTarget.indexInParent)
      : resolveFallbackSelection(getPrimarySelectedId());
  const deleteMutationOptions = createDeleteMutationOptions(
    targetsForMutation.map((target) => ({
      parentId: target.parentId,
      deletedSnapshot: target.deletedSnapshot,
    }))
  );

  if (DEBUG_CANVAS_OVERLAY) {
    console.debug(
      '[mind-batch-delete-order]',
      targetsForMutation.map((target) => ({
        nodeId: target.nodeId,
        parentId: target.parentId,
        indexInParent: target.indexInParent,
      }))
    );
  }

  const touchedParentIds = new Set<string>();
  const selectedSummaryNodeIdsByParent = new Map<string, Set<string>>();
  const removedRegularChildIdsByParent = new Map<string, Set<string>>();
  targetsForMutation.forEach((target) => {
    const targetNode = nodes[target.nodeId];
    if (isSummaryNode(targetNode)) {
      const host = findSummaryHostInfo(target.nodeId);
      if (!host) return;
      touchedParentIds.add(host.parentId);
      const current = selectedSummaryNodeIdsByParent.get(host.parentId) ?? new Set<string>();
      current.add(target.nodeId);
      selectedSummaryNodeIdsByParent.set(host.parentId, current);
      return;
    }
    touchedParentIds.add(target.parentId);
    const current = removedRegularChildIdsByParent.get(target.parentId) ?? new Set<string>();
    current.add(target.nodeId);
    removedRegularChildIdsByParent.set(target.parentId, current);
  });
  const touchedParentIdList = Array.from(touchedParentIds);
  const beforeSummariesByParent = snapshotSummariesByParent(touchedParentIdList);
  const afterSummariesByParent = new Map<string, MindSummaryMeta[]>();
  touchedParentIdList.forEach((parentId) => {
    const beforeChildren = getRegularChildIds(nodes[parentId]);
    const selectedSummaryNodeIds = selectedSummaryNodeIdsByParent.get(parentId) ?? new Set<string>();
    const keptSummaries = (beforeSummariesByParent.get(parentId) ?? []).filter(
      (summary) => !selectedSummaryNodeIds.has(summary.summaryNodeId)
    );
    const removedRegularChildIds = removedRegularChildIdsByParent.get(parentId) ?? new Set<string>();
    const afterChildren = beforeChildren.filter((childId) => !removedRegularChildIds.has(childId));
    afterSummariesByParent.set(
      parentId,
      remapSummariesByChildren(keptSummaries, beforeChildren, afterChildren)
    );
  });

  const summaryChange = createSummaryChangeForCommand(beforeSummariesByParent, afterSummariesByParent);
  const regularDeleteCommand = createBatchDeleteSubtreesCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      applyMutation: summaryChange.applyMutation,
      setLastDeletedNodeId,
    },
    {
      targetsForMutation,
      previousSelection: snapshotSelection(),
      nextSelectionId,
      lastDeletedNodeId: primaryDeleteTarget?.nodeId ?? null,
      deleteMutationOptions,
      applyDoState: summaryChange.apply,
      applyUndoState: summaryChange.undo,
    }
  );
  return createCommandSequence('BatchDeleteMixedSelectionCommand', [
    relatedRelationsDeleteCommand,
    regularDeleteCommand,
    freeRootDeleteCommand,
  ]);
}

function createBatchCutSelectionCommand(targetNodeIds: string[]): Command | null {
  const nodes = getMindNodes();
  if (!nodes || !targetNodeIds.length) return null;
  const snapshots = targetNodeIds.map((nodeId) => createSubtreeSnapshot(nodes, nodeId));
  const clipboardState = createClipboardStateFromSnapshots(snapshots, targetNodeIds);
  const deleteCommand = createBatchDeleteSelectionCommand(targetNodeIds);
  if (!deleteCommand || clipboardState.type === 'empty') return null;
  return createBatchCutSubtreesCommand(
    {
      setClipboard: setInternalClipboard,
    },
    {
      clipboardState,
      deleteCommand,
    }
  );
}

function createBatchPasteCommand(targetParentId: string, clipboardState: InternalClipboardState): Command | null {
  if (clipboardState.type === 'empty' || !clipboardState.items.length) return null;
  const nodes = getMindNodes();
  const parentNode = nodes?.[targetParentId];
  if (!nodes || !parentNode) return null;
  const insertIndex = Array.isArray(parentNode.children) ? parentNode.children.length : 0;
  return createBatchPasteSubtreesCommand(
    {
      getNodes: getMindNodes,
      createNodeId,
      setSelection,
      applyMutation: applyDocumentMutation,
      setLastPastedRootId,
    },
    {
      targetParentId,
      insertIndex,
      clipboardItems: clipboardState.items,
      previousSelection: snapshotSelection(),
    }
  );
}

function createMultiTargetBatchPasteCommand(targetParentIds: string[], clipboardState: InternalClipboardState): Command | null {
  if (!targetParentIds.length) return null;
  return createCommandSequence(
    'MultiTargetBatchPasteCommand',
    targetParentIds.map((targetParentId) => createBatchPasteCommand(targetParentId, clipboardState))
  );
}

function createCutCommand(targetNodeId: string): Command | null {
  if (isMainRootNode(targetNodeId)) return null;
  if (isFreeRootNode(targetNodeId)) {
    const nodes = getMindNodes();
    if (!nodes) return null;
    const snapshot = createSubtreeSnapshot(nodes, targetNodeId);
    if (!snapshot) return null;
    const clipboardPayload = createClipboardStateFromSnapshots([snapshot], [targetNodeId]);
    const deleteCommand = createDeleteCommand(targetNodeId);
    if (!deleteCommand || clipboardPayload.type === 'empty') return null;
    return createCutSubtreeCommand(
      {
        setClipboard: setInternalClipboard,
        debugEnabled: DEBUG_CANVAS_OVERLAY,
      },
      {
        targetNodeId,
        subtreeSize: snapshot.nodeIds.length,
        clipboardPayload,
        deleteCommand,
      }
    );
  }
  const nodes = getMindNodes();
  if (!nodes) return null;

  const snapshot = createSubtreeSnapshot(nodes, targetNodeId);
  if (!snapshot) return null;

  const deleteCommand = createDeleteCommand(targetNodeId);
  if (!deleteCommand) return null;

  const clipboardPayload = createClipboardStateFromSnapshots([snapshot], [targetNodeId]);
  if (clipboardPayload.type === 'empty') return null;

  return createCutSubtreeCommand(
    {
      setClipboard: setInternalClipboard,
      debugEnabled: DEBUG_CANVAS_OVERLAY,
    },
    {
      targetNodeId,
      subtreeSize: snapshot.nodeCount,
      clipboardPayload,
      deleteCommand,
    }
  );
}

function createPasteCommand(targetParentId: string): Command | null {
  const clipboardPayload = getInternalClipboard();
  if (clipboardPayload.type === 'empty' || !clipboardPayload.items.length) return null;

  const nodes = getMindNodes();
  const parentNode = nodes?.[targetParentId];
  if (!nodes || !parentNode) return null;

  const insertIndex = Array.isArray(parentNode.children) ? parentNode.children.length : 0;
  const previousSelectionId = getPrimarySelectedId();

  return createPasteSubtreeCommand(
    {
      getNodes: getMindNodes,
      createNodeId,
      setSingleSelected,
      resolveFallbackSelection,
      applyMutation: applyDocumentMutation,
      setLastPastedRootId,
      debugEnabled: DEBUG_CANVAS_OVERLAY,
    },
    {
      targetParentId,
      insertIndex,
      clipboardSnapshotSource: clipboardPayload.items[0],
      previousSelectionId,
    }
  );
}

function createMultiTargetPasteCommand(targetParentIds: string[]): Command | null {
  if (!targetParentIds.length) return null;
  return createCommandSequence(
    'MultiTargetPasteCommand',
    targetParentIds.map((targetParentId) => createPasteCommand(targetParentId))
  );
}

function createAddChildCommand(parentId: string): Command | null {
  const nodes = getMindNodes();
  const parentNode = nodes?.[parentId];
  if (!nodes || !parentNode) return null;

  const previousSelectionId = getPrimarySelectedId();
  const newNodeId = createNodeId();
  const insertIndex = Array.isArray(parentNode.children) ? parentNode.children.length : 0;
  const previousCollapsed = !!parentNode.collapsed;
  const newNodeRole = resolveNewChildRole(parentId);

  return {
    name: 'AddChildCommand',
    do: () => {
      const prepareStartedAt = performance.now();
      const currentNodes = getMindNodes();
      const currentParent = currentNodes?.[parentId];
      if (!currentNodes || !currentParent) return;
      currentParent.children = Array.isArray(currentParent.children) ? currentParent.children : [];
      currentParent.collapsed = false;
      const parentChildrenBefore = currentParent.children.length;
      noteMindPerfStep('prepare-parent-context', {
        ms: roundPerfMs(performance.now() - prepareStartedAt),
        parentChildrenBefore,
      });
      const createNodeStartedAt = performance.now();
      if (!currentNodes[newNodeId]) {
        currentNodes[newNodeId] = createNodeRecord(newNodeId, NEW_NODE_TEXT, newNodeRole, {
          parentId,
          insertIndex,
        });
      }
      noteMindPerfStep('create-node-record', {
        ms: roundPerfMs(performance.now() - createNodeStartedAt),
        parentChildrenBefore,
      });
      const insertStartedAt = performance.now();
      currentParent.children.splice(insertIndex, 0, newNodeId);
      noteMindPerfStep('insert-child-reference', {
        ms: roundPerfMs(performance.now() - insertStartedAt),
        parentChildrenBefore,
        parentChildrenAfter: currentParent.children.length,
        insertIndex,
      });
      const selectionStartedAt = performance.now();
      setSingleSelected(newNodeId, { suppressRender: true });
      markNodePendingSpaceSelectAll(newNodeId);
      noteMindPerfStep('selection-updated', {
        ms: roundPerfMs(performance.now() - selectionStartedAt),
      });
      void applyDocumentMutation('history:add-child', {
        ensureVisibleNodeId: newNodeId,
        invalidateSubtreeHeightNodeIds: [newNodeId, ...collectAncestorNodeIds(parentId)],
        addedNodeInfo: { nodeId: newNodeId, parentId },
      });
    },
    undo: () => {
      const currentNodes = getMindNodes();
      const currentParent = currentNodes?.[parentId];
      if (!currentNodes || !currentParent) return;
      currentParent.children = Array.isArray(currentParent.children) ? currentParent.children : [];
      const nextIndex = currentParent.children.indexOf(newNodeId);
      if (nextIndex >= 0) currentParent.children.splice(nextIndex, 1);
      currentParent.collapsed = previousCollapsed;
      delete currentNodes[newNodeId];
      const restoredSelectionId = resolveFallbackSelection(previousSelectionId, parentId);
      setSingleSelected(restoredSelectionId, { suppressRender: true, suppressFocus: true });
      editingNodeId.value = null;
      void applyDocumentMutation('history:undo-add-child', { ensureVisibleNodeId: restoredSelectionId });
    },
    redo: () => {
      const currentNodes = getMindNodes();
      const currentParent = currentNodes?.[parentId];
      if (!currentNodes || !currentParent) return;
      currentParent.children = Array.isArray(currentParent.children) ? currentParent.children : [];
      currentParent.collapsed = false;
      if (!currentNodes[newNodeId]) {
        currentNodes[newNodeId] = createNodeRecord(newNodeId, NEW_NODE_TEXT, newNodeRole, {
          parentId,
          insertIndex,
        });
      }
      const nextIndex = Math.min(insertIndex, currentParent.children.length);
      if (!currentParent.children.includes(newNodeId)) currentParent.children.splice(nextIndex, 0, newNodeId);
      setSingleSelected(newNodeId, { suppressRender: true });
      markNodePendingSpaceSelectAll(newNodeId);
      void applyDocumentMutation('history:redo-add-child', {
        ensureVisibleNodeId: newNodeId,
        invalidateSubtreeHeightNodeIds: [newNodeId, ...collectAncestorNodeIds(parentId)],
        addedNodeInfo: { nodeId: newNodeId, parentId },
      });
    },
  };
}

function createAddSiblingCommand(nodeId: string): Command | null {
  return createAddSiblingCommandAt(nodeId, { insertBefore: false });
}

function createAddSiblingBeforeCommand(nodeId: string): Command | null {
  return createAddSiblingCommandAt(nodeId, { insertBefore: true });
}

function createAddSiblingCommandAt(nodeId: string, options?: { insertBefore?: boolean }): Command | null {
  if (isSummaryNode(getNodeById(nodeId))) {
    return null;
  }
  const parentInfo = findParentAndIndex(nodeId);
  if (!parentInfo) {
    return null;
  }

  const { parentId, index } = parentInfo;
  const nodes = getMindNodes();
  const parentNode = nodes?.[parentId];
  if (!nodes || !parentNode) {
    return null;
  }

  const insertBefore = !!options?.insertBefore;
  const previousSelectionId = getPrimarySelectedId();
  const newNodeId = createNodeId();
  const insertIndex = insertBefore ? index : index + 1;
  const siblingRole = getMindNodeRole(props.doc, nodeId);
  const commandName = insertBefore ? 'AddSiblingBeforeCommand' : 'AddSiblingCommand';
  const mutationReason = insertBefore ? 'add-sibling-before' : 'add-sibling';
  const beforeSummaries = getNodeSummaries(parentNode);
  const afterSummaries = adjustSummariesForSiblingInsert(beforeSummaries, insertIndex);
  const beforeBoundaries = getNodeBoundaries(parentNode);
  const afterBoundaries = adjustBoundariesForSiblingInsert(beforeBoundaries, insertIndex);

  return {
    name: commandName,
    do: () => {
      const prepareStartedAt = performance.now();
      const currentNodes = getMindNodes();
      const currentParent = currentNodes?.[parentId];
      if (!currentNodes || !currentParent) return;
      currentParent.children = Array.isArray(currentParent.children) ? currentParent.children : [];
      const parentChildrenBefore = currentParent.children.length;
      noteMindPerfStep('prepare-parent-context', {
        ms: roundPerfMs(performance.now() - prepareStartedAt),
        parentChildrenBefore,
      });
      const createNodeStartedAt = performance.now();
      if (!currentNodes[newNodeId]) {
        currentNodes[newNodeId] = createNodeRecord(newNodeId, NEW_NODE_TEXT, siblingRole, {
          parentId,
          insertIndex,
        });
      }
      noteMindPerfStep('create-node-record', {
        ms: roundPerfMs(performance.now() - createNodeStartedAt),
        parentChildrenBefore,
      });
      const insertStartedAt = performance.now();
      currentParent.children.splice(Math.min(insertIndex, currentParent.children.length), 0, newNodeId);
      noteMindPerfStep('insert-sibling-reference', {
        ms: roundPerfMs(performance.now() - insertStartedAt),
        parentChildrenBefore,
        parentChildrenAfter: currentParent.children.length,
        insertIndex,
      });
      const selectionStartedAt = performance.now();
      setSingleSelected(newNodeId, { suppressRender: true });
      markNodePendingSpaceSelectAll(newNodeId);
      noteMindPerfStep('selection-updated', {
        ms: roundPerfMs(performance.now() - selectionStartedAt),
      });
      setNodeSummaries(currentParent, afterSummaries);
      setNodeBoundaries(currentParent, afterBoundaries);
      void applyDocumentMutation(`history:${mutationReason}`, {
        ensureVisibleNodeId: newNodeId,
        invalidateSubtreeHeightNodeIds: [newNodeId, ...collectAncestorNodeIds(parentId)],
        addedNodeInfo: { nodeId: newNodeId, parentId },
      });
    },
    undo: () => {
      const currentNodes = getMindNodes();
      const currentParent = currentNodes?.[parentId];
      if (!currentNodes || !currentParent) return;
      currentParent.children = Array.isArray(currentParent.children) ? currentParent.children : [];
      const nextIndex = currentParent.children.indexOf(newNodeId);
      if (nextIndex >= 0) currentParent.children.splice(nextIndex, 1);
      setNodeSummaries(currentParent, beforeSummaries);
      setNodeBoundaries(currentParent, beforeBoundaries);
      delete currentNodes[newNodeId];
      const restoredSelectionId = resolveFallbackSelection(previousSelectionId, parentId);
      setSingleSelected(restoredSelectionId, { suppressRender: true, suppressFocus: true });
      editingNodeId.value = null;
      void applyDocumentMutation(`history:undo-${mutationReason}`, { ensureVisibleNodeId: restoredSelectionId });
    },
    redo: () => {
      const currentNodes = getMindNodes();
      const currentParent = currentNodes?.[parentId];
      if (!currentNodes || !currentParent) return;
      currentParent.children = Array.isArray(currentParent.children) ? currentParent.children : [];
      if (!currentNodes[newNodeId]) {
        currentNodes[newNodeId] = createNodeRecord(newNodeId, NEW_NODE_TEXT, siblingRole, {
          parentId,
          insertIndex,
        });
      }
      const nextIndex = Math.min(insertIndex, currentParent.children.length);
      if (!currentParent.children.includes(newNodeId)) currentParent.children.splice(nextIndex, 0, newNodeId);
      setNodeSummaries(currentParent, afterSummaries);
      setNodeBoundaries(currentParent, afterBoundaries);
      setSingleSelected(newNodeId, { suppressRender: true });
      markNodePendingSpaceSelectAll(newNodeId);
      void applyDocumentMutation(`history:redo-${mutationReason}`, {
        ensureVisibleNodeId: newNodeId,
        invalidateSubtreeHeightNodeIds: [newNodeId, ...collectAncestorNodeIds(parentId)],
        addedNodeInfo: { nodeId: newNodeId, parentId },
      });
    },
  };
}

function wrapCommandDoWithMindPerf(command: Command, probe: MindPerfProbe): Command {
  return {
    ...command,
    do: () => {
      pushMindPerfAnchor(probe, 'command-do-start', { commandName: command.name });
      const commandDoStartedAt = performance.now();
      command.do();
      probe.commandDoMs = performance.now() - commandDoStartedAt;
      pushMindPerfAnchor(probe, 'command-do-end', {
        commandName: command.name,
        commandDoMs: roundPerfMs(probe.commandDoMs),
      });
    },
  };
}

function executeCommand(command: Command | null) {
  if (!command) {
    cancelMindPerfOperationProbe();
    return;
  }
  resetCommandDebugState();
  const probe = getActiveMindPerfProbe();
  setMindPerfOperationCommandName(command.name);
  const commandToExecute = probe ? wrapCommandDoWithMindPerf(command, probe) : command;
  if (probe) {
    probe.commandName = command.name;
    pushMindPerfAnchor(probe, 'history-execute-start', { commandName: command.name });
  }
  const executeStartedAt = probe ? performance.now() : 0;
  history.execute(commandToExecute);
  if (probe) {
    probe.historyExecuteMs = performance.now() - executeStartedAt;
    pushMindPerfAnchor(probe, 'history-execute-end', {
      commandName: command.name,
      historyExecuteMs: roundPerfMs(probe.historyExecuteMs),
    });
  }
}

function isEditableTarget(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  if (!element) return false;
  if (isPendingDirectTypeInputTarget(element)) return false;
  const tag = element.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    element.isContentEditable
  );
}

function isTextEditingActive(target: EventTarget | null) {
  if (isComposing.value) return true;
  if (isEditableTarget(target)) return true;
  if (editingSession.value && typeof document !== 'undefined' && isEditableTarget(document.activeElement)) return true;
  return false;
}

function withCameraResetLog(reason: string, mutate: () => void) {
  const before = { ...camera.value };
  mutate();
  logCameraReset(reason, before, camera.value);
}

function requestRender() {
  if (!isDocumentActive.value) return;
  const perfProbe = getActiveMindPerfProbe();
  const isPreFlushProbeRender = !!perfProbe && perfProbe.flushStartedAt == null;
  if (perfProbe && isPreFlushProbeRender) {
    perfProbe.preFlushRequestRenderCount += 1;
    if (perfProbe.preFlushRequestRenderCount === 1) {
      pushMindPerfAnchor(perfProbe, 'request-render-queued', {
        phase: 'pre-flush',
      });
    }
  }
  if (drawRafId != null) return;
  drawRafId = requestAnimationFrame(() => {
    drawRafId = null;
    const drawStartedAt = performance.now();
    draw();
    const drawMs = performance.now() - drawStartedAt;
    noteMindPerfCameraDraw(drawMs);
    const operationProbe = getActiveMindPerfOperationProbe();
    if (perfProbe && isPreFlushProbeRender) {
      perfProbe.preFlushDrawCount += 1;
      perfProbe.preFlushDrawMs += drawMs;
      if (perfProbe.op === 'add-node-enter' || perfProbe.preFlushDrawCount === 1) {
        if (perfProbe.op === 'drag-node' && perfProbe.dragStartToFollowVisibleMs == null) {
          perfProbe.dragStartToFollowVisibleMs = performance.now() - perfProbe.startedAt;
        }
        pushMindPerfAnchor(perfProbe, perfProbe.op === 'drag-node' ? 'drag-first-draw' : 'request-render-draw', {
          phase: 'pre-flush',
          drawMs: roundPerfMs(drawMs),
        });
      }
    }
    if (operationProbe && operationProbe.finishMode === 'draw') {
      finishMindPerfOperationProbe(operationProbe, 'draw');
    }
  });
}

function rebuildSpatialCaches() {
  worldBoxes.value = buildWorldBoxes(props.doc, layoutLocal);
  descendantCounts.value = buildDescendantCountMap(props.doc);
  parentIndexByNodeId.value = buildParentIndex(getMindNodes());
  spatialIndex.rebuild(worldBoxes.value);
  rebuildEdgeCache(props.doc, worldBoxes.value, { drillRootId: drillDownRootId.value });
  rebuildRelationCache(props.doc, worldBoxes.value);
  if (selectedRelationId.value && !findRelationById(selectedRelationId.value)) {
    selectedRelationId.value = null;
  }
  if (selectedBoundaryId.value && !findBoundaryById(selectedBoundaryId.value)) {
    selectedBoundaryId.value = null;
  }
  if (allRelationsSelected.value && !getMindRelations().length) {
    allRelationsSelected.value = false;
  }
  if (relationDraft.value.active && !canUseNodeForRelation(relationDraft.value.fromNodeId)) {
    clearRelationDraft({ suppressRender: true });
  }
}

// interaction（wheel only: zoom + platform-specific pan）
const { onWheel, cleanup } = useInteraction(
  viewportRef,
  camera,
  clampScale,
  zoomAtViewportPoint,
  panByPixels,
  () => getMinCameraScale(),
  () => MAX_CAMERA_SCALE,
  requestRender,
  () => schedulePersistViewport(),
  noteMindPerfCameraInteractionFrame
);

async function redrawAll(reason = 'redrawAll') {
  await redrawAllInternal(reason, { restoreViewport: true });
}

function getCameraEnsuringNodeVisible(nodeId: string) {
  const rect = worldBoxes.value.get(nodeId);
  const canvas = canvasRef.value;
  if (!rect || !canvas) return null;

  const viewportRect = getWorldViewportRect(camera.value, viewportW.value, viewportH.value);
  if (rectContains(viewportRect, rect)) return null;

  const topLeft = worldToScreen(camera.value, rect.x1, rect.y1);
  const bottomRight = worldToScreen(camera.value, rect.x2, rect.y2);

  let dx = 0;
  if (topLeft.x < 0) dx = -topLeft.x;
  else if (bottomRight.x > viewportW.value) dx = viewportW.value - bottomRight.x;

  let dy = 0;
  if (topLeft.y < 0) dy = -topLeft.y;
  else if (bottomRight.y > viewportH.value) dy = viewportH.value - bottomRight.y;

  if (dx === 0 && dy === 0) return null;

  return {
    ...camera.value,
    tx: camera.value.tx + dx,
    ty: camera.value.ty + dy,
  };
}

function ensureNodeVisible(nodeId: string) {
  const targetCamera = getCameraEnsuringNodeVisible(nodeId);
  if (!targetCamera) return;

  cancelMindAiCameraAnimation?.();
  cancelMindAiCameraAnimation = null;
  setCamera(targetCamera);
  requestRender();
}

function smoothEnsureNodeVisible(nodeId: string) {
  const targetCamera = getCameraEnsuringNodeVisible(nodeId);
  if (!targetCamera) return;

  cancelMindAiCameraAnimation?.();
  cancelMindAiCameraAnimation = animateMindCamera({
    from: { ...camera.value },
    to: targetCamera,
    durationMs: 180,
    onFrame: (nextCamera) => {
      setCamera(nextCamera);
      requestRender();
    },
  });
}

function getNodeBodyViewportRect(nodeId: string) {
  return getNodeBodyRectFromBoxes(nodeId, worldBoxes.value);
}

function getNodeBodyRectFromBoxes(
  nodeId: string,
  boxes: Map<string, { x1: number; y1: number; x2: number; y2: number }>
) {
  const rect = boxes.get(nodeId);
  const node = getNodeById(nodeId);
  if (!rect || !node) return null;
  return getNodeBodyWorldRect(node, rect);
}

function snapshotRootBodyAnchors(nodeIds: Iterable<string>) {
  const snapshots: Array<{ rootId: string; bodyRect: { x1: number; y1: number; x2: number; y2: number } }> = [];
  const seen = new Set<string>();
  for (const nodeId of nodeIds) {
    const rootId = resolveRootNodeId(nodeId);
    if (!rootId || seen.has(rootId)) continue;
    const rootEntry = getMindRootEntryByNodeId(rootId);
    if (!rootEntry) continue;
    const bodyRect = getNodeBodyViewportRect(rootId);
    if (!bodyRect) continue;
    seen.add(rootId);
    snapshots.push({ rootId, bodyRect: { ...bodyRect } });
  }
  return snapshots;
}

function restoreRootBodyAnchors(
  snapshots: Array<{ rootId: string; bodyRect: { x1: number; y1: number; x2: number; y2: number } }>,
  boxes: Map<string, { x1: number; y1: number; x2: number; y2: number }> = worldBoxes.value
) {
  if (!snapshots.length) return false;
  const activeMind = getActiveMind(props.doc);
  const roots = Array.isArray(activeMind?.roots) ? activeMind.roots : null;
  if (!roots?.length) return false;
  let changed = false;
  for (const snapshot of snapshots) {
    const currentRect = getNodeBodyRectFromBoxes(snapshot.rootId, boxes);
    if (!currentRect) continue;
    const deltaX = snapshot.bodyRect.x1 - currentRect.x1;
    const deltaY = snapshot.bodyRect.y1 - currentRect.y1;
    if (!deltaX && !deltaY) continue;
    const rootEntry = roots.find((root: any) => root?.rootId === snapshot.rootId);
    if (!rootEntry?.pos) continue;
    rootEntry.pos = {
      x: rootEntry.pos.x + deltaX,
      y: rootEntry.pos.y + deltaY,
    };
    changed = true;
  }
  return changed;
}

function isNodeViewportAnchorVisible(nodeId: string) {
  const rect = getNodeBodyViewportRect(nodeId);
  if (!rect) return false;
  const viewportRect = getWorldViewportRect(camera.value, viewportW.value, viewportH.value);
  const anchorX = (rect.x1 + rect.x2) / 2;
  const anchorY = (rect.y1 + rect.y2) / 2;
  return anchorX >= viewportRect.x1 && anchorX <= viewportRect.x2 && anchorY >= viewportRect.y1 && anchorY <= viewportRect.y2;
}

function ensureNodeViewportAnchorVisible(nodeId: string) {
  if (isNodeViewportAnchorVisible(nodeId)) return;
  ensureNodeVisible(nodeId);
}

function ensureNodesVisible(nodeIds: string[]) {
  for (const nodeId of nodeIds) {
    ensureNodeVisible(nodeId);
  }
}

async function redrawAllInternal(
  reason = 'redrawAll',
  options: {
    restoreViewport: boolean;
    preserveSubtreeHeightCache?: boolean;
    invalidateSubtreeHeightNodeIds?: string[];
    addedNodeInfos?: Array<{ nodeId: string; parentId: string | null }>;
    removedNodeIds?: string[];
    hiddenNodeIds?: string[];
    touchedParentIds?: string[];
    reuseDescendantCounts?: boolean;
    reuseParentIndex?: boolean;
    forceFullEdgeRebuild?: boolean;
    trustExistingNodeMeasureCache?: boolean;
    useLayoutChangedNodeIds?: boolean;
    rootAnchorSnapshots?: Array<{ rootId: string; bodyRect: { x1: number; y1: number; x2: number; y2: number } }>;
  } = { restoreViewport: true }
) {
  const startedAt = performance.now();
  if (options.restoreViewport) {
    await nextTick();
  }
  resizeToViewport();

  if (props.doc) ensureMindRoots(props.doc);
  if (drillDownRootId.value && !getMindNodes()?.[drillDownRootId.value]) {
    drillDownRootId.value = null;
  }

  if (options.invalidateSubtreeHeightNodeIds?.length) {
    invalidateSubtreeHeightCache(options.invalidateSubtreeHeightNodeIds);
  }
  const layoutStartedAt = performance.now();
  rebuildLayout({
    preserveSubtreeHeightCache: options.preserveSubtreeHeightCache,
    trustExistingNodeMeasureCache: options.trustExistingNodeMeasureCache ?? !!options.addedNodeInfos?.length,
    translationBlockedNodeIds: options.invalidateSubtreeHeightNodeIds,
  });
  let layoutRebuildMs = performance.now() - layoutStartedAt;
  let layoutPerfMetrics = getLastLayoutPerfMetrics();
  let layoutTranslationOps = getLastLayoutTranslationOps();
  let layoutChangedNodeIds = options.useLayoutChangedNodeIds ? getLastLayoutChangedNodeIds() : [];
  const edgesStartedAt = performance.now();
  const worldBoxesStartedAt = performance.now();
  const previousWorldBoxes = worldBoxes.value;
  let nextWorldBoxes = buildWorldBoxes(props.doc, layoutLocal);
  worldBoxes.value = nextWorldBoxes;
  let worldBoxesBuildMs = performance.now() - worldBoxesStartedAt;
  let didRunAnchorPass = false;
  if (options.rootAnchorSnapshots?.length && restoreRootBodyAnchors(options.rootAnchorSnapshots, nextWorldBoxes)) {
    didRunAnchorPass = true;
    const anchorLayoutStartedAt = performance.now();
    rebuildLayout({
      preserveSubtreeHeightCache: options.preserveSubtreeHeightCache,
      trustExistingNodeMeasureCache: options.trustExistingNodeMeasureCache ?? !!options.addedNodeInfos?.length,
      translationBlockedNodeIds: options.invalidateSubtreeHeightNodeIds,
    });
    layoutRebuildMs += performance.now() - anchorLayoutStartedAt;
    layoutPerfMetrics = getLastLayoutPerfMetrics();
    // Pass-2 layoutTranslationOps only reflect State 1 -> State 2, not State 0 -> State 2.
    layoutTranslationOps = [];
    if (options.useLayoutChangedNodeIds) {
      const mergedChanged = new Set(layoutChangedNodeIds);
      getLastLayoutChangedNodeIds().forEach((id) => mergedChanged.add(id));
      layoutChangedNodeIds = Array.from(mergedChanged);
    } else {
      layoutChangedNodeIds = [];
    }
    const anchorWorldBoxesStartedAt = performance.now();
    nextWorldBoxes = buildWorldBoxes(props.doc, layoutLocal);
    worldBoxes.value = nextWorldBoxes;
    worldBoxesBuildMs += performance.now() - anchorWorldBoxesStartedAt;
  }
  const parentIndexStartedAt = performance.now();
  const nodes = getMindNodes();
  const nextParentIndex = options.reuseParentIndex
    ? parentIndexByNodeId.value
    : options.removedNodeIds?.length
    ? updateParentIndexForRemovedNodes(nodes, parentIndexByNodeId.value, options.touchedParentIds ?? [], options.removedNodeIds)
    : options.touchedParentIds?.length
    ? updateParentIndexForTouchedParents(nodes, parentIndexByNodeId.value, options.touchedParentIds)
    : options.addedNodeInfos?.length
      ? updateParentIndexForAddedNodes(nodes, parentIndexByNodeId.value, options.addedNodeInfos)
      : buildParentIndex(nodes);
  const parentIndexBuildMs = performance.now() - parentIndexStartedAt;
  const changedNodeIds: string[] = options.useLayoutChangedNodeIds && layoutChangedNodeIds.length ? [...layoutChangedNodeIds] : [];
  if (options.removedNodeIds?.length) {
    options.removedNodeIds.forEach((nodeId) => {
      if (nodeId && !changedNodeIds.includes(nodeId)) changedNodeIds.push(nodeId);
    });
  }
  if (options.hiddenNodeIds?.length) {
    options.hiddenNodeIds.forEach((nodeId) => {
      if (nodeId && !changedNodeIds.includes(nodeId)) changedNodeIds.push(nodeId);
    });
  }
  const changedNodeScanStartedAt = performance.now();
  if (!changedNodeIds.length && options.addedNodeInfos?.length) {
    for (const [nodeId, nextRect] of nextWorldBoxes.entries()) {
      if (!isSameWorldRect(previousWorldBoxes.get(nodeId), nextRect)) changedNodeIds.push(nodeId);
    }
  }
  const changedNodeScanMs = performance.now() - changedNodeScanStartedAt;
  const descendantCountsStartedAt = performance.now();
  if (options.reuseDescendantCounts) {
    descendantCounts.value = descendantCounts.value;
  } else if (options.addedNodeInfos?.length) {
    const nextDescendantCounts = new Map(descendantCounts.value);
    options.addedNodeInfos.forEach(({ nodeId, parentId }) => {
      if (!nodeId) return;
      nextDescendantCounts.set(nodeId, nextDescendantCounts.get(nodeId) ?? 0);
      let currentId = parentId;
      while (currentId) {
        nextDescendantCounts.set(currentId, (nextDescendantCounts.get(currentId) ?? 0) + 1);
        const parentInfo = parentIndexByNodeId.value.get(currentId);
        currentId = parentInfo?.parentId ?? null;
      }
    });
    descendantCounts.value = nextDescendantCounts;
  } else if (options.removedNodeIds?.length) {
    descendantCounts.value = buildDescendantCountMap(props.doc);
  } else {
    descendantCounts.value = buildDescendantCountMap(props.doc);
  }
  const descendantCountsMs = performance.now() - descendantCountsStartedAt;
  parentIndexByNodeId.value = nextParentIndex;
  const spatialIndexStartedAt = performance.now();
  // Always synchronize spatialIndex directly against previousWorldBoxes -> worldBoxes.value
  // so collapse/delete/anchor-pass/coalesced mutations can NEVER leave shifted nodes in stale grid cells.
  spatialIndex.syncWithWorldBoxes(previousWorldBoxes, worldBoxes.value);
  const spatialIndexMs = performance.now() - spatialIndexStartedAt;
  const edgeCacheStartedAt = performance.now();
  let edgeAffectedParentCount = 0;
  let edgeTranslatedParentCount = 0;
  if (
    !didRunAnchorPass &&
    (changedNodeIds.length || options.touchedParentIds?.length) &&
    !options.removedNodeIds?.length &&
    !options.hiddenNodeIds?.length &&
    !options.forceFullEdgeRebuild
  ) {
    const affectedParents = new Map<string, string>();
    const translatedParentOffsets = new Map<string, { dx: number; dy: number }>();
    layoutTranslationOps.forEach((op) => {
      op.translatedParentIds.forEach((parentId) => {
        translatedParentOffsets.set(parentId, { dx: op.dx, dy: op.dy });
      });
    });
    const rootIdCache = new Map<string, string | null>();
    const resolveCachedRootNodeId = (nodeId: string | null | undefined) => {
      if (!nodeId) return null;
      if (rootIdCache.has(nodeId)) return rootIdCache.get(nodeId) ?? null;
      const rootId = resolveRootNodeId(nodeId, nextParentIndex);
      rootIdCache.set(nodeId, rootId);
      return rootId;
    };
    changedNodeIds.forEach((nodeId) => {
      if (nodes?.[nodeId]?.children?.length) {
        const rootId = resolveCachedRootNodeId(nodeId);
        if (rootId) affectedParents.set(nodeId, rootId);
      }
      const parentInfo = nextParentIndex.get(nodeId);
      if (!parentInfo?.parentId) return;
      const rootId = resolveCachedRootNodeId(parentInfo.parentId);
      if (rootId) affectedParents.set(parentInfo.parentId, rootId);
    });
    options.touchedParentIds?.forEach((parentId) => {
      const rootId = resolveCachedRootNodeId(parentId);
      if (rootId) affectedParents.set(parentId, rootId);
    });
    edgeAffectedParentCount = affectedParents.size;
    const edgeCacheResult = rebuildEdgeCache(props.doc, worldBoxes.value, {
      previousWorldBoxes,
      translatedParentOffsets,
      affectedParents: Array.from(affectedParents.entries()).map(([parentId, rootId]) => ({ parentId, rootId })),
      drillRootId: drillDownRootId.value,
    });
    edgeTranslatedParentCount = edgeCacheResult?.translatedParentCount ?? 0;
  } else {
    rebuildEdgeCache(props.doc, worldBoxes.value, { drillRootId: drillDownRootId.value });
  }
  rebuildRelationCache(props.doc, worldBoxes.value);
  if (selectedRelationId.value && !findRelationById(selectedRelationId.value)) {
    selectedRelationId.value = null;
  }
  if (selectedBoundaryId.value && !findBoundaryById(selectedBoundaryId.value)) {
    selectedBoundaryId.value = null;
  }
  if (allRelationsSelected.value && !getMindRelations().length) {
    allRelationsSelected.value = false;
  }
  if (relationDraft.value.active && !canUseNodeForRelation(relationDraft.value.fromNodeId)) {
    clearRelationDraft({ suppressRender: true });
  }
  const edgeCacheMs = performance.now() - edgeCacheStartedAt;
  const edgesRebuildMs = performance.now() - edgesStartedAt;

  if (options.restoreViewport) {
    hasSavedViewport.value = restoreViewportFromDoc();

    if (!hasSavedViewport.value) {
      hasAppliedInitialFit.value = false;
      maybeApplyInitialFit(`${reason}:initial-fit`);
    } else {
      withCameraResetLog(`${reason}:constrain-after-restore`, () => constrainToBounds());
    }
  }

  const drawStartedAt = performance.now();
  draw();
  const drawMs = performance.now() - drawStartedAt;
  return {
    layoutRebuildMs,
    layoutMeasureMs: layoutPerfMetrics?.measureNodeMs ?? null,
    layoutMeasureCalls: layoutPerfMetrics?.measureNodeCalls ?? null,
    layoutMeasureCacheHits: layoutPerfMetrics?.measureNodeCacheHits ?? null,
    layoutSubtreeMs: layoutPerfMetrics?.subtreeHeightMs ?? null,
    layoutSubtreeCalls: layoutPerfMetrics?.subtreeHeightCalls ?? null,
    layoutSubtreeCacheHits: layoutPerfMetrics?.subtreeHeightCacheHits ?? null,
    layoutPlaceMs: layoutPerfMetrics?.placeMs ?? null,
    layoutPlaceCalls: layoutPerfMetrics?.placeCalls ?? null,
    worldBoxesBuildMs,
    parentIndexBuildMs,
    changedNodeScanMs,
    changedNodeCount: changedNodeIds.length,
    descendantCountsMs,
    spatialIndexMs,
    edgeCacheMs,
    edgeAffectedParentCount,
    edgeTranslatedParentCount,
    edgesRebuildMs,
    drawMs,
    totalMs: performance.now() - startedAt,
  };
}

function hitTest(screenX: number, screenY: number): string | null {
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const candidates = spatialIndex.queryPoint(worldPoint);
  let hitId: string | null = null;
  let hitArea = Number.POSITIVE_INFINITY;

  for (const nodeId of candidates) {
    const rect = worldBoxes.value.get(nodeId);
    if (!rect || !pointInRect(worldPoint, rect)) continue;

    const area = (rect.x2 - rect.x1) * (rect.y2 - rect.y1);
    if (area < hitArea) {
      hitId = nodeId;
      hitArea = area;
    }
  }

  return hitId;
}

function getMarkerHitAtWorldPoint(worldPoint: { x: number; y: number }) {
  const markerSearchWidth =
    NODE_MARKER_ICON_SIZE_PX + NODE_MARKER_STEP_PX * 5 + NODE_MARKER_BODY_GAP_PX + 8;
  const markerSearchHeight = NODE_MARKER_ICON_SIZE_PX + 8;
  const candidates = spatialIndex.queryRect({
    x1: worldPoint.x - markerSearchWidth,
    y1: worldPoint.y - markerSearchHeight,
    x2: worldPoint.x + markerSearchWidth,
    y2: worldPoint.y + markerSearchHeight,
  });
  let hit: { nodeId: string; markerKey: string; index: number } | null = null;
  let hitArea = Number.POSITIVE_INFINITY;
  for (const nodeId of candidates) {
    const bodyRect = worldBoxes.value.get(nodeId);
    if (!bodyRect) continue;
    const node = getMindNodes()?.[nodeId];
    if (!node) continue;
    const markerRect = getNodeMarkerRowWorldRect(node, bodyRect);
    if (!markerRect || !pointInRect(worldPoint, markerRect)) continue;
    const markerIndex = hitTestNodeMarker(node, bodyRect, worldPoint.x, worldPoint.y);
    if (markerIndex < 0) continue;
    const marker = resolveNodeMarkers(node)[markerIndex];
    if (!marker) continue;
    const area = (bodyRect.x2 - bodyRect.x1) * (bodyRect.y2 - bodyRect.y1);
    if (area < hitArea) {
      hitArea = area;
      hit = { nodeId, markerKey: marker.key, index: markerIndex };
    }
  }
  return hit;
}

function getMarkerHitAtScreenPoint(screenX: number, screenY: number) {
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const outsideMarkerHit = getMarkerHitAtWorldPoint(worldPoint);
  if (outsideMarkerHit) return outsideMarkerHit;
  const nodeId = hitTest(screenX, screenY);
  if (!nodeId) return null;
  const bodyRect = worldBoxes.value.get(nodeId);
  if (!bodyRect) return null;
  const node = getMindNodes()?.[nodeId];
  if (!node) return null;
  const markerIndex = hitTestNodeMarker(node, bodyRect, worldPoint.x, worldPoint.y);
  if (markerIndex < 0) return null;
  const marker = resolveNodeMarkers(node)[markerIndex];
  if (!marker) return null;
  return { nodeId, markerKey: marker.key, index: markerIndex };
}

async function toggleNodeCollapsed(nodeId: string) {
  const nodes = getMindNodes();
  const node = nodes?.[nodeId];
  const children = Array.isArray(node?.children) ? node.children : [];
  if (!node || !children.length) return;

  beginMindPerfOperationProbe({
    op: 'toggle-collapse',
    label: node.collapsed ? '展开节点' : '收起节点',
    trigger: 'collapse-tag-click',
    finishMode: 'flush',
    targetNodeId: nodeId,
    selectedCount: selectedIds.value.size,
  });
  const nextCollapsed = !node.collapsed;
  const nextSelection =
    nextCollapsed &&
    collectSubtreeNodeIds(nodes, nodeId).some((id) => id !== nodeId && selectedIds.value.has(id))
      ? ({ ids: [nodeId], primaryId: nodeId } satisfies SelectionSnapshot)
      : snapshotSelection();

  collapseTagHoverNodeId.value = nodeId;
  hoverNodeId.value = nodeId;
  keepCollapseTagVisible(nodeId);
  const command = createCollapsedStateCommand([nodeId], nextCollapsed, {
    name: 'ToggleCollapsedCommand',
    nextSelection,
    recursive: false,
  });
  executeCommand(command);
}

function updateHoverFromScreenPoint(screenX: number, screenY: number) {
  if (isMarquee.value || interactionState.value.mode === 'draggingNodes') return;
  const nextCollapseTagHoverId = hitTestCollapseTag(
    collapseTagScreenMap.value,
    collapseTagActiveNodeIds.value,
    screenX,
    screenY,
    { includeHidden: true }
  );
  const worldPoint = screenToWorld(camera.value, screenX, screenY);
  const markerHit = nextCollapseTagHoverId ? null : getMarkerHitAtWorldPoint(worldPoint);
  const nextHoverId = nextCollapseTagHoverId ?? markerHit?.nodeId ?? hitTest(screenX, screenY);
  const nextHoverRelationId = nextHoverId ? null : hitTestRelation(screenX, screenY, camera.value);
  let nextHoverBoundaryId: string | null = null;
  if (!nextHoverId && !nextHoverRelationId) {
    const boundaryItems = collectMindBoundaryRects(getMindNodes() ?? {}, worldBoxes.value);
    if (boundaryItems.length) {
      const tolWorld = 8 / Math.max(camera.value.scale, 0.0001);
      const bHit = hitTestMindBoundary(boundaryItems, worldPoint.x, worldPoint.y, tolWorld);
      if (bHit) nextHoverBoundaryId = bHit.boundary.id;
    }
  }

  // Detect marker hover within the hovered node
  let nextHoveredMarker: { nodeId: string; index: number } | null = null;
  if (markerHit) {
    nextHoveredMarker = { nodeId: markerHit.nodeId, index: markerHit.index };
  } else if (nextHoverId && !nextCollapseTagHoverId) {
    const bodyRect = worldBoxes.value.get(nextHoverId);
    if (bodyRect) {
      const node = getMindNodes()?.[nextHoverId];
      const idx = hitTestNodeMarker(node, bodyRect, worldPoint.x, worldPoint.y);
      if (idx >= 0) nextHoveredMarker = { nodeId: nextHoverId, index: idx };
    }
  }

  const prevMarker = hoveredMarker.value;
  const markerChanged = (prevMarker?.nodeId !== nextHoveredMarker?.nodeId) || (prevMarker?.index !== nextHoveredMarker?.index);

  // Detect accessory (note / link) hover within the hovered node
  let nextHoveredAccessory: {
    nodeId: string;
    kind: NodeAccessoryKind;
    value: string;
    screenX: number;
    screenY: number;
  } | null = null;
  if (nextHoverId && !nextCollapseTagHoverId && !nextHoveredMarker) {
    const bodyRect = worldBoxes.value.get(nextHoverId);
    const node = getMindNodes()?.[nextHoverId];
    if (bodyRect && node) {
      const accHit = hitTestNodeAccessory(node, bodyRect, worldPoint.x, worldPoint.y);
      if (accHit) {
        nextHoveredAccessory = {
          nodeId: nextHoverId,
          kind: accHit.kind,
          value: accHit.value,
          screenX,
          screenY,
        };
      }
    }
  }
  const prevAcc = hoveredAccessory.value;
  const accessoryChanged =
    prevAcc?.nodeId !== nextHoveredAccessory?.nodeId ||
    prevAcc?.kind !== nextHoveredAccessory?.kind ||
    prevAcc?.value !== nextHoveredAccessory?.value;
  if (nextHoveredAccessory && !accessoryChanged) {
    hoveredAccessory.value = nextHoveredAccessory;
  }

  if (
    nextHoverId === hoverNodeId.value &&
    nextCollapseTagHoverId === collapseTagHoverNodeId.value &&
    nextHoverRelationId === hoverRelationId.value &&
    nextHoverBoundaryId === hoverBoundaryId.value &&
    !markerChanged &&
    !accessoryChanged
  ) return;
  hoverNodeId.value = nextHoverId;
  hoverRelationId.value = nextHoverRelationId;
  hoverBoundaryId.value = nextHoverBoundaryId;
  hoveredMarker.value = nextHoveredMarker;
  hoveredAccessory.value = nextHoveredAccessory;
  collapseTagHoverNodeId.value = nextCollapseTagHoverId;
  const nextActiveTagNodeId = nextCollapseTagHoverId ?? nextHoverId;
  if (nextActiveTagNodeId) keepCollapseTagVisible(nextActiveTagNodeId);
  else scheduleCollapseTagHide();
  if (nextHoverId && DEBUG_CANVAS_OVERLAY) console.debug('[mind-hit-test]', { hoverId: nextHoverId });
  requestRender();
}

function isSecondaryPointerTrigger(event: PointerEvent) {
  return event.button === 2;
}

function isActiveInteractionButtonPressed(event: PointerEvent) {
  if (interactionState.value.mode === 'pointerDownSecondary' || interactionState.value.mode === 'panningCanvas') {
    return (event.buttons & 2) === 2;
  }
  return (event.buttons & 1) === 1;
}

function onCanvasPointerDown(event: PointerEvent) {
  const isPrimaryPointerDown = event.button === 0;
  const isSecondaryPointerDown = isSecondaryPointerTrigger(event);
  if (!isPrimaryPointerDown && !isSecondaryPointerDown) return;
  focusViewportWithoutScroll();
  pendingDragPerfStartContext = null;
  if (editingSession.value) {
    commitEditingSession();
  }
  if (interactionState.value.mode !== 'idle') {
    cancelInteraction('pointerdown-reentry');
  }
  const screenPoint = getPointerScreenPoint(event);
  if (!screenPoint) return;
  const downWorld = screenToWorld(camera.value, screenPoint.x, screenPoint.y);
  if (relationDraft.value.active && isPrimaryPointerDown) {
    event.preventDefault();
    event.stopPropagation();
    const draftHitNodeId = hitTest(screenPoint.x, screenPoint.y);
    if (relationDraft.value.stage === 'source') {
      const sourceNodeId = draftHitNodeId ?? createFreeRootAtScreenPoint(screenPoint.x, screenPoint.y);
      if (sourceNodeId) {
        startRelationDraftFromNode(sourceNodeId);
      } else {
        clearRelationDraft();
      }
      return;
    }
    const targetNodeId = draftHitNodeId ?? createFreeRootAtScreenPoint(screenPoint.x, screenPoint.y);
    if (!finalizeRelationDraftAtTarget(targetNodeId)) clearRelationDraft();
    return;
  }
  const collapseTagNodeId = hitTestCollapseTag(
    collapseTagScreenMap.value,
    collapseTagActiveNodeIds.value,
    screenPoint.x,
    screenPoint.y,
    { includeHidden: true }
  );
  const hitId = hitTest(screenPoint.x, screenPoint.y);
  const hitRelationId = hitId ? null : hitTestRelation(screenPoint.x, screenPoint.y, camera.value);
  const hitImageNodeId = getImageTargetAtScreenPoint(screenPoint.x, screenPoint.y);
  const nodeWidthTarget = isSecondaryPointerDown ? null : getPrimarySelectedNodeWidthTarget(screenPoint.x, screenPoint.y);
  const imageTarget = isSecondaryPointerDown ? null : getPrimarySelectedImageTarget(screenPoint.x, screenPoint.y);

  if (nodeWidthTarget) {
    event.preventDefault();
    event.stopPropagation();
    editingNodeId.value = null;
    if (imageInteraction.value) clearImageInteraction('node-width-resize-start');
    startNodeWidthResize(nodeWidthTarget.nodeId, nodeWidthTarget.handle, event.pointerId, screenPoint.x, screenPoint.y);
    return;
  }

  if (imageTarget) {
    event.preventDefault();
    event.stopPropagation();
    editingNodeId.value = null;
    if (nodeWidthInteraction.value) clearNodeWidthInteraction('image-interaction-start');
    if (imageTarget.handle && imageInteraction.value?.nodeId === imageTarget.nodeId && imageInteraction.value.selected) {
      startImageResize(imageTarget.nodeId, imageTarget.handle, event.pointerId, screenPoint.x, screenPoint.y);
    } else {
      const currentSize = getNodeImageDisplaySize(imageTarget.nodeId);
      if (currentSize) {
        updateImageCursor(screenPoint.x, screenPoint.y);
        upsertImageInteraction({
          nodeId: imageTarget.nodeId,
          hovered: true,
          selected: true,
          resizing: false,
          handle: null,
          pointerId: null,
          startPointer: { xScreen: 0, yScreen: 0 },
          startSize: currentSize,
          previewSize: null,
        });
        requestRender();
      }
    }
    return;
  }

  let pointerDownNeedsRender = false;
  const keepSelectedImageOnSecondaryContext =
    isSecondaryPointerDown &&
    !!imageInteraction.value?.selected &&
    !!imageInteraction.value?.nodeId &&
    imageInteraction.value.nodeId === hitImageNodeId;
  if (imageInteraction.value && !keepSelectedImageOnSecondaryContext) {
    clearImageInteraction('pointerdown-outside-image');
    pointerDownNeedsRender = true;
  }
  if (nodeWidthInteraction.value && !nodeWidthInteraction.value.resizing) {
    clearNodeWidthInteraction('pointerdown-reset-node-width');
    pointerDownNeedsRender = true;
  }

  if (!isSecondaryPointerDown && selectedRelationId.value && !allRelationsSelected.value) {
    const relHandle = hitTestRelationControlHandle(screenPoint.x, screenPoint.y, camera.value, selectedRelationId.value);
    if (relHandle) {
      const rel = findRelationById(selectedRelationId.value);
      const geom = relationGeoms.value.get(selectedRelationId.value);
      if (rel && geom) {
        event.preventDefault();
        event.stopPropagation();
        editingNodeId.value = null;
        capturePointer(event.pointerId, 'relation-handle-drag');
        const snap = snapshotRelationEditableProps(rel);
        relationHandleDrag.value = {
          relationId: selectedRelationId.value,
          handle: relHandle,
          pointerId: event.pointerId,
          beforeCp1: snap.cp1Offset ?? null,
          beforeCp2: snap.cp2Offset ?? null,
          startPoint: { ...geom.startPoint },
          endPoint: { ...geom.endPoint },
        };
        setCanvasCursor('grabbing');
        return;
      }
    }
  }

  if (!isSecondaryPointerDown && selectedIds.value.size === 1) {
    const singleSelectedId = getPrimarySelectedId();
    const nodes = getMindNodes();
    if (singleSelectedId && nodes && isSummaryNode(nodes[singleSelectedId])) {
      const tolWorld = 10 / Math.max(camera.value.scale, 0.0001);
      const summaryHit = hitTestSummaryBracketHandle(nodes, worldBoxes.value, singleSelectedId, downWorld.x, downWorld.y, tolWorld);
      if (summaryHit) {
        event.preventDefault();
        event.stopPropagation();
        editingNodeId.value = null;
        capturePointer(event.pointerId, 'summary-handle-drag');
        summaryHandleDrag.value = {
          parentId: summaryHit.geom.parentId,
          summaryId: summaryHit.geom.summaryId,
          summaryNodeId: summaryHit.geom.summaryNodeId,
          handle: summaryHit.kind,
          pointerId: event.pointerId,
          beforeStart: summaryHit.geom.startIndex,
          beforeEnd: summaryHit.geom.endIndex,
          currentStart: summaryHit.geom.startIndex,
          currentEnd: summaryHit.geom.endIndex,
        };
        setCanvasCursor('ns-resize');
        return;
      }
    }
  }

  if (!isSecondaryPointerDown && collapseTagNodeId) {
    event.preventDefault();
    event.stopPropagation();
    editingNodeId.value = null;
    void toggleNodeCollapsed(collapseTagNodeId);
    return;
  }

  if (!isSecondaryPointerDown && hitId && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    const hitBodyRect = worldBoxes.value.get(hitId);
    const hitNode = getMindNodes()?.[hitId];
    if (hitBodyRect && hitNode) {
      const accHit = hitTestNodeAccessory(hitNode, hitBodyRect, downWorld.x, downWorld.y);
      if (accHit) {
        event.preventDefault();
        event.stopPropagation();
        editingNodeId.value = null;
        setSingleSelected(hitId);
        if (accHit.kind === 'note') {
          openAccessoryPopoverForNode(hitId, 'note', { x: event.clientX, y: event.clientY });
        } else if (accHit.kind === 'link') {
          openNodeExternalLink(accHit.value);
        }
        return;
      }
    }
  }

  capturePointer(event.pointerId, 'pointerdown');

  if (isSecondaryPointerDown) {
    interactionState.value = {
      mode: 'pointerDownSecondary',
      pointerId: event.pointerId,
      downScreenX: screenPoint.x,
      downScreenY: screenPoint.y,
      downWorldX: downWorld.x,
      downWorldY: downWorld.y,
      lastScreenX: screenPoint.x,
      lastScreenY: screenPoint.y,
      lastWorldX: downWorld.x,
      lastWorldY: downWorld.y,
      hitNodeId: hitId,
      additiveSelection: false,
      baseSelectionIds: [],
      shouldClearSelectionOnClick: false,
      dragCandidate: null,
    };
    logInteractionTransition('pointerdown-secondary', 'pointerDownSecondary', {
      hitNodeId: hitId,
    });
    if (pointerDownNeedsRender) requestRender();
    return;
  }

  if (hitId) {
    event.preventDefault();
    if (editingNodeId.value) {
      editingNodeId.value = null;
      pointerDownNeedsRender = true;
    }
    if (event.ctrlKey || event.metaKey) {
      toggleNodeSelection(hitId);
      resetInteractionToIdle('toggle-node-selection');
    } else if (event.shiftKey) {
      extendSelectionFromAnchor(hitId);
      resetInteractionToIdle('range-node-selection');
    } else {
      const isAlreadySelected = selectedIds.value.has(hitId);
      const isPrimarySelected = primarySelectedNodeId.value === hitId;
      const selectionIds = isAlreadySelected ? getSelectedNodeIds() : [hitId];
      if (!isAlreadySelected || !isPrimarySelected || selectedIds.value.size > 1) {
        beginMindPerfOperationProbe({
          op: 'click-select',
          label: '单击选中节点',
          trigger: 'pointer-click',
          finishMode: 'draw',
          targetNodeId: hitId,
          selectedCount: selectionIds.length,
        });
      } else {
        cancelMindPerfOperationProbe();
      }
      pendingDragPerfStartContext = {
        startedAt: performance.now(),
        targetNodeId: hitId,
        selectedCount: selectionIds.length,
        pointerId: event.pointerId,
      };
      if (!isAlreadySelected) setSingleSelected(hitId);
      else if (!isPrimarySelected) setSelection(selectionIds, hitId);
      else dumpCanvasTextDiagnostics(hitId, 'pointerdown-selected-primary');
      interactionState.value = {
        mode: 'pointerDownOnNode',
        pointerId: event.pointerId,
        downScreenX: screenPoint.x,
        downScreenY: screenPoint.y,
        downWorldX: downWorld.x,
        downWorldY: downWorld.y,
        lastScreenX: screenPoint.x,
        lastScreenY: screenPoint.y,
        lastWorldX: downWorld.x,
        lastWorldY: downWorld.y,
        hitNodeId: hitId,
        additiveSelection: false,
        baseSelectionIds: [],
        shouldClearSelectionOnClick: false,
        dragCandidate: {
          selectionIds,
          primaryDragRootId: hitId,
        },
      };
      logInteractionTransition('pointerdown-node', 'pointerDownOnNode', {
        hitNodeId: hitId,
        selectionIds,
      });
    }
    if (pointerDownNeedsRender) requestRender();
    return;
  }

  if (hitRelationId) {
    event.preventDefault();
    event.stopPropagation();
    clearRelationDraft({ suppressRender: true });
    setSelectedRelation(hitRelationId);
    hoverRelationId.value = hitRelationId;
    resetInteractionToIdle('pointerdown-relation');
    return;
  }

  {
    const boundaryItems = collectMindBoundaryRects(getMindNodes() ?? {}, worldBoxes.value);
    if (boundaryItems.length) {
      const tolWorld = 8 / Math.max(camera.value.scale, 0.0001);
      const hitBoundary = hitTestMindBoundary(boundaryItems, downWorld.x, downWorld.y, tolWorld);
      if (hitBoundary) {
        event.preventDefault();
        event.stopPropagation();
        clearRelationDraft({ suppressRender: true });
        setSelectedBoundary(hitBoundary.boundary.id);
        hoverBoundaryId.value = hitBoundary.boundary.id;
        resetInteractionToIdle('pointerdown-boundary');
        return;
      }
    }
  }

  interactionState.value = {
    mode: 'pointerDownBlank',
    pointerId: event.pointerId,
    downScreenX: screenPoint.x,
    downScreenY: screenPoint.y,
    downWorldX: downWorld.x,
    downWorldY: downWorld.y,
    lastScreenX: screenPoint.x,
    lastScreenY: screenPoint.y,
    lastWorldX: downWorld.x,
    lastWorldY: downWorld.y,
    hitNodeId: null,
    additiveSelection: event.ctrlKey || event.metaKey || event.shiftKey,
    baseSelectionIds: getSelectedNodeIds(),
    shouldClearSelectionOnClick: !(event.ctrlKey || event.metaKey || event.shiftKey),
    dragCandidate: null,
  };
  if (selectedRelationId.value || selectedBoundaryId.value || allRelationsSelected.value) {
    selectedRelationId.value = null;
    selectedBoundaryId.value = null;
    allRelationsSelected.value = false;
    pointerDownNeedsRender = true;
  }
  logInteractionTransition('pointerdown-blank', 'pointerDownBlank', {
    shouldClearSelectionOnClick: !(event.ctrlKey || event.metaKey || event.shiftKey),
  });
  if (pointerDownNeedsRender) requestRender();
}

async function onCanvasDoubleClick(event: MouseEvent) {
  const canvas = canvasRef.value;
  if (!canvas) return;
  if (relationDraft.value.active) {
    event.preventDefault();
    event.stopPropagation();
    clearRelationDraft();
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const screenX = event.clientX - rect.left;
  const screenY = event.clientY - rect.top;
  const imageNodeId = getImageTargetAtScreenPoint(screenX, screenY);
  if (imageNodeId) {
    event.preventDefault();
    event.stopPropagation();
    setSingleSelected(imageNodeId);
    openImagePreview(imageNodeId);
    return;
  }
  const collapseTagNodeId = hitTestCollapseTag(
    collapseTagScreenMap.value,
    collapseTagActiveNodeIds.value,
    screenX,
    screenY,
    { includeHidden: true }
  );
  if (collapseTagNodeId) return;
  const hitId = hitTest(screenX, screenY);
  if (!hitId) {
    const hitRelId = hitTestRelation(screenX, screenY, camera.value);
    if (hitRelId) {
      event.preventDefault();
      event.stopPropagation();
      setSelection([], null, { suppressRender: true });
      setSelectedRelation(hitRelId);
      relationFocusLabelToken.value += 1;
      return;
    }
    const dblWorldPoint = screenToWorld(camera.value, screenX, screenY);
    const boundaryItems = collectMindBoundaryRects(getMindNodes() ?? {}, worldBoxes.value);
    if (boundaryItems.length) {
      const tolWorld = 8 / Math.max(camera.value.scale, 0.0001);
      const hitBoundary = hitTestMindBoundary(boundaryItems, dblWorldPoint.x, dblWorldPoint.y, tolWorld);
      if (hitBoundary) {
        event.preventDefault();
        event.stopPropagation();
        setSelectedBoundary(hitBoundary.boundary.id);
        boundaryFocusTitleToken.value += 1;
        return;
      }
    }
    event.preventDefault();
    event.stopPropagation();
    const worldPoint = dblWorldPoint;
    const { command } = createFreeRootCommandAt(worldPoint);
    executeCommand(command);
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  beginMindPerfOperationProbe({
    op: 'double-click-edit',
    label: '双击进入编辑',
    trigger: 'double-click',
    finishMode: 'edit-ready',
    targetNodeId: hitId,
    selectedCount: selectedIds.value.has(hitId) ? selectedIds.value.size : 1,
  });
  if (!selectedIds.value.has(hitId) || primarySelectedNodeId.value !== hitId) {
    setSingleSelected(hitId);
  }
  startEditing(hitId, { mode: 'append', caretPlacement: 'end' });
}

type CopiedNodeStylePayload = {
  style: Record<string, any> | null;
  textMarks: RichTextMarks;
};

const copiedNodeStylePayload = ref<CopiedNodeStylePayload | null>(null);

function extractUniformInlineMarksForStyleCopy(node: any): RichTextMarks {
  const richText = getNodeRichText(node);
  const firstInline = richText.blocks.flatMap((block) => block.inlines).find((inline) => inline.text.length > 0);
  const marks: RichTextMarks = {};
  if (firstInline?.marks?.bold) marks.bold = true;
  if (firstInline?.marks?.italic) marks.italic = true;
  if (firstInline?.marks?.underline) marks.underline = true;
  if (firstInline?.marks?.strike) marks.strike = true;
  if (firstInline?.marks?.color) marks.color = firstInline.marks.color;
  if (Number.isFinite(firstInline?.marks?.fontSize)) marks.fontSize = firstInline!.marks!.fontSize;
  if (firstInline?.marks?.fontFamily) marks.fontFamily = firstInline.marks.fontFamily;
  return marks;
}

function copyNodeStyleFrom(nodeId: string) {
  const node = getNodeById(nodeId);
  if (!node) return false;
  const resolvedTextStyle = getNodeTextStyle(node, { doc: props.doc, nodeId });
  const clonedStyle = cloneNodeStyleSnapshot(node.style) ?? {};
  if (!clonedStyle.text) clonedStyle.text = {};
  if (clonedStyle.text.color == null && resolvedTextStyle.color) clonedStyle.text.color = resolvedTextStyle.color;
  if (clonedStyle.text.fontSizePx == null && Number.isFinite(resolvedTextStyle.fontSizePx)) {
    clonedStyle.text.fontSizePx = resolvedTextStyle.fontSizePx;
  }
  if (clonedStyle.text.fontWeight == null && Number.isFinite(resolvedTextStyle.fontWeight)) {
    clonedStyle.text.fontWeight = resolvedTextStyle.fontWeight;
  }
  if (clonedStyle.text.fontStyle == null && resolvedTextStyle.fontStyle) {
    clonedStyle.text.fontStyle = resolvedTextStyle.fontStyle;
  }
  if (clonedStyle.text.fontFamily == null && resolvedTextStyle.fontFamily) {
    clonedStyle.text.fontFamily = resolvedTextStyle.fontFamily;
  }
  copiedNodeStylePayload.value = {
    style: clonedStyle,
    textMarks: extractUniformInlineMarksForStyleCopy(node),
  };
  return true;
}

function pasteCopiedNodeStyleTo(targetNodeIds: string[]) {
  const copied = copiedNodeStylePayload.value;
  if (!copied || !targetNodeIds.length) return false;
  const command = createBatchNodePresentationCommand(targetNodeIds, {
    name: 'BatchPasteNodeStyleCommand',
    mutationReason: 'context-paste-style',
    includeStyle: true,
    includeLexical: true,
    updateDraftNode: (draftNode) => {
      draftNode.style = cloneNodeStyleSnapshot(copied.style) ?? {};
      const copiedText = draftNode.style?.text ?? {};
      const nextMarks = copied.textMarks;
      setNodeLexicalState(
        draftNode,
        updateLexicalStateTextMarks(getNodeLexicalState(draftNode), (marks) => {
          delete marks.bold;
          delete marks.italic;
          delete marks.underline;
          delete marks.strike;
          delete marks.color;
          delete marks.fontSize;
          delete marks.fontFamily;
          if (nextMarks.bold || Number(copiedText.fontWeight) >= 700) marks.bold = true;
          if (nextMarks.italic || copiedText.fontStyle === 'italic') marks.italic = true;
          if (nextMarks.underline) marks.underline = true;
          if (nextMarks.strike) marks.strike = true;
          const color = nextMarks.color ?? copiedText.color;
          if (typeof color === 'string' && color.trim()) marks.color = color;
          const fontSize = nextMarks.fontSize ?? copiedText.fontSizePx;
          if (Number.isFinite(fontSize)) marks.fontSize = Number(fontSize);
          const fontFamily = nextMarks.fontFamily ?? copiedText.fontFamily;
          if (typeof fontFamily === 'string' && fontFamily.trim()) marks.fontFamily = fontFamily;
        })
      );
    },
  });
  if (!command) return false;
  executeCommand(command);
  scheduleStylePanelSync();
  return true;
}

function resetNodeStyleFor(targetNodeIds: string[]) {
  if (!targetNodeIds.length) return false;
  const command = createBatchNodePresentationCommand(targetNodeIds, {
    name: 'BatchResetNodeStyleCommand',
    mutationReason: 'context-reset-style',
    includeStyle: true,
    includeLexical: true,
    updateDraftNode: (draftNode, nodeId) => {
      const parentInfo = findParentAndIndex(nodeId);
      const role = getMindNodeRole(props.doc, nodeId);
      const defaultStyle = createInitialNodeStyleForInsert({
        role,
        doc: props.doc,
        parentId: parentInfo?.parentId ?? null,
        insertIndex: parentInfo?.index ?? 0,
      });
      if (isSummaryNode(draftNode)) {
        draftNode.style = {
          shape: {
            ...(defaultStyle?.shape ?? {}),
            fill: '#F49D00',
            stroke: '#111111',
            fillPreset: 'solid',
            borderPreset: 'clean',
            strokeWidthPx: 2,
          },
          text: {
            ...(defaultStyle?.text ?? {}),
            color: '#111111',
            fontWeight: 400,
            fontStyle: 'normal',
          },
        };
      } else {
        draftNode.style = defaultStyle;
      }
      setNodeLexicalState(draftNode, lexicalStateFromPlainText(getNodePlainText(draftNode)));
    },
  });
  if (!command) return false;
  executeCommand(command);
  scheduleStylePanelSync();
  return true;
}

async function hasContextMenuPasteContent() {
  if (getInternalClipboard().type !== 'empty') return true;
  try {
    const probe = await window.electronAPI?.mindClipboard?.readPastePayload?.({ probeOnly: true });
    if (probe && typeof probe.hasContent === 'boolean') return probe.hasContent;
  } catch {
    // Fallback below when clipboard IPC is unavailable.
  }
  return false;
}

async function pasteFromContextMenu(targetParentIds: string[]) {
  if (!targetParentIds.length) return false;
  let electronPayload: Awaited<ReturnType<NonNullable<NonNullable<typeof window.electronAPI.mindClipboard>['readPastePayload']>>> | null = null;
  try {
    electronPayload = (await window.electronAPI?.mindClipboard?.readPastePayload?.({ probeOnly: false })) ?? null;
  } catch {
    electronPayload = null;
  }

  const nodeStateFromElectron = electronPayload?.nodePayload
    ? deserializeNodeClipboardPayload(electronPayload.nodePayload)
    : null;
  const internalState = getInternalClipboard();
  const nodeClipboardState =
    nodeStateFromElectron ?? (internalState.type !== 'empty' ? internalState : null);

  if (nodeClipboardState && nodeClipboardState.type !== 'empty' && nodeClipboardState.items.length) {
    setInternalClipboard(nodeClipboardState);
    executeCommand(
      nodeClipboardState.type === 'multi-subtree'
        ? createMultiTargetBatchPasteCommand(targetParentIds, nodeClipboardState)
        : createMultiTargetPasteCommand(targetParentIds)
    );
    return true;
  }

  if (electronPayload?.hasImage && electronPayload.imagePngBase64) {
    const binary = window.atob(electronPayload.imagePngBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const imageFile = new File([bytes], 'clipboard.png', { type: 'image/png' });
    const afterImage = await createPastedNodeImage(imageFile);
    executeCommand(
      createCommandSequence(
        'MultiTargetPasteImageCommand',
        targetParentIds.map((targetNodeId) => {
          const node = getNodeById(targetNodeId);
          if (!node) return null;
          return createSetNodeImageCommand(
            {
              getNodes: getMindNodes,
              setSelection,
              applyMutation: applyDocumentMutation,
            },
            {
              nodeId: targetNodeId,
              beforeImage: cloneNodeImage(getNodeImage(node)),
              afterImage: cloneNodeImage(afterImage),
              previousSelection: snapshotSelection(),
              nextSelection: { ids: [targetNodeId], primaryId: targetNodeId },
            }
          );
        })
      )
    );
    return true;
  }

  let plainText = electronPayload?.text ?? '';
  if (!plainText && navigator.clipboard?.readText) {
    try {
      plainText = await navigator.clipboard.readText();
    } catch {
      plainText = '';
    }
  }
  const lines = parseIndentedPasteTextLines(plainText);
  if (!lines.length) return false;
  executeCommand(createMultiTargetPasteTextLinesCommand(targetParentIds, lines));
  return true;
}

const canvasContextMenuRef = ref<InstanceType<typeof MindContextMenu> | null>(null);
const isMacPlatform = computed(() => (window as any)?.electronAPI?.platform === 'darwin');

function formatContextShortcut(
  kind:
    | 'space'
    | 'tab'
    | 'enter'
    | 'add-sibling-before'
    | 'add-parent'
    | 'cut'
    | 'copy'
    | 'paste'
    | 'delete'
    | 'link'
    | 'labels'
    | 'drill'
    | 'toggle-collapse'
) {
  const mac = isMacPlatform.value;
  switch (kind) {
    case 'space': return 'Space';
    case 'tab': return 'Tab';
    case 'enter': return mac ? '↵' : 'Enter';
    case 'add-sibling-before': return mac ? '⇧↵' : 'Shift+Enter';
    case 'add-parent': return mac ? '⌘↵' : 'Ctrl+Enter';
    case 'cut': return mac ? '⌘X' : 'Ctrl+X';
    case 'copy': return mac ? '⌘C' : 'Ctrl+C';
    case 'paste': return mac ? '⌘V' : 'Ctrl+V';
    case 'delete': return mac ? '⌫' : 'Del';
    case 'link': return mac ? '⌘K' : 'Ctrl+K';
    case 'labels': return mac ? '⌘L' : 'Ctrl+L';
    case 'drill': return 'F6';
    case 'toggle-collapse': return '/';
  }
}

async function openCanvasPopupMenu(options: { x: number; y: number; items: MindContextMenuItem[] }) {
  if (canvasContextMenuRef.value) {
    return await canvasContextMenuRef.value.open(options);
  }
  return await window.electronAPI.wm.popupMenu(options);
}

function buildQuickMarkerContextSubmenu(hasAnyMarkers: boolean): MindContextMenuItem {
  return {
    id: 'quick-markers',
    label: '标记',
    icon: 'tag',
    submenu: [
      { id: 'marker:level:level1', label: '优先级 P1', imageSrc: getNodeMarkerItem('level:level1')?.src },
      { id: 'marker:level:level2', label: '优先级 P2', imageSrc: getNodeMarkerItem('level:level2')?.src },
      { id: 'marker:level:level3', label: '优先级 P3', imageSrc: getNodeMarkerItem('level:level3')?.src },
      { type: 'separator' },
      { id: 'marker:task:100', label: '通过（已完成）', imageSrc: getNodeMarkerItem('task:100')?.src },
      { id: 'marker:other:error', label: '失败 / 阻塞', imageSrc: getNodeMarkerItem('other:error')?.src },
      { id: 'marker:other:question', label: '待确认（问号）', imageSrc: getNodeMarkerItem('other:question')?.src },
      { id: 'marker:other:ignore', label: '忽略 / 跳过', imageSrc: getNodeMarkerItem('other:ignore')?.src },
      { type: 'separator' },
      { id: 'clear-markers', label: '清除所有标记', icon: 'eraser', enabled: hasAnyMarkers },
    ],
  };
}

async function onCanvasContextMenu(event: MouseEvent) {
  if (performance.now() <= suppressCanvasContextMenuUntil) {
    suppressCanvasContextMenuUntil = 0;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (interactionState.value.mode === 'pointerDownSecondary') {
    resetInteractionToIdle('contextmenu-open');
  }
  const canvas = canvasRef.value;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const screenX = event.clientX - rect.left;
  const screenY = event.clientY - rect.top;
  const markerHit = getMarkerHitAtScreenPoint(screenX, screenY);
  if (markerHit) {
    event.preventDefault();
    event.stopPropagation();
    focusViewportWithoutScroll();
    const action = await openCanvasPopupMenu({
      x: event.clientX,
      y: event.clientY,
      items: [{ id: 'delete-marker', label: '删除标记', icon: 'delete', danger: true }],
    });
    if (action === 'delete-marker') {
      deleteContextMarker(markerHit.markerKey, markerHit.nodeId);
    }
    return;
  }
  const hitImageNodeId = getImageTargetAtScreenPoint(screenX, screenY);
  const selectedImageNodeId = getSelectedImageNodeId();
  if (selectedImageNodeId && hitImageNodeId === selectedImageNodeId) {
    event.preventDefault();
    event.stopPropagation();
    focusViewportWithoutScroll();
    const action = await openCanvasPopupMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { id: 'copy-image', label: '复制图片', icon: 'copy', shortcut: formatContextShortcut('copy') },
        { id: 'save-image-as', label: '另存为图片…', icon: 'download' },
        { id: 'reset-image-size', label: '重置原始尺寸', icon: 'reset' },
        { type: 'separator' },
        { id: 'delete-image', label: '删除图片', icon: 'delete', shortcut: formatContextShortcut('delete'), danger: true },
      ],
    });
    if (action === 'copy-image') {
      await copySelectedImageToClipboard();
    } else if (action === 'save-image-as') {
      await saveSelectedImageAs();
    } else if (action === 'reset-image-size') {
      resetSelectedImageSize();
    } else if (action === 'delete-image') {
      deleteSelectedImage();
    }
    return;
  }
  const hitId = hitTest(screenX, screenY);
  const hitRelationId = hitId ? null : hitTestRelation(screenX, screenY, camera.value);
  if (!hitId) {
    if (hitRelationId) {
      event.preventDefault();
      event.stopPropagation();
      focusViewportWithoutScroll();
      const action = await openCanvasPopupMenu({
        x: event.clientX,
        y: event.clientY,
        items: [{ id: 'delete-relation', label: '删除联系', icon: 'delete', danger: true }],
      });
      if (action === 'delete-relation') {
        setSelectedRelation(hitRelationId, { suppressRender: true });
        executeCommand(createDeleteRelationCommand(hitRelationId));
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    focusViewportWithoutScroll();
    const blankSelectItem = buildBlankSelectionMenuItem();
    const action = await openCanvasPopupMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { id: 'insert-free-topic', label: '插入自由主题', icon: 'plus' },
        { id: 'create-relation-from-blank', label: '连线', icon: 'link' },
        { type: 'separator' },
        { id: 'expand-all', label: '全部展开', icon: 'expand-all' },
        { id: 'collapse-all', label: '全部收起', icon: 'collapse-all' },
        { type: 'separator' },
        { ...blankSelectItem, icon: 'select' },
        { id: 'center-root-topic', label: '前往中心主题', icon: 'center' },
      ],
    });
    if (applyBlankSelectionMenuAction(action)) return;
    if (action === 'insert-free-topic') {
      createFreeRootAtScreenPoint(screenX, screenY);
      return;
    }
    if (action === 'create-relation-from-blank') {
      startRelationDraftWithoutSource();
      return;
    }
    if (action === 'expand-all') {
      await setCollapsedStateForSubtrees(getMainRootContextTargetNodeIds(), false);
      return;
    }
    if (action === 'collapse-all') {
      await setCollapsedStateForSubtrees(getMainRootContextTargetNodeIds(), true);
      return;
    }
    if (action === 'center-root-topic') {
      const rootNodeId = getRootNodeId();
      if (rootNodeId) {
        centerNodeInViewport(rootNodeId);
      }
    }
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  focusViewportWithoutScroll();

  if (!selectedIds.value.has(hitId)) {
    setSingleSelected(hitId);
  }

  const nodes = getMindNodes() ?? {};
  const isRootHit = isRootNode(hitId);
  const selectedNodeIds = Array.from(new Set(getSelectedNodeIds().filter((id) => !!nodes[id])));
  const targetNodeIds = resolveContextMenuTargetNodeIds(hitId);
  const isMultiSelection = selectedNodeIds.length > 1;

  const normalizedNonRoot = normalizeSelectedTargets({ allowRoot: false });
  const deletableTargetIds = normalizedNonRoot.finalTargets.map((target) => target.nodeId);
  const canDeleteOrCut = deletableTargetIds.length > 0;

  const siblingTargetInfos = selectedNodeIds
    .map((nodeId) => getSelectionTargetInfo(nodes, nodeId))
    .filter((value): value is NonNullable<typeof value> => !!value && value.parentId != null && !isSummaryNode(nodes[value.nodeId]))
    .sort(compareSelectionTargetInfo);
  const siblingTargetIds = siblingTargetInfos.map((info) => info.nodeId);
  const canAddSibling = siblingTargetIds.length > 0;

  const addParentTargets = normalizedNonRoot.finalTargets.filter(
    (target) => target.parentId != null && !isSummaryNode(nodes[target.nodeId])
  );
  const canAddParent = addParentTargets.length > 0;

  const canPaste = await hasContextMenuPasteContent();
  const hasCopiedStyle = copiedNodeStylePayload.value !== null;
  const hasAnyMarkers = selectedNodeIds.some((nodeId) => {
    const node = nodes[nodeId];
    return Array.isArray(node?.markers) && node.markers.length > 0;
  });
  const expandableTargets = selectedNodeIds.filter((nodeId) => {
    const node = nodes[nodeId];
    return Array.isArray(node?.children) && node.children.length > 0;
  });
  const clickedNode = nodes[hitId];
  const shouldExpandSingleBranch = expandableTargets.length > 0 && (
    Array.isArray(clickedNode?.children) && clickedNode.children.length > 0
      ? !!clickedNode.collapsed
      : expandableTargets.some((nodeId) => !!nodes[nodeId]?.collapsed)
  );

  const secrecyMenuRaw = isRootHit && !isMultiSelection ? buildRootSecrecyMenuItem(hitId) : null;
  const secrecyMenuItem: MindContextMenuItem | null = secrecyMenuRaw
    ? { ...secrecyMenuRaw, icon: 'shield' }
    : null;
  const relationMenuItem: MindContextMenuItem | null = !isMultiSelection && canStartRelationFromNode(hitId)
    ? { id: 'create-relation', label: '联系', icon: 'link' }
    : null;
  const summaryMenuItem: MindContextMenuItem | null = canCreateSummaryFromCurrentSelection(hitId)
    ? { id: 'create-summary', label: '概要', icon: 'summary' }
    : null;
  const boundaryMenuItem: MindContextMenuItem | null = resolveBoundaryCreationCandidate()
    ? { id: 'create-boundary', label: '外框', icon: 'boundary' }
    : null;

  const isCurrentDrillRoot = drillDownRootId.value === hitId;
  const canDrillDownHit =
    !isMultiSelection &&
    (isCurrentDrillRoot || !isRootHit || (getActiveMind(props.doc)?.roots?.length ?? 0) > 1);
  const clickedHasNote = !isMultiSelection && hasNodeNote(clickedNode);
  const clickedHasLink = !isMultiSelection && hasNodeHref(clickedNode);

  const menuItems: MindContextMenuItem[] = [
    ...(!isMultiSelection
      ? [{ id: 'edit-text', label: '编辑文本', icon: 'edit' as const, shortcut: formatContextShortcut('space') }]
      : []),
    { id: 'add-child', label: '新增子主题', icon: 'add-child', shortcut: formatContextShortcut('tab') },
    { id: 'add-sibling', label: '新增同级主题', icon: 'add-sibling', shortcut: formatContextShortcut('enter'), enabled: canAddSibling },
    ...(!isMultiSelection
      ? [{
          id: 'add-sibling-before',
          label: '上方插入同级主题',
          icon: 'add-sibling-before' as const,
          shortcut: formatContextShortcut('add-sibling-before'),
          enabled: canAddSibling,
        }]
      : []),
    { id: 'add-parent', label: '插入父主题', icon: 'add-parent', shortcut: formatContextShortcut('add-parent'), enabled: canAddParent },
    { type: 'separator' },
    { id: 'cut-nodes', label: '剪切', icon: 'cut', shortcut: formatContextShortcut('cut'), enabled: canDeleteOrCut },
    { id: 'copy-nodes', label: '复制', icon: 'copy', shortcut: formatContextShortcut('copy') },
    { id: 'paste-nodes', label: '粘贴', icon: 'paste', shortcut: formatContextShortcut('paste'), enabled: canPaste },
    { id: 'copy-branch-image', label: '复制分支为图片', icon: 'image' },
    ...(!isMultiSelection
      ? [
          {
            id: 'export-branch-menu',
            label: '导出此分支…',
            icon: 'download' as const,
            submenu: [
              { id: 'export-branch-png', label: '导出为 PNG 图片', icon: 'image' as const },
              { id: 'export-branch-svg', label: '导出为 SVG 矢量图', icon: 'download' as const },
              { id: 'export-branch-pdf', label: '导出为 PDF 文档', icon: 'download' as const },
              { type: 'separator' as const },
              { id: 'export-branch-xmind', label: '导出为 XMind', icon: 'download' as const },
              { id: 'export-branch-markdown', label: '导出为 Markdown', icon: 'note' as const },
            ],
          },
          { type: 'separator' as const },
          { id: 'insert-local-image', label: '插入本地图片…', icon: 'upload' as const },
          {
            id: 'edit-note',
            label: clickedHasNote ? '编辑备注' : '添加备注',
            icon: 'note' as const,
          },
          {
            id: 'edit-link',
            label: clickedHasLink ? '编辑超链接' : '添加超链接',
            icon: 'external-link' as const,
            shortcut: formatContextShortcut('link'),
          },
          {
            id: 'edit-labels',
            label: '管理自由标签…',
            icon: 'tags' as const,
            shortcut: formatContextShortcut('labels'),
          },
        ]
      : []),
    { type: 'separator' },
    {
      id: 'node-style',
      label: '样式',
      icon: 'palette',
      submenu: [
        { id: 'copy-style', label: '复制样式', icon: 'copy' },
        { id: 'paste-style', label: '粘贴样式', icon: 'paintbrush', enabled: hasCopiedStyle },
        { type: 'separator' },
        { id: 'reset-style', label: '重置样式', icon: 'reset' },
      ],
    },
    buildQuickMarkerContextSubmenu(hasAnyMarkers),
    ...(secrecyMenuItem ? [secrecyMenuItem] : []),
    ...(relationMenuItem ? [relationMenuItem] : []),
    ...(summaryMenuItem ? [summaryMenuItem] : []),
    ...(boundaryMenuItem ? [boundaryMenuItem] : []),
    { type: 'separator' },
    ...(canDrillDownHit
      ? [{
          id: 'toggle-drill-down',
          label: isCurrentDrillRoot ? '退出下钻（返回全景）' : '仅显示此分支',
          icon: 'drill' as const,
          shortcut: formatContextShortcut('drill'),
        }]
      : []),
    ...(expandableTargets.length > 0
      ? [{
          id: shouldExpandSingleBranch ? 'expand-branch-single' : 'collapse-branch-single',
          label: shouldExpandSingleBranch ? '展开当前分支' : '收起当前分支',
          icon: shouldExpandSingleBranch ? ('expand-single' as const) : ('collapse-single' as const),
          shortcut: formatContextShortcut('toggle-collapse'),
        }]
      : []),
    { id: 'expand-all', label: '全部展开', icon: 'expand-all' },
    { id: 'collapse-all', label: '全部收起', icon: 'collapse-all' },
    { type: 'separator' },
    {
      id: 'delete-nodes',
      label: deletableTargetIds.length > 1 ? `删除 (${deletableTargetIds.length})` : '删除',
      icon: 'delete',
      shortcut: formatContextShortcut('delete'),
      enabled: canDeleteOrCut,
      danger: true,
    },
  ];

  const action = await openCanvasPopupMenu({
    x: event.clientX,
    y: event.clientY,
    items: menuItems,
  });

  if (!action) return;
  if (applyBlankSelectionMenuAction(action)) return;
  if (action === 'edit-text') {
    startEditing(hitId, { mode: 'append', caretPlacement: 'end' });
    return;
  }
  if (action === 'add-child') {
    executeCommand(
      selectedNodeIds.length >= 2
        ? createBatchAddChildSelectionCommand(selectedNodeIds)
        : createAddChildCommand(hitId)
    );
    return;
  }
  if (action === 'add-sibling') {
    if (!canAddSibling) return;
    executeCommand(
      siblingTargetIds.length >= 2
        ? createBatchAddSiblingSelectionCommand(siblingTargetIds)
        : createAddSiblingCommand(siblingTargetIds[0])
    );
    return;
  }
  if (action === 'add-sibling-before') {
    if (!canAddSibling) return;
    executeCommand(createAddSiblingBeforeCommand(siblingTargetIds[0]));
    return;
  }
  if (action === 'add-parent') {
    if (!canAddParent) return;
    executeCommand(createBatchAddParentSelectionCommand(addParentTargets));
    return;
  }
  if (action === 'cut-nodes') {
    if (!canDeleteOrCut) return;
    setFilteredOutDescendantsCount(normalizedNonRoot.filteredOutDescendantsCount);
    performCopy(deletableTargetIds);
    const clipboardState = getInternalClipboard();
    if (clipboardState.type !== 'empty') {
      void syncClipboardStateToSystemClipboard(clipboardState);
    }
    stopEditingSession();
    executeCommand(
      deletableTargetIds.length === 1
        ? createCutCommand(deletableTargetIds[0])
        : createBatchCutSelectionCommand(deletableTargetIds)
    );
    return;
  }
  if (action === 'copy-nodes') {
    performCopy(targetNodeIds);
    const clipboardState = getInternalClipboard();
    if (clipboardState.type !== 'empty') {
      void syncClipboardStateToSystemClipboard(clipboardState);
    }
    return;
  }
  if (action === 'paste-nodes') {
    await pasteFromContextMenu(getPasteTargetNodeIds());
    return;
  }
  if (action === 'copy-branch-image') {
    await copyBranchAsImage(hitId);
    return;
  }
  if (action === 'export-branch-png') {
    await exportBranchAs(hitId, 'png');
    return;
  }
  if (action === 'export-branch-svg') {
    await exportBranchAs(hitId, 'svg');
    return;
  }
  if (action === 'export-branch-pdf') {
    await exportBranchAs(hitId, 'pdf');
    return;
  }
  if (action === 'export-branch-xmind') {
    await exportBranchAs(hitId, 'xmind');
    return;
  }
  if (action === 'export-branch-markdown') {
    await exportBranchAs(hitId, 'markdown');
    return;
  }
  if (action === 'insert-local-image') {
    triggerLocalImagePicker([hitId]);
    return;
  }
  if (action === 'edit-note') {
    openAccessoryPopoverForNode(hitId, 'note', { x: event.clientX, y: event.clientY });
    return;
  }
  if (action === 'edit-link') {
    openAccessoryPopoverForNode(hitId, 'link', { x: event.clientX, y: event.clientY });
    return;
  }
  if (action === 'edit-labels') {
    openLabelPopoverForNode(hitId, { x: event.clientX, y: event.clientY });
    return;
  }
  if (action === 'toggle-drill-down') {
    if (drillDownRootId.value === hitId) {
      exitDrillDown();
    } else {
      enterDrillDown(hitId);
    }
    return;
  }
  if (action === 'copy-style') {
    copyNodeStyleFrom(hitId);
    return;
  }
  if (action === 'paste-style') {
    pasteCopiedNodeStyleTo(selectedNodeIds);
    return;
  }
  if (action === 'reset-style') {
    resetNodeStyleFor(selectedNodeIds);
    return;
  }
  if (typeof action === 'string' && action.startsWith('marker:')) {
    const markerKey = action.slice('marker:'.length);
    if (markerKey) await applyMarkerToSelectedNodes(markerKey);
    return;
  }
  if (action === 'clear-markers') {
    await clearSelectedNodeMarkers();
    return;
  }
  if (typeof action === 'string' && action.startsWith('secrecy-')) {
    applyRootSecrecyAction(hitId, action);
    return;
  }
  if (action === 'create-summary') {
    createSummaryFromCurrentSelection();
    return;
  }
  if (action === 'create-boundary') {
    createBoundaryFromCurrentSelection();
    return;
  }
  if (action === 'create-relation') {
    startRelationDraftFromNode(hitId);
    return;
  }
  if (action === 'expand-branch-single') {
    executeCommand(createCollapsedStateCommand(expandableTargets, false, {
      name: 'ExpandBranchSingleCommand',
      recursive: false,
    }));
    return;
  }
  if (action === 'collapse-branch-single') {
    executeCommand(createCollapsedStateCommand(expandableTargets, true, {
      name: 'CollapseBranchSingleCommand',
      recursive: false,
    }));
    return;
  }
  if (action === 'expand-all') {
    await setCollapsedStateForSubtrees(targetNodeIds, false);
    return;
  }
  if (action === 'collapse-all') {
    await setCollapsedStateForSubtrees(targetNodeIds, true);
    return;
  }
  if (action === 'delete-nodes') {
    if (!canDeleteOrCut) return;
    setFilteredOutDescendantsCount(normalizedNonRoot.filteredOutDescendantsCount);
    stopEditingSession();
    executeCommand(
      deletableTargetIds.length === 1
        ? createDeleteCommand(deletableTargetIds[0])
        : createBatchDeleteSelectionCommand(deletableTargetIds)
    );
  }
}

function onCanvasPointerMove(event: PointerEvent) {
  const screenPoint = getPointerScreenPoint(event);
  if (!screenPoint) return;

  if (relationDraft.value.active) {
    const nextHoverTargetNodeId = hitTest(screenPoint.x, screenPoint.y);
    relationDraft.value = {
      ...relationDraft.value,
      hoverTargetNodeId:
        nextHoverTargetNodeId &&
        (relationDraft.value.stage === 'source' || nextHoverTargetNodeId !== relationDraft.value.fromNodeId)
          ? nextHoverTargetNodeId
          : null,
      cursorScreenX: screenPoint.x,
      cursorScreenY: screenPoint.y,
    };
    hoverRelationId.value = null;
    hoverNodeId.value = relationDraft.value.hoverTargetNodeId;
    requestRender();
    return;
  }

  if (relationHandleDrag.value && relationHandleDrag.value.pointerId === event.pointerId) {
    const drag = relationHandleDrag.value;
    const rel = findRelationById(drag.relationId);
    if (rel) {
      const worldPt = screenToWorld(camera.value, screenPoint.x, screenPoint.y);
      if (drag.handle === 'cp1') {
        rel.cp1Offset = {
          dx: Math.round((worldPt.x - drag.startPoint.x) * 10) / 10,
          dy: Math.round((worldPt.y - drag.startPoint.y) * 10) / 10,
        };
      } else {
        rel.cp2Offset = {
          dx: Math.round((worldPt.x - drag.endPoint.x) * 10) / 10,
          dy: Math.round((worldPt.y - drag.endPoint.y) * 10) / 10,
        };
      }
      rebuildRelationCache(props.doc, worldBoxes.value);
      requestRender();
    }
    return;
  }

  if (summaryHandleDrag.value && summaryHandleDrag.value.pointerId === event.pointerId) {
    const drag = summaryHandleDrag.value;
    const nodes = getMindNodes();
    if (nodes) {
      const worldPt = screenToWorld(camera.value, screenPoint.x, screenPoint.y);
      const targetIndex = resolveSummaryRangeIndexForWorldY(nodes, worldBoxes.value, drag.parentId, worldPt.y);
      const parentNode = nodes[drag.parentId];
      if (targetIndex != null && parentNode) {
        const nextStart = drag.handle === 'start' ? Math.min(targetIndex, drag.currentEnd) : drag.currentStart;
        const nextEnd = drag.handle === 'end' ? Math.max(targetIndex, drag.currentStart) : drag.currentEnd;
        if (nextStart !== drag.currentStart || nextEnd !== drag.currentEnd) {
          drag.currentStart = nextStart;
          drag.currentEnd = nextEnd;
          const updated = getNodeSummaries(parentNode).map((item) =>
            item.id === drag.summaryId ? { ...item, startIndex: nextStart, endIndex: nextEnd } : item
          );
          setNodeSummaries(parentNode, updated);
          void redrawAllInternal('summary-range-drag-preview', { restoreViewport: false, forceFullEdgeRebuild: true });
        }
      }
    }
    return;
  }

  if (nodeWidthInteraction.value?.resizing && nodeWidthInteraction.value.pointerId === event.pointerId) {
    updateNodeWidthCursor(screenPoint.x, screenPoint.y);
    updateNodeWidthResizePreview(screenPoint.x, screenPoint.y);
    return;
  }

  if (imageInteraction.value?.resizing && imageInteraction.value.pointerId === event.pointerId) {
    updateImageCursor(screenPoint.x, screenPoint.y);
    updateImageResizePreview(screenPoint.x, screenPoint.y);
    return;
  }

  if (interactionState.value.pointerId == null || event.pointerId !== interactionState.value.pointerId) {
    if (selectedRelationId.value && !allRelationsSelected.value) {
      if (hitTestRelationControlHandle(screenPoint.x, screenPoint.y, camera.value, selectedRelationId.value)) {
        setCanvasCursor('grab');
        return;
      }
    }
    if (selectedIds.value.size === 1) {
      const singleSelectedId = getPrimarySelectedId();
      const nodes = getMindNodes();
      if (singleSelectedId && nodes && isSummaryNode(nodes[singleSelectedId])) {
        const worldPt = screenToWorld(camera.value, screenPoint.x, screenPoint.y);
        const tolWorld = 10 / Math.max(camera.value.scale, 0.0001);
        if (hitTestSummaryBracketHandle(nodes, worldBoxes.value, singleSelectedId, worldPt.x, worldPt.y, tolWorld)) {
          setCanvasCursor('ns-resize');
          return;
        }
      }
    }
    updateHoverFromScreenPoint(screenPoint.x, screenPoint.y);
    if (collapseTagHoverNodeId.value || hoveredAccessory.value) setCanvasCursor('pointer');
    else if (hoverRelationId.value || hoverBoundaryId.value) setCanvasCursor('pointer');
    else {
      const nodeWidthTarget = getPrimarySelectedNodeWidthTarget(screenPoint.x, screenPoint.y);
      if (nodeWidthTarget) {
        updateNodeWidthHover(screenPoint.x, screenPoint.y);
      } else {
        updateNodeWidthHover(-1, -1);
        updateImageHover(screenPoint.x, screenPoint.y);
      }
    }
    return;
  }

  if (!isActiveInteractionButtonPressed(event) && interactionState.value.mode !== 'idle') {
    finalizeInteraction('buttonsReleasedFallback', {
      commitDrag: interactionState.value.mode === 'draggingNodes',
      eventSource: 'canvas',
    });
    return;
  }

  const previousLastScreenX = interactionState.value.lastScreenX;
  const previousLastScreenY = interactionState.value.lastScreenY;
  const worldPoint = screenToWorld(camera.value, screenPoint.x, screenPoint.y);
  setInteractionState({
    lastScreenX: screenPoint.x,
    lastScreenY: screenPoint.y,
    lastWorldX: worldPoint.x,
    lastWorldY: worldPoint.y,
  });

  const dx = screenPoint.x - interactionState.value.downScreenX;
  const dy = screenPoint.y - interactionState.value.downScreenY;
  const distance = Math.hypot(dx, dy);

  if (interactionState.value.mode === 'pointerDownBlank') {
    if (distance >= MARQUEE_START_THRESHOLD_PX) {
      startMarqueeFromInteraction(screenPoint.x, screenPoint.y);
      updateMarqueeSelection({ x: screenPoint.x, y: screenPoint.y });
    }
    return;
  }

  if (interactionState.value.mode === 'pointerDownSecondary') {
    if (distance >= DRAG_START_THRESHOLD_PX) {
      beginCanvasPanning(screenPoint.x, screenPoint.y);
    }
    return;
  }

  if (interactionState.value.mode === 'pointerDownOnNode') {
    if (distance >= DRAG_START_THRESHOLD_PX) {
      beginDragging(screenPoint.x, screenPoint.y);
    }
    return;
  }

  if (interactionState.value.mode === 'marqueeSelecting') {
    updateMarqueeSelection({ x: screenPoint.x, y: screenPoint.y });
    return;
  }

  if (interactionState.value.mode === 'panningCanvas') {
    panCanvasFromPointerDelta(screenPoint.x - previousLastScreenX, screenPoint.y - previousLastScreenY);
    return;
  }

  if (interactionState.value.mode === 'draggingNodes') {
    setCanvasCursor('grabbing');
    if (dragState.value.dragKind === 'free-root') updateFreeRootDragPreview(screenPoint.x, screenPoint.y);
    else updateDragDropTarget(screenPoint.x, screenPoint.y);
    return;
  }

  updateHoverFromScreenPoint(screenPoint.x, screenPoint.y);
  if (collapseTagHoverNodeId.value || hoveredAccessory.value) setCanvasCursor('pointer');
  else if (hoverRelationId.value) setCanvasCursor('pointer');
  else updateImageHover(screenPoint.x, screenPoint.y);
}

function onCanvasPointerLeave() {
  let imageHoverChanged = false;
  let nodeWidthHoverChanged = false;
  const hadHoveredAccessory = hoveredAccessory.value !== null;
  hoveredAccessory.value = null;
  scheduleCollapseTagHide();
  setCanvasCursor('');
  if (imageInteraction.value?.hovered && !imageInteraction.value.resizing) {
    imageInteraction.value = { ...imageInteraction.value, hovered: false };
    imageHoverChanged = true;
  }
  if (nodeWidthInteraction.value?.hovered && !nodeWidthInteraction.value.resizing) {
    nodeWidthInteraction.value = { ...nodeWidthInteraction.value, hovered: false, handle: null };
    nodeWidthHoverChanged = true;
  }
  if (interactionState.value.mode !== 'idle' && interactionState.value.pointerId != null) {
    const canvas = canvasRef.value;
    const hasCapture = canvas?.hasPointerCapture?.(interactionState.value.pointerId) ?? false;
    if (!hasCapture) {
      cancelInteraction('pointerleave-without-capture');
      return;
    }
  }
  if (hoverNodeId.value || hadHoveredAccessory) {
    hoverNodeId.value = null;
    hoverRelationId.value = null;
    collapseTagHoverNodeId.value = null;
    requestRender();
    return;
  }
  if (hoverRelationId.value) {
    hoverRelationId.value = null;
    requestRender();
    return;
  }
  if (collapseTagHoverNodeId.value) {
    collapseTagHoverNodeId.value = null;
    requestRender();
    return;
  }
  if (imageHoverChanged || nodeWidthHoverChanged) requestRender();
}

function onCanvasPointerUp(event: PointerEvent) {
  if (relationHandleDrag.value && relationHandleDrag.value.pointerId === event.pointerId) {
    finishRelationHandleDrag(true);
    return;
  }
  if (summaryHandleDrag.value && summaryHandleDrag.value.pointerId === event.pointerId) {
    finishSummaryHandleDrag(true);
    return;
  }
  if (nodeWidthInteraction.value?.resizing && nodeWidthInteraction.value.pointerId === event.pointerId) {
    finishNodeWidthResize(true, 'node-width-pointerup');
    return;
  }
  if (imageInteraction.value?.resizing && imageInteraction.value.pointerId === event.pointerId) {
    finishImageResize(true, 'image-pointerup');
    return;
  }
  if (interactionState.value.pointerId == null || event.pointerId !== interactionState.value.pointerId) return;
  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-pointerup-canvas]', {
      pointerId: event.pointerId,
      mode: interactionState.value.mode,
    });
  }
  syncDragPreviewToReleasePoint(event);
  finalizeInteraction('pointerup', { commitDrag: true, eventSource: 'canvas' });
}

function onCanvasPointerCancel(event: PointerEvent) {
  if (relationHandleDrag.value && relationHandleDrag.value.pointerId === event.pointerId) {
    finishRelationHandleDrag(false);
    return;
  }
  if (summaryHandleDrag.value && summaryHandleDrag.value.pointerId === event.pointerId) {
    finishSummaryHandleDrag(false);
    return;
  }
  if (nodeWidthInteraction.value?.resizing && nodeWidthInteraction.value.pointerId === event.pointerId) {
    finishNodeWidthResize(false, 'node-width-pointercancel');
    return;
  }
  if (imageInteraction.value?.resizing && imageInteraction.value.pointerId === event.pointerId) {
    finishImageResize(false, 'image-pointercancel');
    return;
  }
  if (interactionState.value.pointerId != null && event.pointerId === interactionState.value.pointerId) {
    finalizeInteraction('pointercancel', { commitDrag: false, eventSource: 'canvas' });
  }
}

function onCanvasLostPointerCapture(event: PointerEvent) {
  if (relationHandleDrag.value && relationHandleDrag.value.pointerId === event.pointerId) {
    finishRelationHandleDrag(false);
    return;
  }
  if (summaryHandleDrag.value && summaryHandleDrag.value.pointerId === event.pointerId) {
    finishSummaryHandleDrag(false);
    return;
  }
  if (nodeWidthInteraction.value?.resizing && nodeWidthInteraction.value.pointerId === event.pointerId) {
    finishNodeWidthResize(false, 'node-width-lostpointercapture');
    return;
  }
  if (imageInteraction.value?.resizing && imageInteraction.value.pointerId === event.pointerId) {
    finishImageResize(false, 'image-lostpointercapture');
    return;
  }
  if (interactionState.value.pointerId != null && event.pointerId === interactionState.value.pointerId && interactionState.value.mode !== 'idle') {
    finalizeInteraction('lostpointercapture', { commitDrag: false, eventSource: 'canvas' });
  }
}

function onGlobalPointerUp(event: PointerEvent) {
  if (nodeWidthInteraction.value?.resizing && nodeWidthInteraction.value.pointerId === event.pointerId) {
    finishNodeWidthResize(true, 'node-width-global-pointerup');
    return;
  }
  if (imageInteraction.value?.resizing && imageInteraction.value.pointerId === event.pointerId) {
    finishImageResize(true, 'image-global-pointerup');
    return;
  }
  if (interactionState.value.pointerId == null || event.pointerId !== interactionState.value.pointerId) return;
  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-pointerup-global]', {
      pointerId: event.pointerId,
      mode: interactionState.value.mode,
    });
  }
  syncDragPreviewToReleasePoint(event);
  finalizeInteraction('global-pointerup', { commitDrag: true, eventSource: 'global' });
}

function onGlobalPointerCancel(event: PointerEvent) {
  if (nodeWidthInteraction.value?.resizing && nodeWidthInteraction.value.pointerId === event.pointerId) {
    finishNodeWidthResize(false, 'node-width-global-pointercancel');
    return;
  }
  if (imageInteraction.value?.resizing && imageInteraction.value.pointerId === event.pointerId) {
    finishImageResize(false, 'image-global-pointercancel');
    return;
  }
  if (interactionState.value.pointerId == null || event.pointerId !== interactionState.value.pointerId) return;
  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-pointercancel-global]', {
      pointerId: event.pointerId,
      mode: interactionState.value.mode,
    });
  }
  finalizeInteraction('global-pointercancel', { commitDrag: false, eventSource: 'global' });
}

function onGlobalMouseUp(event: MouseEvent) {
  if (nodeWidthInteraction.value?.resizing) {
    finishNodeWidthResize(true, 'node-width-global-mouseup');
    return;
  }
  if (imageInteraction.value?.resizing) {
    finishImageResize(true, 'image-global-mouseup');
    return;
  }
  if (interactionState.value.mode !== 'draggingNodes' && interactionState.value.mode !== 'panningCanvas') return;
  if (DEBUG_CANVAS_OVERLAY) {
    console.debug('[mind-mouseup-global-fallback]', {
      button: event.button,
      mode: interactionState.value.mode,
      pointerId: interactionState.value.pointerId,
    });
  }
  syncDragPreviewToReleasePoint(event);
  finalizeInteraction('global-mouseup-fallback', { commitDrag: true, eventSource: 'global' });
}

function onWindowBlur() {
  if (nodeWidthInteraction.value?.resizing) {
    finishNodeWidthResize(false, 'node-width-window-blur');
  }
  if (imageInteraction.value?.resizing) {
    finishImageResize(false, 'image-window-blur');
  }
  if (interactionState.value.mode === 'idle') return;
  finalizeInteraction('window-blur', { commitDrag: false, eventSource: 'system' });
}

function onVisibilityChange() {
  if (document.visibilityState !== 'hidden') return;
  if (nodeWidthInteraction.value?.resizing) {
    finishNodeWidthResize(false, 'node-width-visibilitychange-hidden');
  }
  if (imageInteraction.value?.resizing) {
    finishImageResize(false, 'image-visibilitychange-hidden');
  }
  if (interactionState.value.mode === 'idle') return;
  finalizeInteraction('visibilitychange-hidden', { commitDrag: false, eventSource: 'system' });
}

function readFileAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
}

function loadImageMetadata(src: string) {
  return new Promise<{ naturalWidth: number; naturalHeight: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight });
    image.onerror = reject;
    image.src = src;
  });
}

async function createPastedNodeImage(file: File): Promise<MindNodeImage> {
  const src = await readFileAsDataUrl(file);
  const { naturalWidth, naturalHeight } = await loadImageMetadata(src);
  const initialWidth = Math.min(naturalWidth, 320);
  const size = clampImageSize({
    w: initialWidth,
    h: naturalWidth > 0 ? Math.round(naturalHeight * (initialWidth / naturalWidth)) : 0,
  });
  return {
    src,
    mime: file.type,
    width: size.w,
    height: size.h,
    naturalWidth,
    naturalHeight,
  };
}

async function onWindowPaste(event: ClipboardEvent) {
  const selectedNodeId = getPrimarySelectedId();
  const pasteTargetNodeIds = getPasteTargetNodeIds();
  const clipboardData = event.clipboardData;
  const items = Array.from(clipboardData?.items ?? []);
  const clipboardEventNodeState = parseClipboardNodePayload(clipboardData);
  const editingTextActive = isTextEditingActive(event.target);
  const imageItem = items.find((item) => item.type.startsWith('image/'));
  const plainText = clipboardData?.getData('text/plain') ?? '';
  const electronNodeState = clipboardEventNodeState || imageItem ? null : await readElectronNodeClipboardPayload();
  const normalizedPlainText = plainText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const internalState = getInternalClipboard();
  const internalFallbackState =
    !clipboardEventNodeState &&
    !electronNodeState &&
    !imageItem &&
    internalState.type !== 'empty' &&
    normalizedPlainText.length > 0 &&
    normalizedPlainText ===
      (lastCopiedNodeClipboardPlainText ?? getNodeClipboardSystemText(internalState))
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
      ? internalState
      : null;
  const nodeClipboardState = clipboardEventNodeState ?? electronNodeState ?? internalFallbackState;
  if (nodeClipboardState && pasteTargetNodeIds.length && !editingTextActive) {
    event.preventDefault();
    event.stopPropagation();
    setInternalClipboard(nodeClipboardState);
    executeCommand(
      nodeClipboardState.type === 'multi-subtree'
        ? createMultiTargetBatchPasteCommand(pasteTargetNodeIds, nodeClipboardState)
        : createMultiTargetPasteCommand(pasteTargetNodeIds)
    );
    return;
  }
  if (imageItem && pasteTargetNodeIds.length) {
    event.preventDefault();
    event.stopPropagation();
    const file = imageItem.getAsFile();
    if (!file) return;
    if (editingSession.value && pasteTargetNodeIds.includes(editingSession.value.nodeId)) {
      stopEditingSession();
    }
    const afterImage = await createPastedNodeImage(file);
    executeCommand(
      createCommandSequence(
        'MultiTargetPasteImageCommand',
        pasteTargetNodeIds.map((targetNodeId) => {
          const node = getNodeById(targetNodeId);
          if (!node) return null;
          return createSetNodeImageCommand(
            {
              getNodes: getMindNodes,
              setSelection,
              applyMutation: applyDocumentMutation,
            },
            {
              nodeId: targetNodeId,
              beforeImage: cloneNodeImage(getNodeImage(node)),
              afterImage: cloneNodeImage(afterImage),
              previousSelection: snapshotSelection(),
              nextSelection: { ids: [targetNodeId], primaryId: targetNodeId },
            }
          );
        })
      )
    );
    return;
  }

  if (editingTextActive) return;
  if (!selectedNodeId) return;
  const lines = parseIndentedPasteTextLines(plainText);
  if (!lines.length) return;
  event.preventDefault();
  event.stopPropagation();
  executeCommand(createMultiTargetPasteTextLinesCommand(pasteTargetNodeIds, lines));
}

async function handleBeforeCloseRequest(key: string, options: { forceSaveBeforeClose?: boolean; discardChanges?: boolean } = {}) {
  if (isSaving.value) {
    await window.electronAPI.wm.closeResponse({ key, allow: false });
    return;
  }
  if (options.discardChanges === true) {
    await window.electronAPI.wm.closeResponse({ key, allow: true });
    return;
  }
  if (options.forceSaveBeforeClose === true) {
    const saved = await saveDocument();
    await window.electronAPI.wm.closeResponse({ key, allow: saved });
    return;
  }
  if (!shouldConfirmClose.value) {
    await window.electronAPI.wm.closeResponse({ key, allow: true });
    return;
  }
  closeDialogState.value = {
    visible: true,
    key,
    submitting: false,
  };
}

async function requestDocumentClose() {
  if (isSaving.value) return false;
  if (!shouldConfirmClose.value) return true;
  if (pendingDocumentCloseResolver) return false;
  return await new Promise<boolean>((resolve) => {
    pendingDocumentCloseResolver = resolve;
    closeDialogState.value = {
      visible: true,
      key: null,
      submitting: false,
    };
  });
}

async function resolveCloseDialog(allow: boolean) {
  const key = closeDialogState.value.key;
  const documentResolver = pendingDocumentCloseResolver;
  pendingDocumentCloseResolver = null;
  closeDialogState.value = {
    visible: false,
    key: null,
    submitting: false,
  };
  if (documentResolver) {
    documentResolver(allow);
    return;
  }
  if (!key) return;
  await window.electronAPI.wm.closeResponse({ key, allow });
}

async function onCloseDialogCancel() {
  await resolveCloseDialog(false);
}

async function onCloseDialogDiscard() {
  await resolveCloseDialog(true);
}

async function onCloseDialogSave() {
  const key = closeDialogState.value.key;
  if ((!key && !pendingDocumentCloseResolver) || closeDialogState.value.submitting || isSaving.value) return;
  closeDialogState.value = {
    ...closeDialogState.value,
    submitting: true,
  };
  const saved = await saveDocument();
  if (saved) {
    await resolveCloseDialog(true);
    return;
  }
  closeDialogState.value = {
    ...closeDialogState.value,
    submitting: false,
  };
}

function onWindowKeyDown(event: KeyboardEvent) {
  if (shortcutsModalVisible.value && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    shortcutsModalVisible.value = false;
    return;
  }
  if (accessoryPopover.value.visible && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeAccessoryPopover();
    return;
  }
  if (imagePreviewState.value.visible && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeImagePreview();
    return;
  }
  if (closeDialogState.value.visible && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    void onCloseDialogCancel();
    return;
  }
  if (isMindAiInteractionLocked.value) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (nodeWidthInteraction.value?.resizing && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    finishNodeWidthResize(false, 'node-width-escape');
    return;
  }
  if (imageInteraction.value?.resizing && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    finishImageResize(false, 'image-escape');
    return;
  }
  if (interactionState.value.mode === 'draggingNodes' && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    cancelInteraction('escape');
    return;
  }
  if (relationDraft.value.active && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    clearRelationDraft();
    return;
  }
  const lowerKey = event.key.toLowerCase();
  const isModifierPressed = event.metaKey || event.ctrlKey;
  const isSaveShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 's';
  const isSaveAsShortcut = isModifierPressed && !event.altKey && event.shiftKey && lowerKey === 's';
  const isToggleSearchPanelShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'f';
  const isToggleFormatPanelShortcut =
    isModifierPressed && !event.altKey && !event.shiftKey && (event.key === '.' || event.code === 'Period');
  const isToggleOutlinerShortcut =
    isModifierPressed && !event.altKey && event.shiftKey && lowerKey === 'o';
  const isToggleShortcutsModShortcut =
    isModifierPressed && !event.altKey && !event.shiftKey && (event.key === '/' || event.code === 'Slash');
  const isCenterOnRootShortcut = isModifierPressed && !event.altKey && !event.shiftKey && (event.key === '0' || event.code === 'Digit0');
  const isFitToCanvasShortcut = isModifierPressed && !event.altKey && event.shiftKey && (event.key === '0' || event.code === 'Digit0');
  const isBoldShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'b';
  const isItalicShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'i';
  const isUnderlineShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'u';
  const isStrikeShortcut = isModifierPressed && !event.altKey && event.shiftKey && lowerKey === 'x';
  if (isSaveShortcut) {
    event.preventDefault();
    event.stopPropagation();
    void saveDocument();
    return;
  }
  if (isSaveAsShortcut) {
    event.preventDefault();
    event.stopPropagation();
    void saveDocumentAs();
    return;
  }
  if (isToggleSearchPanelShortcut) {
    event.preventDefault();
    event.stopPropagation();
    emit('toggleSearchPanel');
    return;
  }
  if (isToggleFormatPanelShortcut) {
    event.preventDefault();
    event.stopPropagation();
    emit('toggleFormatPanel');
    return;
  }
  if (isToggleOutlinerShortcut) {
    event.preventDefault();
    event.stopPropagation();
    toggleViewMode();
    return;
  }
  if (isToggleShortcutsModShortcut) {
    event.preventDefault();
    event.stopPropagation();
    toggleShortcutsModal();
    return;
  }
  if (isStrikeShortcut && editingSession.value) {
    event.preventDefault();
    event.stopPropagation();
    void onTextToggleClick('strike');
    return;
  }
  if (isCenterOnRootShortcut) {
    event.preventDefault();
    event.stopPropagation();
    centerOnRoot();
    return;
  }
  if (isFitToCanvasShortcut) {
    event.preventDefault();
    event.stopPropagation();
    fitToCanvas();
    return;
  }
  if (editingSession.value && !isTextEditingActive(event.target)) {
    return;
  }
  if (interactionState.value.mode === 'pointerDownOnNode') {
    finalizeInteraction('keyboard-settle-before-shortcut', { commitDrag: false, eventSource: 'system' });
  }
  if (event.isComposing || isTextEditingActive(event.target)) {
    return;
  }
  if (accessoryPopover.value.visible || labelPopover.value.visible) {
    return;
  }

  const isHelpQuestionShortcut = !isModifierPressed && !event.altKey && event.key === '?';
  if (isHelpQuestionShortcut) {
    event.preventDefault();
    event.stopPropagation();
    toggleShortcutsModal();
    return;
  }
  if (shortcutsModalVisible.value) {
    return;
  }

  const isUndoShortcut = isModifierPressed && !event.altKey && lowerKey === 'z' && !event.shiftKey;
  const isRedoShortcut =
    isModifierPressed && !event.altKey && (lowerKey === 'y' || (lowerKey === 'z' && event.shiftKey));
  const isSelectAllShortcut = isModifierPressed && !event.altKey && lowerKey === 'a';
  const isSelectLeafNodesShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 't';
  const isCopyShortcut = isModifierPressed && !event.altKey && lowerKey === 'c';
  const isCutShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'x';
  const isEditLinkShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'k';
  const isEditLabelsShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'l';
  const isDrillDownShortcut = !isModifierPressed && !event.altKey && !event.shiftKey && event.key === 'F6';
  const isLevelMarkerShortcut =
    isModifierPressed &&
    !event.altKey &&
    !event.shiftKey &&
    ['1', '2', '3', '4', '5', '6', '7'].includes(event.key);
  const isErrorMarkerShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'e';
  const isTaskDoneMarkerShortcut = isModifierPressed && !event.altKey && !event.shiftKey && lowerKey === 'r';
  const isDeleteShortcut = event.key === 'Backspace' || event.key === 'Delete';
  const isEnterKey = event.key === 'Enter';
  const isAddParentShortcut = isEnterKey && isModifierPressed && !event.altKey && !event.shiftKey;
  const isAddSiblingBeforeShortcut = isEnterKey && !isModifierPressed && !event.altKey && event.shiftKey;
  const isEnterShortcut = isEnterKey && !isModifierPressed && !event.altKey && !event.shiftKey;
  const isReorderSiblingUpShortcut = !isModifierPressed && event.altKey && !event.shiftKey && event.key === 'ArrowUp';
  const isReorderSiblingDownShortcut = !isModifierPressed && event.altKey && !event.shiftKey && event.key === 'ArrowDown';
  const isArrowNavigationShortcut =
    !isModifierPressed &&
    !event.altKey &&
    ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key);
  const isTabShortcut = event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey;
  const isSpaceShortcut = event.key === ' ' && !isModifierPressed && !event.altKey;
  const slashCandidateTargets =
    !isModifierPressed && !event.altKey && !event.shiftKey && event.key === '/'
      ? getSelectedNodeIds().filter((nodeId) => {
          const node = getNodeById(nodeId);
          return Array.isArray(node?.children) && node.children.length > 0;
        })
      : [];
  const isSlashCollapseShortcut = slashCandidateTargets.length > 0;
  const isPrintableCharacter =
    event.key.length === 1 &&
    !isModifierPressed &&
    !event.altKey &&
    event.key !== ' ' &&
    !isSlashCollapseShortcut &&
    !event.ctrlKey &&
    !event.metaKey;
  const shouldPreventDefault =
    isTabShortcut ||
    isAddParentShortcut ||
    isAddSiblingBeforeShortcut ||
    isEnterShortcut ||
    isReorderSiblingUpShortcut ||
    isReorderSiblingDownShortcut ||
    (isArrowNavigationShortcut && selectedIds.value.size > 0) ||
    isDeleteShortcut ||
    isSelectLeafNodesShortcut ||
    isSelectAllShortcut ||
    isCutShortcut ||
    isEditLinkShortcut ||
    isEditLabelsShortcut ||
    isDrillDownShortcut ||
    isSlashCollapseShortcut ||
    isLevelMarkerShortcut ||
    isErrorMarkerShortcut ||
    isTaskDoneMarkerShortcut ||
    ((isBoldShortcut || isItalicShortcut || isUnderlineShortcut || isStrikeShortcut) && selectedIds.value.size > 0) ||
    isUndoShortcut ||
    isRedoShortcut ||
    isSpaceShortcut;

  if (shouldPreventDefault) {
    event.preventDefault();
    event.stopPropagation();
  }

  if (isUndoShortcut) {
    stopEditingSession();
    resetCommandDebugState();
    beginMindPerfOperationProbe({
      op: 'undo',
      label: '撤销',
      trigger: 'keyboard-shortcut',
      finishMode: 'flush',
      commandName: historySnapshot.value.lastCommandName,
      selectedCount: selectedIds.value.size,
      targetNodeId: getPrimarySelectedId(),
    });
    history.undo();
    setMindPerfOperationCommandName(historySnapshot.value.lastCommandName);
    return;
  }

  if (isRedoShortcut) {
    stopEditingSession();
    resetCommandDebugState();
    beginMindPerfOperationProbe({
      op: 'redo',
      label: '重做',
      trigger: 'keyboard-shortcut',
      finishMode: 'flush',
      selectedCount: selectedIds.value.size,
      targetNodeId: getPrimarySelectedId(),
    });
    history.redo();
    setMindPerfOperationCommandName(historySnapshot.value.lastCommandName);
    return;
  }

  if (isSelectAllShortcut) {
    selectAllNodesInCurrentSheet();
    return;
  }

  if (isSelectLeafNodesShortcut) {
    selectAllLeafNodesInCurrentSheet();
    return;
  }

  const primarySelectedId = getPrimarySelectedId();
  const selectedNodeIds = getSelectedNodeIds();
  const selectedCount = selectedNodeIds.length;

  if (isBoldShortcut && selectedCount > 0) {
    void onTextToggleClick('bold');
    return;
  }

  if (isItalicShortcut && selectedCount > 0) {
    void onTextToggleClick('italic');
    return;
  }

  if (isUnderlineShortcut && selectedCount > 0) {
    void onTextToggleClick('underline');
    return;
  }

  if (isStrikeShortcut && selectedCount > 0) {
    void onTextToggleClick('strike');
    return;
  }

  if (isDrillDownShortcut) {
    toggleDrillDownOnSelection();
    return;
  }

  if (isEditLinkShortcut && primarySelectedId) {
    openAccessoryPopoverForNode(primarySelectedId, 'link');
    return;
  }

  if (isEditLabelsShortcut && primarySelectedId) {
    openLabelPopoverForNode(primarySelectedId);
    return;
  }

  if (isSlashCollapseShortcut) {
    const primaryNode = primarySelectedId ? getNodeById(primarySelectedId) : null;
    const shouldExpand =
      primaryNode && Array.isArray(primaryNode.children) && primaryNode.children.length > 0
        ? !!primaryNode.collapsed
        : slashCandidateTargets.some((nodeId) => !!getNodeById(nodeId)?.collapsed);
    executeCommand(
      createCollapsedStateCommand(slashCandidateTargets, !shouldExpand, {
        name: shouldExpand ? 'ExpandBranchShortcutCommand' : 'CollapseBranchShortcutCommand',
        recursive: false,
      })
    );
    return;
  }

  if (isReorderSiblingUpShortcut && selectedCount > 0) {
    reorderSelectedSiblings(-1);
    return;
  }

  if (isReorderSiblingDownShortcut && selectedCount > 0) {
    reorderSelectedSiblings(1);
    return;
  }

  if (primarySelectedId && isSpaceShortcut) {
    const shouldSelectAllText = consumeNodePendingSpaceSelectAll(primarySelectedId);
    beginMindPerfOperationProbe({
      op: 'space-edit',
      label: '空格进入编辑',
      trigger: 'keyboard-shortcut',
      finishMode: 'edit-ready',
      targetNodeId: primarySelectedId,
      selectedCount,
    });
    startEditing(primarySelectedId, {
      mode: 'append',
      caretPlacement: 'end',
      selectAllText: shouldSelectAllText,
    });
    return;
  }

  if (primarySelectedId && isPrintableCharacter && !isComposing.value) {
    beginMindPerfOperationProbe({
      op: 'type-to-edit',
      label: '直接输入进入编辑',
      trigger: 'keyboard-shortcut',
      finishMode: 'edit-ready',
      targetNodeId: primarySelectedId,
      selectedCount,
    });
    pendingDirectTypeSeed.value = {
      nodeId: primarySelectedId,
      key: event.key,
    };
    if (!editingSession.value || editingSession.value.nodeId !== primarySelectedId || editingSession.value.mode !== 'replace') {
      startEditing(primarySelectedId, {
        mode: 'replace',
        insertedText: '',
        caretPlacement: 'end',
        shouldFocusEditor: false,
      });
    }
    if (!isPendingDirectTypeInputTarget(document.activeElement) && !focusPendingDirectTypeInput(primarySelectedId)) {
      clearPendingDirectTypeSeed();
      startEditing(primarySelectedId, { mode: 'replace', insertedText: event.key, caretPlacement: 'end' });
    }
    return;
  }

  if (isCopyShortcut) {
    if (selectedRelationId.value || allRelationsSelected.value) {
      return;
    }
    if (allImagesSelected.value) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (getSelectedImageNodeId()) {
      event.preventDefault();
      event.stopPropagation();
      void copySelectedImageToClipboard();
      return;
    }
    return;
  }

  if (isLevelMarkerShortcut) {
    void applyMarkerToSelectedNodes(`level:level${event.key}`);
    return;
  }

  if (isErrorMarkerShortcut) {
    void applyMarkerToSelectedNodes('other:error');
    return;
  }

  if (isTaskDoneMarkerShortcut) {
    void applyMarkerToSelectedNodes('task:100');
    return;
  }

  if (isCutShortcut) {
    if (allRelationsSelected.value) {
      executeCommand(createDeleteAllRelationsCommand());
      return;
    }
    if (allImagesSelected.value) {
      event.preventDefault();
      event.stopPropagation();
      deleteSelectedImage();
      return;
    }
    if (selectedRelationId.value) {
      executeCommand(createDeleteRelationCommand(selectedRelationId.value));
      return;
    }
    if (getSelectedImageNodeId()) {
      void cutSelectedImageToClipboard();
      return;
    }
    const normalized = normalizeSelectedTargets({
      allowRoot: false,
    });
    setFilteredOutDescendantsCount(normalized.filteredOutDescendantsCount);
    if (!normalized.finalTargets.length) return;
    const targetIds = normalized.finalTargets.map((target) => target.nodeId);
    performCopy(targetIds);
    const clipboardState = getInternalClipboard();
    if (clipboardState.type !== 'empty') {
      void syncClipboardStateToSystemClipboard(clipboardState);
    }
    stopEditingSession();
    executeCommand(
      normalized.finalTargets.length === 1
        ? createCutCommand(normalized.finalTargets[0].nodeId)
        : createBatchCutSelectionCommand(targetIds)
    );
    return;
  }

  if (isDeleteShortcut && allRelationsSelected.value) {
    executeCommand(createDeleteAllRelationsCommand());
    return;
  }

  if (isDeleteShortcut && selectedRelationId.value) {
    executeCommand(createDeleteRelationCommand(selectedRelationId.value));
    return;
  }

  if (isDeleteShortcut && selectedBoundaryId.value) {
    const cmd = createDeleteBoundaryCommand(selectedBoundaryId.value);
    if (cmd) executeCommand(cmd);
    return;
  }

  if (!primarySelectedId) return;

  if (isArrowNavigationShortcut) {
    if (event.key === 'ArrowUp') moveSelectionWithKeyboard('up');
    if (event.key === 'ArrowDown') moveSelectionWithKeyboard('down');
    if (event.key === 'ArrowLeft') moveSelectionWithKeyboard('left');
    if (event.key === 'ArrowRight') moveSelectionWithKeyboard('right');
    return;
  }

  if (isDeleteShortcut) {
    if (deleteSelectedImage()) {
      return;
    }
    beginMindPerfOperationProbe({
      op: 'delete-node',
      label: '删除节点',
      trigger: 'keyboard-shortcut',
      finishMode: 'flush',
      targetNodeId: primarySelectedId,
      selectedCount,
    });
    const normalized = normalizeSelectedTargets({
      allowRoot: false,
    });
    setFilteredOutDescendantsCount(normalized.filteredOutDescendantsCount);
    if (!normalized.finalTargets.length) {
      cancelMindPerfOperationProbe();
      return;
    }
    stopEditingSession();
    executeCommand(
      normalized.finalTargets.length === 1
        ? createDeleteCommand(normalized.finalTargets[0].nodeId)
        : createBatchDeleteSelectionCommand(normalized.finalTargets.map((target) => target.nodeId))
    );
    return;
  }

  if (isTabShortcut) {
    beginMindPerfOperationProbe({
      op: 'add-child-tab',
      label: 'Tab 新增子节点',
      trigger: 'keyboard-shortcut',
      finishMode: 'flush',
      targetNodeId: primarySelectedId,
      selectedCount,
    });
    if (selectedCount >= 2) {
      const uniqueTargets = Array.from(new Set(selectedNodeIds));
      executeCommand(createBatchAddChildSelectionCommand(uniqueTargets));
      return;
    }
    executeCommand(createAddChildCommand(primarySelectedId));
    return;
  }

  if (isAddParentShortcut) {
    beginMindPerfOperationProbe({
      op: 'add-parent-shortcut',
      label: 'Ctrl/Cmd+Enter 增加父节点',
      trigger: 'keyboard-shortcut',
      finishMode: 'flush',
      targetNodeId: primarySelectedId,
      selectedCount,
    });
    beginAddParentPerfProbe('batch-add-parent', primarySelectedId, selectedCount);
    const shouldProfileAddParent = DEBUG_MIND_PERF_PROBE;
    const normalizeSelectionStartedAt = shouldProfileAddParent ? performance.now() : 0;
    const normalized = normalizeSelectedTargets({
      allowRoot: false,
    });
    if (shouldProfileAddParent) {
      noteMindPerfStep('normalize-selection-targets', {
        normalizeSelectionMs: roundPerfMs(performance.now() - normalizeSelectionStartedAt),
        filteredOutDescendantsCount: normalized.filteredOutDescendantsCount,
        finalTargetCount: normalized.finalTargets.length,
      });
    }
    setFilteredOutDescendantsCount(normalized.filteredOutDescendantsCount);
    if (!normalized.finalTargets.length) {
      cancelMindPerfOperationProbe();
      cancelMindPerfProbe('no-valid-targets');
      return;
    }
    const command = createBatchAddParentSelectionCommand(normalized.finalTargets);
    if (!command) {
      cancelMindPerfOperationProbe();
      cancelMindPerfProbe('command-create-failed');
      return;
    }
    noteMindPerfStep('command-created', { commandName: command.name });
    executeCommand(command);
    return;
  }

  if (isAddSiblingBeforeShortcut) {
    const command = createAddSiblingBeforeCommand(primarySelectedId);
    if (command) executeCommand(command);
    return;
  }

  if (isEnterShortcut) {
    if (selectedCount >= 2) {
      const nodes = getMindNodes() ?? {};
      const targetInfos = selectedNodeIds
        .map((nodeId) => getSelectionTargetInfo(nodes, nodeId))
        .filter((value): value is NonNullable<typeof value> => !!value)
        .sort(compareSelectionTargetInfo);
      const siblingTargetIds = targetInfos
        .filter((info) => info.parentId != null)
        .map((info) => info.nodeId);
      if (!siblingTargetIds.length) {
        beginMindPerfOperationProbe({
          op: 'add-child-enter',
          label: 'Enter 新增子节点',
          trigger: 'keyboard-shortcut',
          finishMode: 'flush',
          targetNodeId: primarySelectedId,
          selectedCount,
        });
        beginAddNodePerfProbe('batch-add-child', primarySelectedId, selectedCount);
        const command = createBatchAddChildSelectionCommand(selectedNodeIds);
        if (!command) {
          cancelMindPerfOperationProbe();
          cancelMindPerfProbe('command-create-failed');
          return;
        }
        noteMindPerfStep('command-created', { commandName: command.name });
        executeCommand(command);
        return;
      }
      beginMindPerfOperationProbe({
        op: 'add-sibling-enter',
        label: 'Enter 新增同级节点',
        trigger: 'keyboard-shortcut',
        finishMode: 'flush',
        targetNodeId: primarySelectedId,
        selectedCount,
      });
      beginAddNodePerfProbe('batch-add-sibling', primarySelectedId, selectedCount);
      const command = createBatchAddSiblingSelectionCommand(siblingTargetIds);
      if (!command) {
        cancelMindPerfOperationProbe();
        cancelMindPerfProbe('command-create-failed');
        return;
      }
      noteMindPerfStep('command-created', { commandName: command.name });
      executeCommand(command);
      return;
    }
    const parentInfo = findParentAndIndex(primarySelectedId);
    if (!parentInfo) {
      beginMindPerfOperationProbe({
        op: 'add-child-enter',
        label: 'Enter 新增子节点',
        trigger: 'keyboard-shortcut',
        finishMode: 'flush',
        targetNodeId: primarySelectedId,
        selectedCount,
      });
      beginAddNodePerfProbe('add-child', primarySelectedId, selectedCount);
      const command = createAddChildCommand(primarySelectedId);
      if (!command) {
        cancelMindPerfOperationProbe();
        cancelMindPerfProbe('command-create-failed');
        return;
      }
      noteMindPerfStep('command-created', { commandName: command.name });
      executeCommand(command);
      return;
    }
    beginMindPerfOperationProbe({
      op: 'add-sibling-enter',
      label: 'Enter 新增同级节点',
      trigger: 'keyboard-shortcut',
      finishMode: 'flush',
      targetNodeId: primarySelectedId,
      selectedCount,
    });
    beginAddNodePerfProbe('add-sibling', primarySelectedId, selectedCount);
    const command = createAddSiblingCommand(primarySelectedId);
    if (!command) {
      cancelMindPerfOperationProbe();
      cancelMindPerfProbe('command-create-failed');
      return;
    }
    noteMindPerfStep('command-created', { commandName: command.name });
    executeCommand(command);
  }
}

function maybeApplyInitialFit(reason = 'initial-fit') {
  if (hasSavedViewport.value || hasAppliedInitialFit.value) return;
  const el = viewportRef.value;
  if (!el || !layoutBounds.value) return;
  if (el.clientWidth < 100 || el.clientHeight < 100) return;

  withCameraResetLog(reason, () => {
    centerCamera(1, layoutBounds.value);
    constrainToBounds();
  });
  hasAppliedInitialFit.value = true;
  draw();
}

function onScrollbarMouseDown(axis: 'x' | 'y', event: MouseEvent) {
  const state = axis === 'x' ? horizontalScrollbar.value : verticalScrollbar.value;
  if (!state.visible || !state.scrollable) return;

  scrollbarAxis = axis;
  scrollbarStartClient = axis === 'x' ? event.clientX : event.clientY;
  scrollbarStartOffset = state.thumbOffset;
  isScrollbarDragging.value = true;

  window.addEventListener('mousemove', onScrollbarMouseMove);
  window.addEventListener('mouseup', onScrollbarMouseUp);
}

function onScrollbarMouseMove(event: MouseEvent) {
  if (!scrollbarAxis) return;

  const state = scrollbarAxis === 'x' ? horizontalScrollbar.value : verticalScrollbar.value;
  const currentClient = scrollbarAxis === 'x' ? event.clientX : event.clientY;
  const travel = Math.max(1, state.trackSize - state.thumbSize);
  const nextThumbOffset = Math.min(travel, Math.max(0, scrollbarStartOffset + currentClient - scrollbarStartClient));
  const ratio = nextThumbOffset / travel;
  const nextOffset = state.maxOffset - ratio * (state.maxOffset - state.minOffset);

  setCamera({
    ...camera.value,
    tx: scrollbarAxis === 'x' ? nextOffset : camera.value.tx,
    ty: scrollbarAxis === 'y' ? nextOffset : camera.value.ty,
  });
  requestRender();
  schedulePersistViewport();
}

function onScrollbarMouseUp() {
  scrollbarAxis = null;
  isScrollbarDragging.value = false;
  window.removeEventListener('mousemove', onScrollbarMouseMove);
  window.removeEventListener('mouseup', onScrollbarMouseUp);
}

function handleResize() {
  resizeToViewport();
  nextTick().then(() => {
    if (!hasSavedViewport.value && !hasAppliedInitialFit.value) {
      maybeApplyInitialFit('resize:initial-fit');
      return;
    }
    withCameraResetLog('resize:constrain-to-bounds', () => constrainToBounds());
    draw();
  });
}

function onCompositionStart(event: CompositionEvent) {
  if (event.target === pendingDirectTypeInputRef.value) return;
  isComposing.value = true;
}

function trackGlobalPointerPosition(event: PointerEvent) {
  lastGlobalPointerClient = {
    x: event.clientX,
    y: event.clientY,
  };
}

function onCompositionEnd(event: CompositionEvent) {
  if (event.target === pendingDirectTypeInputRef.value) return;
  isComposing.value = false;
  clearPendingDirectTypeSeed();
}

// ---- Mind Agent 开发桥接（仅 dev）----
// 供 src/mind/dev/agentBridge.ts 调用：用现有命令系统逐条建节点/连线并实时重绘。
function agentAddChildNode(parentId: string, text: string): string | null {
  const nodes = getMindNodes();
  if (!nodes || !nodes[parentId]) return null;
  const newNodeId = createNodeId();
  const role = resolveNewChildRole(parentId);
  const insertIndex = Array.isArray(nodes[parentId].children) ? nodes[parentId].children.length : 0;
  const command = createBatchAddChildCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      startEditing: () => {}, // 文本已直接写入，无需进入编辑态
      applyMutation: applyDocumentMutation,
      createNodeRecord: (nodeId: string) =>
        createNodeRecord(nodeId, text, role, { parentId, insertIndex }),
    },
    {
      parentIds: [parentId],
      newNodeIds: [newNodeId],
      previousSelection: snapshotSelection(),
    }
  );
  executeCommand(command);
  return newNodeId;
}

function agentSetNodeText(nodeId: string, text: string): boolean {
  const nodes = getMindNodes();
  const node = nodes?.[nodeId];
  if (!node) return false;
  const afterLexical = lexicalStateFromPlainText(text);
  const command = createUpdateNodeLexicalStateCommand(
    {
      getNodes: getMindNodes,
      setSelection,
      applyMutation: applyDocumentMutation,
    },
    {
      nodeId,
      beforeLexicalStateJSON: node.textLexical,
      afterLexicalStateJSON: afterLexical,
      beforeRichText: getNodeRichText(node),
      afterRichText: richTextFromLexicalState(afterLexical),
      previousSelection: snapshotSelection(),
      nextSelection: { ids: [nodeId], primaryId: nodeId },
    }
  );
  executeCommand(command);
  return true;
}

function agentDeleteNode(nodeId: string): boolean {
  const command = createDeleteCommand(nodeId);
  if (!command) return false;
  executeCommand(command);
  return true;
}

function agentGetChildIds(parentId: string): string[] {
  const nodes = getMindNodes();
  const parent = nodes?.[parentId];
  if (!parent) return [];
  return getRegularChildIds(parent);
}

function mcpCloneJson<T>(value: T): T {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function mcpGetNodeText(node: any) {
  if (!node || typeof node !== 'object') return '';
  if (typeof node.text === 'string') return node.text;
  if (typeof node.text?.plain === 'string') return node.text.plain;
  if (typeof node.textPlain === 'string') return node.textPlain;
  if (typeof node.title === 'string') return node.title;
  if (Array.isArray(node.richText)) {
    return node.richText.map((run: any) => (typeof run?.text === 'string' ? run.text : '')).join('');
  }
  if (Array.isArray(node.richText?.blocks)) {
    return node.richText.blocks
      .map((block: any) => (Array.isArray(block?.inlines)
        ? block.inlines.map((inline: any) => (typeof inline?.text === 'string' ? inline.text : '')).join('')
        : ''))
      .join('\n');
  }
  const lexicalRoot = node.textLexical?.root ?? node.textLexical;
  if (lexicalRoot && Array.isArray(lexicalRoot.children)) {
    const readLexical = (entry: any): string => {
      if (!entry || typeof entry !== 'object') return '';
      if (typeof entry.text === 'string') return entry.text;
      if (Array.isArray(entry.children)) return entry.children.map(readLexical).join('');
      return '';
    };
    return readLexical(lexicalRoot);
  }
  return '';
}

function mcpGetNodeNote(node: any) {
  const note = node?.note ?? node?.notes ?? node?.remark ?? null;
  return typeof note === 'string' ? note : note == null ? null : mcpCloneJson(note);
}

function mcpGetImageSummary(node: any) {
  const images: any[] = [];
  if (node?.image && typeof node.image === 'object') {
    images.push({
      assetId: node.image.assetId ?? null,
      ext: node.image.ext ?? null,
      width: node.image.w ?? node.image.width ?? null,
      height: node.image.h ?? node.image.height ?? null,
    });
  }
  if (Array.isArray(node?.images)) {
    node.images.forEach((image: any) => {
      if (!image || typeof image !== 'object') return;
      images.push({
        assetId: image.assetId ?? null,
        ext: image.ext ?? null,
        width: image.w ?? image.width ?? null,
        height: image.h ?? image.height ?? null,
      });
    });
  }
  return images;
}

function mcpResolveBoard(boardId?: string) {
  const mind = (props.doc as any)?.mind;
  const resolvedBoardId = (typeof boardId === 'string' && boardId.trim())
    ? boardId.trim()
    : (mind?.activeMindId ?? mind?.order?.[0] ?? null);
  const board = resolvedBoardId ? mind?.minds?.[resolvedBoardId] : null;
  if (!board) throw new Error(`Mind board not found: ${resolvedBoardId || '<active>'}`);
  return {
    boardId: resolvedBoardId as string,
    nodes: (board.nodes ?? {}) as Record<string, any>,
    roots: Array.isArray(board.roots) ? board.roots : [],
  };
}

function mcpSerializeNode(nodeId: string, options: any = {}) {
  const nodes = options._nodes ?? (options.boardId ? mcpResolveBoard(options.boardId).nodes : getMindNodes());
  const node = nodes?.[nodeId];
  if (!node) return null;
  const childIds = Array.isArray(node.children) ? [...node.children] : [];
  const result: any = {
    id: nodeId,
    text: mcpGetNodeText(node),
    parentId: node.parentId ?? null,
    childIds,
    hasChildren: childIds.length > 0,
  };
  if (Number.isInteger(options.depth)) result.depth = options.depth;
  if (options.includeCollapsed) result.collapsed = !!node.collapsed;
  if (options.includeMarkers) {
    result.markers = Array.isArray(node.markers)
      ? [...node.markers]
      : (Array.isArray(node.markerKeys) ? [...node.markerKeys] : []);
  }
  if (options.includeLabels) {
    result.labels = getNodeLabels(node);
  }
  if (options.includeRichText) result.richText = cloneRichText(getNodeRichText(node));
  if (options.includeStyle) result.style = mcpCloneJson(node.style ?? null);
  if (options.includeNotes) result.note = mcpGetNodeNote(node);
  if (options.includeImages) {
    result.images = mcpGetImageSummary(node);
    result.imageCount = result.images.length;
  }
  if (options.includeMetadata) {
    result.metadata = {
      collapsed: !!node.collapsed,
      icon: node.icon ?? null,
      markers: mcpCloneJson(node.markers ?? node.markerKeys ?? null),
      labels: getNodeLabels(node),
      style: mcpCloneJson(node.style ?? null),
      secrecy: mcpCloneJson(node.secrecy ?? null),
      nodeKind: node.nodeKind ?? null,
    };
  }
  return result;
}

function mcpBuildOutlineNode(
  nodeId: string,
  depth: number,
  maxDepth: number | null,
  budget: { remaining: number } | null = null,
  options: any = {},
): any {
  if (budget && budget.remaining <= 0) return null;
  const node = getMindNodes()?.[nodeId];
  if (!node) return null;
  if (budget) budget.remaining -= 1;
  const children = Array.isArray(node.children) ? node.children : [];
  const result: any = {
    id: nodeId,
    text: mcpGetNodeText(node),
    childCount: children.length,
  };
  if (options.includeCollapsed) result.collapsed = !!node.collapsed;
  if (options.includeMarkers) {
    result.markers = Array.isArray(node.markers)
      ? [...node.markers]
      : (Array.isArray(node.markerKeys) ? [...node.markerKeys] : []);
  }
  if (options.includeLabels) {
    result.labels = getNodeLabels(node);
  }
  if (maxDepth == null || depth < maxDepth) {
    const childOutlines = children
      .map((childId: string) => mcpBuildOutlineNode(childId, depth + 1, maxDepth, budget, options))
      .filter(Boolean);
    if (childOutlines.length) result.children = childOutlines;
  }
  return result;
}

function mcpGetDocumentOutline(params: any = {}) {
  const nodes = getMindNodes();
  const roots = getMindRoots();
  if (!nodes) throw new Error('Mind document is not ready');
  const maxDepth = Number.isInteger(params.depth) ? params.depth : null;
  const limit = Number.isInteger(params.limit) ? Math.max(1, params.limit) : null;
  const budget = limit == null ? null : { remaining: limit };
  const outlineRoots = roots
    .map((root: any) => mcpBuildOutlineNode(root.rootId, 0, maxDepth, budget, params))
    .filter(Boolean);
  const countOutlineNodes = (items: any[]): number => items.reduce(
    (total, item) => total + 1 + countOutlineNodes(Array.isArray(item?.children) ? item.children : []),
    0,
  );
  const statistics = getCurrentMindNodeStatistics();
  const returnedNodeCount = countOutlineNodes(outlineRoots);
  return {
    docId: props.docId,
    filePath: props.filePath ?? null,
    title: props.doc?.manifest?.title ?? null,
    ...statistics,
    returnedNodeCount,
    truncated: returnedNodeCount < statistics.reachableNodeCount,
    depth: maxDepth,
    limit,
    roots: outlineRoots,
  };
}

function mcpGetSubtree(nodeId: string, params: any = {}) {
  const maxDepth = Number.isInteger(params.depth) ? params.depth : null;
  function walk(currentId: string, depth: number): any {
    const item = mcpSerializeNode(currentId, params);
    if (!item) return null;
    if (maxDepth == null || depth < maxDepth) {
      item.children = item.childIds.map((childId: string) => walk(childId, depth + 1)).filter(Boolean);
    }
    return item;
  }
  const subtree = walk(nodeId, 0);
  if (!subtree) throw new Error(`Node not found: ${nodeId}`);
  const result: any = { subtree };
  const node = getMindNodes()?.[nodeId];
  const parentId = node?.parentId ?? findParentAndIndexFromNodes(nodeId)?.parentId ?? null;
  if (params.includeAncestors === true) {
    result.ancestors = mcpGetParentChain(nodeId, params).chain.slice(0, -1);
  }
  if (params.includeSiblings === true && parentId) {
    const parent = getMindNodes()?.[parentId];
    result.siblings = (Array.isArray(parent?.children) ? parent.children : [])
      .filter((siblingId: string) => siblingId !== nodeId)
      .map((siblingId: string) => mcpSerializeNode(siblingId, params))
      .filter(Boolean);
  }
  return result;
}

function mcpGetParentChain(nodeId: string, params: any = {}) {
  const nodes = getMindNodes();
  if (!nodes?.[nodeId]) throw new Error(`Node not found: ${nodeId}`);
  const chain = [];
  let currentId: string | null = nodeId;
  const seen = new Set<string>();
  while (currentId && nodes[currentId] && !seen.has(currentId)) {
    seen.add(currentId);
    chain.push(mcpSerializeNode(currentId, params));
    currentId = nodes[currentId]?.parentId ?? null;
  }
  return { chain: chain.reverse() };
}

function mcpGetChildren(nodeId: string, params: any = {}) {
  const node = getMindNodes()?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const childIds = Array.isArray(node.children) ? [...node.children] : [];
  if (params.includeContent === false) return { nodeId, childIds };
  return { nodeId, children: childIds.map((childId) => mcpSerializeNode(childId, params)).filter(Boolean) };
}

function mcpCollectReachableEntries(
  nodes: Record<string, any>,
  roots: any[],
  parentId: string | null = null,
  includeSelf = false,
) {
  const depthByNodeId = new Map<string, number>();
  const ordered: Array<{ nodeId: string; node: any; depth: number }> = [];
  const seen = new Set<string>();
  const walkFull = (nodeId: string, depth: number) => {
    if (!nodeId || seen.has(nodeId) || !nodes[nodeId]) return;
    seen.add(nodeId);
    depthByNodeId.set(nodeId, depth);
    ordered.push({ nodeId, node: nodes[nodeId], depth });
    const children = Array.isArray(nodes[nodeId].children) ? nodes[nodeId].children : [];
    for (const childId of children) walkFull(childId, depth + 1);
  };
  for (const root of roots) walkFull(root?.rootId, 0);

  if (!parentId) return ordered;
  if (!nodes[parentId] || !depthByNodeId.has(parentId)) {
    const error: any = new Error(`Parent node not found in reachable tree: ${parentId}`);
    error.code = 'INVALID_ARGUMENT';
    throw error;
  }
  const subtree: Array<{ nodeId: string; node: any; depth: number }> = [];
  const subSeen = new Set<string>();
  const walkSub = (nodeId: string, isRoot: boolean) => {
    if (!nodeId || subSeen.has(nodeId) || !nodes[nodeId]) return;
    subSeen.add(nodeId);
    if (!isRoot || includeSelf) {
      subtree.push({ nodeId, node: nodes[nodeId], depth: depthByNodeId.get(nodeId) ?? 0 });
    }
    const children = Array.isArray(nodes[nodeId].children) ? nodes[nodeId].children : [];
    for (const childId of children) walkSub(childId, false);
  };
  walkSub(parentId, true);
  return subtree;
}

function mcpSearchNodes(params: any = {}) {
  const { boardId, nodes, roots } = mcpResolveBoard(params.boardId);
  if (!nodes) throw new Error('Mind document is not ready');

  const query = typeof params.query === 'string' ? params.query.trim() : '';
  const textIncludes = typeof params.textIncludes === 'string' ? params.textIncludes.trim() : '';
  const noteIncludes = typeof params.noteIncludes === 'string' ? params.noteIncludes.trim() : '';
  const rawMarkerKeys = Array.isArray(params.markerKeys)
    ? params.markerKeys
    : (typeof params.markerKey === 'string' && params.markerKey.trim() ? [params.markerKey.trim()] : []);
  const markerKeys = rawMarkerKeys.map((key: unknown) => assertValidMindMarkerKey(key).key);
  const markerMatchMode = params.markerMatchMode ?? 'all';
  if (!['all', 'any', 'none'].includes(markerMatchMode)) {
    const error: any = new Error(`Invalid markerMatchMode: ${markerMatchMode}. Allowed: all, any, none`);
    error.code = 'INVALID_ARGUMENT';
    throw error;
  }

  const rawLabels = Array.isArray(params.labels)
    ? params.labels
    : (typeof params.label === 'string' && params.label.trim() ? [params.label.trim()] : []);
  const filterLabels: string[] = rawLabels
    .map((item: unknown) => (typeof item === 'string' ? item.replace(/\s+/g, ' ').trim() : ''))
    .filter(Boolean);
  const labelMatchMode = params.labelMatchMode ?? 'all';
  if (!['all', 'any', 'none'].includes(labelMatchMode)) {
    const error: any = new Error(`Invalid labelMatchMode: ${labelMatchMode}. Allowed: all, any, none`);
    error.code = 'INVALID_ARGUMENT';
    throw error;
  }

  const hasMinDepth = Number.isInteger(params.minDepth);
  const hasMaxDepth = Number.isInteger(params.maxDepth);
  const hasAnyFilter = Boolean(
    query
    || textIncludes
    || noteIncludes
    || markerKeys.length
    || typeof params.hasMarkers === 'boolean'
    || filterLabels.length
    || typeof params.hasLabels === 'boolean'
    || typeof params.collapsed === 'boolean'
    || typeof params.hasChildren === 'boolean'
    || typeof params.hasNote === 'boolean'
    || typeof params.hasImage === 'boolean'
    || hasMinDepth
    || hasMaxDepth
    || params.parentId
    || params.countOnly === true
    || params.includeMarkerStats === true
    || params.includeLabelStats === true
  );
  if (!hasAnyFilter) {
    const error: any = new Error('Provide query or at least one filter (markerKeys, hasMarkers, labels, hasLabels, parentId, minDepth, maxDepth, collapsed, hasChildren, hasNote, countOnly, includeMarkerStats, includeLabelStats)');
    error.code = 'INVALID_ARGUMENT';
    throw error;
  }

  const caseSensitive = params.caseSensitive === true;
  const needle = caseSensitive ? query : query.toLowerCase();
  const normalizedTextIncludes = caseSensitive ? textIncludes : textIncludes.toLowerCase();
  const normalizedNoteIncludes = caseSensitive ? noteIncludes : noteIncludes.toLowerCase();
  const countOnly = params.countOnly === true;
  const includeMarkerStats = params.includeMarkerStats === true || countOnly;
  const includeLabelStats = params.includeLabelStats === true;
  const limit = Math.max(1, Math.min(500, Number.parseInt(String(params.limit ?? 50), 10) || 50));
  const offset = Math.max(0, Number.parseInt(String(params.offset ?? 0), 10) || 0);

  const candidates = mcpCollectReachableEntries(
    nodes,
    roots,
    typeof params.parentId === 'string' && params.parentId.trim() ? params.parentId.trim() : null,
    params.includeSelf === true,
  );

  const matched: Array<{ nodeId: string; node: any; depth: number }> = [];
  const byMarker: Record<string, number> = {};
  const byGroup: Record<string, number> = {};
  let markedCount = 0;
  let unmarkedCount = 0;
  const byLabel: Record<string, number> = {};
  let labeledCount = 0;
  let unlabeledCount = 0;

  for (const entry of candidates) {
    const { node, depth } = entry;
    if (hasMinDepth && depth < params.minDepth) continue;
    if (hasMaxDepth && depth > params.maxDepth) continue;
    const childIds = Array.isArray(node.children) ? node.children : [];
    if (typeof params.hasChildren === 'boolean' && (childIds.length > 0) !== params.hasChildren) continue;
    if (typeof params.collapsed === 'boolean' && (!!node.collapsed) !== params.collapsed) continue;

    const noteRaw = mcpGetNodeNote(node);
    const noteStr = typeof noteRaw === 'string' ? noteRaw : '';
    if (typeof params.hasNote === 'boolean' && (noteStr.trim().length > 0) !== params.hasNote) continue;
    if (typeof params.hasImage === 'boolean') {
      const hasImg = Boolean(node?.image) || (Array.isArray(node?.images) && node.images.length > 0);
      if (hasImg !== params.hasImage) continue;
    }

    const rawNodeMarkers = Array.isArray(node.markers)
      ? node.markers
      : (Array.isArray(node.markerKeys) ? node.markerKeys : []);
    const nodeMarkers: string[] = rawNodeMarkers
      .map((item: unknown) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
    if (typeof params.hasMarkers === 'boolean' && (nodeMarkers.length > 0) !== params.hasMarkers) continue;
    if (markerKeys.length) {
      if (markerMatchMode === 'all' && !markerKeys.every((key: string) => nodeMarkers.includes(key))) continue;
      if (markerMatchMode === 'any' && !markerKeys.some((key: string) => nodeMarkers.includes(key))) continue;
      if (markerMatchMode === 'none' && markerKeys.some((key: string) => nodeMarkers.includes(key))) continue;
    }

    const nodeLabels = getNodeLabels(node);
    if (typeof params.hasLabels === 'boolean' && (nodeLabels.length > 0) !== params.hasLabels) continue;
    if (filterLabels.length) {
      if (labelMatchMode === 'all' && !filterLabels.every((lbl: string) => nodeLabels.includes(lbl))) continue;
      if (labelMatchMode === 'any' && !filterLabels.some((lbl: string) => nodeLabels.includes(lbl))) continue;
      if (labelMatchMode === 'none' && filterLabels.some((lbl: string) => nodeLabels.includes(lbl))) continue;
    }

    if (needle || normalizedTextIncludes || normalizedNoteIncludes) {
      const text = mcpGetNodeText(node);
      const cmpText = caseSensitive ? text : text.toLowerCase();
      const cmpNote = caseSensitive ? noteStr : noteStr.toLowerCase();
      if (needle && !cmpText.includes(needle) && !cmpNote.includes(needle)) continue;
      if (normalizedTextIncludes && !cmpText.includes(normalizedTextIncludes)) continue;
      if (normalizedNoteIncludes && !cmpNote.includes(normalizedNoteIncludes)) continue;
    }

    matched.push(entry);

    if (includeMarkerStats) {
      if (nodeMarkers.length) {
        markedCount += 1;
        const groupsSeen = new Set<string>();
        for (const key of nodeMarkers) {
          byMarker[key] = (byMarker[key] || 0) + 1;
          const groupKey = getMindMarkerMeta(key)?.groupKey || key.split(':')[0] || 'unknown';
          if (!groupsSeen.has(groupKey)) {
            groupsSeen.add(groupKey);
            byGroup[groupKey] = (byGroup[groupKey] || 0) + 1;
          }
        }
      } else {
        unmarkedCount += 1;
      }
    }

    if (includeLabelStats) {
      if (nodeLabels.length) {
        labeledCount += 1;
        for (const lbl of nodeLabels) {
          byLabel[lbl] = (byLabel[lbl] || 0) + 1;
        }
      } else {
        unlabeledCount += 1;
      }
    }
  }

  const totalMatchedCount = matched.length;
  const results = countOnly
    ? []
    : matched.slice(offset, offset + limit).map(({ nodeId, depth }) => mcpSerializeNode(nodeId, {
        ...params,
        _nodes: nodes,
        depth,
        includeMarkers: params.includeMarkers === true || markerKeys.length > 0 || typeof params.hasMarkers === 'boolean',
        includeLabels: params.includeLabels === true || filterLabels.length > 0 || typeof params.hasLabels === 'boolean',
        includeCollapsed: params.includeCollapsed === true || typeof params.collapsed === 'boolean',
      }));

  const response: any = {
    boardId,
    query: query || null,
    totalMatchedCount,
    returnedCount: results.length,
    truncated: !countOnly && offset + results.length < totalMatchedCount,
    results,
  };
  if (includeMarkerStats) {
    response.markerStats = {
      totalMatched: totalMatchedCount,
      markedCount,
      unmarkedCount,
      byMarker,
      byGroup,
    };
  }
  if (includeLabelStats) {
    response.labelStats = {
      totalMatched: totalMatchedCount,
      labeledCount,
      unlabeledCount,
      byLabel,
    };
  }
  return response;
}

function mcpFindNodesByFilter(params: any = {}) {
  return mcpSearchNodes(params);
}

function mcpUpdateNodeNote(nodeId: string, note: string) {
  const node = getMindNodes()?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const beforeNote = mcpGetNodeNote(node);
  const command: Command = {
    name: 'McpUpdateNodeNoteCommand',
    do: () => {
      const current = getMindNodes()?.[nodeId];
      if (!current) return;
      current.note = note;
      void applyDocumentMutation('mcp:update-node-note', { ensureVisibleNodeId: nodeId });
    },
    undo: () => {
      const current = getMindNodes()?.[nodeId];
      if (!current) return;
      current.note = beforeNote;
      void applyDocumentMutation('mcp:undo-update-node-note', { ensureVisibleNodeId: nodeId });
    },
    redo: () => {
      const current = getMindNodes()?.[nodeId];
      if (!current) return;
      current.note = note;
      void applyDocumentMutation('mcp:redo-update-node-note', { ensureVisibleNodeId: nodeId });
    },
  };
  executeCommand(command);
  return { ok: true, node: mcpSerializeNode(nodeId, { includeNotes: true }) };
}

function mcpUpdateNodeMetadata(nodeId: string, metadata: any) {
  const node = getMindNodes()?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('metadata must be an object');
  const before = mcpCloneJson(node);
  const command: Command = {
    name: 'McpUpdateNodeMetadataCommand',
    do: () => {
      const current = getMindNodes()?.[nodeId];
      if (!current) return;
      Object.assign(current, mcpCloneJson(metadata));
      void applyDocumentMutation('mcp:update-node-metadata', { ensureVisibleNodeId: nodeId });
    },
    undo: () => {
      const nodes = getMindNodes();
      if (!nodes?.[nodeId]) return;
      nodes[nodeId] = mcpCloneJson(before);
      void applyDocumentMutation('mcp:undo-update-node-metadata', { ensureVisibleNodeId: nodeId });
    },
    redo: () => {
      const current = getMindNodes()?.[nodeId];
      if (!current) return;
      Object.assign(current, mcpCloneJson(metadata));
      void applyDocumentMutation('mcp:redo-update-node-metadata', { ensureVisibleNodeId: nodeId });
    },
  };
  executeCommand(command);
  return { ok: true, node: mcpSerializeNode(nodeId, { includeNotes: true, includeImages: true, includeMetadata: true }) };
}

function mcpCreateNode(parentId: string, text: string) {
  const nodeId = agentAddChildNode(parentId, text);
  if (!nodeId) throw new Error(`Cannot create node under parent: ${parentId}`);
  return { ok: true, nodeId, node: mcpSerializeNode(nodeId, { includeNotes: true, includeImages: true }) };
}

function mcpCreateNodes(parentId: string, nodeInputs: any[]) {
  if (!Array.isArray(nodeInputs)) throw new Error('nodes must be an array');
  const created: any[] = [];
  const createRecursively = (targetParentId: string, input: any) => {
    const text = typeof input === 'string' ? input : String(input?.text ?? '');
    const result = mcpCreateNode(targetParentId, text);
    created.push(result);
    const children = Array.isArray(input?.children) ? input.children : [];
    children.forEach((child) => createRecursively(result.nodeId, child));
    return result;
  };
  nodeInputs.forEach((input) => createRecursively(parentId, input));
  return { ok: true, created };
}

function mcpDeleteNode(nodeId: string, params: any = {}) {
  const node = getMindNodes()?.[nodeId];
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const childIds = Array.isArray(node.children) ? node.children : [];
  if (childIds.length && params.deleteSubtree !== true) {
    throw new Error('Node has children. Pass deleteSubtree: true to delete the subtree.');
  }
  const ok = agentDeleteNode(nodeId);
  return { ok, nodeId };
}

function mcpCollectSubtreeIds(nodeId: string) {
  const nodes = getMindNodes();
  return nodes ? collectSubtreeNodeIds(nodes, nodeId) : [];
}

function mcpMoveNode(nodeId: string, newParentId: string, index?: number) {
  const board = getActiveMind(props.doc);
  const nodes = getMindNodes();
  const node = nodes?.[nodeId];
  if (!board || !node) throw new Error(`Node not found: ${nodeId}`);
  if (!nodes?.[newParentId]) throw new Error(`Parent node not found: ${newParentId}`);
  if (isRootNode(nodeId)) throw new Error('Cannot move root node');
  if (nodeId === newParentId || mcpCollectSubtreeIds(nodeId).includes(newParentId)) {
    throw new Error('Cannot move a node into itself or its descendants');
  }
  if (findSummaryHostInfo(nodeId)) throw new Error('概要请连同覆盖的分支一起移动，不能单独改变概要归属。');
  const oldParentId = findParentAndIndex(nodeId)?.parentId ?? null;
  const hadParentId = Object.hasOwn(node, 'parentId');
  const previousParentId = node.parentId;
  const parentIds = [...new Set([oldParentId, newParentId].filter((id): id is string => !!id))];
  const beforeChildren = Object.fromEntries(parentIds.map(id => [id, [...getRegularChildIds(nodes[id])]]));
  const afterChildren = Object.fromEntries(parentIds.map(id => [id, beforeChildren[id].filter(child => child !== nodeId)]));
  const insertIndex = Number.isInteger(index) ? Math.max(0, Math.min(index as number, afterChildren[newParentId].length)) : afterChildren[newParentId].length;
  afterChildren[newParentId].splice(insertIndex, 0, nodeId);
  const summaryChange = wrapSummaryTransition(createMoveSummaryTransition(board, beforeChildren, afterChildren, [nodeId], newParentId));
  const command = createMoveSubtreesCommand(
    { getNodes: getMindNodes, setSelection, applyMutation: summaryChange.applyMutation },
    {
      movingRootIds: [nodeId], beforeChildrenByParent: beforeChildren, afterChildrenByParent: afterChildren,
      touchedParentIds: parentIds,
      invalidateSubtreeHeightNodeIds: Array.from(new Set(parentIds.flatMap((id) => collectAncestorNodeIds(id)))),
      forceFullEdgeRebuild: true,
      previousSelection: snapshotSelection(), nextSelection: { ids: [nodeId], primaryId: nodeId },
      applyDoState: currentNodes => { currentNodes[nodeId].parentId = newParentId; summaryChange.apply(); },
      applyUndoState: currentNodes => {
        summaryChange.undo();
        if (hadParentId) currentNodes[nodeId].parentId = previousParentId;
        else delete currentNodes[nodeId].parentId;
      },
    }
  );
  executeCommand(command);
  return { ok: true, node: mcpSerializeNode(nodeId, { includeMetadata: true }) };
}

function mcpCopySubtree(nodeId: string, newParentId: string, index?: number) {
  const nodes = getMindNodes();
  if (!nodes?.[nodeId]) throw new Error(`Node not found: ${nodeId}`);
  if (!nodes?.[newParentId]) throw new Error(`Parent node not found: ${newParentId}`);
  const sourceIds = mcpCollectSubtreeIds(nodeId);
  const idMap = Object.fromEntries(sourceIds.map((sourceId) => [sourceId, createNodeId()]));
  const snapshots = Object.fromEntries(
    sourceIds.map((sourceId) => {
      const cloned = mcpCloneJson(nodes[sourceId]);
      cloned.id = idMap[sourceId];
      cloned.parentId = sourceId === nodeId ? newParentId : idMap[cloned.parentId] ?? cloned.parentId;
      cloned.children = Array.isArray(cloned.children) ? cloned.children.map((childId: string) => idMap[childId]).filter(Boolean) : [];
      if (Array.isArray(cloned.summaries) && cloned.summaries.length) {
        cloned.summaries = cloned.summaries
          .map((summary: any, summaryIndex: number) => {
            const mappedSummaryNodeId = idMap[summary?.summaryNodeId];
            if (!mappedSummaryNodeId) return null;
            return {
              ...summary,
              id: `sum_${createNodeId()}_${summaryIndex}`,
              summaryNodeId: mappedSummaryNodeId,
            };
          })
          .filter(Boolean);
      }
      return [idMap[sourceId], cloned];
    })
  );
  const rootCopyId = idMap[nodeId];
  const insertIndex = Number.isInteger(index) ? Math.max(0, index as number) : Number.MAX_SAFE_INTEGER;
  const command: Command = {
    name: 'McpCopySubtreeCommand',
    do: () => {
      const currentNodes = getMindNodes();
      const targetParent = currentNodes?.[newParentId];
      if (!currentNodes || !targetParent) return;
      Object.assign(currentNodes, mcpCloneJson(snapshots));
      targetParent.children = Array.isArray(targetParent.children) ? targetParent.children.filter((id: string) => id !== rootCopyId) : [];
      targetParent.children.splice(Math.min(insertIndex, targetParent.children.length), 0, rootCopyId);
      void applyDocumentMutation('mcp:copy-subtree', { ensureVisibleNodeId: rootCopyId, forceFullEdgeRebuild: true });
    },
    undo: () => {
      const currentNodes = getMindNodes();
      const targetParent = currentNodes?.[newParentId];
      if (!currentNodes) return;
      if (Array.isArray(targetParent?.children)) targetParent.children = targetParent.children.filter((id: string) => id !== rootCopyId);
      Object.keys(snapshots).forEach((id) => delete currentNodes[id]);
      void applyDocumentMutation('mcp:undo-copy-subtree', { ensureVisibleNodeId: newParentId, forceFullEdgeRebuild: true });
    },
    redo: () => {
      const currentNodes = getMindNodes();
      const targetParent = currentNodes?.[newParentId];
      if (!currentNodes || !targetParent) return;
      Object.assign(currentNodes, mcpCloneJson(snapshots));
      targetParent.children = Array.isArray(targetParent.children) ? targetParent.children.filter((id: string) => id !== rootCopyId) : [];
      targetParent.children.splice(Math.min(insertIndex, targetParent.children.length), 0, rootCopyId);
      void applyDocumentMutation('mcp:redo-copy-subtree', { ensureVisibleNodeId: rootCopyId, forceFullEdgeRebuild: true });
    },
  };
  executeCommand(command);
  return { ok: true, rootCopyId, idMap, subtree: mcpGetSubtree(rootCopyId, { includeNotes: true, includeImages: true }).subtree };
}

function mcpOutlineToMarkdown(outline: any) {
  const lines: string[] = [];
  const walk = (node: any, depth: number) => {
    if (!node) return;
    lines.push(`${'  '.repeat(depth)}- ${node.text || '(空节点)'}`);
    if (Array.isArray(node.children)) node.children.forEach((child: any) => walk(child, depth + 1));
  };
  (outline?.roots || []).forEach((root: any) => walk(root, 0));
  return lines.join('\n');
}

function mcpReadOpenDocument(params: any = {}) {
  const mode = params.mode || 'outline';
  if (mode === 'rawJson') return { docId: props.docId, filePath: props.filePath ?? null, doc: mcpCloneJson(props.doc) };
  if (mode === 'node') return handleMindMcpRequest('mind.getNode', params);
  if (mode === 'subtree') return handleMindMcpRequest('mind.getSubtree', params);
  if (mode === 'search') return handleMindMcpRequest('mind.searchNodes', params);
  const outline = mcpGetDocumentOutline(params);
  if (params.format === 'markdown') return { ...outline, markdown: mcpOutlineToMarkdown(outline) };
  return outline;
}

async function handleMindMcpRequest(method: string, params: any = {}) {
  switch (method) {
    case 'mind.getSaveSnapshot': {
      clearPersistTimer();
      if (editingSession.value) commitEditingSession();
      await flushPendingDocumentMutation();
      ensureMindRoots(props.doc);
      writeViewportToDoc();
      return {
        doc: toPlainDoc(props.doc),
        revision: String(contentRevision.value),
        isDirty: isDirty.value,
      };
    }
    case 'mind.applySaveResult': {
      props.doc.manifest = props.doc.manifest || {};
      if (typeof params.savedAt === 'string' && params.savedAt) props.doc.manifest.updatedAt = params.savedAt;
      if (typeof params.title === 'string' && params.title) props.doc.manifest.title = params.title;
      if (typeof params.filePath === 'string' && params.filePath) emit('filePathChange', params.filePath);
      lastSavedContentRevision.value = contentRevision.value;
      saveError.value = null;
      emitSaveState(params.filePath ?? props.filePath ?? null);
      return { ok: true, isDirty: isDirty.value };
    }
    case 'mind.getTransactionSnapshot':
      return {
        doc: toPlainDoc(props.doc),
        revision: String(contentRevision.value),
        isDirty: isDirty.value,
        history: history.snapshot(),
      };
    case 'mind.getHistoryState':
      return { revision: String(contentRevision.value), history: history.snapshot() };
    case 'mind.commitDocumentTransaction': {
      const transactionStartedAt = performance.now();
      const expectedRevision = params.expectedRevision == null ? null : String(params.expectedRevision);
      const currentRevision = String(contentRevision.value);
      if (expectedRevision != null && expectedRevision !== currentRevision) {
        const error: any = new Error(`Document revision mismatch. Expected ${expectedRevision}, current ${currentRevision}`);
        error.code = 'REVISION_MISMATCH';
        error.recoverable = true;
        throw error;
      }
      const beforeDoc = toPlainDoc(props.doc);
      const patchStartedAt = performance.now();
      const patch = buildMindDocumentPatch(beforeDoc, params.afterDoc);
      const patchBuildMs = performance.now() - patchStartedAt;
      let playback;
      const playbackStartedAt = performance.now();
      const preferInstant =
        !isDocumentActive.value
        || document.hidden
        || params.windowVisible === false
        || params.windowFocused === false;
      try {
        playback = await playMindTransactionPatch({
          target: props.doc,
          patch,
          activeBoardId: getActiveMind(props.doc)?.id ?? null,
          preferInstant,
          applyMutation: applyDocumentMutation,
          selectNode: (nodeId) => setSingleSelected(nodeId, { suppressRender: true, suppressFocus: true }),
          isCancelled: async () => {
            const status: any = await window.electronAPI.invoke('mind:mcpGetOperationStatus', { docId: props.docId });
            if (status?.stop?.reason === 'control-exited') {
              return {
                code: 'MCP_CONTROL_REVOKED',
                message: '用户已主动退出 AsyncTest Mind MCP 控制。',
              };
            }
            return status?.blocked === true || ['stopping', 'stopped'].includes(status?.status);
          },
          onProgress: async (progress) => {
            await window.electronAPI.invoke('mind:mcpUpdateOperationProgress', { ...progress, docId: props.docId });
          },
        });
      } catch (error) {
        const nodes = getMindNodes();
        const survivingSelection = [...selectedIds.value].filter((nodeId) => !!nodes[nodeId]);
        setSelection(survivingSelection, primarySelectedNodeId.value, {
          suppressRender: true,
          suppressFocus: true,
        });
        scheduleNodeCountStateEmit();
        throw error;
      }
      const playbackMs = performance.now() - playbackStartedAt;
      const plain = toPlainDoc(props.doc);
      if (playback.completedCount > 0 || playback.totalCount === 0) {
        const command = createMindTransactionCommand({
          transactionId: String(params.transactionId || ''),
          expectedRevision,
          ...(playback.stopped ? { afterDoc: plain } : { patch }),
          changed: params.changed,
        }, {
          getCurrentDoc: () => beforeDoc,
          getMutableDoc: () => props.doc,
          getActiveBoardId: () => getActiveMind(props.doc)?.id ?? null,
          bumpRevision: markContentDirty,
          applyMutation: applyDocumentMutation,
        });
        markContentDirty();
        history.recordExecuted(command);
      }
      const docSyncStartedAt = performance.now();
      await window.electronAPI.amind.docUpdate({ docId: props.docId, doc: plain });
      const docSyncMs = performance.now() - docSyncStartedAt;
      if (playback.stopped) {
        const error: any = new Error('User stopped AsyncTest Mind MCP operations for this window.');
        error.code = 'USER_STOPPED';
        error.recoverable = true;
        error.details = {
          transactionId: params.transactionId,
          completedCount: playback.completedCount,
          skippedCount: Math.max(0, playback.totalCount - playback.completedCount),
          dirty: isDirty.value,
          revision: String(contentRevision.value),
        };
        throw error;
      }
      return {
        ok: true,
        transactionId: params.transactionId,
        revision: String(contentRevision.value),
        dirty: isDirty.value,
        history: history.snapshot(),
        playback,
        execution: {
          mode: playback.mode,
          renderPassCount: playback.renderPassCount,
          firstRenderMs: playback.firstRenderMs == null ? null : Math.round(playback.firstRenderMs * 100) / 100,
          patchBuildMs: Math.round(patchBuildMs * 100) / 100,
          playbackMs: Math.round(playbackMs * 100) / 100,
          docSyncMs: Math.round(docSyncMs * 100) / 100,
          totalMs: Math.round((performance.now() - transactionStartedAt) * 100) / 100,
        },
      };
    }
    case 'mind.getWindowDocument': {
      const nodeStatistics = getCurrentMindNodeStatistics();
      return {
        docId: props.docId,
        filePath: props.filePath ?? null,
        title: props.doc?.manifest?.title ?? null,
        isDirty: isDirty.value,
        isSaving: isSaving.value,
        ...nodeStatistics,
        revision: String(contentRevision.value),
        history: history.snapshot(),
      };
    }
    case 'mind.getDocumentOutline':
      return mcpGetDocumentOutline(params);
    case 'mind.getNode': {
      const node = mcpSerializeNode(params.nodeId, params);
      if (!node) throw new Error(`Node not found: ${params.nodeId}`);
      return { node };
    }
    case 'mind.getNodes':
      return { nodes: (Array.isArray(params.nodeIds) ? params.nodeIds : []).map((nodeId: string) => mcpSerializeNode(nodeId, params)).filter(Boolean) };
    case 'mind.getSubtree':
      return mcpGetSubtree(params.nodeId, params);
    case 'mind.getParentChain':
      return mcpGetParentChain(params.nodeId, params);
    case 'mind.getChildren':
      return mcpGetChildren(params.nodeId, params);
    case 'mind.searchNodes':
      return mcpSearchNodes(params);
    case 'mind.findNodesByFilter':
      return mcpFindNodesByFilter(params);
    case 'mind.getSelection':
      return { nodeIds: Array.from(selectedIds.value), primaryId: primarySelectedNodeId.value };
    case 'mind.setSelection': {
      const nodeIds = Array.isArray(params.nodeIds) ? params.nodeIds : [];
      setSelection(nodeIds, params.primaryId ?? nodeIds[nodeIds.length - 1] ?? null, { suppressFocus: true });
      return { ok: true, nodeIds: Array.from(selectedIds.value), primaryId: primarySelectedNodeId.value };
    }
    case 'mind.updateNodeText': {
      const ok = agentSetNodeText(params.nodeId, String(params.text ?? ''));
      return { ok, node: mcpSerializeNode(params.nodeId, { includeNotes: true, includeImages: true }) };
    }
    case 'mind.updateNodeNote':
      return mcpUpdateNodeNote(params.nodeId, String(params.note ?? ''));
    case 'mind.updateNodeMetadata':
      return mcpUpdateNodeMetadata(params.nodeId, params.metadata);
    case 'mind.createNode':
      return mcpCreateNode(params.parentId, String(params.text ?? ''));
    case 'mind.createNodes':
      return mcpCreateNodes(params.parentId, params.nodes);
    case 'mind.deleteNode':
      return mcpDeleteNode(params.nodeId, params);
    case 'mind.moveNode':
      return mcpMoveNode(params.nodeId, params.newParentId, params.index);
    case 'mind.copySubtree':
      return mcpCopySubtree(params.nodeId, params.newParentId, params.index);
    case 'mind.applyNodeOperations': {
      const operations = Array.isArray(params.operations) ? params.operations : [];
      const results = [];
      for (const op of operations) {
        if (!op || typeof op !== 'object') continue;
        if (op.type === 'update_text') results.push(await handleMindMcpRequest('mind.updateNodeText', op));
        else if (op.type === 'update_note') results.push(await handleMindMcpRequest('mind.updateNodeNote', op));
        else if (op.type === 'update_metadata') results.push(await handleMindMcpRequest('mind.updateNodeMetadata', op));
        else if (op.type === 'create_node') results.push(await handleMindMcpRequest('mind.createNode', op));
        else if (op.type === 'delete_node') results.push(await handleMindMcpRequest('mind.deleteNode', op));
        else if (op.type === 'move_node') results.push(await handleMindMcpRequest('mind.moveNode', op));
        else if (op.type === 'copy_subtree') results.push(await handleMindMcpRequest('mind.copySubtree', op));
        else throw new Error(`Unsupported operation type: ${op.type}`);
      }
      const saved = params.saveAfterApply === true
        ? await saveDocument({ skipMinimumDuration: true, suppressAlert: true })
        : null;
      return { ok: true, results, saved };
    }
    case 'mind.saveDocument': {
      const saved = await saveDocument({ skipMinimumDuration: true, suppressAlert: true });
      return {
        ok: saved,
        needSaveAs: !props.filePath,
        docId: props.docId,
        filePath: props.filePath ?? null,
        savedAt: props.doc?.manifest?.updatedAt ?? null,
        title: props.doc?.manifest?.title ?? null,
      };
    }
    case 'mind.readOpenDocument':
      return await mcpReadOpenDocument(params);
    case 'mind.exportDocument': {
      const format = params.format || 'outline';
      if (format === 'rawJson') return { doc: mcpCloneJson(props.doc) };
      const outline = mcpGetDocumentOutline(params);
      if (format === 'markdown') return { markdown: mcpOutlineToMarkdown(outline) };
      return { outline };
    }
    default:
      throw new Error(`Unsupported Mind MCP method: ${method}`);
  }
}

async function respondMindMcpRequest(requestId: string, payload: any) {
  await window.electronAPI.invoke('mind:mcpResponse', { requestId, ...payload });
}

function setupMindAgentBridgeIfDev() {
  if (!import.meta.env.DEV) return;
  void import('@/mind/dev/agentBridge').then(({ setupMindAgentBridge }) => {
    setupMindAgentBridge({
      getRootNodeId,
      getChildIds: agentGetChildIds,
      addChild: (parentId: string, text: string) => agentAddChildNode(parentId, text),
      setNodeText: agentSetNodeText,
      deleteNode: agentDeleteNode,
      addRelation: (fromId: string, toId: string) => {
        const command = createCreateRelationCommand(fromId, toId);
        if (!command) return false;
        executeCommand(command);
        return true;
      },
      save: () => saveDocument(),
      focus: (nodeId: string) => setSelection([nodeId], nodeId),
    });
  });
}

function onViewportNativeScrollGuard() {
  const el = viewportRef.value;
  if (!el) return;
  if (el.scrollTop !== 0) el.scrollTop = 0;
  if (el.scrollLeft !== 0) el.scrollLeft = 0;
}

let documentRuntimeListenersAttached = false;
let documentRuntimeActivatedOnce = false;

function attachDocumentRuntimeListeners() {
  if (documentRuntimeListenersAttached) return;
  documentRuntimeListenersAttached = true;
  if (viewportRef.value) viewportRef.value.addEventListener('wheel', onWheel as any, { passive: false });
  if (viewportRef.value) viewportRef.value.addEventListener('scroll', onViewportNativeScrollGuard, { passive: true });
  if (viewportRef.value) {
    resizeObserver = new ResizeObserver(() => {
      if (isDocumentActive.value) handleResize();
    });
    resizeObserver.observe(viewportRef.value);
  }
  window.addEventListener('resize', handleResize);
  window.addEventListener('keydown', onWindowKeyDown, true);
  window.addEventListener('copy', onWindowCopy, true);
  window.addEventListener('paste', onWindowPaste, true);
  window.addEventListener('compositionstart', onCompositionStart, true);
  window.addEventListener('compositionend', onCompositionEnd, true);
  window.addEventListener('pointermove', trackGlobalPointerPosition, true);
  window.addEventListener('pointerdown', trackGlobalPointerPosition, true);
  window.addEventListener('pointerdown', onSearchExportDropdownPointerDown, true);
}

function detachDocumentRuntimeListeners() {
  if (!documentRuntimeListenersAttached) return;
  documentRuntimeListenersAttached = false;
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (viewportRef.value) viewportRef.value.removeEventListener('wheel', onWheel as any);
  if (viewportRef.value) viewportRef.value.removeEventListener('scroll', onViewportNativeScrollGuard);
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('keydown', onWindowKeyDown, true);
  window.removeEventListener('copy', onWindowCopy, true);
  window.removeEventListener('paste', onWindowPaste, true);
  window.removeEventListener('compositionstart', onCompositionStart, true);
  window.removeEventListener('compositionend', onCompositionEnd, true);
  window.removeEventListener('pointermove', trackGlobalPointerPosition, true);
  window.removeEventListener('pointerdown', trackGlobalPointerPosition, true);
  window.removeEventListener('pointerdown', onSearchExportDropdownPointerDown, true);
  cleanup();
}

async function activateDocumentRuntime(reason: string) {
  if (!isDocumentActive.value) return;
  attachDocumentRuntimeListeners();
  setupMindAgentBridgeIfDev();
  await nextTick();
  if (!isDocumentActive.value) return;
  resizeToViewport();
  await redrawAll(documentRuntimeActivatedOnce ? `reactivate:${reason}` : 'mounted');
  documentRuntimeActivatedOnce = true;
  emitSaveState();
  emitNodeCountState();
  syncStylePanelFromSelection();
}

function deactivateDocumentRuntime() {
  if (editingSession.value) commitEditingSession();
  drillDownRootId.value = null;
  closeAccessoryPopover();
  hoveredAccessory.value = null;
  cancelMindAiCameraAnimation?.();
  cancelMindAiCameraAnimation = null;
  cancelInteraction('document-deactivated');
  detachDocumentRuntimeListeners();
  if (drawRafId != null) cancelAnimationFrame(drawRafId);
  drawRafId = null;
  canvasPixelW.value = 1;
  canvasPixelH.value = 1;
}

onMounted(() => {
  logRendererDebugInstructions();
  removeFontEpochListener = subscribeMindFontLayoutEpoch(() => {
    scheduleFontReloadRelayout();
  });
  removeMindFontUpdateListener = window.electronAPI.on('amind:mind-fonts-updated', async (_event: any, payload: MindFontCatalogPayload) => {
    await applyMindFontCatalog(payload);
  });
  if (isDocumentActive.value) {
    void bootstrapMindFonts();
    void activateDocumentRuntime('initial');
  }
});

watch(isDocumentActive, (active) => {
  if (active) {
    void bootstrapMindFonts();
    void activateDocumentRuntime('tab-switch');
    return;
  }
  deactivateDocumentRuntime();
});

watch(
  () => props.doc,
  () => {
    if (!props.doc) {
      emitNodeCountState();
      return;
    }
    ensureMindRoots(props.doc);
    if (!isDocumentActive.value) return;
    if (isLocalDocWatchSuppressed()) return;
    redrawAll('watch:doc');
    scheduleNodeCountStateEmit();
  },
  { deep: false }
);

watch(
  [isDirty, isSaving, () => props.filePath],
  () => {
    emitSaveState();
  },
  { immediate: true }
);

watch(
  [contentRevision, isDirty],
  ([, dirty], [, wasDirty]) => {
    if (!props.docId) return;
    if (!dirty) {
      clearAutoDraftTimer();
      lastDraftSavedRevision = -1;
      if (wasDirty) {
        void window.electronAPI.amind.recoveryClearDraft?.({ docId: props.docId }).catch(() => {});
      }
      return;
    }
    clearAutoDraftTimer();
    autoDraftTimerId = window.setTimeout(() => {
      void flushRecoveryDraftNow();
    }, AUTO_DRAFT_DEBOUNCE_MS);
  }
);

watch(
  [selectedIds, contentRevision],
  () => {
    scheduleNodeCountStateEmit();
  },
  { immediate: true, deep: false }
);

watch(
  [primarySelectedNodeId, contentRevision],
  () => {
    scheduleStylePanelSync();
  },
  { immediate: true, deep: false }
);

watch(
  searchTextQuery,
  (nextQuery) => {
    clearSearchTextQueryDebounceTimer();
    const normalizedQuery = normalizeSearchQuery(nextQuery);
    if (!normalizedQuery) {
      searchResolvedTextQuery.value = '';
      return;
    }
    searchTextQueryDebounceTimerId = window.setTimeout(() => {
      searchTextQueryDebounceTimerId = null;
      searchResolvedTextQuery.value = normalizeSearchQuery(searchTextQuery.value);
    }, SEARCH_TEXT_QUERY_DEBOUNCE_MS);
  },
  { immediate: true }
);

watch(
  [() => !!props.showSearchPanel, contentRevision],
  ([visible]) => {
    if (!visible) return;
    rebuildSearchNodeEntries();
  },
  { immediate: true, deep: false }
);

watch(
  searchResultScrollRef,
  () => {
    nextTick().then(() => {
      bindSearchResultResizeObserver();
      updateSearchResultScrollMetrics();
    });
  },
  { deep: false }
);

watch(
  [
    () => !!props.showSearchPanel,
    () => searchPanelTab.value,
    () => searchResolvedTextQuery.value,
    () => searchMarkerKeys.value.join('|'),
    () => searchLabels.value.join('|'),
    contentRevision,
  ],
  ([visible]) => {
    closeSearchExportDropdown();
    if (!visible) {
      stopSearchResultScrollbarDrag();
      teardownSearchResultResizeObserver();
      resetSearchResultScrollMetrics();
      return;
    }
    nextTick().then(() => {
      bindSearchResultResizeObserver();
      updateSearchResultScrollMetrics();
    });
  },
  { immediate: true, deep: false }
);

watch(
  () => searchResolvedTextQuery.value,
  () => {
    selectedSearchResultNodeId.value = null;
  }
);

watch(
  () => searchTextResults.value.map((entry) => `${entry.nodeId}:${entry.singleLineText}`).join('|'),
  () => {
    selectedSearchResultNodeId.value = null;
  }
);

watch(
  selectedIds,
  (nextSelection) => {
    if (isSelectionWatchSuppressed()) return;
    if (!nextSelection.size) {
      primarySelectedNodeId.value = null;
      selectionAnchorNodeId.value = null;
      selectionAnchorByGroup.value = {};
      return;
    }
    if (!primarySelectedNodeId.value || !nextSelection.has(primarySelectedNodeId.value)) {
      primarySelectedNodeId.value = Array.from(nextSelection).at(-1) ?? null;
    }
    const nextGroupAnchors = { ...selectionAnchorByGroup.value };
    for (const [groupKey, anchorId] of Object.entries(nextGroupAnchors)) {
      if (!nextSelection.has(anchorId)) delete nextGroupAnchors[groupKey];
    }
    selectionAnchorByGroup.value = nextGroupAnchors;
    if (!selectionAnchorNodeId.value || !nextSelection.has(selectionAnchorNodeId.value)) {
      selectionAnchorNodeId.value = primarySelectedNodeId.value;
    }
    if (selectionAnchorNodeId.value) {
      const groupKey = getSelectionGroupKey(selectionAnchorNodeId.value);
      if (groupKey && !selectionAnchorByGroup.value[groupKey]) {
        selectionAnchorByGroup.value = {
          ...selectionAnchorByGroup.value,
          [groupKey]: selectionAnchorNodeId.value,
        };
      }
    }
  },
  { deep: false }
);

watch(
  () => ({
    editingNodeId: editingSession.value?.nodeId ?? null,
    primaryId: primarySelectedNodeId.value,
    selectionVersion: selectedIds.value,
  }),
  () => {
    const current = imageInteraction.value;
    if (!current) return;
    if (editingSession.value || !selectedIds.value.has(current.nodeId) || primarySelectedNodeId.value !== current.nodeId) {
      clearImageInteraction('selection-or-editing-changed');
      requestRender();
    }
  }
);

watch(
  () => ({
    editingNodeId: editingSession.value?.nodeId ?? null,
    primaryId: primarySelectedNodeId.value,
    selectionVersion: selectedIds.value,
  }),
  () => {
    const current = nodeWidthInteraction.value;
    if (!current) return;
    if (editingSession.value || !selectedIds.value.has(current.nodeId) || primarySelectedNodeId.value !== current.nodeId) {
      clearNodeWidthInteraction('selection-or-editing-changed');
      requestRender();
    }
  }
);

onBeforeUnmount(() => {
  cancelMindAiCameraAnimation?.();
  cancelMindAiCameraAnimation = null;
  clearSearchTextQueryDebounceTimer();
  stopSearchResultScrollbarDrag();
  teardownSearchResultResizeObserver();
  if (activeMindPerfCameraFpsSession) finishMindPerfCameraFpsSession(activeMindPerfCameraFpsSession, 'unmount');
  clearCollapseTagHideTimer();
  detachDocumentRuntimeListeners();
  pendingDocumentCloseResolver?.(false);
  pendingDocumentCloseResolver = null;
  removeFontEpochListener?.();
  removeFontEpochListener = null;
  if (fontReloadRelayoutRafId != null) cancelAnimationFrame(fontReloadRelayoutRafId);
  fontReloadRelayoutRafId = null;
  removeMindFontUpdateListener?.();
  removeMindFontUpdateListener = null;
  clearNodeWidthInteraction('beforeUnmount');
  clearImageInteraction('beforeUnmount');
  clearPersistTimer();
  clearAutoDraftTimer();
  cleanup();
  cleanupMarquee();
  cancelInteraction('beforeUnmount');
  removeGlobalDragListeners();
  if (mutationFlushRafId != null) cancelAnimationFrame(mutationFlushRafId);
  mutationFlushRafId = null;
  clearPendingDirectTypeFocusRetry();
  pendingMutationResolvers.forEach((resolver) => {
    resolver.release();
    resolver.resolve();
  });
  pendingMutationResolvers = [];
  onScrollbarMouseUp();
  hoverNodeId.value = null;
  resizeObserver?.disconnect();
  resizeObserver = null;
  cancelPendingDragBootstrap();
  stopMarqueeAutoPanLoop();
  if (drawRafId != null) cancelAnimationFrame(drawRafId);
  if (emitNodeCountRafId != null) cancelAnimationFrame(emitNodeCountRafId);
  if (syncStylePanelRafId != null) cancelAnimationFrame(syncStylePanelRafId);
  if (viewportRef.value) viewportRef.value.removeEventListener('wheel', onWheel as any);
  if (viewportRef.value) viewportRef.value.removeEventListener('scroll', onViewportNativeScrollGuard);
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('keydown', onWindowKeyDown, true);
  window.removeEventListener('copy', onWindowCopy, true);
  window.removeEventListener('paste', onWindowPaste, true);
  window.removeEventListener('compositionstart', onCompositionStart, true);
  window.removeEventListener('compositionend', onCompositionEnd, true);
  window.removeEventListener('pointermove', trackGlobalPointerPosition, true);
  window.removeEventListener('pointerdown', trackGlobalPointerPosition, true);
  window.removeEventListener('pointerdown', onSearchExportDropdownPointerDown, true);
});
</script>

<style scoped lang="scss">
.mind-ime-capture {
  position: absolute;
  left: -10000px;
  top: -10000px;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: 0;
  border: 0;
  outline: none;
  resize: none;
  overflow: hidden;
  background: transparent;
  color: transparent;
  caret-color: transparent;
  opacity: 0;
  pointer-events: none;
  z-index: 7;
  white-space: pre-wrap;
  word-break: break-word;
  box-sizing: border-box;
}

.main-layout {
  position: relative;
  height: 100%;
  width: 100%;
  min-width: 0;
  overflow: hidden;
}

.main-container {
  width: 100%;
  height: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow: hidden;
  position: relative;
  background: #ffffff;
  border: none;
  border-radius: 10px;
  outline: none;
  box-shadow: none;
  /* 类似 XMind：禁止浏览器触控默认行为（可选） */
  touch-action: none;
  cursor: default;
}

.main-container:focus,
.main-container:focus-visible {
  outline: none;
  box-shadow: none;
}

.mind-ai-input-lock {
  position: absolute;
  inset: 0;
  z-index: 40;
  cursor: wait;
  background: transparent;
}

/* ===== Floating Studio Drawers (Non-squeezing Overlays) ===== */

.search-panel-shell,
.format-panel-shell {
  position: absolute;
  top: 12px;
  bottom: 14px;
  z-index: 26;
  display: flex;
  pointer-events: auto;
}

.search-panel-shell {
  left: 12px;
  width: 274px;
  max-width: calc(100% - 24px);
}

.format-panel-shell {
  right: 14px;
  width: 280px;
  max-width: calc(100% - 28px);
}

.mind-drawer-left-enter-active,
.mind-drawer-left-leave-active,
.mind-drawer-right-enter-active,
.mind-drawer-right-leave-active {
  transition:
    opacity 0.2s cubic-bezier(0.22, 1, 0.36, 1),
    transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.mind-drawer-left-enter-from,
.mind-drawer-left-leave-to {
  opacity: 0;
  transform: translateX(-14px);
}

.mind-drawer-right-enter-from,
.mind-drawer-right-leave-to {
  opacity: 0;
  transform: translateX(14px);
}

.search-panel,
.format-panel {
  width: 100%;
  height: 100%;
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.93);
  backdrop-filter: blur(22px) saturate(1.3);
  -webkit-backdrop-filter: blur(22px) saturate(1.3);
  border: 1px solid rgba(15, 23, 42, 0.085);
  box-shadow:
    0 18px 42px -10px rgba(15, 23, 42, 0.13),
    0 4px 14px -2px rgba(15, 23, 42, 0.05),
    inset 0 1px 0 rgba(255, 255, 255, 0.92);
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 10px 9px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.065);
  background: rgba(255, 255, 255, 0.65);
  flex: 0 0 auto;
}

.drawer-segmented {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: rgba(15, 23, 42, 0.055);
}

.drawer-segmented--triple {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.drawer-segment-btn {
  height: 26px;
  padding: 0 8px;
  border: none;
  border-radius: 6.5px;
  background: transparent;
  color: #64748b;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease;
}

.drawer-segment-btn:hover:not(.is-active) {
  color: #1e293b;
}

.drawer-segment-btn.is-active {
  background: #ffffff;
  color: #0f172a;
  font-weight: 700;
  box-shadow:
    0 1px 3px rgba(15, 23, 42, 0.1),
    0 1px 1px rgba(15, 23, 42, 0.04);
}

.drawer-segment-badge {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: #0f172a;
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
}

.drawer-close-btn {
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.drawer-close-btn:hover {
  background: rgba(15, 23, 42, 0.06);
  color: #0f172a;
}

.search-panel-body,
.format-panel-body {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
}

.search-panel-body {
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 10px 10px 8px;
}

.format-panel-body {
  overflow-y: auto;
  overflow-x: hidden;
  padding: 8px 12px 16px;
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 163, 184, 0.4) transparent;
}

.format-panel-body::-webkit-scrollbar {
  width: 5px;
}

.format-panel-body::-webkit-scrollbar-track {
  background: transparent;
}

.format-panel-body::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.36);
  border-radius: 999px;
}

.format-panel-body::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 116, 139, 0.54);
}

/* ===== Left Drawer: Search & Filter ===== */

.search-pane {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  min-width: 0;
  flex: 1 1 auto;
}

.search-composer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.search-input-field {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 6px 0 10px;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: rgba(248, 250, 252, 0.9);
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease,
    box-shadow 0.16s ease;
}

.search-input-field:focus-within {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.32);
  box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.06);
}

.search-input-icon {
  flex: 0 0 auto;
  color: #94a3b8;
  transition: color 0.15s ease;
}

.search-input-field:focus-within .search-input-icon {
  color: #475569;
}

.search-input-control {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: #0f172a;
  font-size: 12.5px;
  font-weight: 500;
}

.search-input-control::placeholder {
  color: #94a3b8;
  font-weight: 400;
}

.search-input-clear {
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.07);
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.search-input-clear:hover {
  background: rgba(15, 23, 42, 0.14);
  color: #0f172a;
}

.search-replace-toggle {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.search-replace-toggle:hover {
  background: rgba(15, 23, 42, 0.07);
  color: #0f172a;
}

.search-replace-toggle.is-open {
  background: #0f172a;
  color: #ffffff;
}

.search-replace-drawer {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.search-replace-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.search-pill-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #1e293b;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.search-pill-btn:hover:not(:disabled) {
  background: #f8fafc;
  border-color: rgba(15, 23, 42, 0.22);
}

.search-pill-btn--dark {
  border-color: #0f172a;
  background: #0f172a;
  color: #ffffff;
}

.search-pill-btn--dark:hover:not(:disabled) {
  background: #1e293b;
  border-color: #1e293b;
}

.search-pill-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.search-replace-expand-enter-active,
.search-replace-expand-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.search-replace-expand-enter-from,
.search-replace-expand-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.search-status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 2px 2px 0;
  min-height: 24px;
}

.search-status-main {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1 1 auto;
}

.search-status-count {
  color: #475569;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.search-step-group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: rgba(15, 23, 42, 0.05);
}

.search-step-btn {
  width: 22px;
  height: 20px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: #475569;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.search-step-btn:hover {
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.search-clear-link {
  flex: 0 0 auto;
  border: none;
  background: transparent;
  padding: 2px 4px;
  color: #64748b;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  border-radius: 5px;
  transition: color 0.14s ease, background-color 0.14s ease;
}

.search-clear-link:hover {
  color: #0f172a;
  background: rgba(15, 23, 42, 0.05);
}

.search-marker-groups {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 0 0 auto;
  min-height: 0;
  max-height: 44%;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 2px 4px 6px 2px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 163, 184, 0.4) transparent;
}

.search-marker-groups::-webkit-scrollbar {
  width: 4px;
}

.search-marker-groups::-webkit-scrollbar-track {
  background: transparent;
}

.search-marker-groups::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.38);
  border-radius: 999px;
}

.search-results-chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  max-width: 120px;
  padding: 0 7px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.06);
  color: #334155;
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.search-result-shell {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}

.search-result-list-shell {
  flex: 1 1 auto;
  height: 100%;
  min-height: 0;
  min-width: 0;
  overflow: auto;
  box-sizing: border-box;
  padding: 2px 10px 10px 2px;
  scrollbar-width: none;
}

.search-result-list-shell::-webkit-scrollbar {
  width: 0;
  height: 0;
}

.search-result-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: max-content;
  min-width: 100%;
}

.search-result-item {
  position: relative;
  width: max-content;
  min-width: 100%;
  display: grid;
  grid-template-columns: 22px auto;
  align-items: center;
  gap: 6px;
  padding: 7px 9px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease;
}

.search-result-item:hover {
  background: rgba(15, 23, 42, 0.045);
}

.search-result-item.is-active {
  background: rgba(15, 23, 42, 0.075);
  border-color: rgba(15, 23, 42, 0.12);
}

.search-result-item.is-active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 2.5px;
  border-radius: 999px;
  background: #0f172a;
}

.search-result-order {
  color: #94a3b8;
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
}

.search-result-item.is-active .search-result-order {
  color: #0f172a;
}

.search-result-text {
  color: #1e293b;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.45;
  white-space: nowrap;
}

.search-result-item.is-active .search-result-text {
  color: #0f172a;
  font-weight: 600;
}

.search-result-mark {
  background: rgba(250, 204, 21, 0.36);
  color: #0f172a;
  padding: 0 1px;
  margin: 0 -1px;
  border-radius: 3px;
  font-weight: 700;
}

.search-result-text[data-empty='true']::before {
  content: ' ';
}

.search-idle-state,
.search-empty-state {
  flex: 1 1 auto;
  min-height: 120px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 20px 16px;
  text-align: center;
}

.search-idle-state--compact {
  min-height: 72px;
  padding: 12px;
}

.search-empty-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.045);
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 2px;
}

.search-empty-title {
  margin: 0;
  color: #334155;
  font-size: 12.5px;
  font-weight: 600;
}

.search-empty-desc {
  margin: 0;
  color: #94a3b8;
  font-size: 11.5px;
  line-height: 1.55;
  max-width: 210px;
}

.search-empty-action {
  margin-top: 4px;
  height: 26px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #334155;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.search-empty-action:hover {
  background: #f8fafc;
  border-color: rgba(15, 23, 42, 0.24);
  color: #0f172a;
}

.search-panel-footer {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 10px;
  border-top: 1px solid rgba(15, 23, 42, 0.065);
  background: rgba(248, 250, 252, 0.72);
}

.search-export-dropdown {
  position: relative;
  flex: 0 0 86px;
}

.search-export-trigger {
  width: 100%;
  height: 30px;
  padding: 0 8px 0 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 8px;
  background: #ffffff;
  color: #0f172a;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.search-export-trigger:hover:not(:disabled) {
  border-color: rgba(15, 23, 42, 0.22);
  background: #f8fafc;
}

.search-export-trigger:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.search-export-trigger-value {
  color: #0f172a;
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.search-export-trigger-chevron {
  color: #64748b;
  transition: transform 0.18s ease;
}

.search-export-dropdown.is-open .search-export-trigger-chevron {
  transform: rotate(180deg);
}

.search-export-menu {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 0;
  z-index: 16;
  min-width: 112px;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(16px);
  box-shadow:
    0 12px 28px rgba(15, 23, 42, 0.14),
    0 2px 6px rgba(15, 23, 42, 0.06);
}

.search-export-option {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border: none;
  border-radius: 6.5px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.search-export-option:hover {
  background: rgba(15, 23, 42, 0.05);
}

.search-export-option.is-active {
  background: rgba(15, 23, 42, 0.07);
}

.search-export-option-title {
  color: #0f172a;
  font-size: 12px;
  font-weight: 600;
}

.search-export-option-check {
  color: #0f172a;
}

.search-export-submit {
  flex: 1 1 auto;
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid #0f172a;
  background: #0f172a;
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    opacity 0.15s ease;
}

.search-export-submit:hover:not(:disabled) {
  background: #1e293b;
  border-color: #1e293b;
}

.search-export-submit:disabled {
  border-color: rgba(15, 23, 42, 0.08);
  background: rgba(15, 23, 42, 0.06);
  color: #94a3b8;
  cursor: not-allowed;
}

.search-export-menu-enter-active,
.search-export-menu-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.16s ease;
  transform-origin: bottom left;
}

.search-export-menu-enter-from,
.search-export-menu-leave-to {
  opacity: 0;
  transform: translateY(4px) scale(0.97);
}

.search-panel-scrollbar {
  position: absolute;
  z-index: 8;
  border-radius: 999px;
  background: transparent;
  user-select: none;
}

.search-panel-scrollbar-x {
  left: 2px;
  right: 10px;
  bottom: 0;
  height: 6px;
}

.search-panel-scrollbar-y {
  top: 2px;
  right: 0;
  bottom: 10px;
  width: 6px;
}

.search-panel-scrollbar-thumb {
  position: absolute;
  left: 0;
  top: 0;
  border-radius: 999px;
  background: rgba(100, 116, 139, 0.28);
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.search-panel-scrollbar-thumb:hover,
.search-panel-scrollbar-thumb.is-dragging {
  background: rgba(71, 85, 105, 0.5);
}

.search-panel-scrollbar-thumb.is-disabled {
  cursor: default;
  opacity: 0.4;
}

.search-panel-scrollbar-x .search-panel-scrollbar-thumb {
  height: 100%;
}

.search-panel-scrollbar-y .search-panel-scrollbar-thumb {
  width: 100%;
}

/* ===== Right Drawer: Format & Style Inspector ===== */

.format-selection-banner {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 8px 10px 2px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.92);
  color: #475569;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.35;
}

.format-selection-banner-icon {
  flex: 0 0 auto;
  color: #64748b;
}

.style-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.inspector-section {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 10px 0 13px;
}

.inspector-section + .inspector-section {
  border-top: 1px solid rgba(15, 23, 42, 0.065);
}

.inspector-section--theme {
  padding-top: 6px;
}

.inspector-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.inspector-section-title {
  margin: 0;
  color: #0f172a;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.inspector-selection-pill {
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 7px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.065);
  color: #334155;
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.inspector-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.inspector-field-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.inspector-field--grow {
  flex: 4 1 0;
}

.inspector-field--align {
  flex: 3 1 0;
}

.inspector-label {
  color: #64748b;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.style-tile-strip {
  display: grid;
  gap: 5px;
}

.style-tile-strip--5 {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.style-tile-strip--4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.style-mini-tile {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 5px 3px 5px;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.85);
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease,
    box-shadow 0.15s ease;
}

.style-mini-tile:hover {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.22);
}

.style-mini-tile.is-selected {
  background: #ffffff;
  border-color: #0f172a;
  box-shadow: 0 0 0 1px #0f172a;
}

.style-mini-tile-art {
  display: block;
  width: 100%;
  max-width: 44px;
}

.style-mini-tile-art :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
}

.style-mini-tile-label {
  color: #475569;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.1;
  white-space: nowrap;
}

.style-mini-tile.is-selected .style-mini-tile-label {
  color: #0f172a;
  font-weight: 700;
}

.style-control-mask-shell {
  position: relative;
}

.style-control-mask {
  position: absolute;
  inset: 0;
  border-radius: 9px;
  background: rgba(248, 250, 252, 0.65);
  backdrop-filter: saturate(0.8);
  pointer-events: auto;
  z-index: 2;
}

.style-font-list.is-editing-locked,
.style-size-grid.is-editing-locked {
  opacity: 0.45;
  filter: saturate(0.75);
}

.style-color-picker {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.style-more-color-button {
  align-self: flex-start;
  height: 26px;
  padding: 0 10px;
  border: 1px solid rgba(203, 213, 225, 0.9);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.98);
  color: #334155;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}

.style-color-slider-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px;
  border: 1px solid rgba(203, 213, 225, 0.82);
  border-radius: 10px;
  background: rgba(248, 250, 252, 0.96);
}

.style-color-slider-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #475569;
  font-size: 11px;
  font-weight: 800;
}

.style-color-slider-swatch {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.24);
}

.style-color-slider {
  display: block;
  width: 100%;
  padding: 4px 0;
  cursor: pointer;
}

.style-color-slider-track {
  position: relative;
  display: block;
  width: 100%;
  height: 10px;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    #ff0000 0%,
    #ffff00 17%,
    #00ff00 33%,
    #00ffff 50%,
    #0000ff 67%,
    #ff00ff 83%,
    #ff0000 100%
  );
  cursor: pointer;
  box-shadow:
    inset 0 0 0 1px rgba(15, 23, 42, 0.1),
    0 1px 2px rgba(15, 23, 42, 0.08);
}

.style-color-slider-thumb {
  display: block;
  width: 12px;
  height: 12px;
  border-radius: 999px;
  border: 2px solid #ffffff;
  background: #0f172a;
  cursor: pointer;
  box-shadow: 0 1px 5px rgba(15, 23, 42, 0.24);
}

.style-color-item {
  position: relative;
  width: 26px;
  height: 26px;
  justify-self: center;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}

.style-color-item:hover {
  transform: scale(1.1);
}

.style-color-item[data-state='checked'] {
  box-shadow:
    0 0 0 2px #ffffff,
    0 0 0 3.5px #0f172a;
}

.style-color-swatch {
  width: 24px;
  height: 24px;
  display: inline-block;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.14);
}

.style-color-indicator {
  position: absolute;
  inset: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #0f172a;
  pointer-events: none;
}

.style-color-indicator.is-light {
  color: #ffffff;
  filter: drop-shadow(0 1px 1px rgba(15, 23, 42, 0.35));
}

.inspector-segmented {
  display: grid;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: rgba(15, 23, 42, 0.055);
}

.inspector-segmented--5 {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.inspector-segmented--4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.inspector-segmented--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.style-weight-seg,
.style-seg-icon-btn {
  min-width: 0;
  height: 26px;
  border: none;
  border-radius: 6.5px;
  background: transparent;
  color: #475569;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    color 0.14s ease,
    box-shadow 0.14s ease;
}

.style-weight-seg:hover:not(.is-selected),
.style-seg-icon-btn:hover:not(.is-selected) {
  color: #0f172a;
  background: rgba(255, 255, 255, 0.55);
}

.style-weight-seg.is-selected,
.style-seg-icon-btn.is-selected {
  background: #ffffff;
  color: #0f172a;
  box-shadow:
    0 1px 3px rgba(15, 23, 42, 0.1),
    0 1px 1px rgba(15, 23, 42, 0.04);
}

.style-weight-line {
  width: 24px;
  max-width: 72%;
  border-radius: 999px;
  background: currentColor;
}

.style-font-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.style-font-row {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.075);
  background: rgba(248, 250, 252, 0.72);
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease,
    box-shadow 0.15s ease,
    opacity 0.15s ease;
}

.style-font-row:hover:not(:disabled) {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.2);
}

.style-font-row.is-selected {
  background: #ffffff;
  border-color: #0f172a;
  box-shadow: 0 0 0 1px #0f172a;
}

.style-font-row.is-disabled {
  cursor: not-allowed;
  opacity: 0.65;
}

.style-font-row.is-busy {
  border-color: rgba(59, 130, 246, 0.34);
}

.style-font-row.is-failed {
  border-color: rgba(239, 68, 68, 0.34);
}

.style-font-sample {
  flex: 0 0 auto;
  width: 26px;
  height: 24px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.05);
  color: #0f172a;
  font-size: 14px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.style-font-row.is-selected .style-font-sample {
  background: #0f172a;
  color: #ffffff;
}

.style-font-copy {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
  text-align: left;
}

.style-font-title {
  color: #0f172a;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.style-font-stack {
  color: #94a3b8;
  font-size: 10px;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.style-font-check {
  flex: 0 0 auto;
  color: #0f172a;
}

.style-font-status {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.style-font-status.is-downloading {
  color: #1d4ed8;
  background: rgba(219, 234, 254, 0.9);
}

.style-font-status.is-failed {
  color: #b91c1c;
  background: rgba(254, 226, 226, 0.92);
}

.style-font-status.is-unavailable {
  color: #475569;
  background: rgba(226, 232, 240, 0.9);
}

.style-font-status-spinner {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  border: 1.5px solid currentColor;
  border-right-color: transparent;
  animation: style-font-spin 0.75s linear infinite;
}

.style-size-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
}

.style-size-chip {
  min-width: 0;
  height: 27px;
  padding: 0;
  border-radius: 7px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.85);
  color: #334155;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;
}

.style-size-chip:hover:not(.is-selected) {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.22);
  color: #0f172a;
}

.style-size-chip.is-selected {
  border-color: #0f172a;
  background: #0f172a;
  color: #ffffff;
  font-weight: 700;
}

/* ===== Marker Panel ===== */

.marker-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 4px;
}

.marker-panel.is-disabled {
  user-select: none;
}

.marker-mode-segmented {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: rgba(15, 23, 42, 0.055);
}

.marker-mode-seg-btn {
  height: 26px;
  border: none;
  border-radius: 6.5px;
  background: transparent;
  color: #64748b;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.marker-mode-seg-btn.is-active {
  background: #ffffff;
  color: #0f172a;
  font-weight: 700;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
}

.marker-mode-seg-btn--danger.is-active {
  color: #be123c;
  background: #fff1f2;
  box-shadow: 0 1px 2px rgba(190, 18, 60, 0.12);
}

.marker-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.marker-group-title {
  margin: 0;
  color: #64748b;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.marker-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}

.marker-tile {
  aspect-ratio: 1;
  width: 100%;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    transform 0.14s ease;
}

.marker-panel.is-disabled .marker-tile,
.marker-panel.is-disabled .marker-mode-seg-btn,
.marker-panel.is-disabled .marker-clear-button {
  pointer-events: none;
}

.marker-tile:hover {
  background: rgba(15, 23, 42, 0.06);
  transform: scale(1.08);
}

.search-marker-tile.is-selected {
  background: rgba(15, 23, 42, 0.09);
  border-color: rgba(15, 23, 42, 0.4);
  box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.18);
}

.marker-tile-icon {
  width: 20px;
  height: 20px;
  object-fit: contain;
  pointer-events: none;
}

.marker-footer-actions {
  margin-top: 2px;
  padding-top: 12px;
  border-top: 1px solid rgba(15, 23, 42, 0.065);
}

.marker-clear-button {
  width: 100%;
  height: 30px;
  border: 1px solid rgba(225, 29, 72, 0.16);
  border-radius: 8px;
  background: rgba(255, 241, 242, 0.85);
  color: #be123c;
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease;
}

.marker-clear-button:hover {
  background: rgba(255, 228, 230, 0.95);
  border-color: rgba(225, 29, 72, 0.3);
}

/* ===== Theme Panel ===== */

.theme-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.theme-card-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

.theme-card {
  position: relative;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 11px;
  background: #ffffff;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.theme-card:hover {
  border-color: rgba(15, 23, 42, 0.28);
  box-shadow: 0 8px 18px -6px rgba(15, 23, 42, 0.1);
  transform: translateY(-1px);
}

.theme-mini-canvas {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 62px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.06);
  background-color: #f8fafc;
  background-image: radial-gradient(rgba(148, 163, 184, 0.24) 1px, transparent 1px);
  background-size: 10px 10px;
}

.theme-mini-root {
  flex: 0 0 auto;
  height: 24px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);
}

.theme-mini-connector {
  width: 12px;
  height: 1.5px;
  background: rgba(148, 163, 184, 0.55);
  border-radius: 999px;
}

.theme-mini-branches {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.theme-mini-branch-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.theme-mini-pill {
  width: 28px;
  height: 8px;
  border-radius: 999px;
}

.theme-mini-leaf {
  width: 38px;
  height: 7px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 0.75px rgba(15, 23, 42, 0.08);
}

.theme-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
}

.theme-card-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  text-align: left;
  min-width: 0;
}

.theme-card-title {
  color: #0f172a;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
}

.theme-card-description {
  color: #64748b;
  font-size: 11px;
  line-height: 1.3;
}

.theme-card-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}

.theme-card-icon-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  color: #64748b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.theme-card-icon-btn:hover {
  background: rgba(15, 23, 42, 0.07);
  color: #0f172a;
}

.theme-card-icon-btn.is-danger:hover {
  background: rgba(255, 228, 230, 0.9);
  color: #be123c;
}

.theme-custom-button {
  width: 100%;
  height: 32px;
  border: 1px dashed rgba(15, 23, 42, 0.2);
  border-radius: 9px;
  background: rgba(248, 250, 252, 0.65);
  color: #334155;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.theme-custom-button:hover {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.42);
  color: #0f172a;
}

.theme-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(6px);
}

.theme-dialog {
  width: min(980px, calc(100vw - 48px));
  max-height: min(820px, calc(100vh - 48px));
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow: auto;
  padding: 18px;
  border-radius: 14px;
  border: 1px solid rgba(226, 232, 240, 0.95);
  background: rgba(255, 255, 255, 0.99);
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.22);
}

.theme-dialog-header,
.theme-dialog-actions,
.theme-layer-heading,
.theme-layer-row,
.theme-layer-color-tabs {
  display: flex;
  align-items: center;
}

.theme-dialog-header {
  justify-content: space-between;
  gap: 16px;
}

.theme-dialog-title {
  margin: 0;
  color: #0f172a;
  font-size: 17px;
  font-weight: 900;
}

.theme-dialog-subtitle {
  margin: 4px 0 0;
  color: #64748b;
  font-size: 12px;
  font-weight: 700;
}

.theme-dialog-close {
  width: 30px;
  height: 30px;
  border: 1px solid rgba(203, 213, 225, 0.9);
  border-radius: 8px;
  background: #ffffff;
  color: #334155;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}

.theme-dialog-name {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
  color: #475569;
  font-size: 12px;
  font-weight: 800;
}

.theme-dialog-name input {
  min-width: 0;
  height: 34px;
  padding: 0 10px;
  border: 1px solid rgba(203, 213, 225, 0.95);
  border-radius: 8px;
  outline: none;
  color: #0f172a;
  font-size: 13px;
  font-weight: 700;
}

.theme-layer-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.theme-layer-editor {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 12px;
  border: 1px solid rgba(226, 232, 240, 0.95);
  border-radius: 10px;
  background: rgba(248, 250, 252, 0.82);
}

.theme-layer-heading {
  justify-content: space-between;
  gap: 10px;
  color: #0f172a;
  font-size: 13px;
  font-weight: 900;
}

.theme-layer-sample {
  min-width: 72px;
  height: 44px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-style: solid;
  border-radius: 8px;
  font-weight: 900;
  line-height: 1;
  overflow: hidden;
}

.theme-layer-row {
  flex-direction: column;
  align-items: stretch;
  gap: 7px;
  color: #475569;
  font-size: 11px;
  font-weight: 900;
}

.theme-layer-row.is-compact {
  gap: 6px;
}

.theme-layer-options,
.theme-layer-color-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.theme-layer-chip,
.theme-layer-color-button {
  min-height: 26px;
  padding: 0 8px;
  border: 1px solid rgba(203, 213, 225, 0.9);
  border-radius: 7px;
  background: #ffffff;
  color: #334155;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}

.theme-layer-chip.is-selected,
.theme-layer-color-button.is-selected {
  border-color: rgba(15, 23, 42, 0.78);
  box-shadow: 0 0 0 2px rgba(15, 23, 42, 0.1);
}

.theme-layer-color-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.theme-layer-color-dot {
  width: 13px;
  height: 13px;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.14);
}

.theme-layer-slider-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.84);
}

.theme-layer-quick-colors {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.theme-layer-quick-color {
  min-width: 0;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  border: 1px solid rgba(203, 213, 225, 0.9);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.98);
  color: #334155;
  font-size: 10px;
  font-weight: 800;
  cursor: pointer;
}

.theme-layer-quick-color span {
  width: 12px;
  height: 12px;
  flex: 0 0 auto;
  border: 1px solid rgba(148, 163, 184, 0.36);
  border-radius: 999px;
}

.theme-dialog-actions {
  justify-content: flex-end;
  gap: 10px;
}

.theme-dialog-button {
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
}

.theme-dialog-button.is-ghost {
  border: 1px solid rgba(203, 213, 225, 0.92);
  background: #ffffff;
  color: #334155;
}

.theme-dialog-button.is-primary {
  border: 1px solid rgba(15, 23, 42, 0.88);
  background: #0f172a;
  color: #ffffff;
}

@media (max-width: 860px) {
  .theme-layer-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.format-panel-body-mask {
  position: absolute;
  inset: 0;
  z-index: 4;
  background: transparent;
  pointer-events: auto;
  cursor: default;
}

.format-panel-body.is-disabled>.style-panel,
.format-panel-body.is-disabled>.marker-panel {
  opacity: 0.42;
  filter: grayscale(0.18);
  pointer-events: none;
  user-select: none;
  transition: opacity 0.18s ease, filter 0.18s ease;
}

.mind-canvas {
  width: 100%;
  height: 100%;
  display: block;
  border-radius: inherit;
}

.mind-scrollbar {
  position: absolute;
  pointer-events: auto;
  z-index: 2;
}

.mind-scrollbar-track {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: transparent;
}

.mind-scrollbar-x {
  left: 6px;
  right: 6px;
  bottom: 4px;
  height: 6px;
}

.mind-scrollbar-y {
  top: 6px;
  right: 4px;
  bottom: 6px;
  width: 6px;
}

.mind-scrollbar-thumb {
  position: absolute;
  left: 0;
  top: 0;
  min-width: 28px;
  min-height: 28px;
  border-radius: 999px;
  background: rgba(60, 60, 67, 0.26);
  backdrop-filter: blur(6px);
  pointer-events: auto;
  transition: background-color 120ms ease, opacity 120ms ease;
}

.mind-scrollbar-x .mind-scrollbar-thumb {
  height: 100%;
  min-height: 6px;
}

.mind-scrollbar-y .mind-scrollbar-thumb {
  width: 100%;
  min-width: 6px;
}

.main-container:hover .mind-scrollbar-thumb,
.mind-scrollbar-thumb.is-active {
  background: rgba(60, 60, 67, 0.42);
}

.mind-close-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background:
    radial-gradient(circle at top, rgba(34, 197, 94, 0.1), transparent 32%),
    rgba(15, 23, 42, 0.32);
  backdrop-filter: blur(10px) saturate(1.08);
  -webkit-backdrop-filter: blur(10px) saturate(1.08);
}

.mind-close-dialog {
  position: relative;
  width: min(460px, calc(100vw - 32px));
  overflow: hidden;
  border-radius: 24px;
  padding: 24px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(247, 250, 252, 0.96));
  box-shadow:
    0 28px 72px rgba(15, 23, 42, 0.18),
    inset 0 1px 0 rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(226, 232, 240, 0.92);
}

.mind-close-dialog-ornament {
  position: absolute;
  inset: 0 auto auto 0;
  width: 100%;
  height: 110px;
  pointer-events: none;
  background:
    radial-gradient(circle at 18% 18%, rgba(34, 197, 94, 0.14), transparent 34%),
    radial-gradient(circle at 82% 0%, rgba(16, 185, 129, 0.1), transparent 26%);
}

.mind-close-dialog-brand {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.mind-close-dialog-logo-shell {
  flex: 0 0 auto;
  width: 58px;
  height: 58px;
  border-radius: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(240, 253, 244, 0.92));
  border: 1px solid rgba(34, 197, 94, 0.18);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.88),
    0 10px 24px rgba(15, 23, 42, 0.08);
}

.mind-close-dialog-logo {
  width: 30px;
  height: 30px;
  display: block;
}

.mind-close-dialog-copy {
  min-width: 0;
  padding-top: 2px;
}

.mind-close-dialog-title {
  margin: 0;
  color: #0f172a;
  font-size: 21px;
  line-height: 1.2;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.mind-close-dialog-subtitle {
  margin: 10px 0 0 0;
  color: #475569;
  font-size: 13px;
  line-height: 1.7;
}

.mind-close-dialog-actions {
  position: relative;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 26px;
}

.mind-close-dialog-button {
  height: 38px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid transparent;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.01em;
  cursor: pointer;
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.mind-close-dialog-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
  transform: none;
  box-shadow: none;
}

.mind-close-dialog-button:not(:disabled):hover {
  transform: translateY(-1px);
}

.mind-close-dialog-button--save {
  color: #ffffff;
  background: linear-gradient(135deg, #111827, #0f172a);
  box-shadow: 0 12px 24px rgba(15, 23, 42, 0.16);
}

.mind-close-dialog-button--save:not(:disabled):hover {
  box-shadow: 0 16px 28px rgba(15, 23, 42, 0.22);
}

.mind-close-dialog-button--ghost {
  color: #0f172a;
  background: rgba(255, 255, 255, 0.9);
  border-color: rgba(148, 163, 184, 0.38);
}

.mind-close-dialog-button--ghost:not(:disabled):hover {
  border-color: rgba(100, 116, 139, 0.5);
  box-shadow: 0 10px 20px rgba(15, 23, 42, 0.08);
}

.mind-close-dialog-button--neutral {
  color: #475569;
  background: rgba(241, 245, 249, 0.9);
  border-color: rgba(226, 232, 240, 0.95);
}

.mind-close-dialog-button--neutral:not(:disabled):hover {
  color: #334155;
  border-color: rgba(203, 213, 225, 0.98);
}

.mind-close-dialog-fade-enter-active,
.mind-close-dialog-fade-leave-active {
  transition: opacity 0.18s ease;
}

.mind-close-dialog-fade-enter-active .mind-close-dialog,
.mind-close-dialog-fade-leave-active .mind-close-dialog {
  transition:
    transform 0.22s ease,
    opacity 0.22s ease;
}

.mind-close-dialog-fade-enter-from,
.mind-close-dialog-fade-leave-to {
  opacity: 0;
}

.mind-close-dialog-fade-enter-from .mind-close-dialog,
.mind-close-dialog-fade-leave-to .mind-close-dialog {
  opacity: 0;
  transform: translateY(10px) scale(0.98);
}

.mind-image-preview-overlay {
  position: fixed;
  inset: 0;
  z-index: 3100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px;
  background: rgba(2, 6, 23, 0.72);
  backdrop-filter: blur(10px) saturate(1.04);
  -webkit-backdrop-filter: blur(10px) saturate(1.04);
}

.mind-image-preview-shell {
  position: relative;
  max-width: min(92vw, 1400px);
  max-height: min(90vh, 980px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.mind-image-preview-close {
  position: absolute;
  top: -10px;
  right: -10px;
  width: 34px;
  height: 34px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.72);
  color: #ffffff;
  font-size: 22px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.22);
}

.mind-image-preview-image {
  display: block;
  max-width: min(92vw, 1400px);
  max-height: min(84vh, 920px);
  object-fit: contain;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow:
    0 24px 60px rgba(15, 23, 42, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.8);
}

.mind-image-preview-caption {
  max-width: min(80vw, 960px);
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.58);
  color: rgba(255, 255, 255, 0.92);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mind-image-preview-fade-enter-active,
.mind-image-preview-fade-leave-active {
  transition: opacity 0.18s ease;
}

.mind-image-preview-fade-enter-active .mind-image-preview-shell,
.mind-image-preview-fade-leave-active .mind-image-preview-shell {
  transition:
    transform 0.2s ease,
    opacity 0.2s ease;
}

.mind-image-preview-fade-enter-from,
.mind-image-preview-fade-leave-to {
  opacity: 0;
}

.mind-image-preview-fade-enter-from .mind-image-preview-shell,
.mind-image-preview-fade-leave-to .mind-image-preview-shell {
  opacity: 0;
  transform: translateY(8px) scale(0.985);
}

.mind-hidden-file-input {
  position: fixed;
  width: 0;
  height: 0;
  opacity: 0;
  pointer-events: none;
}

.mind-drill-breadcrumb {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 42;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: min(760px, calc(100% - 48px));
  padding: 6px 10px 6px 12px;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(14px) saturate(1.5);
  box-shadow:
    0 10px 28px rgba(15, 23, 42, 0.1),
    0 2px 6px rgba(15, 23, 42, 0.04);
  font-size: 12px;
  color: #334155;
}

.mind-drill-crumb-list {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.mind-drill-crumb-list::-webkit-scrollbar {
  display: none;
}

.mind-drill-crumb {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 170px;
  padding: 3px 8px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: #475569;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.mind-drill-crumb:hover:not(:disabled) {
  background: rgba(15, 23, 42, 0.06);
  color: #0f172a;
}

.mind-drill-crumb--home {
  color: #1d4ed8;
  font-weight: 600;
}

.mind-drill-crumb.is-current {
  background: rgba(37, 99, 235, 0.1);
  color: #1d4ed8;
  font-weight: 600;
  cursor: default;
}

.mind-drill-sep {
  color: #94a3b8;
  user-select: none;
  flex-shrink: 0;
}

.mind-drill-exit-btn {
  flex-shrink: 0;
  margin-left: 4px;
  padding: 4px 10px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 999px;
  background: #ffffff;
  color: #0f172a;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.mind-drill-exit-btn:hover {
  background: #f1f5f9;
  border-color: rgba(15, 23, 42, 0.2);
}

.mind-accessory-tooltip {
  position: absolute;
  z-index: 48;
  max-width: 280px;
  padding: 8px 11px;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(12px);
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.14);
  pointer-events: none;
}

.mind-accessory-tooltip__badge {
  font-size: 11px;
  font-weight: 600;
  color: #64748b;
  margin-bottom: 3px;
}

.mind-accessory-tooltip__text {
  font-size: 12px;
  line-height: 1.45;
  color: #0f172a;
  white-space: pre-wrap;
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.theme-card.is-active {
  border-color: #2563eb;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.16);
}

.edge-style-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.edge-style-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 6px 8px;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.edge-style-card:hover {
  border-color: rgba(37, 99, 235, 0.45);
  background: #ffffff;
  color: #1e293b;
}

.edge-style-card.is-active {
  border-color: #2563eb;
  background: rgba(37, 99, 235, 0.08);
  color: #1d4ed8;
}

.edge-style-preview {
  width: 54px;
  height: 26px;
}

.edge-style-label {
  font-size: 11.5px;
  font-weight: 500;
}

.search-label-group {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed rgba(15, 23, 42, 0.08);
}

.search-label-pill-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.search-label-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 5px;
  border: 0;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  opacity: 0.85;
  transition: opacity 0.12s ease, box-shadow 0.12s ease;
  &:hover {
    opacity: 1;
  }
  &.is-selected {
    opacity: 1;
    box-shadow: 0 0 0 1.5px #2563eb;
  }
}

.search-label-pill-count {
  font-size: 10px;
  opacity: 0.65;
}

.search-result-labels {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.search-result-label-chip {
  padding: 0 5px;
  border-radius: 4px;
  border: 0;
  font-size: 10px;
  line-height: 16px;
  font-weight: 500;
  max-width: 72px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.format-free-labels-section {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.format-free-labels-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.format-free-labels-hint {
  font-size: 10.5px;
  color: #94a3b8;
}

.format-free-labels-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.format-free-label-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 5px 2px 7px;
  border-radius: 5px;
  border: 0;
  font-size: 11px;
  font-weight: 500;
}

.format-free-label-remove {
  width: 14px;
  height: 14px;
  border: 0;
  padding: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0.65;
  &:hover {
    opacity: 1;
    background: rgba(15, 23, 42, 0.1);
  }
}

.format-free-labels-input-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 7px 0 8px;
  height: 30px;
  border-radius: 7px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  transition: border-color 0.14s ease, background-color 0.14s ease;
  &:focus-within {
    border-color: #3b82f6;
    background: #ffffff;
  }
}

.format-free-labels-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: #0f172a;
  font-size: 11.5px;
  outline: none;
  &::placeholder {
    color: #94a3b8;
  }
}

.format-free-labels-kbd {
  font-family: inherit;
  font-size: 10px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #94a3b8;
  flex-shrink: 0;
}

.format-free-labels-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.format-free-label-suggestion {
  padding: 2px 7px;
  border-radius: 5px;
  border: 0;
  font-size: 10.5px;
  font-weight: 500;
  cursor: pointer;
  opacity: 0.85;
  &:hover {
    opacity: 1;
  }
}
</style>
