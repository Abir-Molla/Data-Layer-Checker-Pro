(function () {
  try {
    var theme = localStorage.getItem("dlpro_theme");
    if (theme === "dark" || (!theme && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
      document.documentElement.classList.add("dark");
    } else if (theme === "light") {
      document.documentElement.classList.add("light");
    }
    var palettes = {
      blue: { primary: "#2563EB", tint: "rgba(37,99,235,0.06)", border: "rgba(191,219,254,0.8)", hover: "#1D4ED8", darkTint: "rgba(59,130,246,0.12)", darkBorder: "rgba(30,58,138,0.4)" },
      emerald: { primary: "#059669", tint: "#ECFDF5", border: "#A7F3D0", hover: "#047857", darkTint: "rgba(5,150,105,0.18)", darkBorder: "#10B981" },
      purple: { primary: "#7C3AED", tint: "#F5F3FF", border: "#DDD6FE", hover: "#6D28D9", darkTint: "rgba(124,58,237,0.18)", darkBorder: "#8B5CF6" },
      amber: { primary: "#D97706", tint: "#FFFBEB", border: "#FDE68A", hover: "#B45309", darkTint: "rgba(217,119,6,0.18)", darkBorder: "#F59E0B" },
      rose: { primary: "#E11D48", tint: "#FFF1F2", border: "#FECDD3", hover: "#BE123C", darkTint: "rgba(225,29,72,0.18)", darkBorder: "#F43F5E" },
      teal: { primary: "#0D9488", tint: "#F0FDFA", border: "#99F6E4", hover: "#0F766E", darkTint: "rgba(13,148,136,0.18)", darkBorder: "#14B8A6" }
    };
    var savedPalette = localStorage.getItem("dlpro_accent_palette") || "blue";
    var pal = palettes[savedPalette] || palettes.blue;
    var root = document.documentElement;
    root.style.setProperty("--theme-accent", pal.primary);
    root.style.setProperty("--theme-tint", pal.tint);
    root.style.setProperty("--theme-border", pal.border);
    root.style.setProperty("--theme-accent-hover", pal.hover);
    root.style.setProperty("--theme-tint-dark", pal.darkTint);
    root.style.setProperty("--theme-border-dark", pal.darkBorder);
  } catch (_) {}
})();
