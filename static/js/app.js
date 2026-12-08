/**
 * ImageView Frontend Application
 * Vanilla JS SPA supporting Grid, Carousel, Fullscreen, Tagging, Soft-Delete, and Move-by-Tag.
 */
(() => {
  const state = {
    config: null,
    tags: [],
    images: [],
    totalImages: 0,
    page: 1,
    pageSize: 48,
    folderView: "tree", // "tree" | "flat"
    sidebarSide: "left", // "left" | "right"
    sidebarWidth: 270,
    slideshowInterval: 4, // seconds
    slideshowRunning: false,
    slideshowTimerId: null,
    slideshowQuickAdvanceId: null,
    shuffleSeed: null,
    collapsedFolders: new Set(),
    requestSeq: 0,
    viewMode: "grid", // "grid" | "carousel"
    currentIndex: 0,
    fullscreenOpen: false,
    filters: {
      folder: null, // null = all folders
      recursive: true,
      tagId: null,
      untagged: false,
      marked: "all", // "all" | "unmarked" | "marked"
      search: "",
      sort: "name_asc",
    },
    moveCandidates: [], // images currently shown in Move modal
  };

  function totalPages() {
    return Math.max(1, Math.ceil(state.totalImages / state.pageSize));
  }

  // ── DOM References ────────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);

  const els = {
    workspace: $("workspace"),
    sidebar: $("sidebar"),
    sidebarResizer: $("sidebar-resizer"),
    sidebarBackdrop: $("sidebar-backdrop"),
    btnSidebarToggle: $("btn-sidebar-toggle"),
    btnSidebarDock: $("btn-sidebar-dock"),
    btnSidebarClose: $("btn-sidebar-close"),
    btnFolderTree: $("btn-folder-tree"),
    btnFolderFlat: $("btn-folder-flat"),
    btnFolderCollapseAll: $("btn-folder-collapse-all"),
    imageCountBadge: $("image-count-badge"),
    markedCountBadge: $("marked-count-badge"),
    searchInput: $("search-input"),
    btnViewGrid: $("btn-view-grid"),
    btnViewCarousel: $("btn-view-carousel"),
    btnOpenShuffle: $("btn-open-shuffle"),
    btnOpenMove: $("btn-open-move"),
    btnOpenTrash: $("btn-open-trash"),
    btnOpenSettings: $("btn-open-settings"),
    btnRescan: $("btn-rescan"),
    currentRootLabel: $("current-root-label"),
    sortSelect: $("sort-select"),
    chkRecursive: $("chk-recursive"),
    folderList: $("folder-list"),
    tagList: $("tag-list"),
    newTagForm: $("new-tag-form"),
    newTagInput: $("new-tag-input"),

    emptyState: $("empty-state"),
    emptyTitle: $("empty-title"),
    emptyDesc: $("empty-desc"),
    btnEmptySettings: $("btn-empty-settings"),
    gridView: $("grid-view"),
    gridPager: $("grid-pager"),
    gridPagerStatus: $("grid-pager-status"),
    pageSizeSelect: $("page-size-select"),
    pagerControls: $("pager-controls"),
    mainContent: document.querySelector(".main-content"),

    carouselView: $("carousel-view"),
    carouselImgWrap: $("carousel-img-wrap"),
    carouselImg: $("carousel-img"),
    carouselPrev: $("carousel-prev"),
    carouselNext: $("carousel-next"),
    carouselCounter: $("carousel-counter"),
    carouselFilename: $("carousel-filename"),
    carouselSlideToggle: $("carousel-slide-toggle"),
    carouselSlideTimer: $("carousel-slide-timer"),
    carouselSlideTimerLabel: $("carousel-slide-timer-label"),
    carouselReshuffleBtn: $("carousel-reshuffle-btn"),
    carouselFullscreenBtn: $("carousel-fullscreen-btn"),
    carouselTagBar: $("carousel-tag-bar"),
    carouselNewTagForm: $("carousel-new-tag-form"),
    carouselNewTagInput: $("carousel-new-tag-input"),
    carouselMoveBtn: $("carousel-move-btn"),
    carouselDeleteBtn: $("carousel-delete-btn"),
    carouselFilmstrip: $("carousel-filmstrip"),

    fsOverlay: $("fullscreen-overlay"),
    fsTopbar: document.querySelector(".fs-topbar"),
    fsBottombar: document.querySelector(".fs-bottombar"),
    fsStage: $("fs-stage"),
    fsImg: $("fs-img"),
    fsPrev: $("fs-prev"),
    fsNext: $("fs-next"),
    fsCounter: $("fs-counter"),
    fsFilename: $("fs-filename"),
    fsSlideToggle: $("fs-slide-toggle"),
    fsSlideTimer: $("fs-slide-timer"),
    fsSlideTimerLabel: $("fs-slide-timer-label"),
    fsReshuffleBtn: $("fs-reshuffle-btn"),
    fsDeleteBtn: $("fs-delete-btn"),
    fsMoveBtn: $("fs-move-btn"),
    fsNativeBtn: $("fs-native-btn"),
    fsCloseBtn: $("fs-close-btn"),
    fsTagBar: $("fs-tag-bar"),
    fsNewTagForm: $("fs-new-tag-form"),
    fsNewTagInput: $("fs-new-tag-input"),

    settingsModal: $("settings-modal"),
    settingsForm: $("settings-form"),
    inputRootDir: $("input-root-dir"),
    inputTargetDir: $("input-target-dir"),
    inputPageSize: $("input-page-size"),
    inputDefaultView: $("input-default-view"),
    inputDefaultSort: $("input-default-sort"),
    inputDefaultRecursive: $("input-default-recursive"),
    inputFolderView: $("input-folder-view"),
    inputSidebarSide: $("input-sidebar-side"),
    inputSlideshowInterval: $("input-slideshow-interval"),
    settingsTimerLabel: $("settings-timer-label"),
    mobileLanUrl: $("mobile-lan-url"),

    shuffleModal: $("shuffle-modal"),
    shuffleCurrentHint: $("shuffle-current-hint"),
    shuffleTopicRow: $("shuffle-topic-row"),
    shuffleTopicSelect: $("shuffle-topic-select"),
    chkShuffleEnable: $("chk-shuffle-enable"),
    shuffleTimerSlider: $("shuffle-timer-slider"),
    shuffleTimerLabel: $("shuffle-timer-label"),
    btnApplyShuffle: $("btn-apply-shuffle"),
    btnStartSlideCarousel: $("btn-start-slide-carousel"),
    btnStartSlideFs: $("btn-start-slide-fs"),

    trashModal: $("trash-modal"),
    trashModalCount: $("trash-modal-count"),
    trashList: $("trash-list"),
    btnApplyTrash: $("btn-apply-trash"),
    btnApplyPermanent: $("btn-apply-permanent"),

    moveModal: $("move-modal"),
    moveModalTitle: $("move-modal-title"),
    moveTargetDir: $("move-target-dir"),
    moveBulkFilterRow: $("move-bulk-filter-row"),
    moveFilterTag: $("move-filter-tag"),
    moveItemsList: $("move-items-list"),
    btnConfirmMove: $("btn-confirm-move"),

    toast: $("toast"),
  };

  // ── Toast Helper ──────────────────────────────────────────────────────
  let toastTimer = null;
  function showToast(msg, isError = false) {
    els.toast.textContent = msg;
    els.toast.classList.toggle("error", isError);
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3200);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function syncPageSizeDropdown(size) {
    const strVal = String(size);
    const exists = Array.from(els.pageSizeSelect.options).some(
      (opt) => opt.value === strVal
    );
    if (!exists) {
      const opt = document.createElement("option");
      opt.value = strVal;
      opt.textContent = `${strVal} / page`;
      els.pageSizeSelect.appendChild(opt);
    }
    els.pageSizeSelect.value = strVal;
  }

  function applySidebarLayout() {
    document.documentElement.style.setProperty("--sidebar-w", `${state.sidebarWidth}px`);
    els.workspace.classList.toggle("sidebar-right", state.sidebarSide === "right");
    els.btnSidebarDock.textContent =
      state.sidebarSide === "right" ? "⇄ Move Left" : "⇄ Move Right";
    els.btnFolderTree.classList.toggle("active", state.folderView === "tree");
    els.btnFolderFlat.classList.toggle("active", state.folderView === "flat");
    els.btnFolderCollapseAll.classList.toggle("hidden", state.folderView !== "tree");
  }

  function syncSlideshowUI() {
    const sec = state.slideshowInterval;
    const label = `${sec}s`;
    els.carouselSlideTimer.value = sec;
    els.carouselSlideTimerLabel.textContent = label;
    els.fsSlideTimer.value = sec;
    els.fsSlideTimerLabel.textContent = label;
    els.shuffleTimerSlider.value = sec;
    els.shuffleTimerLabel.textContent = label;
    els.inputSlideshowInterval.value = sec;
    els.settingsTimerLabel.textContent = label;

    const btnText = state.slideshowRunning ? "⏸ Pause" : "▶ Play";
    els.carouselSlideToggle.textContent = btnText;
    els.carouselSlideToggle.classList.toggle("playing", state.slideshowRunning);
    els.fsSlideToggle.textContent = btnText;
    els.fsSlideToggle.classList.toggle("playing", state.slideshowRunning);
  }

  function startSlideshow() {
    if (!state.images.length) return;
    stopSlideshow(false);
    state.slideshowRunning = true;
    syncSlideshowUI();
    state.slideshowTimerId = setInterval(() => {
      if (!state.slideshowRunning) return;
      if (state.viewMode !== "carousel" && !state.fullscreenOpen) {
        stopSlideshow(true);
        return;
      }
      stepImage(1);
    }, state.slideshowInterval * 1000);
  }

  function stopSlideshow(updateUi = true) {
    if (state.slideshowTimerId) {
      clearInterval(state.slideshowTimerId);
      state.slideshowTimerId = null;
    }
    if (state.slideshowQuickAdvanceId) {
      clearTimeout(state.slideshowQuickAdvanceId);
      state.slideshowQuickAdvanceId = null;
    }
    state.slideshowRunning = false;
    if (updateUi) syncSlideshowUI();
  }

  function toggleSlideshow() {
    if (state.slideshowRunning) {
      stopSlideshow(true);
      showToast("Slideshow paused");
    } else {
      startSlideshow();
      showToast(`Slideshow playing (${state.slideshowInterval}s)`);
    }
  }

  async function setSlideshowInterval(seconds, persist = true) {
    const clamped = Math.max(1, Math.min(30, Number(seconds) || 4));
    state.slideshowInterval = clamped;
    syncSlideshowUI();
    if (state.slideshowRunning) {
      startSlideshow(); // restart interval with new timing
    }
    if (persist) {
      try {
        state.config = await API.updateConfig({ slideshow_interval: clamped });
      } catch {
        // ignore transient save errors while sliding
      }
    }
  }

  function newRandomSeed() {
    return Math.floor(Math.random() * 2000000000) + 1;
  }

  function applySavedPreferences(cfg) {
    if (!cfg) return;
    if (cfg.page_size) {
      state.pageSize = cfg.page_size;
      syncPageSizeDropdown(cfg.page_size);
    }
    if (cfg.default_sort) {
      state.filters.sort = cfg.default_sort;
      els.sortSelect.value = cfg.default_sort;
    }
    if (cfg.default_view) {
      state.viewMode = cfg.default_view;
      els.btnViewGrid.classList.toggle("active", state.viewMode === "grid");
      els.btnViewCarousel.classList.toggle("active", state.viewMode === "carousel");
    }
    if (typeof cfg.default_recursive === "boolean") {
      state.filters.recursive = cfg.default_recursive;
      els.chkRecursive.checked = cfg.default_recursive;
    }
    if (cfg.folder_view) {
      state.folderView = cfg.folder_view;
    }
    if (cfg.sidebar_side) {
      state.sidebarSide = cfg.sidebar_side;
    }
    if (cfg.sidebar_width) {
      state.sidebarWidth = cfg.sidebar_width;
    }
    if (cfg.slideshow_interval) {
      state.slideshowInterval = cfg.slideshow_interval;
    }
    applySidebarLayout();
    syncSlideshowUI();
  }

  // ── Data Loading ──────────────────────────────────────────────────────
  let prefsApplied = false;

  async function loadAll() {
    try {
      const [cfg, tagResp] = await Promise.all([API.getConfig(), API.listTags()]);
      state.config = cfg;
      state.tags = tagResp.tags;
      if (!prefsApplied) {
        applySavedPreferences(cfg);
        prefsApplied = true;
      }
      renderConfig();
      renderTagsSidebar();
      await loadImages({ page: state.page, focusIndex: state.currentIndex });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function buildFilterParams() {
    const f = state.filters;
    const params = {
      recursive: f.recursive,
      marked: f.marked,
      search: f.search,
      sort: f.sort,
    };
    if (f.sort === "shuffle") {
      if (!state.shuffleSeed) state.shuffleSeed = newRandomSeed();
      params.seed = state.shuffleSeed;
    }
    if (f.folder !== null) params.folder = f.folder;
    if (f.tagId !== null) params.tag_id = f.tagId;
    if (f.untagged) params.untagged = true;
    return params;
  }

  async function loadImages({ page = 1, focusIndex = 0 } = {}) {
    const seq = ++state.requestSeq;
    const targetPage = Math.max(1, page);
    const offset = (targetPage - 1) * state.pageSize;

    const resp = await API.listImages({
      ...buildFilterParams(),
      limit: state.pageSize,
      offset,
    });
    if (seq !== state.requestSeq) return;

    state.totalImages = resp.total;
    const maxPage = totalPages();

    // If current page is now past the last page (e.g. after deleting items), jump to last page
    if (targetPage > maxPage) {
      return loadImages({ page: maxPage, focusIndex: 0 });
    }

    state.page = targetPage;
    state.images = resp.images;

    if (focusIndex === -1) {
      state.currentIndex = Math.max(0, state.images.length - 1);
    } else {
      state.currentIndex = Math.max(
        0,
        Math.min(focusIndex, Math.max(0, state.images.length - 1))
      );
    }

    renderImages();
    if (state.viewMode === "grid" && els.mainContent) {
      els.mainContent.scrollTop = 0;
    }
    if (state.fullscreenOpen) renderFullscreen();
  }

  async function refreshMetadata() {
    const [cfg, tagResp] = await Promise.all([API.getConfig(), API.listTags()]);
    state.config = cfg;
    state.tags = tagResp.tags;
    renderConfig();
    renderTagsSidebar();
  }

  // ── Rendering: Sidebar & Config ───────────────────────────────────────
  function renderConfig() {
    const cfg = state.config;
    if (!cfg) return;
    els.currentRootLabel.textContent = cfg.root_dir || "No folder set";
    els.currentRootLabel.title = cfg.root_dir || "";
    els.markedCountBadge.textContent = cfg.marked_count;

    const port = window.location.port ? `:${window.location.port}` : "";
    els.mobileLanUrl.textContent = `http://${cfg.lan_ip}${port}`;

    renderFolderList(cfg);
  }

  function buildFolderTree(folders) {
    const rootNode = { name: "", path: "", directCount: 0, totalCount: 0, children: new Map() };
    for (const entry of folders || []) {
      if (entry.folder === "") {
        rootNode.directCount += entry.count;
        rootNode.totalCount += entry.count;
        continue;
      }
      const parts = entry.folder.split(/[/\\]+/).filter(Boolean);
      let cursor = rootNode;
      let acc = "";
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part;
        if (!cursor.children.has(part)) {
          cursor.children.set(part, {
            name: part,
            path: acc,
            directCount: 0,
            totalCount: 0,
            children: new Map(),
          });
        }
        cursor = cursor.children.get(part);
        cursor.totalCount += entry.count;
      }
      cursor.directCount += entry.count;
      rootNode.totalCount += entry.count;
    }
    return rootNode;
  }

  function renderTreeNodes(childrenMap) {
    const sorted = Array.from(childrenMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    );
    return sorted
      .map((node) => {
        const hasKids = node.children.size > 0;
        const isExpanded = !state.collapsedFolders.has(node.path);
        const active = state.filters.folder === node.path ? "active" : "";
        const caret = hasKids
          ? `<button class="tree-caret" data-toggle-node="${escapeHtml(node.path)}" title="${isExpanded ? "Collapse" : "Expand"}">${isExpanded ? "▾" : "▸"}</button>`
          : `<span class="tree-caret-spacer"></span>`;
        const childHtml =
          hasKids && isExpanded
            ? `<ul class="tree-children">${renderTreeNodes(node.children)}</ul>`
            : "";
        return `
          <li>
            <div class="nav-item ${active}" data-folder="${escapeHtml(node.path)}">
              <div class="nav-item-main">
                ${caret}
                <button type="button" class="folder-open-btn" data-open-folder="${escapeHtml(node.path)}" title="Open folder in File Explorer">📂</button>
                <span class="nav-item-label" title="${escapeHtml(node.path)}">${escapeHtml(node.name)}</span>
              </div>
              <span class="nav-count">${node.totalCount}</span>
            </div>
            ${childHtml}
          </li>
        `;
      })
      .join("");
  }

  function collectBranchPaths(childrenMap, out = []) {
    for (const node of childrenMap.values()) {
      if (node.children.size > 0) {
        out.push(node.path);
        collectBranchPaths(node.children, out);
      }
    }
    return out;
  }

  function updateCollapseAllButton(branchPaths) {
    if (state.folderView !== "tree" || !branchPaths.length) {
      els.btnFolderCollapseAll.classList.add("hidden");
      return;
    }
    els.btnFolderCollapseAll.classList.remove("hidden");
    const allCollapsed = branchPaths.every((p) => state.collapsedFolders.has(p));
    els.btnFolderCollapseAll.textContent = allCollapsed ? "Expand All" : "Collapse All";
  }

  function renderFolderList(cfg) {
    const items = [];
    items.push(`
      <li class="nav-item ${state.filters.folder === null ? "active" : ""}" data-folder="__ALL__">
        <div class="nav-item-main">
          <button type="button" class="folder-open-btn" data-open-folder="" title="Open root folder in File Explorer">📁</button>
          <span class="nav-item-label">All Folders</span>
        </div>
        <span class="nav-count">${cfg.total_count}</span>
      </li>
    `);

    if (state.folderView === "tree") {
      const tree = buildFolderTree(cfg.folders);
      const branchPaths = collectBranchPaths(tree.children);
      updateCollapseAllButton(branchPaths);
      if (tree.directCount > 0) {
        items.push(`
          <li class="nav-item ${state.filters.folder === "" ? "active" : ""}" data-folder="">
            <div class="nav-item-main">
              <span class="tree-caret-spacer"></span>
              <button type="button" class="folder-open-btn" data-open-folder="" title="Open root folder in File Explorer">📂</button>
              <span class="nav-item-label">/ (root)</span>
            </div>
            <span class="nav-count">${tree.directCount}</span>
          </li>
        `);
      }
      items.push(renderTreeNodes(tree.children));
    } else {
      els.btnFolderCollapseAll.classList.add("hidden");
      for (const entry of cfg.folders || []) {
        const label = entry.folder === "" ? "/ (root)" : entry.folder;
        const active = state.filters.folder === entry.folder ? "active" : "";
        items.push(`
          <li class="nav-item ${active}" data-folder="${escapeHtml(entry.folder)}">
            <div class="nav-item-main">
              <button type="button" class="folder-open-btn" data-open-folder="${escapeHtml(entry.folder)}" title="Open folder in File Explorer">📂</button>
              <span class="nav-item-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
            </div>
            <span class="nav-count">${entry.count}</span>
          </li>
        `);
      }
    }
    els.folderList.innerHTML = items.join("");
  }

  function renderTagsSidebar() {
    const rows = [];
    rows.push(`
      <li class="nav-item ${state.filters.tagId === null && !state.filters.untagged ? "active" : ""}" data-tag-filter="all">
        <div class="nav-item-main"><span class="nav-item-label">All Tags</span></div>
      </li>
      <li class="nav-item ${state.filters.untagged ? "active" : ""}" data-tag-filter="untagged">
        <div class="nav-item-main"><span class="nav-item-label">Untagged</span></div>
      </li>
    `);

    for (const tag of state.tags) {
      const active = state.filters.tagId === tag.id ? "active" : "";
      const keyOptions = ['<option value="">–</option>'];
      for (let k = 1; k <= 9; k++) {
        const ks = String(k);
        keyOptions.push(
          `<option value="${ks}" ${tag.shortcut_key === ks ? "selected" : ""}>${ks}</option>`
        );
      }
      rows.push(`
        <li class="nav-item ${active}" data-tag-filter="${tag.id}">
          <div class="nav-item-main">
            <span class="tag-dot" style="background:${escapeHtml(tag.color)}"></span>
            <span class="nav-item-label" title="${escapeHtml(tag.name)}">${escapeHtml(tag.name)}</span>
          </div>
          <div class="nav-item-meta">
            <select class="tag-key-select" data-tag-key-id="${tag.id}" title="Assign keyboard shortcut (1–9)">
              ${keyOptions.join("")}
            </select>
            <span class="nav-count">${tag.image_count ?? 0}</span>
            <button class="tag-del-btn" data-delete-tag="${tag.id}" title="Delete tag">✕</button>
          </div>
        </li>
      `);
    }
    els.tagList.innerHTML = rows.join("");

    // Keep bottom selectable tag bars in sync when tags are created/deleted
    const current = state.images[state.currentIndex];
    if (current) {
      if (state.viewMode === "carousel") renderSelectableTagBar(els.carouselTagBar, current);
      if (state.fullscreenOpen) renderSelectableTagBar(els.fsTagBar, current);
    }
  }

  // ── Rendering: Images (Grid & Carousel) ───────────────────────────────
  function updateCountBadge() {
    const total = state.totalImages;
    const pages = totalPages();
    if (pages > 1) {
      els.imageCountBadge.textContent = `Page ${state.page}/${pages} (${total} images)`;
    } else {
      els.imageCountBadge.textContent = `${total} ${total === 1 ? "image" : "images"}`;
    }
  }

  function buildPageNumbers(current, total) {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages = [1];
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    if (start > 2) pages.push("…");
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < total - 1) pages.push("…");
    pages.push(total);
    return pages;
  }

  function updateGridPager() {
    if (state.viewMode !== "grid" || !state.images.length) {
      els.gridPager.classList.add("hidden");
      return;
    }
    const pages = totalPages();
    const startNum = (state.page - 1) * state.pageSize + 1;
    const endNum = startNum + state.images.length - 1;

    els.gridPager.classList.remove("hidden");
    els.gridPagerStatus.textContent = `Showing ${startNum}–${endNum} of ${state.totalImages}`;

    const parts = [];
    parts.push(
      `<button class="page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? "disabled" : ""}>‹ Prev</button>`
    );
    for (const p of buildPageNumbers(state.page, pages)) {
      if (p === "…") {
        parts.push('<span class="page-ellipsis">…</span>');
      } else {
        parts.push(
          `<button class="page-btn ${p === state.page ? "active" : ""}" data-page="${p}">${p}</button>`
        );
      }
    }
    parts.push(
      `<button class="page-btn" data-page="${state.page + 1}" ${state.page >= pages ? "disabled" : ""}>Next ›</button>`
    );
    els.pagerControls.innerHTML = parts.join("");
  }

  function renderImages() {
    updateCountBadge();

    const noRoot = !state.config || !state.config.root_dir;
    if (noRoot || state.images.length === 0) {
      els.emptyState.classList.remove("hidden");
      els.gridView.classList.add("hidden");
      els.gridPager.classList.add("hidden");
      els.carouselView.classList.add("hidden");
      if (noRoot) {
        els.emptyTitle.textContent = "Welcome to ImageView";
        els.emptyDesc.textContent = "Choose a local folder containing images to get started.";
        els.btnEmptySettings.classList.remove("hidden");
      } else {
        els.emptyTitle.textContent = "No matching images";
        els.emptyDesc.textContent = "Try clearing your search, folder, or tag filters.";
        els.btnEmptySettings.classList.add("hidden");
      }
      return;
    }

    els.emptyState.classList.add("hidden");
    if (state.viewMode === "grid") {
      els.gridView.classList.remove("hidden");
      els.carouselView.classList.add("hidden");
      renderGrid();
      updateGridPager();
    } else {
      els.gridView.classList.add("hidden");
      els.gridPager.classList.add("hidden");
      els.carouselView.classList.remove("hidden");
      renderCarousel();
    }
  }

  function buildGridCardHtml(img, idx) {
    const tagPills = img.tags
      .map(
        (t) =>
          `<span class="tag-pill" style="background:${escapeHtml(t.color)}">${escapeHtml(t.name)}</span>`
      )
      .join("");
    return `
      <article class="image-card ${img.marked_for_delete ? "marked" : ""}" data-index="${idx}" data-id="${img.id}">
        <div class="card-thumb-wrap" data-action="open-fs" data-index="${idx}">
          <img src="${API.thumbUrl(img.id)}" alt="${escapeHtml(img.filename)}" loading="lazy" decoding="async" />
          ${img.marked_for_delete ? '<span class="card-badge-delete">Marked Delete</span>' : ""}
          <div class="card-quick-actions">
            <button class="card-action-btn" data-action="open-carousel" data-index="${idx}" title="View in Carousel">▤</button>
            <button class="card-action-btn danger ${img.marked_for_delete ? "active" : ""}" data-action="toggle-delete" data-id="${img.id}" title="${img.marked_for_delete ? "Unmark Delete" : "Mark for Delete"}">🗑</button>
          </div>
        </div>
        <div class="card-body">
          <div class="card-title" title="${escapeHtml(img.rel_path)}">${escapeHtml(img.filename)}</div>
          <div class="tag-pills">${tagPills || '<span class="muted" style="font-size:11px">No tags</span>'}</div>
        </div>
      </article>
    `;
  }

  function renderGrid() {
    els.gridView.innerHTML = state.images
      .map((img, idx) => buildGridCardHtml(img, idx))
      .join("");
  }

  function renderSelectableTagBar(container, img) {
    if (!img) {
      container.innerHTML = "";
      return;
    }
    if (!state.tags.length) {
      container.innerHTML =
        '<span class="muted" style="font-size:12px">No tags yet — create one to start tagging</span>';
      return;
    }
    const attachedIds = new Set((img.tags || []).map((t) => t.id));
    container.innerHTML = state.tags
      .map((t) => {
        const isAttached = attachedIds.has(t.id);
        const kbdHtml = t.shortcut_key
          ? `<kbd class="tag-kbd">${escapeHtml(t.shortcut_key)}</kbd>`
          : "";
        const hint = t.shortcut_key ? ` (Key ${t.shortcut_key})` : "";
        return `
          <button
            type="button"
            class="tag-chip-btn ${isAttached ? "attached" : ""}"
            style="--tag-color:${escapeHtml(t.color)}"
            data-toggle-tag-image="${img.id}"
            data-toggle-tag-id="${t.id}"
            data-tag-attached="${isAttached ? "1" : "0"}"
            title="${isAttached ? "Click to detach tag" : "Click to attach tag"}${hint}"
          >
            ${kbdHtml}
            ${isAttached ? '<span class="tag-chip-check">✓</span>' : `<span class="tag-dot" style="background:${escapeHtml(t.color)}"></span>`}
            <span>${escapeHtml(t.name)}</span>
          </button>
        `;
      })
      .join("");
  }

  function renderCarousel() {
    const img = state.images[state.currentIndex];
    if (!img) return;

    const globalIndex = (state.page - 1) * state.pageSize + state.currentIndex + 1;
    els.carouselImg.src = API.fileUrl(img.id);
    els.carouselImg.alt = img.filename;
    els.carouselCounter.textContent = `${globalIndex} / ${state.totalImages}`;
    els.carouselFilename.textContent = img.rel_path || img.filename;

    els.carouselDeleteBtn.textContent = img.marked_for_delete ? "Unmark Delete" : "Mark Delete";
    els.carouselDeleteBtn.classList.toggle("active", img.marked_for_delete);

    renderSelectableTagBar(els.carouselTagBar, img);

    // Render filmstrip for the current page with Prev/Next page buttons when paginated
    const pages = totalPages();
    const prevPageBtn =
      state.page > 1
        ? `<button class="filmstrip-more" data-film-page="${state.page - 1}">‹ Page ${state.page - 1}</button>`
        : "";
    const filmItems = state.images
      .map(
        (item, idx) => `
        <div class="filmstrip-item ${idx === state.currentIndex ? "active" : ""} ${item.marked_for_delete ? "marked" : ""}" data-film-index="${idx}" title="${escapeHtml(item.filename)}">
          <img src="${API.thumbUrl(item.id)}" alt="" loading="lazy" decoding="async" />
        </div>
      `
      )
      .join("");
    const nextPageBtn =
      state.page < pages
        ? `<button class="filmstrip-more" data-film-page="${state.page + 1}">Page ${state.page + 1} ›</button>`
        : "";
    els.carouselFilmstrip.innerHTML = prevPageBtn + filmItems + nextPageBtn;

    const activeThumb = els.carouselFilmstrip.querySelector(".filmstrip-item.active");
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }

  // ── Fullscreen Viewer (with Auto-Hide Controls) ───────────────────────
  let fsHideTimer = null;
  let fsHoveringControls = false;
  let fsControlsHidden = false;

  function setFsControlsHidden(hidden) {
    fsControlsHidden = hidden;
    els.fsOverlay.classList.toggle("fs-controls-hidden", hidden);
  }

  function scheduleFsControlsHide(delayMs = 2400) {
    clearTimeout(fsHideTimer);
    if (!state.fullscreenOpen) return;
    if (fsHoveringControls) return;
    const activeEl = document.activeElement;
    if (activeEl && els.fsOverlay.contains(activeEl) && ["INPUT", "SELECT", "TEXTAREA"].includes(activeEl.tagName)) {
      return;
    }
    fsHideTimer = setTimeout(() => {
      if (state.fullscreenOpen && !fsHoveringControls) {
        setFsControlsHidden(true);
      }
    }, delayMs);
  }

  function showFsControls(autoHide = true) {
    setFsControlsHidden(false);
    if (autoHide) {
      scheduleFsControlsHide();
    } else {
      clearTimeout(fsHideTimer);
    }
  }

  function openFullscreen(index) {
    if (!state.images.length) return;
    state.currentIndex = Math.max(0, Math.min(index, state.images.length - 1));
    state.fullscreenOpen = true;
    els.fsOverlay.classList.remove("hidden");
    renderFullscreen();
    showFsControls(true);
  }

  function closeFullscreen() {
    clearTimeout(fsHideTimer);
    fsHoveringControls = false;
    setFsControlsHidden(false);
    stopSlideshow(true);
    state.fullscreenOpen = false;
    els.fsOverlay.classList.add("hidden");
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function renderFullscreen() {
    const img = state.images[state.currentIndex];
    if (!img) {
      closeFullscreen();
      return;
    }
    const globalIndex = (state.page - 1) * state.pageSize + state.currentIndex + 1;
    els.fsImg.src = API.fileUrl(img.id);
    els.fsImg.alt = img.filename;
    els.fsCounter.textContent = `${globalIndex} / ${state.totalImages}`;
    els.fsFilename.textContent = img.rel_path || img.filename;
    els.fsDeleteBtn.textContent = img.marked_for_delete ? "Unmark Delete" : "Mark Delete";
    els.fsDeleteBtn.classList.toggle("active", img.marked_for_delete);
    renderSelectableTagBar(els.fsTagBar, img);
  }

  async function stepImage(delta) {
    if (!state.images.length) return;
    const nextIdx = state.currentIndex + delta;
    const pages = totalPages();

    if (nextIdx >= state.images.length) {
      if (state.page < pages) {
        await loadImages({ page: state.page + 1, focusIndex: 0 });
        return;
      }
      if (pages > 1) {
        await loadImages({ page: 1, focusIndex: 0 });
        return;
      }
      state.currentIndex = 0;
    } else if (nextIdx < 0) {
      if (state.page > 1) {
        await loadImages({ page: state.page - 1, focusIndex: -1 });
        return;
      }
      if (pages > 1) {
        await loadImages({ page: pages, focusIndex: -1 });
        return;
      }
      state.currentIndex = state.images.length - 1;
    } else {
      state.currentIndex = nextIdx;
    }

    if (state.fullscreenOpen) renderFullscreen();
    if (state.viewMode === "carousel") renderCarousel();
  }

  // ── Image Mutations ───────────────────────────────────────────────────
  function updateLocalImage(updated) {
    const idx = state.images.findIndex((i) => i.id === updated.id);
    if (idx !== -1) state.images[idx] = updated;
  }

  async function toggleMarkDelete(imageId) {
    const img = state.images.find((i) => i.id === imageId);
    if (!img) return;
    try {
      const resp = await API.markDelete(imageId, !img.marked_for_delete);
      updateLocalImage(resp.image);
      await refreshMetadata();
      // If filtering by marked/unmarked, reload current page so view stays accurate
      if (state.filters.marked !== "all") {
        await loadImages({ page: state.page, focusIndex: state.currentIndex });
      } else {
        renderImages();
        if (state.fullscreenOpen) renderFullscreen();
      }
      showToast(resp.image.marked_for_delete ? "Marked for delete" : "Unmarked for delete");

      // Auto-advance after marking an image for delete
      if (resp.image.marked_for_delete && state.filters.marked === "all") {
        if (state.slideshowRunning) {
          // Pause the regular interval and move next after 1s, then resume normal timer
          if (state.slideshowTimerId) {
            clearInterval(state.slideshowTimerId);
            state.slideshowTimerId = null;
          }
          if (state.slideshowQuickAdvanceId) {
            clearTimeout(state.slideshowQuickAdvanceId);
          }
          state.slideshowQuickAdvanceId = setTimeout(async () => {
            state.slideshowQuickAdvanceId = null;
            if (!state.slideshowRunning) return;
            await stepImage(1);
            if (state.slideshowRunning) startSlideshow();
          }, 1000);
        } else if (state.viewMode === "carousel" || state.fullscreenOpen) {
          await stepImage(1);
        }
      }
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function attachTagToCurrent({ tagId = null, tagName = null }) {
    const img = state.images[state.currentIndex];
    if (!img) return;
    try {
      const resp = await API.attachTag(img.id, { tagId, tagName });
      updateLocalImage(resp.image);
      await refreshMetadata();
      renderImages();
      if (state.fullscreenOpen) renderFullscreen();
      showToast(`Attached tag "${resp.tag.name}"`);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function detachTagFromImage(imageId, tagId) {
    try {
      const resp = await API.detachTag(imageId, tagId);
      updateLocalImage(resp.image);
      await refreshMetadata();
      if (state.filters.tagId === tagId) {
        await loadImages({ page: state.page, focusIndex: state.currentIndex });
      } else {
        renderImages();
        if (state.fullscreenOpen) renderFullscreen();
      }
    } catch (err) {
      showToast(err.message, true);
    }
  }

  // ── Modals: Settings, Trash, Move by Tag ──────────────────────────────
  function openModal(el) {
    el.classList.remove("hidden");
  }
  function closeModal(el) {
    el.classList.add("hidden");
  }

  function openSettingsModal() {
    els.inputRootDir.value = state.config?.root_dir || "";
    els.inputTargetDir.value = state.config?.target_base_dir || "";
    els.inputPageSize.value = state.config?.page_size ?? state.pageSize;
    els.inputDefaultView.value = state.config?.default_view || state.viewMode;
    els.inputDefaultSort.value = state.config?.default_sort || state.filters.sort;
    els.inputDefaultRecursive.checked =
      state.config?.default_recursive ?? state.filters.recursive;
    els.inputFolderView.value = state.config?.folder_view || state.folderView;
    els.inputSidebarSide.value = state.config?.sidebar_side || state.sidebarSide;
    syncSlideshowUI();
    openModal(els.settingsModal);
  }

  function getTopicDirectories() {
    const folders = state.config?.folders || [];
    const seen = new Set();
    const list = [];
    for (const f of folders) {
      if (!f.folder) continue;
      const parts = f.folder.split(/[/\\]+/).filter(Boolean);
      let acc = "";
      for (const p of parts) {
        acc = acc ? `${acc}/${p}` : p;
        if (!seen.has(acc)) {
          seen.add(acc);
          list.push(acc);
        }
      }
    }
    return list.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }

  function openShuffleModal() {
    const curLabel =
      state.filters.folder === null
        ? "All Folders (none selected)"
        : state.filters.folder === ""
        ? "/ (root)"
        : state.filters.folder;
    els.shuffleCurrentHint.textContent = `Selected: ${curLabel}`;

    const topics = getTopicDirectories();
    if (topics.length) {
      const currentTop =
        state.filters.folder && state.filters.folder.includes("/")
          ? state.filters.folder.split("/")[0]
          : state.filters.folder || topics[0];
      els.shuffleTopicSelect.innerHTML = topics
        .map(
          (t) =>
            `<option value="${escapeHtml(t)}" ${t === currentTop ? "selected" : ""}>${escapeHtml(t)}</option>`
        )
        .join("");
    } else {
      els.shuffleTopicSelect.innerHTML = '<option value="">/ (root)</option>';
    }

    syncSlideshowUI();
    const checkedScope =
      document.querySelector('input[name="shuffle-scope"]:checked')?.value || "all";
    els.shuffleTopicRow.classList.toggle("hidden", checkedScope !== "topic");
    openModal(els.shuffleModal);
  }

  async function applyShuffleAndSlide(mode) {
    // mode: "view" | "carousel" | "fullscreen"
    const scope =
      document.querySelector('input[name="shuffle-scope"]:checked')?.value || "all";
    const doShuffle = els.chkShuffleEnable.checked;

    if (scope === "all") {
      state.filters.folder = null;
      state.filters.recursive = true;
    } else if (scope === "current") {
      // Keep currently selected folder and include its subfolders
      state.filters.recursive = true;
    } else if (scope === "topic") {
      state.filters.folder = els.shuffleTopicSelect.value || null;
      state.filters.recursive = true;
    }
    els.chkRecursive.checked = state.filters.recursive;

    if (doShuffle) {
      state.filters.sort = "shuffle";
      state.shuffleSeed = newRandomSeed();
      els.sortSelect.value = "shuffle";
    } else if (state.filters.sort === "shuffle") {
      state.filters.sort = state.config?.default_sort || "name_asc";
      els.sortSelect.value = state.filters.sort;
    }

    try {
      await setSlideshowInterval(els.shuffleTimerSlider.value, true);
      closeModal(els.shuffleModal);

      if (mode === "carousel") {
        state.viewMode = "carousel";
        els.btnViewGrid.classList.remove("active");
        els.btnViewCarousel.classList.add("active");
      }

      renderConfig();
      await loadImages({ page: 1, focusIndex: 0 });

      if (!state.images.length) {
        showToast("No images found for the selected directory scope.", true);
        return;
      }

      if (mode === "fullscreen") {
        openFullscreen(0);
        startSlideshow();
        showToast(
          `${doShuffle ? "Shuffled slideshow" : "Slideshow"} started (${state.slideshowInterval}s)`
        );
      } else if (mode === "carousel") {
        startSlideshow();
        showToast(
          `${doShuffle ? "Shuffled slideshow" : "Slideshow"} started (${state.slideshowInterval}s)`
        );
      } else {
        showToast(doShuffle ? "Images shuffled" : "Updated directory view");
      }
    } catch (err) {
      showToast(err.message, true);
    }
  }

  let pendingDeleteMode = null;
  let pendingDeleteTimer = null;

  function resetTrashConfirmState() {
    pendingDeleteMode = null;
    clearTimeout(pendingDeleteTimer);
    els.btnApplyTrash.textContent = "Move to _trash Folder";
    els.btnApplyPermanent.textContent = "Delete Permanently";
  }

  async function openTrashModal() {
    try {
      resetTrashConfirmState();
      const resp = await API.listImages({ marked: "marked" });
      const items = resp.images;
      els.trashModalCount.textContent = items.length;
      els.btnApplyTrash.disabled = items.length === 0;
      els.btnApplyPermanent.disabled = items.length === 0;

      if (!items.length) {
        els.trashList.innerHTML = '<li class="muted">No images are currently marked for deletion.</li>';
      } else {
        els.trashList.innerHTML = items
          .map(
            (img) => `
            <li class="review-row">
              <img class="review-thumb" src="${API.thumbUrl(img.id)}" alt="" />
              <div class="review-info">
                <div class="review-name">${escapeHtml(img.filename)}</div>
                <div class="review-path" title="${escapeHtml(img.file_path)}">${escapeHtml(img.rel_path)}</div>
              </div>
              <button class="btn btn-secondary btn-sm" data-unmark-id="${img.id}">Keep</button>
            </li>
          `
          )
          .join("");
      }
      openModal(els.trashModal);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function quickMoveImageByTag(img) {
    if (!img) return;
    if (!img.tags || !img.tags.length) {
      showToast("Attach at least one tag to this image before moving.", true);
      return;
    }
    const tag = img.tags[0];
    const baseDir = state.config?.target_base_dir || state.config?.root_dir || "";
    try {
      const res = await API.moveByTag(baseDir, [{ image_id: img.id, tag_id: tag.id }]);
      if (res.errors && res.errors.length) {
        showToast(res.errors[0].error || "Failed to move image", true);
        return;
      }
      if (res.skipped_count && !res.moved_count) {
        showToast(`Already in "${tag.name}/"`);
        return;
      }
      showToast(`Moved to "${tag.name}/"`);
      await refreshMetadata();
      await loadImages({ page: state.page, focusIndex: state.currentIndex });
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function quickMoveAllTagged() {
    let sourceImages = state.images;
    if (totalPages() > 1) {
      try {
        const resp = await API.listImages(buildFilterParams());
        sourceImages = resp.images;
      } catch (err) {
        showToast(err.message, true);
        return;
      }
    }
    const tagged = sourceImages.filter((i) => i.tags && i.tags.length > 0);
    if (!tagged.length) {
      showToast("No tagged images in the current view to move.", true);
      return;
    }
    const baseDir = state.config?.target_base_dir || state.config?.root_dir || "";
    const items = tagged.map((img) => ({
      image_id: img.id,
      tag_id: img.tags[0].id,
    }));
    try {
      const res = await API.moveByTag(baseDir, items);
      if (res.errors && res.errors.length) {
        showToast(
          `Moved ${res.moved_count}, failed ${res.errors.length}: ${res.errors[0].error || "error"}`,
          true
        );
      } else {
        showToast(
          `Moved ${res.moved_count} image(s)` +
            (res.skipped_count ? ` (${res.skipped_count} already in folder)` : "")
        );
      }
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function openMoveModal(singleImage = null) {
    els.moveTargetDir.value = state.config?.target_base_dir || state.config?.root_dir || "";

    if (singleImage) {
      if (!singleImage.tags.length) {
        showToast("Attach at least one tag to this image before moving.", true);
        return;
      }
      els.moveModalTitle.textContent = `Move "${singleImage.filename}" by Tag`;
      els.moveBulkFilterRow.classList.add("hidden");
      state.moveCandidates = [singleImage];
      renderMoveItemsList(state.moveCandidates);
    } else {
      let sourceImages = state.images;
      if (totalPages() > 1) {
        try {
          const resp = await API.listImages(buildFilterParams());
          sourceImages = resp.images;
        } catch (err) {
          showToast(err.message, true);
          return;
        }
      }
      const tagged = sourceImages.filter((i) => i.tags.length > 0);
      if (!tagged.length) {
        showToast("No tagged images in the current view to move.", true);
        return;
      }
      els.moveModalTitle.textContent = "Move Tagged Images to Folders";
      els.moveBulkFilterRow.classList.remove("hidden");

      const opts = ['<option value="all">All tagged images in current view</option>'];
      for (const tag of state.tags) {
        opts.push(`<option value="${tag.id}">Only images with tag: ${escapeHtml(tag.name)}</option>`);
      }
      els.moveFilterTag.innerHTML = opts.join("");
      state.moveCandidates = tagged;
      renderMoveItemsList(tagged);
    }
    openModal(els.moveModal);
  }

  function renderMoveItemsList(images, forcedTagId = null) {
    if (!images.length) {
      els.moveItemsList.innerHTML = '<div class="muted">No images match this tag filter.</div>';
      els.btnConfirmMove.disabled = true;
      return;
    }
    els.btnConfirmMove.disabled = false;
    els.moveItemsList.innerHTML = images
      .map((img) => {
        const tagOptions = img.tags
          .map((t) => {
            const selected = forcedTagId && t.id === forcedTagId ? "selected" : "";
            return `<option value="${t.id}" ${selected}>${escapeHtml(t.name)}</option>`;
          })
          .join("");
        const multiHint =
          img.tags.length > 1
            ? `<small class="field-hint">Multiple tags — choose destination folder</small>`
            : "";
        return `
          <div class="review-row" data-move-image-id="${img.id}">
            <input type="checkbox" class="move-check" checked />
            <img class="review-thumb" src="${API.thumbUrl(img.id)}" alt="" />
            <div class="review-info">
              <div class="review-name">${escapeHtml(img.filename)}</div>
              <div class="review-path">${escapeHtml(img.rel_path)}</div>
              ${multiHint}
            </div>
            <select class="select-input select-sm move-tag-select">${tagOptions}</select>
          </div>
        `;
      })
      .join("");
  }

  // ── Touch Swipe Support (Mobile) ──────────────────────────────────────
  function bindSwipe(element, onLeft, onRight) {
    let startX = 0;
    let startY = 0;
    element.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
      },
      { passive: true }
    );
    element.addEventListener(
      "touchend",
      (e) => {
        if (!e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0) onLeft();
          else onRight();
        }
      },
      { passive: true }
    );
  }

  // ── Sidebar Toggle (Mobile Drawer + Desktop Collapse/Move/Resize) ─────
  function isMobileViewport() {
    return window.matchMedia("(max-width: 860px)").matches;
  }

  function toggleSidebar(force) {
    if (isMobileViewport()) {
      const open = force !== undefined ? force : !els.sidebar.classList.contains("open");
      els.sidebar.classList.toggle("open", open);
      els.sidebarBackdrop.classList.toggle("hidden", !open);
    } else {
      const collapsed =
        force !== undefined ? !force : !els.workspace.classList.contains("sidebar-collapsed");
      els.workspace.classList.toggle("sidebar-collapsed", collapsed);
    }
  }

  function setupSidebarResizer() {
    let dragging = false;

    const onMove = (e) => {
      if (!dragging) return;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const rawWidth =
        state.sidebarSide === "right" ? window.innerWidth - clientX : clientX;
      const clamped = Math.max(180, Math.min(560, Math.round(rawWidth)));
      state.sidebarWidth = clamped;
      document.documentElement.style.setProperty("--sidebar-w", `${clamped}px`);
    };

    const onUp = async () => {
      if (!dragging) return;
      dragging = false;
      els.sidebarResizer.classList.remove("dragging");
      document.body.style.userSelect = "";
      try {
        state.config = await API.updateConfig({ sidebar_width: state.sidebarWidth });
      } catch {
        // Ignore transient save errors on resize
      }
    };

    els.sidebarResizer.addEventListener("mousedown", (e) => {
      e.preventDefault();
      dragging = true;
      els.sidebarResizer.classList.add("dragging");
      document.body.style.userSelect = "none";
    });
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  // ── Event Wiring ──────────────────────────────────────────────────────
  function bindEvents() {
    els.btnSidebarToggle.addEventListener("click", () => toggleSidebar());
    els.btnSidebarClose.addEventListener("click", () => toggleSidebar(false));
    els.sidebarBackdrop.addEventListener("click", () => toggleSidebar(false));
    els.btnSidebarDock.addEventListener("click", async () => {
      state.sidebarSide = state.sidebarSide === "right" ? "left" : "right";
      applySidebarLayout();
      try {
        state.config = await API.updateConfig({ sidebar_side: state.sidebarSide });
      } catch (err) {
        showToast(err.message, true);
      }
    });
    setupSidebarResizer();

    // Folder Tree vs Flat toggle & Collapse/Expand All
    els.btnFolderCollapseAll.addEventListener("click", () => {
      if (!state.config) return;
      const tree = buildFolderTree(state.config.folders);
      const branchPaths = collectBranchPaths(tree.children);
      const allCollapsed = branchPaths.every((p) => state.collapsedFolders.has(p));
      if (allCollapsed) {
        state.collapsedFolders.clear();
      } else {
        for (const p of branchPaths) state.collapsedFolders.add(p);
      }
      renderFolderList(state.config);
    });

    [els.btnFolderTree, els.btnFolderFlat].forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextView = btn.dataset.folderView;
        if (nextView === state.folderView) return;
        state.folderView = nextView;
        applySidebarLayout();
        if (state.config) renderFolderList(state.config);
        try {
          state.config = await API.updateConfig({ folder_view: nextView });
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    // View mode switch
    [els.btnViewGrid, els.btnViewCarousel].forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewMode = btn.dataset.view;
        if (state.viewMode === "grid") stopSlideshow(true);
        els.btnViewGrid.classList.toggle("active", state.viewMode === "grid");
        els.btnViewCarousel.classList.toggle("active", state.viewMode === "carousel");
        renderImages();
      });
    });

    // Search (debounced)
    let searchTimer = null;
    els.searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.filters.search = els.searchInput.value.trim();
        loadImages();
      }, 220);
    });

    // Sort & Recursive
    els.sortSelect.addEventListener("change", () => {
      state.filters.sort = els.sortSelect.value;
      if (state.filters.sort === "shuffle") {
        state.shuffleSeed = newRandomSeed();
      }
      loadImages();
    });
    els.chkRecursive.addEventListener("change", () => {
      state.filters.recursive = els.chkRecursive.checked;
      loadImages();
    });

    // Marked filter chips
    document.querySelectorAll(".filter-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.querySelectorAll(".filter-chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        state.filters.marked = chip.dataset.marked;
        loadImages();
      });
    });

    // Folder list clicks (tree expand/collapse, open in File Explorer, or folder selection)
    els.folderList.addEventListener("click", async (e) => {
      const openBtn = e.target.closest("[data-open-folder]");
      if (openBtn) {
        e.stopPropagation();
        try {
          const res = await API.openFolder(openBtn.dataset.openFolder);
          showToast(`Opened in Explorer: ${res.opened}`);
        } catch (err) {
          showToast(err.message, true);
        }
        return;
      }

      const caret = e.target.closest("[data-toggle-node]");
      if (caret) {
        e.stopPropagation();
        const path = caret.dataset.toggleNode;
        if (state.collapsedFolders.has(path)) {
          state.collapsedFolders.delete(path);
        } else {
          state.collapsedFolders.add(path);
        }
        if (state.config) renderFolderList(state.config);
        return;
      }

      const li = e.target.closest(".nav-item");
      if (!li) return;
      const folder = li.dataset.folder;
      state.filters.folder = folder === "__ALL__" ? null : folder;
      if (folder && folder !== "__ALL__") {
        state.collapsedFolders.delete(folder);
      }
      renderConfig();
      loadImages();
      if (isMobileViewport()) toggleSidebar(false);
    });

    // Tag list clicks (filter, assign shortcut key, or delete tag)
    els.tagList.addEventListener("change", async (e) => {
      const sel = e.target.closest("[data-tag-key-id]");
      if (!sel) return;
      e.stopPropagation();
      const tagId = Number(sel.dataset.tagKeyId);
      const keyVal = sel.value; // "" or "1".."9"
      try {
        await API.updateTag(tagId, { shortcut_key: keyVal });
        await refreshMetadata();
        showToast(keyVal ? `Assigned key ${keyVal}` : "Cleared shortcut key");
      } catch (err) {
        showToast(err.message, true);
      }
    });

    els.tagList.addEventListener("click", async (e) => {
      if (e.target.closest("[data-tag-key-id]")) {
        e.stopPropagation();
        return;
      }
      const delBtn = e.target.closest("[data-delete-tag]");
      if (delBtn) {
        e.stopPropagation();
        const tagId = Number(delBtn.dataset.deleteTag);
        if (!confirm("Delete this tag from the database and detach it from all images?")) return;
        try {
          await API.deleteTag(tagId);
          if (state.filters.tagId === tagId) state.filters.tagId = null;
          await refreshMetadata();
          await loadImages();
          showToast("Tag deleted");
        } catch (err) {
          showToast(err.message, true);
        }
        return;
      }

      const li = e.target.closest(".nav-item");
      if (!li) return;
      const val = li.dataset.tagFilter;
      if (val === "all") {
        state.filters.tagId = null;
        state.filters.untagged = false;
      } else if (val === "untagged") {
        state.filters.tagId = null;
        state.filters.untagged = true;
      } else {
        state.filters.tagId = Number(val);
        state.filters.untagged = false;
      }
      renderTagsSidebar();
      loadImages();
      if (isMobileViewport()) toggleSidebar(false);
    });

    // Create new tag in sidebar
    els.newTagForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = els.newTagInput.value.trim();
      if (!name) return;
      try {
        await API.createTag(name);
        els.newTagInput.value = "";
        await refreshMetadata();
        showToast(`Created tag "${name}"`);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Rescan
    els.btnRescan.addEventListener("click", async () => {
      try {
        const res = await API.rescan();
        showToast(`Scanned ${res.scanned_count} images`);
        await loadAll();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Grid interactions
    els.gridView.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "toggle-delete") {
        e.stopPropagation();
        toggleMarkDelete(Number(btn.dataset.id));
      } else if (action === "open-carousel") {
        e.stopPropagation();
        state.currentIndex = Number(btn.dataset.index);
        state.viewMode = "carousel";
        els.btnViewGrid.classList.remove("active");
        els.btnViewCarousel.classList.add("active");
        renderImages();
      } else if (action === "open-fs") {
        openFullscreen(Number(btn.dataset.index));
      }
    });

    // Carousel controls
    els.carouselPrev.addEventListener("click", () => stepImage(-1));
    els.carouselNext.addEventListener("click", () => stepImage(1));
    els.carouselImg.addEventListener("click", () => openFullscreen(state.currentIndex));
    els.carouselFullscreenBtn.addEventListener("click", () => openFullscreen(state.currentIndex));
    els.carouselSlideToggle.addEventListener("click", toggleSlideshow);
    els.carouselReshuffleBtn.addEventListener("click", openShuffleModal);
    els.carouselSlideTimer.addEventListener("input", () =>
      setSlideshowInterval(els.carouselSlideTimer.value, false)
    );
    els.carouselSlideTimer.addEventListener("change", () =>
      setSlideshowInterval(els.carouselSlideTimer.value, true)
    );
    els.carouselDeleteBtn.addEventListener("click", () => {
      const img = state.images[state.currentIndex];
      if (img) toggleMarkDelete(img.id);
    });
    els.carouselMoveBtn.addEventListener("click", () => {
      const img = state.images[state.currentIndex];
      if (img) quickMoveImageByTag(img);
    });
    els.carouselNewTagForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = els.carouselNewTagInput.value.trim();
      if (!name) return;
      els.carouselNewTagInput.value = "";
      attachTagToCurrent({ tagName: name });
    });
    els.carouselFilmstrip.addEventListener("click", (e) => {
      const pageBtn = e.target.closest("[data-film-page]");
      if (pageBtn) {
        loadImages({ page: Number(pageBtn.dataset.filmPage), focusIndex: 0 });
        return;
      }
      const item = e.target.closest("[data-film-index]");
      if (!item) return;
      state.currentIndex = Number(item.dataset.filmIndex);
      renderCarousel();
    });

    // Grid pagination controls (page numbers + page size selector)
    els.pagerControls.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-page]");
      if (!btn || btn.disabled) return;
      loadImages({ page: Number(btn.dataset.page), focusIndex: 0 });
    });
    els.pageSizeSelect.addEventListener("change", async () => {
      const nextSize = Math.max(1, Math.min(500, Number(els.pageSizeSelect.value) || 48));
      state.pageSize = nextSize;
      try {
        state.config = await API.updateConfig({ page_size: nextSize });
      } catch (err) {
        showToast(err.message, true);
      }
      loadImages({ page: 1, focusIndex: 0 });
    });

    // Click any tag chip in Carousel or Fullscreen tag bar to attach/detach
    [els.carouselTagBar, els.fsTagBar].forEach((container) => {
      container.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-toggle-tag-id]");
        if (!btn) return;
        const imageId = Number(btn.dataset.toggleTagImage);
        const tagId = Number(btn.dataset.toggleTagId);
        const isAttached = btn.dataset.tagAttached === "1";
        if (isAttached) {
          detachTagFromImage(imageId, tagId);
        } else {
          attachTagToCurrent({ tagId });
        }
      });
    });

    // Fullscreen controls
    els.fsPrev.addEventListener("click", () => stepImage(-1));
    els.fsNext.addEventListener("click", () => stepImage(1));
    els.fsCloseBtn.addEventListener("click", closeFullscreen);
    els.fsSlideToggle.addEventListener("click", toggleSlideshow);
    els.fsReshuffleBtn.addEventListener("click", () => {
      stopSlideshow(true);
      openShuffleModal();
    });
    els.fsSlideTimer.addEventListener("input", () =>
      setSlideshowInterval(els.fsSlideTimer.value, false)
    );
    els.fsSlideTimer.addEventListener("change", () =>
      setSlideshowInterval(els.fsSlideTimer.value, true)
    );
    els.fsNativeBtn.addEventListener("click", () => {
      if (!document.fullscreenElement) {
        els.fsOverlay.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
    els.fsDeleteBtn.addEventListener("click", () => {
      const img = state.images[state.currentIndex];
      if (img) toggleMarkDelete(img.id);
    });
    els.fsMoveBtn.addEventListener("click", () => {
      const img = state.images[state.currentIndex];
      if (img) quickMoveImageByTag(img);
    });
    els.fsNewTagForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = els.fsNewTagInput.value.trim();
      if (!name) return;
      els.fsNewTagInput.value = "";
      attachTagToCurrent({ tagName: name });
    });

    // Swipe gestures for Carousel & Fullscreen
    bindSwipe(els.carouselImgWrap, () => stepImage(1), () => stepImage(-1));
    bindSwipe(els.fsStage, () => stepImage(1), () => stepImage(-1));

    // Fullscreen auto-hide: desktop hover / mousemove + mobile tap-to-toggle
    [els.fsTopbar, els.fsBottombar, els.fsPrev, els.fsNext].forEach((bar) => {
      if (!bar) return;
      bar.addEventListener("mouseenter", () => {
        fsHoveringControls = true;
        showFsControls(false);
      });
      bar.addEventListener("mouseleave", () => {
        fsHoveringControls = false;
        scheduleFsControlsHide();
      });
      bar.addEventListener("touchstart", () => showFsControls(true), { passive: true });
    });

    els.fsOverlay.addEventListener("mousemove", (e) => {
      if (!state.fullscreenOpen) return;
      // Only trigger on actual pointer movement (ignore synthetic mouse events from touch)
      if (e.movementX === 0 && e.movementY === 0) return;
      showFsControls(true);
    });

    els.fsNewTagInput.addEventListener("focus", () => showFsControls(false));
    els.fsNewTagInput.addEventListener("blur", () => scheduleFsControlsHide());

    // Tap/click on the fullscreen image stage toggles controls immediately (ideal for mobile)
    els.fsStage.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      if (fsControlsHidden) {
        showFsControls(true);
      } else {
        clearTimeout(fsHideTimer);
        setFsControlsHidden(true);
      }
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const inViewer =
        state.fullscreenOpen || (state.viewMode === "carousel" && state.images.length > 0);

      // Number keys 1–9 toggle the tag assigned to that key on the current image
      if (inViewer && /^[1-9]$/.test(e.key)) {
        const tag = state.tags.find((t) => t.shortcut_key === e.key);
        const img = state.images[state.currentIndex];
        if (tag && img) {
          e.preventDefault();
          const alreadyAttached = (img.tags || []).some((t) => t.id === tag.id);
          if (alreadyAttached) {
            detachTagFromImage(img.id, tag.id);
            showToast(`Detached "${tag.name}" (Key ${e.key})`);
          } else {
            attachTagToCurrent({ tagId: tag.id });
          }
        }
        return;
      }

      if (state.fullscreenOpen) {
        if (e.key === "Escape") closeFullscreen();
        else if (e.key === "ArrowRight") stepImage(1);
        else if (e.key === "ArrowLeft") stepImage(-1);
        else if (e.key === " ") {
          e.preventDefault();
          toggleSlideshow();
        } else if (e.key === "Delete" || e.key.toLowerCase() === "d") {
          e.preventDefault();
          const img = state.images[state.currentIndex];
          if (img) toggleMarkDelete(img.id);
        } else if (e.key.toLowerCase() === "m") {
          e.preventDefault();
          const img = state.images[state.currentIndex];
          if (img) quickMoveImageByTag(img);
        }
      } else if (state.viewMode === "carousel" && state.images.length) {
        if (e.key === "ArrowRight") stepImage(1);
        else if (e.key === "ArrowLeft") stepImage(-1);
        else if (e.key === " ") {
          e.preventDefault();
          toggleSlideshow();
        } else if (e.key === "Delete" || e.key.toLowerCase() === "d") {
          e.preventDefault();
          const img = state.images[state.currentIndex];
          if (img) toggleMarkDelete(img.id);
        } else if (e.key.toLowerCase() === "m") {
          e.preventDefault();
          const img = state.images[state.currentIndex];
          if (img) quickMoveImageByTag(img);
        } else if (e.key.toLowerCase() === "f") openFullscreen(state.currentIndex);
      }
    });

    // Modal triggers & close buttons
    els.btnOpenShuffle.addEventListener("click", openShuffleModal);
    els.btnOpenSettings.addEventListener("click", openSettingsModal);
    els.btnEmptySettings.addEventListener("click", openSettingsModal);
    els.btnOpenTrash.addEventListener("click", openTrashModal);
    els.btnOpenMove.addEventListener("click", quickMoveAllTagged);

    // Shuffle & Slideshow modal controls
    document.querySelectorAll('input[name="shuffle-scope"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        els.shuffleTopicRow.classList.toggle("hidden", radio.value !== "topic");
      });
    });
    els.shuffleTimerSlider.addEventListener("input", () => {
      els.shuffleTimerLabel.textContent = `${els.shuffleTimerSlider.value}s`;
    });
    els.inputSlideshowInterval.addEventListener("input", () => {
      els.settingsTimerLabel.textContent = `${els.inputSlideshowInterval.value}s`;
    });
    els.btnApplyShuffle.addEventListener("click", () => applyShuffleAndSlide("view"));
    els.btnStartSlideCarousel.addEventListener("click", () =>
      applyShuffleAndSlide("carousel")
    );
    els.btnStartSlideFs.addEventListener("click", () =>
      applyShuffleAndSlide("fullscreen")
    );

    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal($(btn.dataset.close)));
    });

    // Settings submit
    els.settingsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pageSize = Math.max(1, Math.min(500, Number(els.inputPageSize.value) || 48));
      const rootChanged =
        els.inputRootDir.value.trim() !== (state.config?.root_dir || "");
      try {
        const res = await API.updateConfig({
          root_dir: els.inputRootDir.value.trim(),
          target_base_dir: els.inputTargetDir.value.trim(),
          page_size: pageSize,
          default_view: els.inputDefaultView.value,
          default_sort: els.inputDefaultSort.value,
          default_recursive: els.inputDefaultRecursive.checked,
          folder_view: els.inputFolderView.value,
          sidebar_side: els.inputSidebarSide.value,
          slideshow_interval: Number(els.inputSlideshowInterval.value) || 4,
        });
        closeModal(els.settingsModal);
        applySavedPreferences(res);
        if (rootChanged) {
          state.filters.folder = null;
          state.page = 1;
        }
        showToast(
          res.scanned_count !== undefined
            ? `Settings saved (${res.scanned_count} images scanned)`
            : "Settings saved"
        );
        await loadAll();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Trash modal actions
    els.trashList.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-unmark-id]");
      if (!btn) return;
      await API.markDelete(Number(btn.dataset.unmarkId), false);
      await openTrashModal();
      await refreshMetadata();
      await loadImages();
    });

    async function runApplyDelete(mode) {
      // Two-click inline confirmation (works reliably on all desktop & mobile browsers)
      if (pendingDeleteMode !== mode) {
        resetTrashConfirmState();
        pendingDeleteMode = mode;
        if (mode === "permanent") {
          els.btnApplyPermanent.textContent = "Click Again to Confirm Delete";
        } else {
          els.btnApplyTrash.textContent = "Click Again to Move to _trash";
        }
        pendingDeleteTimer = setTimeout(resetTrashConfirmState, 5000);
        return;
      }

      resetTrashConfirmState();
      els.btnApplyTrash.disabled = true;
      els.btnApplyPermanent.disabled = true;
      try {
        const res = await API.applyDelete(mode);
        if (res.errors && res.errors.length) {
          const firstErr = res.errors[0].error || "Permission or file lock error";
          showToast(
            `Deleted ${res.deleted_count}, failed ${res.errors.length}: ${firstErr}`,
            true
          );
          await openTrashModal();
          await loadAll();
          return;
        }
        closeModal(els.trashModal);
        showToast(
          mode === "permanent"
            ? `Permanently deleted ${res.deleted_count} image(s)`
            : `Moved ${res.deleted_count} image(s) to _trash`
        );
        await loadAll();
      } catch (err) {
        showToast(err.message, true);
      } finally {
        els.btnApplyTrash.disabled = false;
        els.btnApplyPermanent.disabled = false;
      }
    }
    els.btnApplyTrash.addEventListener("click", () => runApplyDelete("trash"));
    els.btnApplyPermanent.addEventListener("click", () => runApplyDelete("permanent"));

    // Move modal filter & confirm
    els.moveFilterTag.addEventListener("change", () => {
      const val = els.moveFilterTag.value;
      if (val === "all") {
        renderMoveItemsList(state.moveCandidates);
      } else {
        const tid = Number(val);
        const filtered = state.moveCandidates.filter((img) =>
          img.tags.some((t) => t.id === tid)
        );
        renderMoveItemsList(filtered, tid);
      }
    });

    els.btnConfirmMove.addEventListener("click", async () => {
      const rows = Array.from(els.moveItemsList.querySelectorAll("[data-move-image-id]"));
      const items = [];
      for (const row of rows) {
        if (!row.querySelector(".move-check").checked) continue;
        items.push({
          image_id: Number(row.dataset.moveImageId),
          tag_id: Number(row.querySelector(".move-tag-select").value),
        });
      }
      if (!items.length) {
        showToast("Select at least one image to move.", true);
        return;
      }
      try {
        const res = await API.moveByTag(els.moveTargetDir.value.trim(), items);
        closeModal(els.moveModal);
        showToast(
          `Moved ${res.moved_count} image(s)` +
            (res.skipped_count ? ` (${res.skipped_count} already in folder)` : "")
        );
        await loadAll();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }

  // ── Init ──────────────────────────────────────────────────────────────
  bindEvents();
  loadAll();
})();
