(function () {
  "use strict";

  const allowedKeys = new Set([
    "kiciagraf_font",
    "kiciagraf_sidebar",
    "mm_right",
    "mm_bottom",
    "kiciagraf_labels",
    "kiciagraf_language"
  ]);

  function waitForBridge() {
    if (window.pywebview && window.pywebview.api) {
      return Promise.resolve(window.pywebview.api);
    }

    return new Promise(resolve => {
      window.addEventListener("pywebviewready", () => {
        resolve(window.pywebview.api);
      }, { once: true });
    });
  }

  function installStorage(settings, api) {
    const values = new Map();

    Object.entries(settings || {}).forEach(([key, value]) => {
      if (allowedKeys.has(key)) values.set(key, String(value));
    });

    let writeQueue = Promise.resolve();

    const storage = {
      get length() {
        return values.size;
      },

      key(index) {
        return Array.from(values.keys())[index] ?? null;
      },

      getItem(key) {
        key = String(key);
        return values.has(key) ? values.get(key) : null;
      },

      setItem(key, value) {
        key = String(key);
        if (!allowedKeys.has(key)) return;

        value = String(value);
        values.set(key, value);

        writeQueue = writeQueue
          .then(() => api.set_ui_setting(key, value))
          .catch(error => console.error("Błąd zapisu ustawienia:", error));
      },

      removeItem(key) {
        key = String(key);
        if (!allowedKeys.has(key)) return;

        values.delete(key);

        writeQueue = writeQueue
          .then(() => api.set_ui_setting(key, ""))
          .catch(error => console.error("Błąd usuwania ustawienia:", error));
      },

      clear() {
        for (const key of Array.from(values.keys())) {
          this.removeItem(key);
        }
      }
    };

    Object.defineProperty(window, "localStorage", {
      value: storage,
      configurable: false,
      enumerable: true,
      writable: false
    });
  }

  function loadScript(source) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = source;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Nie udało się załadować " + source));
      document.body.appendChild(script);
    });
  }

  async function start() {
    try {
      const api = await waitForBridge();
      const result = await api.get_ui_settings();

      if (!result || result.ok !== true) {
        throw new Error(result?.error || "Nie udało się pobrać ustawień.");
      }

      installStorage(result.settings, api);

      // Polski słownik jest obowiązkowym fallbackiem.
      const polishResult = await api.get_translation("pl");
      if (!polishResult || polishResult.ok !== true ||
          !polishResult.translations) {
        throw new Error("Nie udało się załadować polskiego słownika.");
      }

      let language = result.settings?.kiciagraf_language === "en" ? "en" : "pl";
      let translations = polishResult.translations;

      if (language !== "pl") {
        const languageResult = await api.get_translation(language);
        if (languageResult && languageResult.ok === true &&
            languageResult.translations) {
          translations = languageResult.translations;
        } else {
          language = "pl";
          localStorage.setItem("kiciagraf_language", "pl");
        }
      }

      window.KICIA_API = api;
      window.KICIA_I18N_DATA = {
        language,
        fallback: polishResult.translations,
        translations
      };

      // Tryb desktop musi być znany aplikacji przed jej inicjalizacją.
      window.KICIA_DESKTOP = true;

      // Mechanizm językowy musi wystartować przed aplikacją.
      await loadScript("js/i18n.js");
      await loadScript("js/app.js");
      await loadScript("js/desktop.js");
      await loadScript("js/attachments.js");

      console.log("Kicia Graf: bootstrap i ustawienia gotowe.");
    } catch (error) {
      console.error("Błąd uruchamiania Kicia Graf:", error);
      window.alert("Nie udało się uruchomić Kicia Graf: " + error.message);
    }
  }

  start();
})();
