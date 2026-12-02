// Kicia Graf — integracja lokalnej aplikacji desktopowej pywebview.
window.KICIA_DESKTOP = true;

(function () {
  "use strict";

  let initialized = false;
  let desktopSession = null;

  function bridge() {
    return window.pywebview && window.pywebview.api
      ? window.pywebview.api
      : null;
  }

  function showError(message) {
    const overlay = document.getElementById("kicia-message-overlay");
    const text = document.getElementById("kicia-message-text");
    if (!overlay || !text) {
      window.alert("Kicia Graf\\n\\n" + message);
      return;
    }
    text.textContent = String(message || "Wystąpił nieoczekiwany problem.");
    overlay.hidden = false;
    const closeButton = overlay.querySelector("button");
    if (closeButton) closeButton.focus();
  }

  window.closeKiciaMessage = function () {
    const overlay = document.getElementById("kicia-message-overlay");
    const noButton = document.getElementById("kicia-close-no");
    const yesButton = document.getElementById("kicia-close-yes");

    if (overlay) {
      overlay.hidden = true;
      overlay.classList.remove("kicia-confirm-close");
    }
    if (noButton) noButton.hidden = false;
    if (yesButton) {
      yesButton.textContent = "Tak";
      yesButton.onclick = window.confirmCloseKicia;
    }
  };

  window.showKiciaInfo = function (titleText, message) {
    const overlay = document.getElementById("kicia-message-overlay");
    const title = document.getElementById("kicia-message-title");
    const text = document.getElementById("kicia-message-text");
    const noButton = document.getElementById("kicia-close-no");
    const yesButton = document.getElementById("kicia-close-yes");

    if (!overlay || !title || !text || !yesButton) {
      window.alert(String(message || ""));
      return;
    }

    title.textContent = String(titleText || "Kicia Graf");
    text.textContent = String(message || "");
    overlay.classList.remove("kicia-confirm-close");

    if (noButton) noButton.hidden = true;
    yesButton.textContent = "OK";
    yesButton.onclick = window.closeKiciaMessage;

    overlay.hidden = false;
    yesButton.focus();
  };

  window.requestCloseKicia = function () {
    const overlay = document.getElementById("kicia-message-overlay");
    const title = document.getElementById("kicia-message-title");
    const text = document.getElementById("kicia-message-text");
    if (!overlay || !title || !text) return;

    title.textContent = "Zamykanie programu";
    text.textContent = "Czy na pewno chcesz zamknąć Kicia Graf?";
    overlay.classList.add("kicia-confirm-close");
    overlay.hidden = false;
    const noButton = document.getElementById("kicia-close-no");
    if (noButton) noButton.focus();
  };

  window.confirmCloseKicia = async function () {
    const api = bridge();
    if (!api || typeof api.close_app !== "function") {
      showError("Nie można zamknąć aplikacji — brak połączenia z oknem desktopowym.");
      return;
    }
    const result = await api.close_app();
    if (result && result.ok === false) {
      window.closeKiciaMessage();
      showError("Nie udało się zamknąć aplikacji: " + result.error);
    }
  };

  let moduleDeleteResolver = null;
  let moduleDeletePreviousFocus = null;

  function finishModuleDeleteConfirm(confirmed) {
    if (!moduleDeleteResolver) return;

    const resolve = moduleDeleteResolver;
    moduleDeleteResolver = null;

    const overlay = document.getElementById("module-delete-confirm-overlay");
    if (overlay) overlay.hidden = true;

    resolve(Boolean(confirmed));

    if (moduleDeletePreviousFocus &&
        typeof moduleDeletePreviousFocus.focus === "function") {
      moduleDeletePreviousFocus.focus();
    }
    moduleDeletePreviousFocus = null;
  }

  window.showModuleDeleteConfirm = function () {
    const overlay = document.getElementById("module-delete-confirm-overlay");
    const title = document.getElementById("module-delete-confirm-title");
    const message = document.getElementById("module-delete-confirm-text");
    const cancelButton = document.getElementById("module-delete-cancel");
    const acceptButton = document.getElementById("module-delete-accept");

    if (!overlay || !title || !message || !cancelButton || !acceptButton) {
      return Promise.resolve(false);
    }

    if (moduleDeleteResolver) finishModuleDeleteConfirm(false);

    if (typeof window.t === "function") {
      title.textContent = window.t("module.delete_title");
      message.textContent = window.t("module.delete_message");
      cancelButton.textContent = window.t("common.cancel");
      acceptButton.textContent = window.t("common.delete");
    }

    moduleDeletePreviousFocus = document.activeElement;
    cancelButton.onclick = () => finishModuleDeleteConfirm(false);
    acceptButton.onclick = () => finishModuleDeleteConfirm(true);

    overlay.onclick = event => {
      if (event.target === overlay) finishModuleDeleteConfirm(false);
    };

    return new Promise(resolve => {
      moduleDeleteResolver = resolve;
      overlay.hidden = false;
      cancelButton.focus();
    });
  };

  // Escape zamyka najpierw modal usuwania, bez uruchamiania innych
  // handlerów klawisza Escape w aplikacji.
  document.addEventListener("keydown", function (event) {
    if (moduleDeleteResolver && event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      finishModuleDeleteConfirm(false);
    }
  }, true);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") window.closeKiciaMessage();
  });

  document.addEventListener("click", function (event) {
    if (event.target && event.target.id === "kicia-message-overlay") {
      window.closeKiciaMessage();
    }
  });

  function setStatus(message) {
    const el = document.getElementById("desktop-project-status");
    if (el) el.textContent = message;
  }

  function updateControls() {
    const saveButton = document.getElementById("desktop-save");
    const saveAsButton = document.getElementById("desktop-save-as");

    if (saveButton) {
      saveButton.disabled = !desktopSession || !desktopSession.open;
    }
    if (saveAsButton) {
      saveAsButton.disabled = !desktopSession || !desktopSession.open;
    }
  }

  function applySession(session) {
    desktopSession = session || null;

    const project = session && session.project
      ? session.project
      : null;

    // Python ProjectSession pozostaje źródłem prawdy.
    S.project = project;
    S.modules = [];
    S.connections = project ? project.connections : [];

    S.projects = [];
    S.pid = null;
    S.selected = null;
    S.pending = null;
    S.currentProjectName = project && project.project
      ? project.project.name
      : null;

    if (typeof currentParent !== "undefined") {
      currentParent = null;
    }

    // Najpierw ustaw poziom główny, potem wylicz kolory i obwódki.
    refreshVisibleModules();

    if (project) {
      const name = project.project && project.project.name
        ? project.project.name
        : "Bez nazwy";

      const path = session.path || "plik jeszcze niezapisany";
      const dirty = session.dirty ? " — niezapisane zmiany" : "";
      setStatus(name + " | " + path + dirty);
    } else {
      setStatus("Brak otwartego projektu");
    }

    updateControls();
    updateActiveProjectFile();

    if (typeof renderCanvas === "function") {
      renderCanvas();
    }

    if (typeof updateBreadcrumb === "function") {
      updateBreadcrumb();
    }
  }


  // A3.2 — szeregowa synchronizacja pełnego modelu projektu.
  let desktopWriteQueue = Promise.resolve();

  // Historia zmian całego projektu — maksymalnie 50 kroków.
  const HISTORY_LIMIT = 50;
  let undoHistory = [];
  let redoHistory = [];
  let historyBusy = false;

  function resetProjectHistory() {
    undoHistory = [];
    redoHistory = [];
    historyBusy = false;
  }

  function cloneProject(project) {
    return JSON.parse(JSON.stringify(project));
  }

  function refreshVisibleModules() {
    const project = S.project;

    if (!project) {
      S.modules = [];
      S.connections = [];
      return;
    }

    const parentId = typeof currentParent !== "undefined"
      ? currentParent
      : null;

    const modules = project.modules;
    const childrenByParent = new Map();

    modules.forEach(module => {
      const key = module.parent_id ?? null;
      if (!childrenByParent.has(key)) {
        childrenByParent.set(key, []);
      }
      childrenByParent.get(key).push(module);
    });

    // Wylicza status efektywny modułu na podstawie jego potomków.
    // Wynik jest tylko prezentacyjny — nie modyfikuje S.project.
    const statusCache = new Map();

    function effectiveStatus(module) {
      if (statusCache.has(module.id)) {
        return statusCache.get(module.id);
      }

      const children = childrenByParent.get(module.id) || [];

      if (children.length === 0) {
        statusCache.set(module.id, module.status || "red");
        return module.status || "red";
      }

      const childStatuses = children.map(child => effectiveStatus(child));

      // Nieaktywne i koncepcyjne pomijamy, gdy istnieją aktywne statusy.
      const active = childStatuses.filter(
        status => status !== "gray" && status !== "white"
      );

      let result;

      if (active.length === 0) {
        // Gdy pozostają tylko statusy nieaktywne i koncepcyjne,
        // koncepcyjny ma pierwszeństwo.
        result = childStatuses.includes("white") ? "white" : "gray";
      } else if (active.includes("orange")) {
        result = "orange";
      } else if (active.includes("brown")) {
        result = "brown";
      } else if (active.includes("yellow")) {
        result = "yellow";
      } else if (active.includes("purple")) {
        result = "purple";
      } else if (
        active.includes("red") &&
        active.some(status => status !== "red")
      ) {
        result = "yellow";
      } else if (active.every(status => status === "red")) {
        result = "red";
      } else if (active.every(status => status === "green")) {
        result = "green";
      } else if (active.every(status => status === "blue")) {
        result = "blue";
      } else if (active.includes("blue")) {
        result = "blue";
      } else {
        result = "gray";
      }

      statusCache.set(module.id, result);
      return result;
    }

    S.modules = modules
      .filter(module => (module.parent_id ?? null) === parentId)
      .map(module => {
        const children = childrenByParent.get(module.id) || [];
        return {
          ...module,
          parent_color: children.length ? effectiveStatus(module) : null,
          has_children: children.length > 0
        };
      });

    S.connections = project.connections;
  }

  function syncProjectSession(session, render = true) {
    desktopSession = session || null;
    S.project = session && session.project
      ? session.project
      : null;

    refreshVisibleModules();

    if (S.project) {
      S.currentProjectName = S.project.project.name || "Bez nazwy";
      const path = session.path || "plik jeszcze niezapisany";
      const dirty = session.dirty ? " — niezapisane zmiany" : "";
      setStatus(S.currentProjectName + " | " + path + dirty);
    } else {
      S.currentProjectName = null;
      setStatus("Brak otwartego projektu");
    }

    updateControls();

    if (render && typeof renderCanvas === "function") {
      renderCanvas();
    }

    if (render && typeof updateBreadcrumb === "function") {
      updateBreadcrumb();
    }
  }

  async function recoverDesktopSession() {
    try {
      const result = await bridge().get_status();

      if (result && result.ok && result.session) {
        syncProjectSession(result.session);
        return result.session;
      }
    } catch (error) {
      console.error("Kicia Graf: nie udało się odczytać sesji po błędzie:", error);
    }

    return null;
  }

  function commitProject(change, options = {}) {
    const operation = desktopWriteQueue.then(async () => {
      if (!desktopSession || !desktopSession.open || !S.project) {
        showError("Nie ma otwartego projektu.");
        return false;
      }

      const previousProject = cloneProject(S.project);
      const project = cloneProject(S.project);

      try {
        await change(project);

        const result = await bridge().replace_project(
          project,
          desktopSession.revision
        );

        if (!result || result.ok !== true || !result.session) {
          const errorMessage = result && result.error
            ? result.error
            : "Nie udało się zapisać zmian projektu.";

          // replace() może zwiększyć rewizję i pozostawić projekt dirty.
          // Odczytujemy rzeczywisty stan zamiast ponawiać starą rewizję.
          await recoverDesktopSession();

          showError(errorMessage);
          return false;
        }

        syncProjectSession(result.session);

        if (options.history !== false) {
          undoHistory.push(previousProject);
          if (undoHistory.length > HISTORY_LIMIT) undoHistory.shift();
          redoHistory = [];
        }

        return true;

      } catch (error) {
        console.error("Kicia Graf: błąd operacji na projekcie:", error);
        await recoverDesktopSession();
        showError(error.message || "Nie udało się wykonać operacji.");
        return false;
      }
    });

    // Błąd pojedynczej operacji nie może zablokować kolejnych zapisów.
    desktopWriteQueue = operation.catch(error => {
      console.error("Kicia Graf: błąd kolejki zapisów:", error);
    });

    return operation;
  }


  // Zapis pól modułu do lokalnego modelu projektu.
  async function undoProjectChange() {
    if (historyBusy || !undoHistory.length || !S.project) return false;

    historyBusy = true;
    const target = undoHistory.pop();
    const current = cloneProject(S.project);

    try {
      const ok = await commitProject(project => {
        Object.keys(project).forEach(key => delete project[key]);
        Object.assign(project, cloneProject(target));
      }, { history: false });

      if (ok) {
        redoHistory.push(current);
        if (redoHistory.length > HISTORY_LIMIT) redoHistory.shift();
      } else {
        undoHistory.push(target);
      }

      return ok;
    } finally {
      historyBusy = false;
    }
  }

  async function redoProjectChange() {
    if (historyBusy || !redoHistory.length || !S.project) return false;

    historyBusy = true;
    const target = redoHistory.pop();
    const current = cloneProject(S.project);

    try {
      const ok = await commitProject(project => {
        Object.keys(project).forEach(key => delete project[key]);
        Object.assign(project, cloneProject(target));
      }, { history: false });

      if (ok) {
        undoHistory.push(current);
        if (undoHistory.length > HISTORY_LIMIT) undoHistory.shift();
      } else {
        redoHistory.push(target);
      }

      return ok;
    } finally {
      historyBusy = false;
    }
  }

  function saveModuleLocal(module) {
    if (!module) return Promise.resolve(false);

    const id = module.id;
    const values = {
      title: module.title,
      description: module.description,
      x: Math.round(module.x || 0),
      y: Math.round(module.y || 0),
      w: Math.round(module.w || 180),
      h: Math.round(module.h || 100),
      status: module.status
    };

    return commitProject(project => {
      const target = project.modules.find(item => item.id === id);
      if (!target) {
        throw new Error("Nie znaleziono modułu o ID " + id);
      }
      Object.assign(target, values);
    });
  }

  // Przesuwanie: podgląd lokalny, jeden zapis po zakończeniu ruchu.
  function startDragLocal(event, module) {
    event.preventDefault();

    const originX = event.clientX - module.x * S.zoom;
    const originY = event.clientY - module.y * S.zoom;

    function move(ev) {
      module.x = (ev.clientX - originX) / S.zoom;
      module.y = (ev.clientY - originY) / S.zoom;
      renderCanvas();
    }

    function finish() {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", finish);

      const id = module.id;
      const x = Math.round(module.x);
      const y = Math.round(module.y);

      commitProject(project => {
        const target = project.modules.find(item => item.id === id);
        if (!target) throw new Error("Nie znaleziono przesuwanego modułu.");
        target.x = x;
        target.y = y;
      });
    }

    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", finish);
  }

  // Zmiana rozmiaru: podgląd lokalny, jeden zapis po zakończeniu.
  function startResizeLocal(event, module) {
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startY = event.clientY;
    const startW = module.w || 180;
    const startH = module.h || 100;

    function move(ev) {
      module.w = Math.max(140, startW + (ev.clientX - startX) / S.zoom);
      module.h = Math.max(80, startH + (ev.clientY - startY) / S.zoom);
      renderCanvas();
    }

    function finish() {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", finish);

      const id = module.id;
      const w = Math.round(module.w);
      const h = Math.round(module.h);

      commitProject(project => {
        const target = project.modules.find(item => item.id === id);
        if (!target) throw new Error("Nie znaleziono zmienianego modułu.");
        target.w = w;
        target.h = h;
      });
    }

    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", finish);
  }


  // Generowanie dodatnich identyfikatorów modułów.
  function nextModuleId(project) {
    return project.modules.reduce(
      (maximum, item) => Math.max(maximum, Number(item.id) || 0),
      0
    ) + 1;
  }

  // Identyfikator połączenia jest tekstowy i nie koliduje z liczbowymi ID.
  function nextConnectionId(project) {
    let index = 1;
    const existing = new Set(project.connections.map(item => String(item.id)));
    while (existing.has("connection-" + index)) index++;
    return "connection-" + index;
  }

  function createModuleLocal(x, y) {
    return commitProject(project => {
      const id = nextModuleId(project);
      const parentId = typeof currentParent !== "undefined"
        ? currentParent
        : null;

      const module = {
        id,
        parent_id: parentId,
        title: window.t("module.default_name"),
        description: "",
        status: "red",
        x: Math.round(x),
        y: Math.round(y),
        w: 220,
        h: 130,
        notes: "",
        checklist: [],
        tags: []
      };

      project.modules.push(module);
      S.selected = id;
    });
  }

  function finishConnectionLocal(targetId) {
    const fromId = S.pending;
    S.pending = null;

    const toolbar = document.getElementById("toolbar");
    if (toolbar) toolbar.style.background = "";

    if (fromId == null || fromId === targetId) {
      renderCanvas();
      return Promise.resolve(false);
    }

    return commitProject(project => {
      const fromExists = project.modules.some(item => item.id === fromId);
      const toExists = project.modules.some(item => item.id === targetId);

      if (!fromExists || !toExists) {
        throw new Error("Nie znaleziono modułu będącego końcem połączenia.");
      }

      project.connections.push({
        id: nextConnectionId(project),
        from_module: fromId,
        to_module: targetId,
        direction: "BOTH"
      });
    });
  }

  function toggleDirectionLocal(id) {
    return commitProject(project => {
      const connection = project.connections.find(
        item => String(item.id) === String(id)
      );

      if (!connection) {
        throw new Error("Nie znaleziono połączenia.");
      }

      const directions = ["BOTH", "A_TO_B", "B_TO_A"];
      const current = directions.indexOf(connection.direction || "BOTH");
      connection.direction = directions[(current + 1) % directions.length];
    });
  }

  // Usuwanie modułu i całej jego podhierarchii w lokalnym modelu projektu.
  async function deleteModuleLocal() {
    const selectedId = S.selected;
    if (selectedId == null) return false;

    if (typeof window.showModuleDeleteConfirm !== "function" ||
        !(await window.showModuleDeleteConfirm())) {
      return false;
    }

    const removedIds = new Set();

    const ok = await commitProject(project => {
      const modules = project.modules || [];
      const rootExists = modules.some(
        item => String(item.id) === String(selectedId)
      );

      if (!rootExists) {
        throw new Error("Nie znaleziono zaznaczonego modułu.");
      }

      removedIds.add(String(selectedId));

      let changed = true;
      while (changed) {
        changed = false;

        for (const item of modules) {
          const parentId = item.parent_id;
          if (
            parentId != null &&
            removedIds.has(String(parentId)) &&
            !removedIds.has(String(item.id))
          ) {
            removedIds.add(String(item.id));
            changed = true;
          }
        }
      }

      project.modules = modules.filter(
        item => !removedIds.has(String(item.id))
      );

      project.connections = (project.connections || []).filter(connection => {
        const fromId = connection.from_module ?? connection.from;
        const toId = connection.to_module ?? connection.to;

        return !removedIds.has(String(fromId)) &&
               !removedIds.has(String(toId));
      });
    });

    if (!ok) return false;

    if (
      typeof currentParent !== "undefined" &&
      currentParent != null &&
      removedIds.has(String(currentParent))
    ) {
      currentParent = null;
    }

    S.selected = null;
    S.pending = null;

    if (typeof closeDoc === "function") closeDoc();

    await loadAllLocal();
    return true;
  }

  function removeConnectionLocal(id) {
    return commitProject(project => {
      const index = project.connections.findIndex(
        item => String(item.id) === String(id)
      );

      if (index < 0) throw new Error("Nie znaleziono połączenia.");
      project.connections.splice(index, 1);
    });
  }

  // Odświeżanie widoku korzysta wyłącznie z pełnego modelu S.project.
  function loadAllLocal() {
    refreshVisibleModules();

    if (typeof renderCanvas === "function") renderCanvas();
    if (typeof updateBreadcrumb === "function") updateBreadcrumb();

    // Drzewo zostanie przebudowane w etapie A3.4.
    return Promise.resolve();
  }

  function loadProjectTreeLocal() {
    const container = document.getElementById("project-tree");
    if (container) {
      container.textContent = "Drzewo projektu zostanie udostępnione w kolejnym etapie.";
    }
    return Promise.resolve();
  }

  function installLocalModelOperations() {
    window.loadAll = loadAllLocal;
    window.loadProjectTree = loadProjectTreeLocal;
    window.finishConnection = finishConnectionLocal;
    window.toggleDirection = toggleDirectionLocal;
    window.removeConnection = removeConnectionLocal;
    window.deleteModule = deleteModuleLocal;

    const canvas = document.getElementById("canvas");
    if (canvas) {
      canvas.oncontextmenu = function (event) {
        event.preventDefault();

        if (S.contextMenuLock) return false;

        S.contextMenuLock = true;
        window.setTimeout(() => {
          S.contextMenuLock = false;
        }, 1000);

        const rect = canvas.getBoundingClientRect();
        const x = (event.clientX - rect.left + canvas.scrollLeft) / S.zoom;
        const y = (event.clientY - rect.top + canvas.scrollTop) / S.zoom;

        createModuleLocal(x, y);
        return false;
      };
    }
  }

  function installProjectPanel() {
    const bindings = [
      ["desktop-new", createNewProject],
      ["desktop-open", openProject],
      ["desktop-save", saveProject],
      ["desktop-save-as", saveAsProject],
      ["desktop-change-folder", chooseProjectFolder]
    ];

    for (const [id, handler] of bindings) {
      const button = document.getElementById(id);
      if (!button) throw new Error("Brak elementu panelu: " + id);
      if (button.dataset.desktopBound === "1") continue;
      button.dataset.desktopBound = "1";
      button.addEventListener("click", handler);
    }
  }

  function updateActiveProjectFile() {
    const activePath = desktopSession && desktopSession.path
      ? desktopSession.path
      : null;

    document.querySelectorAll(".project-file-item").forEach(button => {
      button.classList.toggle(
        "active",
        Boolean(activePath && button.dataset.path === activePath)
      );
    });
  }

  function renderProjectFiles(data) {
    const list = document.getElementById("projects-list");
    const folderPath = document.getElementById("desktop-folder-path");
    if (!list) return;

    const folder = data && data.folder ? data.folder : "";
    if (folderPath) {
      folderPath.textContent = folder || "Nie ustalono folderu";
      folderPath.title = folder;
    }

    list.replaceChildren();

    const projects = data && Array.isArray(data.projects)
      ? data.projects
      : [];

    if (!projects.length) {
      const empty = document.createElement("div");
      empty.className = "project-list-empty";
      empty.textContent = "Brak plików .kic w tym folderze.";
      list.appendChild(empty);
      updateActiveProjectFile();
      return;
    }

    for (const project of projects) {
      const filePath = project.path;
      if (!filePath) continue;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "project-file-item";
      button.dataset.path = filePath;

      const name = document.createElement("span");
      name.className = "project-file-name";
      name.textContent = project.filename || project.name || "Projekt .kic";

      const meta = document.createElement("span");
      meta.className = "project-file-meta";

      const size = Number(project.size);
      const sizeText = Number.isFinite(size)
        ? (size >= 1024 * 1024
            ? (size / (1024 * 1024)).toFixed(1) + " MB"
            : Math.max(1, Math.round(size / 1024)) + " KB")
        : "";

      const modified = project.modified || "";
      meta.textContent = [modified, sizeText].filter(Boolean).join(" · ");

      button.append(name, meta);
      button.addEventListener("click", () => openProjectPath(filePath));
      list.appendChild(button);
    }

    updateActiveProjectFile();
  }

  async function refreshProjectFiles(data = null) {
    try {
      let result = data;

      if (!result) {
        const api = bridge();
        if (!api || typeof api.get_project_files !== "function") return;
        result = await api.get_project_files();
      }

      if (!result || result.ok !== true) {
        setStatus(result && result.error
          ? result.error
          : "Nie udało się pobrać listy projektów.");
        return false;
      }

      renderProjectFiles(result);
      return true;
    } catch (error) {
      console.error("Błąd listy projektów:", error);
      setStatus("Błąd odczytu listy projektów.");
      return false;
    }
  }

  async function chooseProjectFolder() {
    try {
      const api = bridge();
      if (!api || typeof api.choose_project_folder !== "function") {
        showError("Funkcja zmiany folderu nie jest dostępna.");
        return;
      }

      const result = await api.choose_project_folder();

      if (!result || result.ok !== true) {
        if (result && result.cancelled) return;
        showError(result && result.error
          ? result.error
          : "Nie udało się zmienić folderu projektów.");
        return;
      }

      await refreshProjectFiles(result);
    } catch (error) {
      console.error("Błąd zmiany folderu:", error);
      showError("Nie udało się zmienić folderu: " + error.message);
    }
  }

  function mayDiscardChanges() {
    if (!desktopSession || !desktopSession.dirty) return true;

    return window.confirm(
      "Bieżący projekt zawiera niezapisane zmiany.\n\n" +
      "Czy na pewno je odrzucić i przejść dalej?\n\n" +
      "Wybierz Anuluj, aby pozostać przy bieżącym projekcie."
    );
  }

  async function openProjectPath(path) {
    if (!path) return;
    if (!mayDiscardChanges()) return;

    try {
      const result = await bridge().open_project(path, true);
      if (await handleResult(result)) {
        resetProjectHistory();
        await refreshProjectFiles();
      }
    } catch (error) {
      console.error("Błąd otwierania projektu:", error);
      showError("Nie udało się otworzyć projektu: " + error.message);
    }
  }

  async function handleResult(result, apply = true) {
    if (!result || result.ok !== true) {
      showError(result && result.error
        ? result.error
        : "Nieoczekiwany błąd komunikacji z aplikacją.");
      return false;
    }

    if (result.session && apply) {
      applySession(result.session);
    }

    return true;
  }

  async function refreshStatus() {
    const result = await bridge().get_status();
    if (await handleResult(result)) {
      applySession(result.session);
    }
  }

  async function createNewProject() {
    const name = window.prompt("Nazwa nowego projektu:", "Nowy projekt");
    if (name === null) return;

    const cleanName = name.trim();
    if (!cleanName) {
      showError("Nazwa projektu nie może być pusta.");
      return;
    }

    if (!mayDiscardChanges()) return;

    const result = await bridge().create_new_project(cleanName, true);
    if (await handleResult(result)) resetProjectHistory();
  }

  async function openProject() {
    const selected = await bridge().choose_open_file();
    if (!await handleResult(selected, false)) return;
    if (selected.cancelled) return;

    if (!mayDiscardChanges()) return;

    const result = await bridge().open_project(selected.path, true);
    if (await handleResult(result)) {
      resetProjectHistory();
      await refreshProjectFiles();
    }
  }

  async function saveProject() {
    if (!desktopSession || !desktopSession.open) {
      showError("Nie ma otwartego projektu.");
      return;
    }

    if (!desktopSession.path) {
      await saveAsProject();
      return;
    }

    const result = await bridge().save_project();
    if (await handleResult(result)) await refreshProjectFiles();
  }

  async function saveAsProject() {
    if (!desktopSession || !desktopSession.open) {
      showError("Nie ma otwartego projektu.");
      return;
    }

    const result = await bridge().save_as_dialog();
    if (await handleResult(result)) await refreshProjectFiles();
  }


  // A3.3 — lokalna dokumentacja modułu i załączniki.
  function nextAttachmentId(project) {
    let index = 1;
    const existing = new Set(
      (project.attachments || []).map(item => String(item.id))
    );
    while (existing.has("attachment-" + index)) index++;
    return "attachment-" + index;
  }

  function setDocSaveState(state) {

    const saveState = document.getElementById("doc-save-state");

    if (!saveState) return;

  

    const keys = {

      ready: "common.ready",

      saving: "doc.saving",

      saved: "doc.saved",

      error: "doc.save_error"

    };

  

    const key = keys[state];

    if (!key) return;

  

    saveState.dataset.saveState = state;

    saveState.textContent = window.t(key);

  }

  function openDocLocal() {
    if (!S.selected || !S.project) return;

    const module = S.project.modules.find(item => item.id === S.selected);
    if (!module) return;

    const title = document.getElementById("doc-module-title");
    const status = document.getElementById("doc-status");
    setDocSaveState("ready");
    if (title) title.textContent = (module.title || "").split("\n")[0];

    if (status) {
      const displayStatus = getDisplayedModuleStatus(module);
      const statusColors = {
        red: "var(--red)",
        yellow: "var(--yellow)",
        blue: "var(--blue)",
        green: "var(--green)",
        gray: "var(--gray)",
        brown: "var(--brown)",
        purple: "var(--purple)",
        white: "var(--white)",
        orange: "var(--orange)"
      };
      status.textContent = "Status: " + getStatusLabel(displayStatus);
      status.style.backgroundColor = statusColors[displayStatus] || "var(--bg)";
    }

    S.descEntries = typeof parseDesc === "function"
      ? parseDesc(module.description || "")
      : [];
    S.notesEntries = typeof parseNotes === "function"
      ? parseNotes(module.notes || "")
      : [];

    const descInput = document.getElementById("doc-desc-input");
    const noteInput = document.getElementById("doc-new-entry");
    if (descInput) descInput.value = "";
    if (noteInput) noteInput.value = "";

    renderDescEntriesLocal();
    renderNotesEntriesLocal();

    const view = document.getElementById("doc-view");
    if (view) view.classList.add("active");

    return loadDocFilesLocal();
  }

  function closeDocLocal() {
    const view = document.getElementById("doc-view");
    if (view) view.classList.remove("active");
  }

  function saveDocLocal() {
    if (!S.selected) return Promise.resolve(false);

    const id = S.selected;
    const description = (S.descEntries || [])
      .map(item => item.text)
      .join("\n\n");
    const notes = (S.notesEntries || [])
      .map(item => "[" + item.date + "] " + item.text)
      .join("\n");

    setDocSaveState("saving");

    return commitProject(project => {
      const module = project.modules.find(item => item.id === id);
      if (!module) throw new Error("Nie znaleziono modułu dokumentacji.");
      module.description = description;
      module.notes = notes;
    }).then(ok => {
      setDocSaveState(ok ? "saved" : "error");
      return ok;
    }).catch(error => {
      setDocSaveState("error");
      throw error;
    });
  }

  function renderDescEntriesLocal() {
    const container = document.getElementById("doc-desc-entries");
    if (!container) return;
    container.textContent = "";

    (S.descEntries || []).forEach((entry, index) => {
      const item = document.createElement("div");
      item.className = "entry-item";

      const content = document.createElement("span");
      content.className = "entry-text";
      content.textContent = entry.text;
      item.appendChild(content);

      const remove = document.createElement("button");
      remove.className = "entry-del";
      remove.textContent = "✕";
      remove.onclick = () => {
        S.descEntries.splice(index, 1);
        renderDescEntriesLocal();
        saveDocLocal();
      };
      item.appendChild(remove);
      container.appendChild(item);
    });
  }

  function renderNotesEntriesLocal() {
    const container = document.getElementById("doc-entries");
    if (!container) return;
    container.textContent = "";

    let lastDay = "";
    (S.notesEntries || []).forEach((entry, index) => {
      const date = String(entry.date || "");
      const day = date.slice(0, 10);

      if (day && day !== lastDay) {
        const heading = document.createElement("div");
        heading.className = "entry-date center";
        heading.textContent = "📅 " + date.slice(0, 16);
        container.appendChild(heading);
        lastDay = day;
      }

      const item = document.createElement("div");
      item.className = "entry-item";

      if (date) {
        const time = document.createElement("span");
        time.className = "entry-date";
        time.textContent = date.slice(11, 16);
        item.appendChild(time);
      }

      const content = document.createElement("span");
      content.className = "entry-text";
      content.textContent = entry.text;
      item.appendChild(content);

      const remove = document.createElement("button");
      remove.className = "entry-del";
      remove.textContent = "✕";
      remove.onclick = () => {
        S.notesEntries.splice(index, 1);
        renderNotesEntriesLocal();
        saveDocLocal();
      };
      item.appendChild(remove);
      container.appendChild(item);
    });
  }

  function addDescEntryLocal() {
    const input = document.getElementById("doc-desc-input");
    if (!input) return;
    const value = input.value.trim();
    if (!value) return;
    S.descEntries.push({ text: value });
    input.value = "";
    renderDescEntriesLocal();
  }

  function addDocEntryLocal() {
    const input = document.getElementById("doc-new-entry");
    if (!input) return;
    const value = input.value.trim();
    if (!value) return;

    const now = new Date();
    const pad = number => String(number).padStart(2, "0");
    const date = now.getFullYear() + "-" +
      pad(now.getMonth() + 1) + "-" +
      pad(now.getDate()) + " " +
      pad(now.getHours()) + ":" + pad(now.getMinutes());

    S.notesEntries.push({ date, text: value });
    input.value = "";
    renderNotesEntriesLocal();
  }

  function attachmentDataUrl(file) {
    if (file.encoding === "base64") {
      const mime = file.mime_type || "application/octet-stream";
      return "data:" + mime + ";base64," + file.content;
    }
    return "data:" + (file.mime_type || "text/plain") +
      ";charset=utf-8," + encodeURIComponent(file.content);
  }

  function loadDocFilesLocal() {
    const container = document.getElementById("doc-files");
    if (!container) return Promise.resolve();

    container.textContent = "";
    if (!S.selected || !S.project) return Promise.resolve();

    const files = (S.project.attachments || [])
      .filter(file => file.module_id === S.selected);

    files.forEach(file => {
      const block = document.createElement("div");
      block.className = "file-block";

      const header = document.createElement("div");
      header.className = "fb-header";

      const name = document.createElement("strong");
      name.textContent = "📄 " + file.filename;

      const buttons = document.createElement("div");

      const download = document.createElement("button");
      download.textContent = "⬇ Pobierz";
      download.style.cssText =
        "border:none;background:var(--blue);color:white;cursor:pointer;" +
        "font-size:13px;padding:4px 8px;border-radius:6px;margin-right:4px";
      download.onclick = async () => {
        const api = bridge();
        if (!api || typeof api.save_attachment !== "function") {
          showError("Nie można połączyć się z lokalnym modułem zapisu.");
          return;
        }

        download.disabled = true;
        try {
          const result = await api.save_attachment(
            file.filename,
            file.content,
            file.encoding
          );

          if (result && result.cancelled) return;

          if (!result || !result.ok) {
            showError(
              result && result.error
                ? result.error
                : "Nie udało się zapisać załącznika."
            );
          }
        } catch (error) {
          showError(
            error && error.message
              ? error.message
              : "Wystąpił błąd podczas zapisywania załącznika."
          );
        } finally {
          download.disabled = false;
        }
      };
      buttons.appendChild(download);

      if (file.encoding === "utf-8") {
        const copy = document.createElement("button");
        copy.textContent = "📋";
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(file.content);
            copy.textContent = "✅";
            window.setTimeout(() => copy.textContent = "📋", 1000);
          } catch (error) {
            showError("Nie udało się skopiować tekstu.");
          }
        };
        buttons.appendChild(copy);
      }

      const remove = document.createElement("button");
      remove.className = "btn-delete-file";
      remove.textContent = "✕";
      remove.onclick = () => deleteDocFileLocal(file.id);
      buttons.appendChild(remove);

      header.appendChild(name);
      header.appendChild(buttons);
      block.appendChild(header);

      const filename = String(file.filename || "");
      const mime = file.mime_type || "";

      if (/^image\//i.test(mime) ||
          /\.(png|jpe?g|gif|webp|svg)$/i.test(filename)) {
        const image = document.createElement("img");
        image.src = attachmentDataUrl(file);
        image.style.cssText =
          "max-width:100%;max-height:300px;margin-top:8px;border-radius:8px";
        block.appendChild(image);
      } else if (mime === "application/pdf" || /\.pdf$/i.test(filename)) {
        const embed = document.createElement("embed");
        embed.src = attachmentDataUrl(file);
        embed.type = "application/pdf";
        embed.style.cssText =
          "width:100%;height:500px;margin-top:8px;border:1px solid #ccc;border-radius:8px";
        block.appendChild(embed);
      } else if (file.encoding === "utf-8") {
        const pre = document.createElement("pre");
        pre.textContent = file.content;
        block.appendChild(pre);
      } else {
        const pre = document.createElement("pre");
        pre.textContent = "[Plik binarny — użyj przycisku Pobierz]";
        block.appendChild(pre);
      }

      container.appendChild(block);
    });

    return Promise.resolve();
  }

  function deleteDocFileLocal(id) {
    return commitProject(project => {
      const index = (project.attachments || [])
        .findIndex(file => String(file.id) === String(id));
      if (index < 0) throw new Error("Nie znaleziono załącznika.");
      project.attachments.splice(index, 1);
    }).then(ok => {
      if (ok) loadDocFilesLocal();
      return ok;
    });
  }

  function addDocFileLocal() {
    const filenameInput = document.getElementById("doc-filename");
    const contentInput = document.getElementById("doc-filecontent");
    if (!filenameInput || !contentInput || !S.selected) return;

    const filename = filenameInput.value.trim();
    const content = contentInput.value;
    if (!filename || !content.trim()) {
      showError("Podaj nazwę pliku i wpisz treść przed kliknięciem ➕.");
      return;
    }

    return commitProject(project => {
      project.attachments = project.attachments || [];
      project.attachments.push({
        id: nextAttachmentId(project),
        module_id: S.selected,
        filename,
        content,
        encoding: "utf-8",
        mime_type: "text/plain",
        size: new TextEncoder().encode(content).length
      });
    }).then(ok => {
      if (ok) {
        filenameInput.value = "";
        contentInput.value = "";
        loadDocFilesLocal();
      }
      return ok;
    });
  }

  async function chooseAttachmentFileLocal() {
    if (!S.selected) {
      showError("Najpierw wybierz moduł, do którego chcesz dodać plik.");
      return;
    }

    const api = bridge();
    if (!api || typeof api.choose_attachment_file !== "function") {
      showError("Nie można uruchomić natywnego wyboru pliku.");
      return;
    }

    const result = await api.choose_attachment_file();
    if (!result || !result.ok) {
      showError(result && result.error ? result.error : "Nie udało się wybrać pliku.");
      return;
    }
    if (result.cancelled) return;
    if (!result.file || typeof result.file.content !== "string") {
      showError("Backend zwrócił nieprawidłowe dane pliku.");
      return;
    }

    const file = result.file;
    const ok = await commitProject(project => {
      project.attachments = project.attachments || [];
      project.attachments.push({
        id: nextAttachmentId(project),
        module_id: S.selected,
        filename: file.filename,
        content: file.content,
        encoding: file.encoding,
        mime_type: file.mime_type,
        size: file.size
      });
    });

    if (ok) loadDocFilesLocal();
  }

  function handleLocalFileInput(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!S.selected) {
      showError("Najpierw wybierz moduł.");
      event.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showError("Plik jest zbyt duży (maksymalnie 2 MB).");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      showError("Nie udało się odczytać pliku.");
      event.target.value = "";
    };
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.split(",")[1] || "";

      commitProject(project => {
        project.attachments = project.attachments || [];
        project.attachments.push({
          id: nextAttachmentId(project),
          module_id: S.selected,
          filename: file.name,
          content: base64,
          encoding: "base64",
          mime_type: file.type || "application/octet-stream",
          size: file.size
        });
      }).then(ok => {
        event.target.value = "";
        if (ok) loadDocFilesLocal();
      });
    };
    reader.readAsDataURL(file);
  }

  function installLocalDocumentation() {
    window.chooseAttachmentFileLocal = chooseAttachmentFileLocal;
    window.openDoc = openDocLocal;
    window.closeDoc = closeDocLocal;
    window.saveDoc = saveDocLocal;
    window.loadDocFiles = loadDocFilesLocal;
    window.addDocFile = addDocFileLocal;
    window.deleteDocFile = deleteDocFileLocal;
    window.addDescEntry = addDescEntryLocal;
    window.addDocEntry = addDocEntryLocal;
    window.renderDescEntries = renderDescEntriesLocal;
    window.renderNotesEntries = renderNotesEntriesLocal;

    const input = document.getElementById("doc-file-input");
    if (input) input.addEventListener("change", handleLocalFileInput);
  }


  // Skróty klawiaturowe trybu desktopowego.
  function installDesktopKeyboardShortcuts() {
    if (window.__kiciaDesktopKeyboardInstalled) return;
    window.__kiciaDesktopKeyboardInstalled = true;

    function isEditable(target) {
      return !!target && (
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      );
    }

    document.addEventListener("keydown", function(event) {
      const key = String(event.key || "").toLowerCase();

      // Skrót M ma własną obsługę.
      if (key === "m") return;

      const docView = document.getElementById("doc-view");
      const docIsOpen = !!(docView && docView.classList.contains("active"));

      if (key === "escape") {
        if (docIsOpen) {
          event.preventDefault();
          event.stopImmediatePropagation();
          window.closeDoc();
        } else if (currentParent != null) {
          event.preventDefault();
          event.stopImmediatePropagation();
          leaveModule();
        }
        return;
      }

      // W polach tekstowych pozostawiamy natywne Ctrl+Z / Ctrl+Y.
      if (isEditable(event.target)) return;

      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && !event.altKey && key === "z") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.shiftKey) redoProjectChange();
        else undoProjectChange();
        return;
      }

      if (modifier && !event.altKey && key === "y" && !event.shiftKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        redoProjectChange();
        return;
      }

      if (key === "d" && !event.ctrlKey && !event.altKey && !event.metaKey && S.selected != null) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.openDoc();
        return;
      }

      if (event.key === "Delete" && S.selected != null) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.deleteModule();
        return;
      }

      if (key === "n" && !event.ctrlKey && !event.altKey && !event.metaKey && S.selected != null) {
        const module = (S.modules || []).find(
          item => String(item.id) === String(S.selected)
        );
        if (!module) return;

        event.preventDefault();
        event.stopImmediatePropagation();

        const statuses = ["red", "yellow", "blue", "green", "gray", "brown", "purple", "white", "orange"];
        const index = statuses.indexOf(module.status);
        module.status = statuses[(index + 1) % statuses.length];

        saveModuleLocal(module)
          .then(ok => ok === false ? false : loadAllLocal())
          .catch(error => console.error("Błąd zmiany statusu:", error));
        return;
      }

      if (event.key === "Enter" && S.selected != null && !currentParent) {
        event.preventDefault();
        event.stopImmediatePropagation();
        enterModule(S.selected);
      }
    }, true);
  }

  async function initializeDesktop() {
    if (initialized || document.readyState === "loading") return;
    if (!bridge()) return;

    initialized = true;

    try {
      installProjectPanel();
      installDesktopPanShortcut();
      installDesktopKeyboardShortcuts();

      // Lokalne operacje modelu projektu — bez REST.
      installLocalModelOperations();

      // Dokumentacja i załączniki korzystają z lokalnego modelu projektu.
      installLocalDocumentation();

      // Lokalne operacje edycji modułów.
      window.saveModule = saveModuleLocal;
      window.startDrag = startDragLocal;
      window.startResize = startResizeLocal;

      // Operacje FileBrowsera nie istnieją w lokalnej aplikacji.
      window.saveToFB = function () {};
      window.loadFBFiles = async function () {};

      // Zabezpieczenie przed wywołaniem starych operacji REST.
      window.newProject = createNewProject;
      window.logout = window.requestCloseKicia;
      window.deleteProject = function () {};

      await refreshStatus();
      await refreshProjectFiles();
      console.log("Kicia Graf: most pywebview gotowy.");
    } catch (error) {
      console.error("Kicia Graf desktop initialization:", error);
      showError("Nie udało się uruchomić trybu desktopowego: " + error.message);
    }
  }


  // Desktop: łapka — przesuwanie planszy jak na mapie.
  // Przesuwanie planszy obsługuje oryginalny mechanizm z app.js.
  // Nie instalujemy drugiego handlera skrótu M.
  function installDesktopPanShortcut() {
    const wrap = document.getElementById("canvas-wrap");
    if (!wrap || wrap.dataset.desktopPanKeyInstalled === "1") return;
    wrap.dataset.desktopPanKeyInstalled = "1";

    let active = false;

    function isM(e) {
      return e.code === "KeyM" || String(e.key || "").toLowerCase() === "m";
    }

    function setInteractive(enabled) {
      document.querySelectorAll(".module, .conn-btn, .dot").forEach(el => {
        el.style.pointerEvents = enabled ? "auto" : "none";
      });
    }

    function release() {
      active = false;
      window.__kiciaPanKeyActive = false;
      wrap.style.cursor = "";
      document.body.style.userSelect = "";
      setInteractive(true);
    }

    document.addEventListener("keydown", function(e) {
      if (!isM(e)) return;
      const target = e.target;
      if (target && (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;

      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat || active) return;

      active = true;
      window.__kiciaPanKeyActive = true;
      wrap.style.cursor = "grab";
      setInteractive(false);
    }, true);

    document.addEventListener("keyup", function(e) {
      if (!isM(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      release();
    }, true);

    window.addEventListener("blur", release);

    wrap.addEventListener("mousedown", function(e) {
      if (!active || e.button !== 0) return;

      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX + wrap.scrollLeft;
      const startY = e.clientY + wrap.scrollTop;

      wrap.style.cursor = "grabbing";
      document.body.style.userSelect = "none";

      function move(ev) {
        wrap.scrollTo(startX - ev.clientX, startY - ev.clientY);
      }

      function up() {
        document.removeEventListener("mousemove", move);
        document.removeEventListener("mouseup", up);
        document.body.style.userSelect = "";
        wrap.style.cursor = active ? "grab" : "";
      }

      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
    }, true);
  }

  window.addEventListener("pywebviewready", initializeDesktop);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeDesktop, { once: true });
  } else {
    initializeDesktop();
  }

  async function exportPdf(html, filename) {
    try {
      const api = bridge();
      if (!api || typeof api.export_pdf !== "function") {
        showError("Eksport PDF nie jest dostępny.");
        return false;
      }
      const result = await api.export_pdf(html, filename, 1600);
      return await handleResult(result, false);
    } catch (error) {
      console.error("Błąd eksportu PDF:", error);
      showError("Nie udało się wyeksportować PDF: " + error.message);
      return false;
    }
  }

  // Przydatne również do późniejszych etapów integracji.
  window.KiciaDesktop = {
    exportPdf,
    refreshStatus,
    refreshProjectFiles,
    chooseProjectFolder,
    openProjectPath,
    applySession,
    saveProject,
    saveAsProject,
    openProject,
    createNewProject,
    commitProject,
    syncProjectSession,
    refreshVisibleModules,
    saveModuleLocal,
    startDragLocal,
    startResizeLocal,
    createModuleLocal,
    finishConnectionLocal,
    toggleDirectionLocal,
    removeConnectionLocal,
    loadAllLocal,
    loadProjectTreeLocal,
    openDocLocal,
    saveDocLocal,
    loadDocFilesLocal,
    addDocFileLocal,
    deleteDocFileLocal
  };
})();
