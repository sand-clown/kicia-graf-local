(function () {
  "use strict";

  const initial = window.KICIA_I18N_DATA || {};
  const fallback = initial.fallback || {};
  let translations = initial.translations || fallback;
  let language = initial.language === "en" ? "en" : "pl";

  function lookup(dictionary, key) {
    return String(key).split(".").reduce((value, part) => {
      if (value && typeof value === "object" &&
          Object.prototype.hasOwnProperty.call(value, part)) {
        return value[part];
      }
      return undefined;
    }, dictionary);
  }

  function t(key, params) {
    let value = lookup(translations, key);
    if (value === undefined) value = lookup(fallback, key);
    if (value === undefined) return String(key);

    if (params && typeof value === "string") {
      value = value.replace(/\{(\w+)\}/g, (match, name) =>
        Object.prototype.hasOwnProperty.call(params, name)
          ? String(params[name])
          : match
      );
    }

    return value;
  }

  function applyTranslations(root) {
    root = root || document;

    const elements = [];
    if (root.nodeType === 1 && root.matches("[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria-label]")) {
      elements.push(root);
    }

    if (root.querySelectorAll) {
      elements.push(...root.querySelectorAll(
        "[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria-label]"
      ));
    }

    elements.forEach(element => {
      const textKey = element.getAttribute("data-i18n");
      const placeholderKey = element.getAttribute("data-i18n-placeholder");
      const titleKey = element.getAttribute("data-i18n-title");
      const ariaKey = element.getAttribute("data-i18n-aria-label");

      if (textKey) element.textContent = t(textKey);
      if (placeholderKey) element.setAttribute("placeholder", t(placeholderKey));
      if (titleKey) element.setAttribute("title", t(titleKey));
      if (ariaKey) element.setAttribute("aria-label", t(ariaKey));
    });

    document.documentElement.lang = language;

    const languageSelect = document.getElementById("language-select");
    if (languageSelect) {
      languageSelect.value = language;
    }
  }

  async function setLanguage(nextLanguage) {
    if (nextLanguage !== "pl" && nextLanguage !== "en") {
      throw new Error("Unsupported interface language.");
    }

    if (nextLanguage !== language) {
      const api = window.KICIA_API;
      if (!api || typeof api.get_translation !== "function") {
        throw new Error("Translation API is unavailable.");
      }

      const result = await api.get_translation(nextLanguage);
      if (!result || result.ok !== true || !result.translations) {
        throw new Error(result?.error || "Could not load translations.");
      }

      translations = result.translations;
      language = nextLanguage;
    }

    if (window.localStorage) {
      window.localStorage.setItem("kiciagraf_language", language);
    }

    applyTranslations();
    window.dispatchEvent(new CustomEvent("kicia-language-changed", {
      detail: { language }
    }));

    return language;
  }

  function getOutputLanguage() {
    const configured = lookup(translations, "meta.output_language");
    if (typeof configured === "string" && configured.trim()) {
      return configured.trim();
    }
    // Nie pobieraj języka z polskiego fallbacku, gdy aktywny jest EN.
    return language === "en" ? "English" : "Polish";
  }

  window.t = t;
  window.setLanguage = setLanguage;
  window.getLanguage = () => language;
  window.getOutputLanguage = getOutputLanguage;
  window.applyTranslations = applyTranslations;

  document.addEventListener("DOMContentLoaded", () => applyTranslations());
  applyTranslations();
})();
