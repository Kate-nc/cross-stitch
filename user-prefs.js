/* user-prefs.js — Persistent user preferences: global and per-pattern.
   Global preferences are stored in localStorage (prefixed cs_pref_*).
   Per-pattern view state is stored in localStorage (prefixed cs_pview_*).
   All reads fall back to defaults when keys are absent or data is corrupt.
   Exposes: window.UserPrefs */

(function() {
  "use strict";

  var PREFIX_GLOBAL = "cs_pref_";
  var PREFIX_PVIEW  = "cs_pview_";

  var DEFAULTS = {
    preferredPreviewLevel:  "level2",
    gridOverlayEnabled:     false,
    fabricColour:           "#F5F0E6",
    splitPaneEnabled:       false,
    splitPaneRatio:         0.5,
    splitPaneSyncEnabled:   true,
    rightPaneMode:          "level2",
    coverageAutoSync:       true,
    coverageManualValue:    0.5,
    preferredMockupType:    "hoop",
    preferredHoopStyle:     "light-maple",
    preferredFrameStyle:    "slim-black",
    preferredMountColour:   "#FFFFFF",
    preferredMountWidth:    0.08,
    previewQualityAuto:     true,

    // ─── Designer branding (consumed by the PDF export pipeline) ────────
    designerName:         "",
    designerLogo:         null,        // data URL (PNG/JPEG) or null
    designerLogoPosition: "top-right", // "top-left" | "top-right"
    designerCopyright:    "",
    designerContact:      "",

    // ─── PDF export defaults (last-used values for the Export panel) ────
    exportNamedPresets:      [], // global; full backups only, never project JSON
    exportIncludeLegend:     true,
    exportIncludeBranding:   true,
    exportPreset:           "patternKeeper", // "patternKeeper" | "homePrinting"
    exportPageSize:         "auto",          // "auto" | "a4" | "letter"
    exportMarginsMm:        12,
    exportStitchesPerPage:  "medium",        // "small" | "medium" | "large" | "custom"
    exportCustomCols:       60,
    exportCustomRows:       70,
    exportChartModeBw:      true,
    exportChartModeColour:  true,
    exportOverlap:          true,
    exportIncludeCover:     true,
    exportIncludeInfo:      true,
    exportIncludeIndex:     true,
    exportMiniLegend:       true,
    exportGridInterval:     10,
    exportCentreMarks:      true,
    "creator.penNavigation": false,          // opt-in: pen tools with finger pan/pinch
    "creator.drawMode": null,               // Retired (UX-009): the Creator now always opens in Navigate, so this is no longer read or written. Kept so older backups still restore.
    "creator.magnifier": null,              // P1-3: touch loupe while drawing; null = on for touch screens
    "creator.precisionCursor": false,       // P1-3: crosshair 40px above the finger, placed on lift
    "creator.desktopRail": true,             // Stage 2: tool rail on the left and one options bar above the chart (mouse only); on by default from Stage 2 D. Off = the old toolbar pill, kept for one release.
    "creator.pdfWorkshopTheme": false,       // UX-12 PR #14: opt-in Workshop print theme (terracotta + linen). OFF = bit-identical PK output.

    // ─── Pattern Creator generation defaults (read by Sidebar on init) ──
    // 15 colours and no dithering give stitchable charts out of the box
    // (audit IMG-01); a four-colour logo used to become 19 colours.
    // Guess "What kind of picture is this?" on upload and apply its preset
    // (P2-5). Off: the defaults below apply to new pictures instead.
    creatorGuessPictureType:      true,
    // Open Frame the picture (crop, turn, type, background) when a picture is
    // added. Off: straight to the pattern settings; Reframe still opens it.
    creatorShowFrameStep:         true,
    creatorDefaultPaletteSize:    15,
    creatorDefaultFabricCount:    16,
    creatorAllowBlends:           true,
    creatorStashOnlyDefault:      false,
    creatorDefaultDithering:      "off",        // off | weak | balanced | strong
    creatorSmoothDithering:       true,         // no longer shown (it measured no effect); kept so backups restore
    creatorOrphanRemovalStrength: 2,            // 0..3
    // 0: the automatic rare-colour pass already folds stray colours, keeping
    // deliberate accents; a fixed minimum removed accents such as catchlights.
    creatorMinStitchesPerColour:  0,
    creatorProtectDetails:        true,
    creatorStitchCleanup:         true,
    creatorStitchCleanupStrength: "balanced",   // gentle | balanced | thorough
    creatorDefaultViewMode:       "colour",     // colour | symbol | both
    creatorReferenceOpacity:      35,           // 0..100
    // ─── Colour-accuracy UX (color-2 Approach B3) ──────────────────────
    // Background fabric colour for the canvas (creator + tracker), so
    // users can preview their pattern against linen/cream/black aida
    // instead of always-on white. Stored as a #RRGGBB hex string.
    creatorFabricColour:          "#FFFFFF",    // canvas background fill
    // Adds a subtle specular gradient to each stitch square so the flat
    // colour squares better suggest how thread catches light (color-11).
    creatorCanvasTexture:         false,
    // Tracker uses a separate preference because the user's stitching context
    // (lighting, fabric in hand) often differs from the creator workspace.
    trackerFabricColour:          "#FFFFFF",    // tracker canvas background
    trackerCanvasTexture:         false,
    // One-shot dismissal of the screen-colour disclaimer in MaterialsHub.
    creatorColourDisclaimerDismissed: false,

    // ─── Stitch Tracker behaviour defaults ──────────────────────────────
    // Initial chart view used when a project opens. Also used as the
    // sticky value the action menu writes to so the choice persists.
    trackerDefaultView:          "symbol",      // symbol | colour | highlight
    // Initial highlight rendering mode (used in highlight view). Updated
    // in place by the highlight-mode picker so a per-session change
    // survives reloads — see legacy localStorage key cs_hlMode.
    trackerDefaultHighlightMode: "isolate",     // isolate | outline | tint | spotlight
    // ─── Tracker highlight appearance (mirror legacy cs_* localStorage) ─
    trackerDimLevel:        0.1,                // 0..1 — opacity of non-focused colours in highlight view
    trackerTintColour:      "#FFD700",          // tint mode overlay colour
    trackerTintOpacity:     0.4,                // 0..1 — tint mode overlay opacity
    trackerSpotDimOpacity:  0.15,               // 0..1 — spotlight mode dim opacity
    // Palette filter defaults (previously session-only)
    trackerHighlightSkipDone: true,             // hide finished colours from the palette filter
    trackerOnlyStarted:       false,            // restrict palette to colours with at least one stitch done
    // Session timer idle threshold in minutes (0 = never auto-finalise)
    trackerIdleMinutes:       10,
    // Active gap cap in seconds: the maximum dwell between stitches credited as
    // active time. Gaps longer than this contribute only capSec worth. Controls
    // time accounting only — does NOT close the session (that is trackerIdleMinutes).
    // Validated range: 15–600 s. Default 90 s.
    trackerTimingMode:       "classic",       // classic | batchAware | manual
    trackerActiveGapCapSec:   90,
    trackerStitchingStyle: "freestyle",         // freestyle | block | crosscountry | royal
    trackerBlockShape:     "10x10",             // WxH; "10x10" | "5x5" | etc.
    trackerStartCorner:    "TL",                // TL | TR | BL | BR | C
    trackerHalfStitchMode: "full",              // half | full | ignore
    trackerShowParking:    true,
    trackerUndoDepth:      50,
    trackerCelebrate:      true,
    statsDayEndHour:       null,     // hour the stitching day ends (0 = midnight); null = not set, projects may still supply one
    trackerMarkAllAs:      "ask",   // ask | catchup | today: what marking a whole colour, or a rectangle of over 50 stitches, done counts as
    trackerAutomaticSnapshots: false, // Opt-in, including users with existing stitching history.
    trackerSnapshotsEnabledAt: null,   // No backfill before the most recent opt-in.
    // C3 — the unified pointer pipeline (useDragMark) is now the default.
    // Set this preference to false to fall back to plain tap-to-mark only
    // (no drag-mark, no long-press range). The legacy global override
    // `window.B2_DRAG_MARK_ENABLED = false` also disables the gesture.
    trackerDragMark:       true,

    // ─── Tracker left sidebar (toolbar-rework + touch-1 H-1) ─────────────
    // Tri-state mode for the left sidebar that consolidates Highlight /
    // View / Session / Tools / Notes controls. "hidden" = no panel,
    // "rail" = 56 px swatch strip, "open" = full panel. The hamburger
    // cycles hidden → rail → open. The legacy boolean key is migrated
    // automatically by tracker-app.js on first run.
    trackerLeftSidebarOpen: false,
    trackerLeftSidebarMode: "hidden",
    trackerLeftSidebarTab:  "highlight",
    // (trackerProjectRailCollapsed was removed with the tracker project rail —
    // project switching lives in the header switcher. Stale copies of the key
    // in localStorage are harmless; nothing reads it.)
    // Palette legend sort: id | done | count
    trackerLegendSort:      "id",
    // Keep the screen on while stitching. "auto" takes the wake lock at the first mark on a touch screen (and
    // says so once); "always" takes it as the Tracker opens; "never" never does. Older builds stored true / false
    // (the chip left on / the default): true reads as "always", false as "auto".
    trackerWakeLock:        "auto",

    // ─── Small screens (tracking audit TRACK-07) ────────────────────────
    trackerMinimap:         true,        // the pattern overview in the Tracker corner (shown only when the chart is bigger than its box)
    trackerDoneStyle:       "fill",      // how a finished stitch shows in Symbol and Colour views: fill (thread colour, dimmed symbol) | tick (corner tick)
    trackerGridStyle:       "standard",  // chart grid lines: subtle | standard | bold (High contrast draws Standard as Bold)
    trackerGridColour:      "auto",      // grid line ink: auto (dark on light fabric, light on dark) | dark | light | accent
    trackerGridEvery:       10,          // a heavy grid line every 5 | 10 | 20 stitches
    trackerFocusOnPhone:    true,        // open the Tracker in Focus (top bar and strip tucked away) on a phone
    trackerHandedness:      "right",     // right | left: which side of the chart the controls strip sits on
    trackerHintsSeen:       false,       // the how-to-mark banners are shown until the first stitch is marked
    trackerWorkAreaMarkMargin: false,    // allow marking stitches in the faded margin around an active work area (overall progress only)

    // ─── Stash Manager defaults ─────────────────────────────────────────
    stashDefaultBrand:        "DMC",            // DMC | Anchor | both
    stashLowStockThreshold:   1,
    // Independent alert visibility; never reset when alert counts reach zero.
    stashConflictsCollapsed:          false,
    stashToBuyCollapsed:              false,
    stashLowStockNeededCollapsed:     false,
    stashLowStockNotNeededCollapsed:  false,
    // Thread Stash attention line: the counts the user last hid it for; it
    // shows again when they change. Device-local, like the panels above.
    stashAttentionDismissed:          "",
    stitchStrandsUsed:        2,
    stitchWasteFactor:        0.20,             // fraction (0..1)
    skeinPriceDefault:        0.95,
    patternsDefaultSort:      "date_desc",      // date_desc | date_asc | title_asc | designer_asc | status
    patternsDefaultFilter:    "all",            // all | wishlist | owned | inprogress | completed
    managerDetailGrid:        false,

    // ─── Accessibility ──────────────────────────────────────────────────
    a11yFontScale:        "m",                  // s | m | l | xl
    a11yHighContrast:     false,
    a11yReducedMotion:    false,
    a11yColourBlindAid:   "off",                // off | protan | deutan | tritan
    a11ySymbolOnly:       false,
    a11yDarkMode:         "system",             // system | light | dark

    // ─── Notifications ──────────────────────────────────────────────────
    toastsEnabled:    true,
    toastMaxVisible:  3,
    notifSound:       false,
    notifHaptic:      true,
    notifMilestones:  true,
    notifLowStock:    true,

    // ─── Regional & units ───────────────────────────────────────────────
    currency:               "GBP",              // GBP | USD | EUR | CAD | AUD
    threadLengthUnit:       "in",               // in | cm
    fabricMeasurementUnit:  "in",               // legacy, unused; superseded by `units`
    units:                  null,               // P2-2: "metric" | "imperial"; null = by locale (imperial for en-US only)

    // ─── Sync, branding ─────────────────────────────────────────────────
    autoSyncEnabled:        true,
    autoLibraryLink:        true,
    appAccentColour:        "#B85C38",

    // Multi-device sync (consumed by sync-engine.js + preferences-modal.js).
    // Defaults match the design recommendation in
    // reports/sync-7-preferences-design.md (D6 = recommendation A): charts +
    // tracking progress always sync; stash on by default; prefs off by default
    // (preferences feel personal-per-device); palettes on by default; conflict
    // behaviour is "auto-merge-safe" (silent when safe, ask only on true
    // conflict); poll every 60s; default conflict action is "ask".
    "sync.includeStash":             true,
    "sync.includePrefs":             false,
    "sync.includePalettes":          true,
    "sync.conflictBehaviour":        "auto-merge-safe", // "auto-merge-safe" | "always-ask" | "silent-lww"
    "sync.pollIntervalSec":          60,                // 0 = off, otherwise 30..600
    "sync.defaultConflictAction":    "ask",             // "ask" | "keep-local" | "keep-remote"
    "sync.firstTimeWizardComplete":  false,

    // ─── Home dashboard ─────────────────────────────────────────────────
    homeShowCompleted:      true,               // include 100%-complete projects in the home list

    // ─── Advanced ───────────────────────────────────────────────────────
    commandPaletteHotkey:     "ctrl+k",         // ctrl+k | ctrl+/ | off
    flagExperimentalPreview:  false,

    // ─── Experimental features (opt-in, may change without notice) ──────
    "experimental.embroideryTool": false,       // Surfaces a link to the experimental embroidery planner (embroidery.html)

    // ─── Onboarding coaching (C8 — flattened keys, one per coachmark) ──
    // Phase 1 active:
    "onboarding.coached.firstStitch_creator": false,
    "onboarding.coached.firstStitch_tracker": false,
    "onboarding.coached.rectSelect_tracker": false,
    // Phase 2 reserved (declared so resetCoaching() finds them):
    "onboarding.coached.import":   false,
    "onboarding.coached.undo":     false,
    "onboarding.coached.progress": false,
    "onboarding.coached.save":     false,

    // ─── INT-7 cross-tab conflict resolution (Phase B-3) ───────────────
    // What to do when another browser tab/window saves the project that
    // *this* tab currently has open. Values:
    //   "prompt" — show a modal: Reload or Keep my edits (default).
    //   "reload" — silently reload the page to pick up the remote save.
    //   "keep"   — do nothing; this tab's next save will overwrite.
    crossTabConflictPolicy: "prompt",

    // ─── Calm motivation (tracking audit STATS-09) ──────────────────────
    // Whether streaks, goals and celebrations are shown anywhere. null until it has been decided once: for a person who
    // already has goals or a stitching history it is decided as true (nothing they see today disappears), for a new
    // person as false (calm). See resolveMotivation below. showDailyStreak is the same (the weekly streak is the
    // default; the daily one is only shown when this is on).
    showStreaksAndGoals:    null,
    showDailyStreak:        null,
  };

  var PVIEW_DEFAULTS = {
    zoomLevel:            null,
    scrollLeft:           0,
    scrollTop:            0,
    activeViewMode:       "chart",
    splitPaneRightMode:   "level2",
    fabricColourOverride: null,
    coverageOverride:     null,
  };

  // Full backup contract v1. Deliberately separate from Sync's preference contract.
  // Adding a DEFAULTS entry never opts it into backups: add a validator here.
  // See docs/portable-backup-preferences.md for the allowlist and exclusions.
  var PORTABLE_VERSION = 1;
  var PORTABLE_RULES = Object.create(null);
  function portableKeys(keys, rule) {
    keys.split(" ").forEach(function(k) { PORTABLE_RULES[k] = rule; });
  }
  function portableEnum(key, choices) {
    PORTABLE_RULES[key] = function(v) { return choices.indexOf(v) !== -1; };
  }
  function portableNumber(key, min, max, integer) {
    PORTABLE_RULES[key] = function(v) {
      return typeof v === "number" && isFinite(v) && v >= min && v <= max && (!integer || Math.floor(v) === v);
    };
  }
  portableKeys("gridOverlayEnabled coverageAutoSync creator.desktopRail exportChartModeBw exportChartModeColour exportOverlap exportIncludeCover exportIncludeInfo exportIncludeIndex exportMiniLegend exportCentreMarks creator.pdfWorkshopTheme creatorGuessPictureType creatorShowFrameStep creatorAllowBlends creatorStashOnlyDefault creatorSmoothDithering creatorProtectDetails creatorStitchCleanup creatorCanvasTexture trackerCanvasTexture trackerHighlightSkipDone trackerOnlyStarted trackerShowParking trackerCelebrate trackerMinimap trackerAutomaticSnapshots trackerWorkAreaMarkMargin managerDetailGrid a11yHighContrast a11yReducedMotion a11ySymbolOnly toastsEnabled notifSound notifHaptic notifMilestones notifLowStock autoLibraryLink homeShowCompleted", function(v) { return typeof v === "boolean"; });
  portableKeys("showStreaksAndGoals showDailyStreak", function(v) { return v === null || typeof v === "boolean"; });
  portableKeys("designerName designerCopyright designerContact", function(v) { return typeof v === "string" && v.length <= 10000; });
  portableKeys("fabricColour preferredMountColour creatorFabricColour trackerFabricColour trackerTintColour appAccentColour", function(v) { return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v); });
  PORTABLE_RULES.designerLogo = function(v) {
    return v === null || (typeof v === "string" && v.length <= 3000000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) && v.slice(v.indexOf(",") + 1).length % 4 === 0);
  };
  portableEnum("preferredPreviewLevel", ["level1", "level2", "level3", "level4"]);
  portableEnum("preferredMockupType", ["hoop", "frame"]);
  portableEnum("preferredHoopStyle", ["light-maple", "dark-walnut", "white"]);
  portableEnum("preferredFrameStyle", ["slim-black", "wide-gold", "natural-wood"]);
  portableEnum("designerLogoPosition", ["top-left", "top-right"]);
  portableEnum("exportPreset", ["patternKeeper", "homePrinting", "custom"]);
  portableEnum("exportPageSize", ["auto", "a4", "letter"]);
  portableEnum("exportStitchesPerPage", ["small", "medium", "large", "custom"]);
  portableEnum("creatorDefaultDithering", ["off", "weak", "balanced", "strong"]);
  portableEnum("creatorStitchCleanupStrength", ["gentle", "balanced", "thorough"]);
  portableEnum("creatorDefaultViewMode", ["colour", "symbol", "both"]);
  portableEnum("trackerDefaultView", ["symbol", "colour", "highlight"]);
  portableEnum("trackerDefaultHighlightMode", ["isolate", "outline", "tint", "spotlight"]);
  portableEnum("trackerTimingMode", ["classic", "batchAware", "manual"]);
  portableEnum("trackerStitchingStyle", ["freestyle", "block", "crosscountry", "royal"]);
  portableEnum("trackerBlockShape", ["5x5", "10x10", "15x15", "20x20"]);
  portableEnum("trackerStartCorner", ["TL", "TR", "BL", "BR", "C"]);
  portableEnum("trackerMarkAllAs", ["ask", "catchup", "today"]);
  portableEnum("trackerLegendSort", ["id", "done", "count"]);
  portableEnum("trackerDoneStyle", ["fill", "tick"]);
  portableEnum("trackerGridStyle", ["subtle", "standard", "bold"]);
  portableEnum("trackerGridColour", ["auto", "dark", "light", "accent"]);
  portableEnum("trackerGridEvery", [5, 10, 20]);
  portableEnum("stashDefaultBrand", ["DMC", "Anchor", "both"]);
  portableEnum("patternsDefaultSort", ["date_desc", "date_asc", "title_asc", "designer_asc", "status"]);
  portableEnum("patternsDefaultFilter", ["all", "wishlist", "owned", "inprogress", "completed"]);
  portableEnum("a11yFontScale", ["s", "m", "l", "xl"]);
  portableEnum("a11yColourBlindAid", ["off", "protan", "deutan", "tritan"]);
  portableEnum("a11yDarkMode", ["system", "light", "dark"]);
  portableEnum("currency", ["GBP", "USD", "EUR", "CAD", "AUD"]);
  portableEnum("threadLengthUnit", ["in", "cm"]);
  portableEnum("units", [null, "metric", "imperial"]);
  portableNumber("coverageManualValue", 0, 1);
  portableNumber("preferredMountWidth", 0, 0.5);
  portableNumber("exportMarginsMm", 0, 50, true);
  portableNumber("exportCustomCols", 1, 500, true);
  portableNumber("exportCustomRows", 1, 500, true);
  portableNumber("exportGridInterval", 2, 50, true);
  portableNumber("creatorDefaultPaletteSize", 2, 100, true);
  portableNumber("creatorDefaultFabricCount", 1, 100, true);
  portableNumber("creatorOrphanRemovalStrength", 0, 3, true);
  portableNumber("creatorMinStitchesPerColour", 0, 500, true);
  portableNumber("creatorReferenceOpacity", 0, 100);
  portableNumber("trackerDimLevel", 0, 1);
  portableNumber("trackerTintOpacity", 0, 1);
  portableNumber("trackerSpotDimOpacity", 0, 1);
  portableNumber("trackerIdleMinutes", 0, 1440, true);
  portableNumber("trackerActiveGapCapSec", 15, 600, true);
  portableNumber("stashLowStockThreshold", 0, 20);
  portableNumber("stitchStrandsUsed", 1, 6, true);
  portableNumber("stitchWasteFactor", 0, 0.5);
  portableNumber("skeinPriceDefault", 0, 50);
  portableNumber("toastMaxVisible", 1, 6, true);
  PORTABLE_RULES.statsDayEndHour = function(v) { return v === null || (Number.isInteger(v) && v >= 0 && v <= 23); };
  var EXPORT_PRESET_KEYS = ("exportPageSize exportMarginsMm exportStitchesPerPage exportCustomCols exportCustomRows exportChartModeBw exportChartModeColour exportOverlap exportIncludeCover exportIncludeInfo exportIncludeIndex exportIncludeLegend exportMiniLegend exportIncludeBranding creator.pdfWorkshopTheme").split(" ");
  portableKeys("exportIncludeLegend exportIncludeBranding", function(v) { return typeof v === "boolean"; });
  function validExportPreset(p) {
    if (!p || p.version !== 1 || p.scope !== "global" || typeof p.name !== "string" ||
        !p.name.trim() || p.name !== p.name.trim() || p.name.length > 80 || !p.settings ||
        Object.keys(p.settings).length !== EXPORT_PRESET_KEYS.length) return false;
    if (!EXPORT_PRESET_KEYS.every(function(k) { return Object.prototype.hasOwnProperty.call(p.settings, k) && PORTABLE_RULES[k](p.settings[k]); })) return false;
    var v = p.settings;
    return v.exportMarginsMm >= 10 && v.exportMarginsMm <= 30 &&
      [v.exportCustomCols, v.exportCustomRows].every(function(n) { return n >= 10 && n <= 200; }) &&
      (v.exportChartModeBw || v.exportChartModeColour);
  }
  PORTABLE_RULES.exportNamedPresets = function(v) {
    return Array.isArray(v) && v.length <= 50 && v.every(validExportPreset) &&
      new Set(v.map(function(p) { return p.name.toLowerCase(); })).size === v.length;
  };
  function namedExportPresets() {
    var items = get("exportNamedPresets");
    return PORTABLE_RULES.exportNamedPresets(items) ? JSON.parse(JSON.stringify(items)) : [];
  }
  function saveExportPreset(name, settings, previousName) {
    var item = {version: 1, scope: "global", name: name.trim(), settings: {}};
    EXPORT_PRESET_KEYS.forEach(function(k) { item.settings[k] = settings[k]; });
    if (!validExportPreset(item)) throw new Error("Enter a name (up to 80 characters) and valid PDF settings, including a chart mode.");
    var list = namedExportPresets();
    var index = previousName ? list.findIndex(function(p) { return p.name === previousName; }) : -1;
    if (previousName && index < 0) throw new Error("This preset was removed. Save a new preset.");
    if (list.some(function(p, i) { return i !== index && p.name.toLowerCase() === item.name.toLowerCase(); })) throw new Error("A preset with that name already exists.");
    if (index < 0) list.push(item); else list[index] = item;
    if (!PORTABLE_RULES.exportNamedPresets(list)) throw new Error("You can save up to 50 presets.");
    persistExportPresets(list);
    return item;
  }
  function persistExportPresets(list) {
    set("exportNamedPresets", list);
    if (JSON.stringify(get("exportNamedPresets")) !== JSON.stringify(list)) throw new Error("Could not save presets. Check available browser storage.");
  }
  function deleteExportPreset(name) {
    persistExportPresets(namedExportPresets().filter(function(p) { return p.name !== name; }));
  }
  var PORTABLE_KEYS = Object.freeze(Object.keys(PORTABLE_RULES).sort());

  function validatePortableSnapshot(snapshot) {
    if (!snapshot || snapshot.version !== PORTABLE_VERSION ||
        !Number.isInteger(snapshot.stateSchemaVersion) || snapshot.stateSchemaVersion < 1 || snapshot.stateSchemaVersion > STATE_SCHEMA_VERSION ||
        !snapshot.values || typeof snapshot.values !== "object" || Array.isArray(snapshot.values)) {
      throw new Error("Unsupported or malformed backup preferences. Update stitchx before restoring this backup.");
    }
  }
  function normalisePortable(values, schemaVersion) {
    var migrated = Object.assign(Object.create(null), values);
    // Apply the same schema breaks as local persisted state, to the imported
    // values only. Never trust/import a destination migration marker.
    for (var v = schemaVersion + 1; v <= STATE_SCHEMA_VERSION; v++) {
      var brk = SCHEMA_BREAKS[v];
      if (!brk || !Array.isArray(brk.wipe)) continue;
      brk.wipe.forEach(function(pattern) {
        Object.keys(migrated).forEach(function(k) {
          var full = PREFIX_GLOBAL + k;
          if (pattern.endsWith("*") ? full.indexOf(pattern.slice(0, -1)) === 0 : full === pattern) delete migrated[k];
        });
      });
    }
    var out = {};
    PORTABLE_KEYS.forEach(function(k) {
      var value = Object.prototype.hasOwnProperty.call(migrated, k) ? migrated[k] : DEFAULTS[k];
      out[k] = PORTABLE_RULES[k](value) ? value : DEFAULTS[k];
    });
    return out;
  }
  function exportPortable() {
    var values = {};
    PORTABLE_KEYS.forEach(function(k) {
      // Include slider changes even before their debounce has fired.
      if (Object.prototype.hasOwnProperty.call(pendingSaveValues, k)) values[k] = pendingSaveValues[k];
      else {
        var raw = localStorage.getItem(PREFIX_GLOBAL + k);
        try { values[k] = raw === null ? DEFAULTS[k] : JSON.parse(raw); }
        catch (_) { values[k] = DEFAULTS[k]; }
      }
    });
    return { version: PORTABLE_VERSION, stateSchemaVersion: STATE_SCHEMA_VERSION, values: normalisePortable(values, STATE_SCHEMA_VERSION) };
  }
  function cancelPendingPortableWrites() {
    PORTABLE_KEYS.forEach(function(k) {
      if (saveTimers[k]) clearTimeout(saveTimers[k]);
      delete saveTimers[k]; delete pendingSaveValues[k];
    });
  }
  function portableStorageValues(snapshot) {
    validatePortableSnapshot(snapshot);
    var values = normalisePortable(snapshot.values, snapshot.stateSchemaVersion), out = {};
    PORTABLE_KEYS.forEach(function(k) { out[PREFIX_GLOBAL + k] = JSON.stringify(values[k]); });
    if (values.trackerAutomaticSnapshots === true) out[PREFIX_GLOBAL + "trackerSnapshotsEnabledAt"] = JSON.stringify(new Date().toISOString());
    return out;
  }
  function restorePortable(snapshot) {
    validatePortableSnapshot(snapshot);
    var values = normalisePortable(snapshot.values, snapshot.stateSchemaVersion);
    PORTABLE_KEYS.forEach(function(k) {
      // Old slider writes must not overwrite restored preferences later.
      if (saveTimers[k]) clearTimeout(saveTimers[k]);
      delete saveTimers[k];
      delete pendingSaveValues[k];
      // Unlike normal UI writes, report quota/storage errors to the restorer.
      localStorage.setItem(PREFIX_GLOBAL + k, JSON.stringify(values[k]));
    });
    // Restoring an opt-in starts here, never at the source device's old baseline.
    if (values.trackerAutomaticSnapshots === true) localStorage.setItem(PREFIX_GLOBAL + "trackerSnapshotsEnabledAt", JSON.stringify(new Date().toISOString()));
    try { window.dispatchEvent(new CustomEvent("cs:prefchange", { detail: { key: "trackerAutomaticSnapshots" } })); } catch (_) {}
  }

  // Debounce timers keyed by localStorage key
  var pendingSaveValues = {};
  var saveTimers = {};
  var pviewTimers = {};

  function _read(key, fallback) {
    try {
      var raw = localStorage.getItem(PREFIX_GLOBAL + key);
      if (raw === null) return fallback;
      var v = JSON.parse(raw);
      return v !== null ? v : fallback;
    } catch (_) { return fallback; }
  }

  function _write(key, value) {
    try { localStorage.setItem(PREFIX_GLOBAL + key, JSON.stringify(value)); } catch (_) {}
    // Tell the page, so code holding a derived value (the Tracker's running session and its day boundary) can react.
    try { if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('cs:prefchange', { detail: { key: key } })); } catch (_) {}
  }

  // Load all global prefs, merging with defaults
  function loadAll() {
    var prefs = {};
    Object.keys(DEFAULTS).forEach(function(k) {
      prefs[k] = _read(k, DEFAULTS[k]);
    });
    return prefs;
  }

  // Get a single global pref
  function get(key) {
    return _read(key, Object.prototype.hasOwnProperty.call(DEFAULTS, key) ? DEFAULTS[key] : undefined);
  }

  // Set a global pref immediately
  function set(key, value) {
    if (saveTimers[key]) clearTimeout(saveTimers[key]);
    delete saveTimers[key];
    delete pendingSaveValues[key];
    if (key === "trackerAutomaticSnapshots" && value === true && get(key) !== true) {
      _write("trackerSnapshotsEnabledAt", new Date().toISOString());
    }
    _write(key, value);
  }

  // Set a global pref with debounced write (500ms) — for slider drags
  function setDebounced(key, value) {
    if (saveTimers[key]) clearTimeout(saveTimers[key]);
    pendingSaveValues[key] = value;
    saveTimers[key] = setTimeout(function() {
      delete saveTimers[key];
      delete pendingSaveValues[key];
      _write(key, value);
    }, 500);
  }

  // ─── Calm motivation ─────────────────────────────────────────────────
  // What the page should show now. Undecided (null) counts as calm: nothing flashes up for a new person while the
  // first decision is being made.
  function motivation() {
    var show = _read("showStreaksAndGoals", null) === true;
    return { show: show, daily: show && _read("showDailyStreak", null) === true };
  }
  function _hasGoals(g) { return !!(g && (g.dailyGoal || g.weeklyGoal || g.monthlyGoal || g.targetDate)); }
  // Decide once, from what is already here: goals set, or a stitching history, means "on" (and the daily streak too,
  // since they could see it); otherwise off. The answer is stored so that stitching the first session later does not
  // change it. Calls back with the decided value (true / false), or does nothing if it was decided already.
  function resolveMotivation(done) {
    if (_read("showStreaksAndGoals", null) !== null) { if (done) done(_read("showStreaksAndGoals", null)); return; }
    function decide(existing) {
      if (_read("showStreaksAndGoals", null) !== null) { if (done) done(_read("showStreaksAndGoals", null)); return; }
      _write("showStreaksAndGoals", !!existing);
      if (_read("showDailyStreak", null) === null) _write("showDailyStreak", !!existing);
      if (done) done(!!existing);
    }
    // The canonical key, then the older one readGlobalGoals() still falls back to.
    var goalKeys = ["cs_global_goals", "cs_stats_settings"];
    for (var gi = 0; gi < goalKeys.length; gi++) {
      try { if (_hasGoals(JSON.parse(localStorage.getItem(goalKeys[gi]) || "null"))) return decide(true); } catch (_) {}
    }
    try { var gs = JSON.parse(localStorage.getItem("cs_globalStreak") || "null"); if (gs && gs.current > 0) return decide(true); } catch (_) {}
    if (typeof window === "undefined" || !window.ProjectStorage || typeof window.ProjectStorage.listProjects !== "function") return;   // not decidable here
    var PS = window.ProjectStorage;
    PS.listProjects().then(function(list) {
      list = list || [];
      if (list.some(function(r) {
        return r && (r.activeDaysTotal > 0 || (r.unitsV == null && r.completedStitches > 0) || _hasGoals(r.statsSettings));
      })) return decide(true);
      // The list rows carry no goals, so a goal set on an otherwise empty project is only in the project itself.
      // Looked at once, one project at a time, and only when nothing above settled it.
      if (typeof PS.get !== "function") return decide(false);
      var i = 0;
      (function next() {
        if (i >= list.length) return decide(false);
        var row = list[i++];
        if (!row || row.id == null) return next();
        Promise.resolve(PS.get(row.id)).then(function(p) {
          if (p && _hasGoals(p.statsSettings)) return decide(true);
          next();
        }, function() { next(); });
      })();
    }).catch(function() {});
  }
  // Pages call this once storage has loaded; it also runs by itself shortly after the page does.
  if (typeof window !== "undefined" && typeof document !== "undefined" && typeof indexedDB !== "undefined") {
    var _tries = 0;
    (function wait() {
      if (_read("showStreaksAndGoals", null) !== null) return;
      if (window.ProjectStorage && typeof window.ProjectStorage.listProjects === "function") { resolveMotivation(); return; }
      if (++_tries < 60) setTimeout(wait, 100);
    })();
  }

  // Reset all global prefs and per-pattern view states to defaults
  function reset() {
    try {
      var keysToRemove = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && (k.indexOf(PREFIX_GLOBAL) === 0 || k.indexOf(PREFIX_PVIEW) === 0)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach(function(k) { try { localStorage.removeItem(k); } catch (_) {} });
      Object.keys(saveTimers).forEach(function(k) { clearTimeout(saveTimers[k]); });
      saveTimers = {};
      pendingSaveValues = {};
      Object.keys(pviewTimers).forEach(function(k) { clearTimeout(pviewTimers[k]); });
      pviewTimers = {};
    } catch (_) {}
    try { window.dispatchEvent(new CustomEvent("cs:prefchange", { detail: { key: null } })); } catch (_) {}
  }

  // Read per-pattern state for a project ID
  function getPatternState(id) {
    if (!id) return Object.assign({}, PVIEW_DEFAULTS);
    try {
      var raw = localStorage.getItem(PREFIX_PVIEW + id);
      if (!raw) return Object.assign({}, PVIEW_DEFAULTS);
      var parsed = JSON.parse(raw);
      return Object.assign({}, PVIEW_DEFAULTS, parsed);
    } catch (_) { return Object.assign({}, PVIEW_DEFAULTS); }
  }

  // Save per-pattern view state with a 5-second debounce
  function savePatternState(id, viewState) {
    if (!id) return;
    if (pviewTimers[id]) clearTimeout(pviewTimers[id]);
    pviewTimers[id] = setTimeout(function() {
      delete pviewTimers[id];
      try { localStorage.setItem(PREFIX_PVIEW + id, JSON.stringify(viewState)); } catch (_) {}
    }, 5000);
  }

  // Save per-pattern view state immediately (on close / background)
  function savePatternStateNow(id, viewState) {
    if (!id) return;
    if (pviewTimers[id]) { clearTimeout(pviewTimers[id]); delete pviewTimers[id]; }
    try { localStorage.setItem(PREFIX_PVIEW + id, JSON.stringify(viewState)); } catch (_) {}
  }

  // ─── Persisted-state schema migration ──────────────────────────────────
  // STATE_SCHEMA_VERSION is bumped whenever a code change makes existing
  // localStorage values invalid (e.g. a renamed key, a new field that older
  // entries lack and that breaks read paths, or a hashing scheme change).
  // SCHEMA_BREAKS describes, per version, which keys (or key prefixes ending
  // in `*`) should be wiped when migrating. Entries are processed in order;
  // a fresh install gets the latest version stamped without any wipes.
  //
  // To declare a future break:
  //   1. Bump STATE_SCHEMA_VERSION to N.
  //   2. Add SCHEMA_BREAKS[N] = { wipe: ['cs_pview_*', 'cs_pref_someKey'] }.
  //   3. Document the reason in the same commit so users can see a changelog.
  var STATE_SCHEMA_VERSION = 1;
  var SCHEMA_VERSION_KEY = 'cs_state_schema_version';
  var SCHEMA_BREAKS = {
    // Example placeholder — future break would look like:
    // 2: { wipe: ['cs_pview_*'], reason: 'pview shape changed in vNext' }
  };

  function migrateState() {
    try {
      var raw = localStorage.getItem(SCHEMA_VERSION_KEY);
      var stored = raw == null ? 0 : (parseInt(raw, 10) || 0);
      if (stored >= STATE_SCHEMA_VERSION) return;
      for (var v = stored + 1; v <= STATE_SCHEMA_VERSION; v++) {
        var brk = SCHEMA_BREAKS[v];
        if (!brk || !Array.isArray(brk.wipe)) continue;
        brk.wipe.forEach(function (pattern) {
          var isPrefix = pattern.charAt(pattern.length - 1) === '*';
          var prefix = isPrefix ? pattern.slice(0, -1) : pattern;
          for (var i = localStorage.length - 1; i >= 0; i--) {
            var k = localStorage.key(i);
            if (!k) continue;
            if (isPrefix ? k.indexOf(prefix) === 0 : k === pattern) {
              try { localStorage.removeItem(k); } catch (_) {}
            }
          }
        });
      }
      localStorage.setItem(SCHEMA_VERSION_KEY, String(STATE_SCHEMA_VERSION));
    } catch (_) {}
  }
  migrateState();

  // DEFECT-006: legacy `previewFabricBg` boolean was replaced by `fabricColour`
  // (#RRGGBB hex). The boolean lived in component state, but if any branch
  // ever persisted it (or a future migration imports settings from one that
  // did), preserve the user's intent: true → beige (#F5F0E6).
  // Idempotent: only fires when the legacy key exists *and* fabricColour has
  // not been explicitly set. Removes the legacy key on success.
  (function migratePreviewFabricBg(){
    try {
      var legacyKey = PREFIX_GLOBAL + 'previewFabricBg';
      var legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw === null) return;
      var legacyVal;
      try { legacyVal = JSON.parse(legacyRaw); } catch (_) { legacyVal = null; }
      if (legacyVal === true) {
        var currentFabricRaw = localStorage.getItem(PREFIX_GLOBAL + 'fabricColour');
        if (currentFabricRaw === null) {
          localStorage.setItem(PREFIX_GLOBAL + 'fabricColour', JSON.stringify('#F5F0E6'));
        }
      }
      localStorage.removeItem(legacyKey);
    } catch (_) {}
  })();

  window.UserPrefs = {
    EXPORT_PRESET_KEYS: EXPORT_PRESET_KEYS,
    namedExportPresets: namedExportPresets,
    saveExportPreset: saveExportPreset,
    deleteExportPreset: deleteExportPreset,
    PORTABLE_VERSION: PORTABLE_VERSION,
    PORTABLE_KEYS: PORTABLE_KEYS,
    exportPortable: exportPortable,
    restorePortable: restorePortable,
    portableStorageValues: portableStorageValues,
    cancelPendingPortableWrites: cancelPendingPortableWrites,
    validatePortableSnapshot: validatePortableSnapshot,
    DEFAULTS: DEFAULTS,
    PVIEW_DEFAULTS: PVIEW_DEFAULTS,
    STATE_SCHEMA_VERSION: STATE_SCHEMA_VERSION,
    SCHEMA_BREAKS: SCHEMA_BREAKS,
    loadAll: loadAll,
    get: get,
    set: set,
    motivation: motivation,
    resolveMotivation: resolveMotivation,
    setDebounced: setDebounced,
    reset: reset,
    getPatternState: getPatternState,
    savePatternState: savePatternState,
    savePatternStateNow: savePatternStateNow,
    // Lists every per-pattern view-state entry as { id, key }. Used by the
    // Tutorials tab to display a name preview before bulk-clearing.
    listPatternStateIds: function () {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(PREFIX_PVIEW) === 0) {
            out.push({ id: k.slice(PREFIX_PVIEW.length), key: k });
          }
        }
      } catch (_) {}
      return out;
    },
  };
})();
