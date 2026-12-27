(function () {
  const REPO = "baratarthur/localtex";
  const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;
  const FALLBACK_URL = `https://github.com/${REPO}/releases/latest`;
  const LANG_KEY = "localtex-site-lang";
  const THEME_KEY = "localtex-site-theme";

  const HTML_I18N_KEYS = new Set([
    "heroTitle",
    "unsignedWin",
    "unsignedMac",
    "unsignedLinux",
    "mcpDesc",
    "mcpPoint1",
    "mcpPoint2",
    "mcpPoint3",
  ]);

  const state = {
    lang: "en",
    theme: "system",
    os: detectOS(),
    release: null,
    assets: {
      windows: null,
      macos: null,
      linuxAppImage: null,
      linuxDeb: null,
    },
  };

  function detectOS() {
    const platform = (
      (navigator.userAgentData && navigator.userAgentData.platform) ||
      navigator.platform ||
      navigator.userAgent ||
      ""
    ).toLowerCase();

    if (platform.includes("win")) return "windows";
    if (platform.includes("mac") || platform.includes("darwin")) return "macos";
    if (platform.includes("linux") || platform.includes("x11")) return "linux";
    return "unknown";
  }

  function detectInitialLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved && window.LOCALTEX_I18N[saved]) return saved;
    } catch (_) {}

    const candidates =
      Array.isArray(navigator.languages) && navigator.languages.length
        ? navigator.languages
        : [navigator.language || "en"];

    for (const raw of candidates) {
      const lower = String(raw).toLowerCase();
      if (lower.startsWith("pt")) return "pt-BR";
      if (lower.startsWith("es")) return "es";
      if (lower.startsWith("en")) return "en";
    }
    return "en";
  }

  function t(key, vars) {
    const dict = window.LOCALTEX_I18N[state.lang] || window.LOCALTEX_I18N.en;
    let value = dict[key] ?? window.LOCALTEX_I18N.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        value = value.replaceAll(`{${k}}`, String(v));
      }
    }
    return value;
  }

  function applyLanguage(lang, persist) {
    if (!window.LOCALTEX_I18N[lang]) lang = "en";
    state.lang = lang;

    if (persist) {
      try {
        localStorage.setItem(LANG_KEY, lang);
      } catch (_) {}
    }

    document.documentElement.lang = lang;
    document.title = t("pageTitle");

    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute("content", t("pageDescription"));

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (!key) return;
      if (HTML_I18N_KEYS.has(key)) {
        el.innerHTML = t(key);
      } else {
        el.textContent = t(key);
      }
    });

    document.querySelectorAll("[data-i18n-title]").forEach((el) => {
      const key = el.getAttribute("data-i18n-title");
      if (key) el.setAttribute("title", t(key));
    });

    document.querySelectorAll("[data-lang]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-lang") === lang));
    });

    renderReleaseState();
  }

  function readSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "light" || saved === "dark" || saved === "eye-fatigue") {
        return saved;
      }
    } catch (_) {}
    return "system";
  }

  function applyTheme(theme, persist) {
    const normalized =
      theme === "light" || theme === "dark" || theme === "eye-fatigue" ? theme : "system";
    state.theme = normalized;

    const meta = document.querySelector('meta[name="color-scheme"]');
    if (normalized === "system") {
      if (meta) meta.content = "light dark";
      delete document.documentElement.dataset.theme;
      if (persist) {
        try {
          localStorage.removeItem(THEME_KEY);
        } catch (_) {}
      }
    } else if (normalized === "eye-fatigue") {
      if (meta) meta.content = "light";
      document.documentElement.dataset.theme = "eye-fatigue";
      if (persist) {
        try {
          localStorage.setItem(THEME_KEY, normalized);
        } catch (_) {}
      }
    } else {
      if (meta) meta.content = normalized;
      document.documentElement.dataset.theme = normalized;
      if (persist) {
        try {
          localStorage.setItem(THEME_KEY, normalized);
        } catch (_) {}
      }
    }

    document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
      btn.setAttribute(
        "aria-pressed",
        String(btn.getAttribute("data-theme-choice") === normalized)
      );
    });
  }

  function formatSize(bytes) {
    if (!bytes || typeof bytes !== "number") return "";
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
  }

  function pickAssets(assets) {
    const list = Array.isArray(assets) ? assets : [];
    const byExt = (ext) =>
      list.find((a) => typeof a.name === "string" && a.name.toLowerCase().endsWith(ext)) || null;

    const macDmg =
      list.find(
        (a) =>
          typeof a.name === "string" &&
          a.name.toLowerCase().endsWith(".dmg") &&
          a.name.toLowerCase().includes("aarch64")
      ) || byExt(".dmg");

    return {
      windows: byExt(".msi") || byExt(".exe"),
      macos: macDmg,
      linuxAppImage: byExt(".appimage"),
      linuxDeb: byExt(".deb"),
    };
  }

  function highlightDetectedOS() {
    if (state.os === "unknown") return;
    const card = document.querySelector(`.download-card[data-os="${state.os}"]`);
    if (card) card.classList.add("is-detected");
  }

  function renderReleaseState() {
    const version = state.release && state.release.tag_name ? state.release.tag_name : null;
    const releaseUrl = (state.release && state.release.html_url) || FALLBACK_URL;

    const headerPill = document.getElementById("header-version");
    if (headerPill) {
      if (version) {
        headerPill.textContent = version;
        headerPill.hidden = false;
      } else {
        headerPill.hidden = true;
      }
    }

    const heroMeta = document.getElementById("hero-release-meta");
    if (heroMeta) {
      heroMeta.textContent = version
        ? t("heroMetaLoaded", { version })
        : state.release === false
        ? t("heroMetaFallback")
        : t("heroMetaLoading");
    }

    const dlSub = document.getElementById("downloads-subtitle");
    if (dlSub) {
      dlSub.textContent = version
        ? t("downloadsSubtitleVersion", { version })
        : t("downloadsSubtitle");
    }

    const notesLink = document.getElementById("release-notes-link");
    if (notesLink) notesLink.href = releaseUrl;

    // Platform links
    const winBtn = document.getElementById("dl-windows");
    const macBtn = document.getElementById("dl-macos");
    const appImgBtn = document.getElementById("dl-linux-appimage");
    const debBtn = document.getElementById("dl-linux-deb");

    if (winBtn) winBtn.href = (state.assets.windows && state.assets.windows.browser_download_url) || releaseUrl;
    if (macBtn) macBtn.href = (state.assets.macos && state.assets.macos.browser_download_url) || releaseUrl;
    if (appImgBtn) {
      appImgBtn.href =
        (state.assets.linuxAppImage && state.assets.linuxAppImage.browser_download_url) || releaseUrl;
    }
    if (debBtn) {
      debBtn.href = (state.assets.linuxDeb && state.assets.linuxDeb.browser_download_url) || releaseUrl;
    }

    const winMeta = document.getElementById("meta-windows");
    const macMeta = document.getElementById("meta-macos");
    const linuxMeta = document.getElementById("meta-linux");

    if (winMeta) {
      winMeta.textContent = state.assets.windows
        ? `${state.assets.windows.name} (${formatSize(state.assets.windows.size)})`
        : "";
    }
    if (macMeta) {
      macMeta.textContent = state.assets.macos
        ? `${state.assets.macos.name} (${formatSize(state.assets.macos.size)})`
        : "";
    }
    if (linuxMeta) {
      const parts = [];
      if (state.assets.linuxAppImage) {
        parts.push(`.AppImage ${formatSize(state.assets.linuxAppImage.size)}`);
      }
      if (state.assets.linuxDeb) {
        parts.push(`.deb ${formatSize(state.assets.linuxDeb.size)}`);
      }
      linuxMeta.textContent = parts.join(" · ");
    }

    // Hero primary CTA tailored to visitor OS
    const heroBtn = document.getElementById("hero-primary-download");
    const heroLabel = document.getElementById("hero-download-label");
    if (heroBtn && heroLabel) {
      if (state.os === "windows") {
        heroLabel.textContent = t("heroDownloadWindows");
        heroBtn.href = (state.assets.windows && state.assets.windows.browser_download_url) || releaseUrl;
      } else if (state.os === "macos") {
        heroLabel.textContent = t("heroDownloadMac");
        heroBtn.href = (state.assets.macos && state.assets.macos.browser_download_url) || releaseUrl;
      } else if (state.os === "linux") {
        heroLabel.textContent = t("heroDownloadLinux");
        heroBtn.href =
          (state.assets.linuxAppImage && state.assets.linuxAppImage.browser_download_url) ||
          (state.assets.linuxDeb && state.assets.linuxDeb.browser_download_url) ||
          releaseUrl;
      } else {
        heroLabel.textContent = t("heroDownloadFallback");
        heroBtn.href = releaseUrl;
      }
    }
  }

  async function fetchLatestRelease() {
    try {
      const res = await fetch(RELEASE_API, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.release = data;
      state.assets = pickAssets(data.assets);
    } catch (_) {
      state.release = false;
    }
    renderReleaseState();
  }

  function setupEvents() {
    document.querySelectorAll("[data-lang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyLanguage(btn.getAttribute("data-lang"), true);
      });
    });

    document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyTheme(btn.getAttribute("data-theme-choice"), true);
      });
    });

    window.addEventListener("storage", (e) => {
      if (e.key === THEME_KEY) {
        applyTheme(readSavedTheme(), false);
      } else if (e.key === LANG_KEY && e.newValue) {
        applyLanguage(e.newValue, false);
      }
    });

    const copyBtn = document.getElementById("copy-mcp-btn");
    const snippet = document.getElementById("mcp-snippet");
    if (copyBtn && snippet) {
      let resetTimer = null;
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(snippet.textContent.trim());
          copyBtn.textContent = t("copiedBtn");
          clearTimeout(resetTimer);
          resetTimer = setTimeout(() => {
            copyBtn.textContent = t("copyBtn");
          }, 1800);
        } catch (_) {}
      });
    }
  }

  // Init
  applyTheme(readSavedTheme(), false);
  applyLanguage(detectInitialLang(), false);
  highlightDetectedOS();
  setupEvents();
  fetchLatestRelease();
})();
