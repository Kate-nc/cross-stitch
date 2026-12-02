/* preferences-modal.js — Sidebar Workbench preferences overlay.
 *
 * Available on Creator, Tracker and Manager pages. Reads/writes via window.UserPrefs.
 * 12 categories shown in a left sidebar; the right pane shows the selected
 * category's settings. Changes save automatically and broadcast a
 * "cs:prefsChanged" CustomEvent so other modules can react.
 *
 * Settings flagged with `_soon: true` are stored in UserPrefs but not yet
 * fully wired to runtime behaviour — they appear with a small "Coming soon"
 * badge so users know the toggle is honest.
 *
 * Exposes window.PreferencesModal as a React function component:
 *   <PreferencesModal onClose={...} />
 */
(function () {
  "use strict";
  var React = window.React;
  if (!React) return;
  var h = React.createElement;
  var useState = React.useState;
  var useEffect = React.useEffect;
  var useMemo = React.useMemo;
  // Inline SVG icon library (icons.js). Falls back to a no-op so the modal
  // still renders if icons.js fails to load for any reason.
  var Icons = window.Icons || {};
  function ico(name) {
    return (typeof Icons[name] === "function") ? Icons[name]() : null;
  }

  // --- UserPrefs bridge ------------------------------------------------
  function UP_get(key, fallback) {
    if (window.UserPrefs && typeof window.UserPrefs.get === "function") {
      var v = window.UserPrefs.get(key);
      return (v === undefined || v === null) ? fallback : v;
    }
    return fallback;
  }
  function UP_set(key, value) {
    if (window.UserPrefs && typeof window.UserPrefs.set === "function") {
      window.UserPrefs.set(key, value);
    }
    try {
      window.dispatchEvent(new CustomEvent("cs:prefsChanged", { detail: { key: key, value: value } }));
    } catch (_) {}
  }

  // Helper used by panels to wire a single state hook to a pref key.
  function usePref(key, fallback) {
    var s = useState(function () { return UP_get(key, fallback); });
    function setBoth(v) { s[1](v); UP_set(key, v); }
    return [s[0], setBoth];
  }

  // Downscale a logo so localStorage doesn't blow up.
  function downscaleImage(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error("Failed to read file")); };
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var maxDim = 600;
          var w = img.naturalWidth, hgt = img.naturalHeight;
          if (w > maxDim || hgt > maxDim) {
            var ratio = w / hgt;
            if (ratio >= 1) { w = maxDim; hgt = Math.round(maxDim / ratio); }
            else { hgt = maxDim; w = Math.round(maxDim * ratio); }
          }
          var c = document.createElement("canvas");
          c.width = w; c.height = hgt;
          var ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0, w, hgt);
          var isPng = (file.type === "image/png");
          resolve(c.toDataURL(isPng ? "image/png" : "image/jpeg", 0.9));
        };
        img.onerror = function () { reject(new Error("Failed to decode image")); };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  // --- Reusable atoms --------------------------------------------------
  // NOTE: values are CSS custom-property references so this modal respects
  // light AND dark theme tokens defined in styles.css. Hex fallbacks remain
  // only for resilience if a token is somehow undefined at runtime.
  var COLOURS = {
    teal: "var(--accent, #B85C38)", tealDark: "var(--accent-hover, #944526)",
    tealBg: "var(--accent-light, #F4DDCF)", tealBorder: "var(--accent-border, #E8B89A)",
    ink: "var(--text-primary, #1B1814)", slate: "var(--text-secondary, #5C5448)",
    slate2: "var(--text-secondary, #8A8270)", hint: "var(--text-tertiary, #A89E89)",
    line: "var(--border, #E5DCCB)", line2: "var(--line-2, #CFC4AC)",
    bg: "var(--surface-secondary, #f8fafc)", card: "var(--surface, #fff)",
    danger: "var(--danger, #8A2E2E)"
  };

  var styles = {
    sectionCard:   { background: COLOURS.card, border: "1px solid " + COLOURS.line, borderRadius: 10, padding: "16px 18px", marginBottom: 14 },
    sectionTitle:  { margin: "0 0 12px", fontSize: 13, fontWeight: 700, color: COLOURS.ink, textTransform: "uppercase", letterSpacing: ".04em", borderBottom: "1px solid " + COLOURS.line, paddingBottom: 8 },
    row:           { display: "grid", gridTemplateColumns: "1fr auto", gap: 18, alignItems: "center", padding: "10px 0", borderBottom: "1px dashed " + COLOURS.line },
    rowLast:       { display: "grid", gridTemplateColumns: "1fr auto", gap: 18, alignItems: "center", padding: "10px 0" },
    label:         { fontWeight: 600, fontSize: 13, color: COLOURS.ink },
    desc:          { fontSize: 12, color: COLOURS.slate2, marginTop: 2 },
    input:         { padding: "7px 10px", border: "1px solid " + COLOURS.line2, borderRadius: 6, fontSize: 13, fontFamily: "inherit", background: "#fff" },
    btn:           { padding: "7px 14px", borderRadius: 7, border: "1px solid " + COLOURS.line2, background: "#fff", fontSize: 13, fontFamily: "inherit", cursor: "pointer", color: COLOURS.slate },
    btnPrimary:    { padding: "7px 14px", borderRadius: 7, border: "1px solid " + COLOURS.teal, background: COLOURS.teal, color: "#fff", fontSize: 13, fontFamily: "inherit", cursor: "pointer", fontWeight: 600 },
    btnDanger:     { padding: "7px 14px", borderRadius: 7, border: "1px solid #ECC8C8", background: "#fff1f2", color: COLOURS.danger, fontSize: 13, fontFamily: "inherit", cursor: "pointer" },
    pageH:         { fontSize: 20, margin: "0 0 4px", color: COLOURS.ink, fontWeight: 700 },
    pageSub:       { color: COLOURS.slate2, margin: "0 0 18px", fontSize: 13 },
    crumb:         { fontSize: 12, color: COLOURS.hint, marginBottom: 6 }
  };

  function Switch(props) {
    var on = !!props.checked;
    var disabled = !!props.disabled;
    return h("button", {
      type: "button",
      role: "switch",
      "aria-checked": on,
      disabled: disabled,
      onClick: function () { if (!disabled && props.onChange) props.onChange(!on); },
      style: {
        position: "relative", width: 38, height: 22,
        background: on ? COLOURS.teal : "#CFC4AC",
        borderRadius: 999, border: 0, padding: 0, cursor: disabled ? "not-allowed" : "pointer",
        transition: "background .15s", opacity: disabled ? 0.45 : 1, flexShrink: 0
      },
      "aria-label": props["aria-label"] || ""
    },
      h("span", {
        style: {
          position: "absolute", top: 2, left: on ? 18 : 2, width: 18, height: 18,
          background: "#fff", borderRadius: "50%", boxShadow: "0 1px 2px rgba(0,0,0,.2)", transition: "left .15s"
        }
      })
    );
  }

  function Segmented(props) {
    var value = props.value;
    var options = props.options || [];
    return h("div", {
      style: { display: "inline-flex", border: "1px solid " + COLOURS.line2, borderRadius: 7, overflow: "hidden", background: "#fff" }
    }, options.map(function (opt) {
      var isOn = opt.value === value;
      return h("button", {
        key: String(opt.value),
        type: "button",
        onClick: function () { props.onChange && props.onChange(opt.value); },
        style: {
          border: 0,
          background: isOn ? COLOURS.teal : "transparent",
          color: isOn ? "#fff" : COLOURS.slate,
          padding: "6px 12px", fontSize: 12, fontFamily: "inherit", cursor: "pointer", fontWeight: isOn ? 600 : 500
        }
      }, opt.label);
    }));
  }

  function SoonBadge() {
    return h("span", {
      style: {
        marginLeft: 8, fontSize: 10, fontWeight: 600, padding: "2px 7px", borderRadius: 999,
        background: "#F2E2BE", color: "#6B461F", border: "1px solid #E5C97D", verticalAlign: "middle"
      },
      title: "This setting saves but isn't fully wired to the app yet."
    }, "Coming soon");
  }

  // Render one row: label · description · control. Optional `soon` flag.
  function Row(props) {
    return h("div", { style: props.last ? styles.rowLast : styles.row },
      h("div", { style: { minWidth: 0 } },
        h("div", { style: styles.label }, props.label, props.soon ? h(SoonBadge) : null),
        props.desc ? h("div", { style: styles.desc }, props.desc) : null
      ),
      h("div", { style: { display: "flex", alignItems: "center", gap: 8 } }, props.children)
    );
  }

  function Section(props) {
    return h("section", { style: styles.sectionCard },
      props.title ? h("h3", { style: styles.sectionTitle }, props.title) : null,
      props.children
    );
  }

  function PageHeader(props) {
    return h("div", { style: { marginBottom: 16 } },
      h("div", { style: styles.crumb }, "Settings · ", props.crumb || props.title),
      h("h2", { style: styles.pageH }, props.title),
      props.subtitle ? h("p", { style: styles.pageSub }, props.subtitle) : null
    );
  }

  // --------------------------------------------------------------------
  // PROFILE & BRANDING
  // --------------------------------------------------------------------
  function ProfilePanel() {
    var n = usePref("designerName", "");
    var lg = usePref("designerLogo", null);
    var pos = usePref("designerLogoPosition", "top-right");
    var cp = usePref("designerCopyright", "");
    var ct = usePref("designerContact", "");
    var ac = usePref("appAccentColour", "#B85C38");
    var showDone = usePref("homeShowCompleted", true);
    var err = useState(null);

    function onLogoFile(ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      err[1](null);
      downscaleImage(f).then(lg[1]).catch(function (e) { err[1](e.message || "Could not load logo"); });
      ev.target.value = "";
    }

    return h("div", null,
      h(PageHeader, { title: "Your profile", subtitle: "These details are used on PDF exports and included in full backups." }),

      h(Section, { title: "Designer details" },
        h(Row, { label: "Your name or studio name", desc: "Appears on PDF cover pages." },
          h("input", { type: "text", autoComplete: "name", style: Object.assign({}, styles.input, { width: 280 }), value: n[0],
            placeholder: "e.g. Katie's Stitches", onChange: function (e) { n[1](e.target.value); } })
        ),
        h(Row, { label: "Copyright line", desc: "Shown in the PDF footer of every chart." },
          h("input", { type: "text", style: Object.assign({}, styles.input, { width: 280 }), value: cp[0],
            placeholder: "© 2026 Your Name", onChange: function (e) { cp[1](e.target.value); } })
        ),
        h(Row, { label: "Contact or website", desc: "Email or a link printed on PDF cover pages." },
          h("input", { type: "text", autoComplete: "email url", inputMode: "email", style: Object.assign({}, styles.input, { width: 280 }), value: ct[0],
            placeholder: "hello@example.com", onChange: function (e) { ct[1](e.target.value); } })
        ),
        h(Row, { last: true, label: "Logo", desc: "Up to 600 × 600 px. PNG or JPEG." },
          h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
            lg[0] ? h("img", { src: lg[0], alt: "Logo preview", style: { maxHeight: 44, maxWidth: 140, border: "1px solid " + COLOURS.line, borderRadius: 4, background: "#fff" } })
                  : h("span", { style: { fontSize: 12, color: COLOURS.hint } }, "No logo yet"),
            h("label", { style: Object.assign({}, styles.btn, { display: "inline-flex", alignItems: "center" }) },
              lg[0] ? "Replace…" : "Upload…",
              h("input", { type: "file", accept: "image/png,image/jpeg", style: { display: "none" }, onChange: onLogoFile })
            ),
            lg[0] ? h("button", { style: styles.btnDanger, onClick: function () { lg[1](null); } }, "Remove") : null
          )
        ),
        err[0] ? h("div", { style: { fontSize: 11, color: COLOURS.danger, marginTop: 6 } }, err[0]) : null
      ),

      h(Section, { title: "Logo placement on PDFs" },
        h(Row, { last: true, label: "Logo position on cover page" },
          h(Segmented, { value: pos[0], onChange: pos[1], options: [
            { value: "top-left", label: "Top-left" },
            { value: "top-right", label: "Top-right" }
          ]})
        )
      ),

      // App appearance section intentionally not rendered: accent-colour
      // tinting is not yet wired to runtime styles. Re-add a Section here
      // once `appAccentColour` updates a CSS variable on :root.
      null,

      h(Section, { title: "Home dashboard" },
        h(Row, { last: true, label: "Show finished projects in the home list",
          desc: "When off, projects at 100% complete are hidden from Your projects on the home page. They remain in the Stash Manager library." },
          h(Switch, { checked: showDone[0], onChange: showDone[1] })
        )
      )
    );
  }

  // --------------------------------------------------------------------
  // PATTERN CREATOR
  // --------------------------------------------------------------------
  function CreatorPanel() {
    var guessType = usePref("creatorGuessPictureType", true);
    var frameStep = usePref("creatorShowFrameStep", true);
    var pal = usePref("creatorDefaultPaletteSize", 15);
    var fab = usePref("creatorDefaultFabricCount", 16);
    var fabColour = usePref("creatorFabricColour", "#FFFFFF");
    var allowBlend = usePref("creatorAllowBlends", true);
    var stashOnly = usePref("creatorStashOnlyDefault", false);
    var dith = usePref("creatorDefaultDithering", "off");
    var orphan = usePref("creatorOrphanRemovalStrength", 2);
    var minStit = usePref("creatorMinStitchesPerColour", 0);
    var protect = usePref("creatorProtectDetails", true);
    var cleanup = usePref("creatorStitchCleanup", true);
    var view = usePref("creatorDefaultViewMode", "colour");
    var grid = usePref("gridOverlayEnabled", false);
    var refOpac = usePref("creatorReferenceOpacity", 35);
    var embroidery = usePref("experimental.embroideryTool", false);
    var threadSheen = usePref("creatorCanvasTexture", false);
    var desktopRail = usePref("creator.desktopRail", true);
    var penNav = usePref("creator.penNavigation", false);
    var magnifier = usePref("creator.magnifier", null);
    var precision = usePref("creator.precisionCursor", false);
    // The magnifier's default (null) is on for touch screens.
    var touchDefault = (function () { try { return !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch (_) { return false; } })();

    return h("div", null,
      h(PageHeader, { title: "Pattern Creator",
        subtitle: "Defaults used when starting a new pattern. You can still adjust everything per-project from the Creator's sidebar." }),

      h(Section, { title: "Generation defaults" },
        h(Row, { label: "Start with Frame the picture", desc: "When you add a picture, open Frame the picture first, to crop it, turn it and check its type and background. Turn off to go straight to the pattern settings; Reframe, beside your picture, still opens it." },
          h(Switch, { checked: frameStep[0] !== false, onChange: frameStep[1] })
        ),
        h(Row, { label: "Guess the picture type", desc: "When you add a picture, the Creator guesses whether it is a graphic or logo, a photo or pixel art, and starts from that type's settings. Turn off to start every picture from the defaults below." },
          h(Switch, { checked: guessType[0] !== false, onChange: guessType[1] })
        ),
        h(Row, { label: "Threads (max)", desc: "How many DMC threads the Creator may use when matching an image. Used when the picture type isn't guessed." },
          h("input", { type: "range", min: 2, max: 100, value: pal[0], onChange: function (e) { pal[1](parseInt(e.target.value, 10)); }, style: { width: 160 } }),
          h("input", { type: "number", inputMode: "numeric", min: 2, max: 100, value: pal[0], onChange: function (e) { pal[1](Math.max(2, Math.min(100, parseInt(e.target.value, 10) || 15))); }, style: Object.assign({}, styles.input, { width: 64 }) })
        ),
        h(Row, { label: "Fabric count", desc: "How many stitches per inch (Aida count). 14 and 16 are the most common.",
          soon: false },
          h("select", { value: fab[0], onChange: function (e) { fab[1](parseInt(e.target.value, 10)); }, style: styles.input },
            [11, 14, 16, 18, 22, 25, 28, 32].map(function (n) { return h("option", { key: n, value: n }, String(n) + " count"); })
          )
        ),
        h(Row, { label: "Fabric colour", desc: "The fabric colour new patterns start with. Each pattern keeps its own; change it in the Creator's Fabric settings." },
          h("input", { type: "color", "aria-label": "Default fabric colour for new patterns", value: /^#[0-9a-fA-F]{6}$/.test(fabColour[0] || "") ? fabColour[0] : "#FFFFFF",
            onChange: function (e) { fabColour[1](e.target.value.toUpperCase()); }, style: { width: 48, height: 32, padding: 0, border: "1px solid var(--border)", borderRadius: 6, background: "var(--surface)" } })
        ),
        h(Row, { label: "Allow two-thread blends", desc: "Lets the Creator put one strand of each of two threads in the needle for an in-between shade. Smoother shading, but more chart symbols to follow. Used when the picture type isn't guessed." },
          h(Switch, { checked: allowBlend[0], onChange: allowBlend[1] })
        ),
        h(Row, { last: true, label: "Use only threads from my stash", desc: "Restricts the palette to threads marked as owned in the Stash Manager." },
          h(Switch, { checked: stashOnly[0], onChange: stashOnly[1] })
        )
      ),

      h(Section, { title: "Image preparation" },
        h(Row, { label: "Shading", desc: "How the Creator blends neighbouring threads for soft gradients. Off (the default) gives the tidiest charts; Subtle suits photos. Used when the picture type isn't guessed." },
          // "strong" was retired; a stored "strong" shows (and opens) as Balanced.
          h(Segmented, { value: dith[0] === "strong" ? "balanced" : dith[0], onChange: dith[1], options: [
            { value: "off", label: "Off" }, { value: "weak", label: "Subtle" },
            { value: "balanced", label: "Balanced" }
          ]})
        ),
        h(Row, { last: true, label: "Reference image opacity", desc: "How visible your source photo is when overlaid on the chart." },
          h("input", { type: "range", min: 0, max: 100, value: refOpac[0], onChange: function (e) { refOpac[1](parseInt(e.target.value, 10)); }, style: { width: 160 } }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate, width: 36, textAlign: "right" } }, refOpac[0] + "%")
        )
      ),

      h(Section, { title: "Tidying up the pattern" },
        h(Row, { label: "Stitch Cleanup", desc: "Merges confetti stitches (single stitches of a colour on their own; slow to stitch) into the colour around them and, for graphics and pixel art, folds away the in-between shades along edges. Off skips this tidying, though a colour used by only a few stitches still merges into a neighbouring colour. Used when the picture type isn't guessed; otherwise the type's Detail and tidiness step sets it." },
          h(Switch, { checked: cleanup[0], onChange: cleanup[1] })
        ),
        h(Row, { label: "Reduce confetti", desc: "How much Stitch Cleanup merges. 0 merges none; 1 merges single confetti stitches; 3 merges groups of up to 3. Plain areas allow groups three times larger. Used when the picture type isn't guessed." },
          h("input", { type: "range", min: 0, max: 3, value: orphan[0], onChange: function (e) { orphan[1](parseInt(e.target.value, 10)); }, style: { width: 120 } }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate, width: 16, textAlign: "right" } }, String(orphan[0]))
        ),
        h(Row, { label: "Minimum stitches per colour", desc: "Drops any colour used fewer times than this. At 0 (the default) stray colours are still folded away automatically, keeping small bright accents such as catchlights." },
          h("input", { type: "number", inputMode: "numeric", min: 0, max: 500, value: minStit[0], onChange: function (e) { minStit[1](Math.max(0, parseInt(e.target.value, 10) || 0)); }, style: Object.assign({}, styles.input, { width: 80 }) })
        ),
        h(Row, { last: true, label: "Protect detailed areas", desc: "Keeps small groups of stitches that touch an outline, such as eyes and lettering. Off gives the tidiest chart. Bright accents are kept either way. Used when the picture type isn't guessed." },
          h(Switch, { checked: protect[0], onChange: protect[1] })
        )
      ),

      h(Section, { title: "Touch and pen" },
        h(Row, { label: "Pen draws; fingers navigate", desc: "For devices that report pen input. In Draw, the pen uses the selected tool and fingers pan or pinch. Mixed pen and finger contact interrupts drawing. If input types are unreliable, leave this off and switch between Navigate and Draw instead." },
          h(Switch, { "aria-label": "Pen draws; fingers navigate", checked: penNav[0] === true, onChange: penNav[1] })
        ),
        h(Row, { label: "Magnifier", desc: "While drawing with a finger, show an enlarged view of the stitches under it. On by default on touch screens." },
          h(Switch, { "aria-label": "Magnifier", checked: magnifier[0] === true || (magnifier[0] !== false && touchDefault), onChange: magnifier[1] })
        ),
        h(Row, { last: true, label: "Precision cursor", desc: "Draw a crosshair a little above your finger; your finger moves it, and lifting places the stitch there." },
          h(Switch, { "aria-label": "Precision cursor", checked: precision[0] === true, onChange: precision[1] })
        )
      ),

      h(Section, { title: "Editing layout" },
        h(Row, { last: true, label: "Tool rail on the left", desc: "With a mouse, Edit shows every drawing tool down the left of the chart and one row of the chosen tool's options above it, so the chart gets more of the window. Turn off for the toolbar above the chart, as it was before; that layout stays for one more release. Touch screens keep their own layout." },
          h(Switch, { "aria-label": "Tool rail on the left", checked: !!desktopRail[0], onChange: desktopRail[1] })
        )
      ),

      h(Section, { title: "Canvas display" },
        h(Row, { label: "Default view", desc: "How a chart opens: by colour, by symbol, or both at once." },
          h(Segmented, { value: view[0], onChange: view[1], options: [
            { value: "colour", label: "Colour" }, { value: "symbol", label: "Symbol" }, { value: "both", label: "Both" }
          ]})
        ),
        h(Row, { label: "Thread sheen", desc: "Adds a subtle specular highlight to pattern squares to better suggest how thread catches light." },
          h(Switch, { checked: threadSheen[0], onChange: threadSheen[1] })
        ),
        h(Row, { last: true, label: "Show grid overlay by default", desc: "Adds 10-stitch grid lines to the chart canvas." },
          h(Switch, { checked: grid[0], onChange: grid[1] })
        )
      ),

      h(Section, { title: "Experimental" },
        h(Row, { last: true, label: "Show Embroidery planner link (experimental)",
          desc: "Surfaces a link to the experimental embroidery pattern planner (embroidery.html). Direct access still works regardless of this toggle - it only controls whether the link appears in the UI." },
          h(Switch, { checked: embroidery[0], onChange: embroidery[1] })
        )
      )
    );
  }

  // --------------------------------------------------------------------
  // STITCH TRACKER
  // --------------------------------------------------------------------
  function TrackerPanel() {
    var doneStyle = usePref("trackerDoneStyle", "fill");
    var minimapOn = usePref("trackerMinimap", true);
    var gridStyle = usePref("trackerGridStyle", "standard");
    var gridColour = usePref("trackerGridColour", "auto");
    var gridEvery = usePref("trackerGridEvery", 10);
    var defView = usePref("trackerDefaultView", "symbol");
    var defHl = usePref("trackerDefaultHighlightMode", "isolate");
    var dimLv = usePref("trackerDimLevel", 0.1);
    var tintCol = usePref("trackerTintColour", "#FFD700");
    var tintOp = usePref("trackerTintOpacity", 0.4);
    var spotOp = usePref("trackerSpotDimOpacity", 0.15);
    var skipDone = usePref("trackerHighlightSkipDone", true);
    var onlyStarted = usePref("trackerOnlyStarted", false);
    var idleMin = usePref("trackerIdleMinutes", 10);
    var timingMode = usePref("trackerTimingMode", "classic");
    var gapCap = usePref("trackerActiveGapCapSec", 90);
    var style = usePref("trackerStitchingStyle", "freestyle");
    var block = usePref("trackerBlockShape", "10x10");
    var corner = usePref("trackerStartCorner", "top-left");
    var halfMode = usePref("trackerHalfStitchMode", "full");
    var parking = usePref("trackerShowParking", true);
    var undoDepth = usePref("trackerUndoDepth", 50);
    var celebrate = usePref("trackerCelebrate", true);
    var dragMark = usePref("trackerDragMark", true);
    var trackerSheen = usePref("trackerCanvasTexture", false);
    var markAllAs = usePref("trackerMarkAllAs", "ask");
    var showMotivation = usePref("showStreaksAndGoals", null);
    var showDaily = usePref("showDailyStreak", null);
    var focusPhone = usePref("trackerFocusOnPhone", true);
    var handed = usePref("trackerHandedness", "right");
    var wakeLock = usePref("trackerWakeLock", "auto");
    var autoSnapshots = usePref("trackerAutomaticSnapshots", false);
    var dayEnd = usePref("statsDayEndHour", 0);
    var workAreaMarkMargin = usePref("trackerWorkAreaMarkMargin", false);

    return h("div", null,
      h(PageHeader, { title: "Stitch Tracker",
        subtitle: "How the Tracker behaves when you open a pattern. Each project can still override these in its session menu." }),

      h(Section, { title: "Default view" },
        h(Row, { label: "Chart view at session start", desc: "Which chart view the Tracker opens in. Switching the view inside a session also updates this setting." },
          h(Segmented, { value: defView[0], onChange: defView[1], options: [
            { value: "symbol",    label: "Symbol" },
            { value: "colour",    label: "Col + Symbol" },
            { value: "highlight", label: "Highlight" }
          ]})
        ),
        h(Row, { label: "Finished stitches", desc: "How a done stitch looks in Symbol and Colour views. Thread colour fills it with its thread colour and dims the symbol, so finished areas stand out even in greyscale. Corner tick keeps the stitch as it was and adds a dark tick in its corner. Zoomed far out, finished stitches always show in their thread colour." },
          h(Segmented, { value: doneStyle[0] === "tick" ? "tick" : "fill", onChange: doneStyle[1], options: [
            { value: "fill", label: "Thread colour" },
            { value: "tick", label: "Corner tick" }
          ]})
        ),
        h(Row, { label: "Grid line strength", desc: "How strongly the chart's grid lines are drawn. Standard and Bold add a thin halo so the lines show over dark and light stitches alike. With High contrast on, Standard is drawn Bold." },
          h(Segmented, { value: gridStyle[0], onChange: gridStyle[1], options: [
            { value: "subtle", label: "Subtle" },
            { value: "standard", label: "Standard" },
            { value: "bold", label: "Bold" }
          ]})
        ),
        h(Row, { label: "Grid line colour", desc: "Auto draws dark lines, or light lines in Symbol view when the pattern is on a dark fabric." },
          h(Segmented, { value: gridColour[0], onChange: gridColour[1], options: [
            { value: "auto", label: "Auto" },
            { value: "dark", label: "Dark" },
            { value: "light", label: "Light" },
            { value: "accent", label: "Terracotta" }
          ]})
        ),
        h(Row, { label: "Heavy grid line every", desc: "How many stitches between the heavy lines. A lighter line marks the half-way point when the number is even." },
          h(Segmented, { value: gridEvery[0], onChange: gridEvery[1], options: [
            { value: 5, label: "5" },
            { value: 10, label: "10" },
            { value: 20, label: "20" }
          ]})
        ),
        h(Row, { label: "Pattern overview", desc: "A small map of the whole pattern in the corner of the chart, with finished areas in full thread colour and the rest faded. It shows only when the pattern is bigger than the chart box. Tap or drag it to jump there." },
          h(Segmented, { value: minimapOn[0] === false ? "off" : "on", onChange: function (v) { minimapOn[1](v === "on"); }, options: [
            { value: "on", label: "Show" },
            { value: "off", label: "Hide" }
          ]})
        ),
        h(Row, { last: true, label: "Highlight rendering", desc: "How the focused colour is emphasised in highlight view. Outline draws marching ants around matching cells; tint paints a translucent overlay; spotlight dims everything else; isolate hides non-matching colours." },
          h(Segmented, { value: defHl[0], onChange: defHl[1], options: [
            { value: "isolate",   label: "Isolate" },
            { value: "outline",   label: "Outline" },
            { value: "tint",      label: "Tint" },
            { value: "spotlight", label: "Spotlight" }
          ]})
        )
      ),

      h(Section, { title: "Highlight appearance" },
        h(Row, { label: "Dim level for non-focused colours", desc: "How faded other colours look in highlight view. Lower values hide them more completely." },
          h("input", { type: "range", min: 0, max: 1, step: 0.05, value: dimLv[0],
            onChange: function (e) { dimLv[1](Number(e.target.value)); }, style: { width: 160 } }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate, minWidth: 32, textAlign: "right" } }, Math.round(dimLv[0] * 100) + "%")
        ),
        h(Row, { label: "Tint mode colour", desc: "Overlay colour painted on top of the focused colour in tint mode." },
          h("input", { type: "color", value: tintCol[0], onChange: function (e) { tintCol[1](e.target.value); }, style: { width: 44, height: 30, padding: 0, border: "1px solid " + COLOURS.line2, borderRadius: 6 } }),
          h("input", { type: "text", value: tintCol[0], onChange: function (e) { tintCol[1](e.target.value); }, style: Object.assign({}, styles.input, { width: 110 }) })
        ),
        h(Row, { label: "Tint mode opacity" },
          h("input", { type: "range", min: 0, max: 1, step: 0.05, value: tintOp[0],
            onChange: function (e) { tintOp[1](Number(e.target.value)); }, style: { width: 160 } }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate, minWidth: 32, textAlign: "right" } }, Math.round(tintOp[0] * 100) + "%")
        ),
        h(Row, { last: true, label: "Spotlight dim opacity", desc: "How dark everything else gets in spotlight mode." },
          h("input", { type: "range", min: 0, max: 1, step: 0.05, value: spotOp[0],
            onChange: function (e) { spotOp[1](Number(e.target.value)); }, style: { width: 160 } }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate, minWidth: 32, textAlign: "right" } }, Math.round(spotOp[0] * 100) + "%")
        )
      ),

      h(Section, { title: "Palette filtering" },
        h(Row, { label: "Skip finished colours", desc: "When a colour is fully stitched, jump past it in the palette filter." },
          h(Switch, { checked: skipDone[0], onChange: skipDone[1] })
        ),
        h(Row, { last: true, label: "Only show started colours", desc: "Restrict the palette filter to colours you've already begun." },
          h(Switch, { checked: onlyStarted[0], onChange: onlyStarted[1] })
        )
      ),

      h(Section, { title: "Session timer" },
        h(Row, { label: "End session after inactivity",
          desc: "If you stop stitching for this long the session is closed and saved. One controls how much of a break still counts as stitching time (below); this controls when the session itself ends." },
          h("select", { value: String(idleMin[0]), onChange: function (e) { idleMin[1](Number(e.target.value)); }, style: styles.input },
            h("option", { value: "5"  }, "5 minutes"),
            h("option", { value: "10" }, "10 minutes (default)"),
            h("option", { value: "15" }, "15 minutes"),
            h("option", { value: "30" }, "30 minutes"),
            h("option", { value: "0"  }, "Never auto-end")
          )
        ),
        h(Row, { label: "Session timing mode",
          desc: "Classic uses the original fixed break cap. Batch-friendly credits longer gaps when you mark a large run at once. Manual runs a true session timer until you pause, hide the tab, or the idle timeout ends the session." },
          h("select", { value: timingMode[0], onChange: function (e) { timingMode[1](e.target.value); }, style: styles.input },
            h("option", { value: "classic" }, "Classic"),
            h("option", { value: "batchAware" }, "Batch-friendly"),
            h("option", { value: "manual" }, "Manual timer")
          )
        ),
        h(Row, { last: true, label: "Count breaks as stitching for up to…",
          desc: "Used by Classic and Batch-friendly timing. Manual timer mode ignores this cap and instead counts the full visible, unpaused session." },
          h("div", { style: { display: "flex", alignItems: "center", gap: 8 } },
            h("select", { value: String(Math.min(600, Math.max(15, Number(gapCap[0]) || 90))), onChange: function (e) {
              var v = Number(e.target.value);
              gapCap[1](Math.min(600, Math.max(15, v)));
            }, style: styles.input },
              h("option", { value: "15"  }, "15 seconds"),
              h("option", { value: "30"  }, "30 seconds"),
              h("option", { value: "60"  }, "1 minute"),
              h("option", { value: "90"  }, "1 min 30 s (default)"),
              h("option", { value: "120" }, "2 minutes"),
              h("option", { value: "180" }, "3 minutes"),
              h("option", { value: "300" }, "5 minutes"),
              h("option", { value: "600" }, "10 minutes")
            ),
            (gapCap[0] !== 90) ? h("button", {
              onClick: function () { gapCap[1](90); },
              style: { fontSize: 12, padding: "3px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-secondary)", cursor: "pointer" }
            }, "Reset") : null
          )
        )
      ),

      h(Section, { title: "Your stitching style" },
        h(Row, { label: "How you stitch", desc: "Block fills small areas at a time · cross-country follows colour across the chart · freestyle is anything goes." },
          h(Segmented, { value: style[0], onChange: style[1], options: [
            { value: "block", label: "Block" }, { value: "crosscountry", label: "Cross-country" }, { value: "freestyle", label: "Freestyle" }, { value: "royal", label: "Royal" }
          ]})
        ),
        h(Row, { label: "Block shape", desc: "Width × height of the area you fill at a time." },
          h("select", { value: block[0], onChange: function (e) { block[1](e.target.value); }, style: styles.input },
            h("option", { value: "5x5" },   "5 × 5"),
            h("option", { value: "10x10" }, "10 × 10 (most common)"),
            h("option", { value: "15x15" }, "15 × 15"),
            h("option", { value: "20x20" }, "20 × 20")
          )
        ),
        h(Row, { last: true, label: "Where you start", desc: "The corner you typically begin a new pattern from." },
          h(Segmented, { value: corner[0], onChange: corner[1], options: [
            { value: "TL", label: "Top-left" }, { value: "TR", label: "Top-right" },
            { value: "C", label: "Centre" },
            { value: "BL", label: "Bottom-left" }, { value: "BR", label: "Bottom-right" }
          ]})
        )
      ),

      h(Section, { title: "Work area" },
        h(Row, { last: true, label: "Allow marking stitches in the margin",
          desc: "When working in a work area, let taps, drags, rectangles and Unpick area mark or unmark stitches in the faded margin around it. Margin stitches count towards overall pattern progress and sessions, not the current work area's counts or \"Mark all done\". You can also toggle this from the work area bar." },
          h(Switch, { checked: workAreaMarkMargin[0] === true, onChange: workAreaMarkMargin[1], "aria-label": "Allow marking stitches in the margin" })
        )
      ),

      h(Section, { title: "Compare snapshots" },
        h(Row, { last: true, label: "Automatic daily Compare snapshots", desc: "Off by default. Applies to every project on this device. When enabled, the first mark of a new stitching day saves a Compare snapshot (up to 60 automatic snapshots). Starts from today without filling missed days. Manual and Before pattern change snapshots, autosave and session recording continue independently." },
          h(Switch, { checked: autoSnapshots[0] === true, onChange: autoSnapshots[1], "aria-label": "Automatic daily Compare snapshots" })
        )
      ),

      h(Section, { title: "Counting" },
        // Half-stitch counting and undo-depth rows hidden — not wired yet.
        h(Row, { last: true, label: "Show parking markers", desc: "Small dots that remember where you parked each colour between sessions." },
          h(Switch, { checked: parking[0], onChange: parking[1] })
        )
      ),

      h(Section, { title: "Canvas display" },
        h(Row, { last: true, label: "Thread sheen", desc: "Adds a subtle specular highlight to pattern squares to better suggest how thread catches light." },
          h(Switch, { checked: trackerSheen[0], onChange: trackerSheen[1] })
        )
      ),

      h(Section, { title: "Phones and small screens" },
        h(Row, { label: "Tuck the top bar away while stitching on a phone", desc: "On a phone the Tracker opens with the top bar and progress strip hidden, so the chart gets the screen; a thin progress line and an Exit focus button stay. Off keeps them showing. Tablets and computers are not affected." },
          h(Switch, { checked: focusPhone[0] !== false, onChange: focusPhone[1], "aria-label": "Tuck the top bar away while stitching on a phone" })
        ),
        h(Row, { label: "Keep the screen on while stitching", desc: "Automatic keeps a phone or tablet screen lit from your first mark, and lets it sleep after 15 minutes without one. Always does this on any device, from the moment the Tracker opens. Never leaves it to your device. Not every browser can do this." },
          h(Segmented, { value: wakeLock[0] === true || wakeLock[0] === "always" ? "always" : (wakeLock[0] === "never" ? "never" : "auto"), onChange: wakeLock[1], options: [
            { value: "auto",   label: "Automatic" },
            { value: "always", label: "Always" },
            { value: "never",  label: "Never" }
          ] })
        ),
        h(Row, { last: true, label: "Controls side", desc: "Which side of the chart the Mark, Nav and Undo buttons sit on. Left suits left-handed stitching; the chart then makes room for them." },
          h(Segmented, { value: handed[0] === "left" ? "left" : "right", onChange: handed[1], options: [
            { value: "right", label: "Right" },
            { value: "left",  label: "Left" }
          ] })
        )
      ),

      h(Section, { title: "Streaks, goals and celebrations" },
        h(Row, { label: "Show streaks and goals", desc: "The streak cards, the goal bars and goal settings, and the messages when a goal or a milestone is reached, in the Tracker, on the Stats pages and in what you share. Off keeps every figure and chart; nothing is ever counted against you for a day or a week off." },
          h(Switch, { checked: showMotivation[0] === true, onChange: showMotivation[1], "aria-label": "Show streaks and goals" })
        ),
        h(Row, { last: true, label: "Show the daily streak too", desc: "Streaks count weeks in a row by default, so a few days off cost nothing. Turn this on to see days in a row as well." },
          h(Switch, { "aria-label": "Show the daily streak too", checked: showMotivation[0] === true && showDaily[0] === true, onChange: function (v) { showDaily[1](v); if (v && showMotivation[0] !== true) showMotivation[1](true); } })
        )
      ),

      h(Section, { title: "Feedback" },
        h(Row, { label: "Celebrate when a pattern is finished", desc: "Plays a confetti animation and a celebratory toast at 100%." },
          h(Switch, { checked: celebrate[0], onChange: celebrate[1] })
        ),
        h(Row, { last: true, label: "Drag to mark stitches",
          desc: "Click-and-drag across the chart to mark a run of stitches in one motion; on a touch screen, rest one finger on a stitch and then drag (a quick swipe scrolls instead). Long-press a cell, then tap the opposite corner to fill a rectangle. Turn off to fall back to plain tap-to-mark." },
          h(Switch, { checked: dragMark[0], onChange: dragMark[1] })
        )
      ),

      h(Section, { title: "Statistics" },
        h(Row, { label: "Day ends at", desc: "Late-night stitching counts for the previous day until this hour." },
          h("select", { value: dayEnd[0] == null ? 0 : dayEnd[0], style: styles.input, "aria-label": "Day ends at",
            onChange: function (e) { dayEnd[1](parseInt(e.target.value, 10) || 0); } },
            [0, 1, 2, 3, 4, 5].map(function (n) { return h("option", { key: n, value: n }, n === 0 ? "Midnight" : n + ":00 AM"); })
          )
        ),
        h(Row, { last: true, label: "Marking a whole colour or a large rectangle done counts as",
          desc: "Catch-up raises your progress but is left out of today's count, your pace, your goals and your streak, so catching up from paper does not inflate them." },
          h(Segmented, { value: markAllAs[0], onChange: markAllAs[1], options: [
            { value: "ask",     label: "Ask me" },
            { value: "catchup", label: "Catch-up" },
            { value: "today",   label: "Today's stitching" }
          ]})
        )
      )
    );
  }

  // --------------------------------------------------------------------
  // STASH MANAGER
  // --------------------------------------------------------------------
  function ManagerPanel() {
    var brand = usePref("stashDefaultBrand", "dmc");
    var lowStock = usePref("stashLowStockThreshold", 1);
    var strands = usePref("stitchStrandsUsed", 2);
    var waste = usePref("stitchWasteFactor", 15);
    var sort = usePref("patternsDefaultSort", "updatedDesc");
    var filter = usePref("patternsDefaultFilter", "all");
    var skeinPrice = usePref("skeinPriceDefault", 0.95);
    var detailGrid = usePref("managerDetailGrid", false);

    return h("div", null,
      h(PageHeader, { title: "Stash Manager",
        subtitle: "Defaults for your thread inventory and pattern library." }),

      h(Section, { title: "Stash defaults" },
        h(Row, { label: "Default thread brand", desc: "Used when adding new threads or browsing the conversion picker." },
          h(Segmented, { value: brand[0], onChange: brand[1], options: [
            { value: "DMC", label: "DMC" }, { value: "Anchor", label: "Anchor" }, { value: "both", label: "Both" }
          ]})
        ),
        h(Row, { last: true, label: "Warn me when a thread runs low", desc: "A thread is running low when you have less than this, counting an opened skein as \u00BE, \u00BD or \u00BC. A thread's own Keep at least value, set in Thread Stash, replaces this one." },
          h("input", { type: "number", inputMode: "decimal", min: 0, max: 20, step: 0.25, value: lowStock[0],
            onChange: function (e) { lowStock[1](Math.max(0, parseFloat(e.target.value) || 0)); },
            style: Object.assign({}, styles.input, { width: 70 }) }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate2 } }, lowStock[0] === 1 ? "skein" : "skeins")
        )
      ),

      h(Section, { title: "Skein calculations" },
        h(Row, { label: "Strands used per stitch", desc: "Most cross stitch uses 2 strands on 14- or 16-count Aida." },
          h("input", { type: "number", inputMode: "numeric", min: 1, max: 6, value: strands[0],
            onChange: function (e) { strands[1](Math.max(1, Math.min(6, parseInt(e.target.value, 10) || 2))); },
            style: Object.assign({}, styles.input, { width: 70 }) })
        ),
        h(Row, { label: "Waste allowance", desc: "Extra thread added to estimates to cover starts, ends and unpicks." },
          h("input", { type: "range", min: 0, max: 50, value: Math.round(waste[0] * 100), onChange: function (e) { waste[1](parseInt(e.target.value, 10) / 100); }, style: { width: 140 } }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate, width: 38, textAlign: "right" } }, Math.round(waste[0] * 100) + "%")
        ),
        h(Row, { last: true, label: "Default skein price", desc: "Used to estimate thread cost. Currency follows your Regional setting." },
          h("input", { type: "number", inputMode: "decimal", min: 0, max: 50, step: 0.05, value: skeinPrice[0],
            onChange: function (e) { skeinPrice[1](parseFloat(e.target.value) || 0); },
            style: Object.assign({}, styles.input, { width: 90 }) })
        )
      ),

      h(Section, { title: "Pattern library" },
        h(Row, { label: "Sort patterns by", desc: "How the Patterns list is ordered when you open the Stash Manager." },
          h("select", { value: sort[0], onChange: function (e) { sort[1](e.target.value); }, style: styles.input },
            h("option", { value: "date_desc" }, "Recently updated"),
            h("option", { value: "date_asc" }, "Oldest first"),
            h("option", { value: "title_asc" }, "Title (A ? Z)"),
            h("option", { value: "designer_asc" }, "Designer (A ? Z)"),
            h("option", { value: "status" }, "Status")
          )
        ),
        h(Row, { label: "Show by default", desc: "Which patterns the library opens with." },
          h("select", { value: filter[0], onChange: function (e) { filter[1](e.target.value); }, style: styles.input },
            h("option", { value: "all" }, "All patterns"),
            h("option", { value: "wishlist" }, "Wishlist"),
            h("option", { value: "owned" }, "Owned"),
            h("option", { value: "inprogress" }, "In progress"),
            h("option", { value: "completed" }, "Completed")
          )
        ),
        // Detailed thread grid toggle hidden — old denser view not implemented.
        null
      )
    );
  }

  // --------------------------------------------------------------------
  // PREVIEW & DISPLAY
  // --------------------------------------------------------------------
  function PreviewPanel() {
    var lvl = usePref("preferredPreviewLevel", "level2");
    var fab = usePref("fabricColour", "#F5F0E6");
    var grid = usePref("gridOverlayEnabled", false);
    var split = usePref("splitPaneEnabled", false);
    var mockup = usePref("preferredMockupType", "hoop");
    var hoop = usePref("preferredHoopStyle", "light-maple");
    var frame = usePref("preferredFrameStyle", "slim-black");
    var mountCol = usePref("preferredMountColour", "#FFFFFF");

    return h("div", null,
      h(PageHeader, { title: "Preview & display",
        subtitle: "How patterns look when you open them. Per-pattern overrides still take precedence." }),

      h(Section, { title: "Default preview" },
        h(Row, { label: "Preview detail level", desc: "Level 1 is the bare chart; Level 4 shows your work in a hoop or frame." },
          h("select", { value: lvl[0], onChange: function (e) { lvl[1](e.target.value); }, style: styles.input },
            h("option", { value: "level1" }, "Level 1 — Chart only"),
            h("option", { value: "level2" }, "Level 2 — Standard preview"),
            h("option", { value: "level3" }, "Level 3 — Realistic fabric"),
            h("option", { value: "level4" }, "Level 4 — Hoop or frame")
          )
        ),
        h(Row, { label: "Default fabric colour", desc: "Used as the chart background and behind realistic previews." },
          h("input", { type: "color", value: fab[0], onChange: function (e) { fab[1](e.target.value); }, style: { width: 44, height: 30, padding: 0, border: "1px solid " + COLOURS.line2, borderRadius: 6 } }),
          h("input", { type: "text", value: fab[0], onChange: function (e) { fab[1](e.target.value); }, style: Object.assign({}, styles.input, { width: 110 }) })
        ),
        h(Row, { last: true, label: "Show grid overlay by default", desc: "Adds 10-stitch grid lines to the chart." },
          h(Switch, { checked: grid[0], onChange: grid[1] })
        )
      ),

      h(Section, { title: "Hoop & frame mockups" },
        h(Row, { label: "Default mockup type" },
          h(Segmented, { value: mockup[0], onChange: mockup[1], options: [
            { value: "hoop", label: "Hoop" }, { value: "frame", label: "Frame" }
          ]})
        ),
        h(Row, { label: "Hoop finish" },
          h("select", { value: hoop[0], onChange: function (e) { hoop[1](e.target.value); }, style: styles.input },
            h("option", { value: "light-maple" }, "Light maple"),
            h("option", { value: "dark-walnut" }, "Dark walnut"),
            h("option", { value: "white" }, "White")
          )
        ),
        h(Row, { label: "Frame style" },
          h("select", { value: frame[0], onChange: function (e) { frame[1](e.target.value); }, style: styles.input },
            h("option", { value: "slim-black" }, "Slim black"),
            h("option", { value: "wide-gold" }, "Wide gold"),
            h("option", { value: "natural-wood" }, "Natural wood")
          )
        ),
        h(Row, { last: true, label: "Mount colour" },
          h("input", { type: "color", value: mountCol[0], onChange: function (e) { mountCol[1](e.target.value); }, style: { width: 44, height: 30, padding: 0, border: "1px solid " + COLOURS.line2, borderRadius: 6 } })
        )
      ),

      h(Section, { title: "Layout" },
        h(Row, { last: true, label: "Open patterns in split-pane view", desc: "Shows the chart on the left and a live preview on the right." },
          h(Switch, { checked: split[0], onChange: split[1] })
        )
      )
    );
  }

  // --------------------------------------------------------------------
  // PDF EXPORT
  // --------------------------------------------------------------------
  function PdfPanel() {
    var preset = usePref("exportPreset", "patternKeeper");
    var pageSize = usePref("exportPageSize", "auto");
    var marg = usePref("exportMarginsMm", 12);
    var spp = usePref("exportStitchesPerPage", "medium");
    var bw = usePref("exportChartModeBw", true);
    var col = usePref("exportChartModeColour", true);
    var ovl = usePref("exportOverlap", true);
    var cov = usePref("exportIncludeCover", true);
    var info = usePref("exportIncludeInfo", true);
    var idx = usePref("exportIncludeIndex", true);
    var mini = usePref("exportMiniLegend", true);
    var gridInt = usePref("exportGridInterval", 10);
    var centreMarks = usePref("exportCentreMarks", true);

    return h("div", null,
      h(PageHeader, { title: "PDF export",
        subtitle: "Default settings used when exporting a pattern. You can still change anything per export." }),

      h(Section, { title: "Preset & paper" },
        h(Row, { label: "Preset", desc: "“Pattern Keeper compatible” is best for the popular tracking app on phones and tablets." },
          h("select", { value: preset[0], onChange: function (e) { preset[1](e.target.value); }, style: styles.input },
            h("option", { value: "patternKeeper" }, "Pattern Keeper compatible"),
            h("option", { value: "homePrinting" }, "Home printing")
          )
        ),
        h(Row, { label: "Page size" },
          h(Segmented, { value: pageSize[0], onChange: pageSize[1], options: [
            { value: "auto", label: "Auto" }, { value: "a4", label: "A4" }, { value: "letter", label: "US Letter" }
          ]})
        ),
        h(Row, { label: "Page margins", desc: "Distance between the chart and the edge of the page." },
          h("input", { type: "number", inputMode: "numeric", min: 0, max: 50, value: marg[0], onChange: function (e) { marg[1](Math.max(0, parseInt(e.target.value, 10) || 0)); }, style: Object.assign({}, styles.input, { width: 70 }) }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate2 } }, "mm")
        ),
        h(Row, { last: true, label: "Stitches per page" },
          h(Segmented, { value: spp[0], onChange: spp[1], options: [
            { value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }
          ]})
        )
      ),

      h(Section, { title: "Chart" },
        h(Row, { label: "Black & white chart" }, h(Switch, { checked: bw[0], onChange: bw[1] })),
        h(Row, { label: "Colour chart" }, h(Switch, { checked: col[0], onChange: col[1] })),
        h(Row, { label: "Show grid lines every…", desc: "Heavier grid lines every N stitches make counting easier." },
          h("input", { type: "number", inputMode: "numeric", min: 2, max: 50, value: gridInt[0], onChange: function (e) { gridInt[1](Math.max(2, parseInt(e.target.value, 10) || 10)); }, style: Object.assign({}, styles.input, { width: 70 }) }),
          h("span", { style: { fontSize: 12, color: COLOURS.slate2 } }, "stitches")
        ),
        h(Row, { label: "Centre marks", desc: "Small triangles on each axis showing the chart's centre." }, h(Switch, { checked: centreMarks[0], onChange: centreMarks[1] })),
        h(Row, { last: true, label: "Overlap pages", desc: "Repeats a few stitches on each page so you can line them up." }, h(Switch, { checked: ovl[0], onChange: ovl[1] }))
      ),

      h(Section, { title: "Pages to include" },
        h(Row, { label: "Cover page" }, h(Switch, { checked: cov[0], onChange: cov[1] })),
        h(Row, { label: "Project information page" }, h(Switch, { checked: info[0], onChange: info[1] })),
        h(Row, { label: "Page index map" }, h(Switch, { checked: idx[0], onChange: idx[1] })),
        h(Row, { last: true, label: "Mini legend on every chart page" }, h(Switch, { checked: mini[0], onChange: mini[1] }))
      )
    );
  }

  // --------------------------------------------------------------------
  // ACCESSIBILITY
  // --------------------------------------------------------------------
  function AccessibilityPanel() {
    var fs = usePref("a11yFontScale", "m");
    var hc = usePref("a11yHighContrast", false);
    var rm = usePref("a11yReducedMotion", false);
    var cb = usePref("a11yColourBlindAid", "off");
    var symOnly = usePref("a11ySymbolOnly", false);
    var dark = usePref("a11yDarkMode", "system");

    return h("div", null,
      h(PageHeader, { title: "Accessibility",
        subtitle: "Make the app more comfortable to use. Changes apply straight away." }),

      h(Section, { title: "Reading & contrast" },
        h(Row, { label: "Text size", desc: "Scales every label, button and menu in the app." },
          h(Segmented, { value: fs[0], onChange: fs[1], options: [
            { value: "s", label: "Small" }, { value: "m", label: "Medium" },
            { value: "l", label: "Large" }, { value: "xl", label: "Extra large" }
          ]})
        ),
        h(Row, { label: "High contrast", desc: "Uses stronger borders and bolder text colours." },
          h(Switch, { checked: hc[0], onChange: hc[1] })
        ),
        h(Row, { last: true, label: "Appearance", desc: "Override your system light/dark setting." },
          h(Segmented, { value: dark[0], onChange: dark[1], options: [
            { value: "system", label: "Use system" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }
          ]})
        )
      ),

      h(Section, { title: "Motion & colour" },
        // Colour-blind aid hidden — colour-shift logic not wired yet.
        h(Row, { label: "Reduce motion", desc: "Turns off slide and fade animations and the completion confetti." },
          h(Switch, { checked: rm[0], onChange: rm[1] })
        ),
        h(Row, { last: true, label: "Show symbols, not colours, by default", desc: "Some stitchers find symbols easier to follow than colour swatches." },
          h(Switch, { checked: symOnly[0], onChange: symOnly[1] })
        )
      )
    );
  }

  // --------------------------------------------------------------------
  // NOTIFICATIONS
  // --------------------------------------------------------------------
  function NotificationsPanel() {
    var on = usePref("toastsEnabled", true);
    var sound = usePref("notifSound", false);
    var haptic = usePref("notifHaptic", true);
    var milestones = usePref("notifMilestones", true);
    var lowStockNotify = usePref("notifLowStock", true);
    var maxToasts = usePref("toastMaxVisible", 3);

    return h("div", null,
      h(PageHeader, { title: "Notifications",
        subtitle: "Control the small messages and sounds the app uses to keep you informed." }),

      h(Section, { title: "Toast notifications" },
        h(Row, { label: "Show toast notifications", desc: "Brief messages that pop up at the bottom of the screen, e.g. ‘Pattern saved’." },
          h(Switch, { checked: on[0], onChange: on[1] })
        ),
        h(Row, { last: true, label: "How many to show at once" },
          h("input", { type: "number", inputMode: "numeric", min: 1, max: 6, value: maxToasts[0],
            onChange: function (e) { maxToasts[1](Math.max(1, Math.min(6, parseInt(e.target.value, 10) || 3))); },
            style: Object.assign({}, styles.input, { width: 70 }) })
        )
      ),

      h(Section, { title: "Milestones & alerts" },
        h(Row, { label: "Celebrate milestones", desc: "Shows toast messages at 25%, 50%, 75% and when you finish a pattern." },
          h(Switch, { checked: milestones[0], onChange: milestones[1] })
        ),
        h(Row, { last: true, label: "Low-stock alerts", desc: "Show a notice when threads in your stash drop below the warning level." },
          h(Switch, { checked: lowStockNotify[0], onChange: lowStockNotify[1] })
        )
      ),

      // Sound & touch section hidden — audio/haptic feedback not wired yet.
      null
    );
  }

  // --------------------------------------------------------------------
  // REGIONAL & UNITS
  // --------------------------------------------------------------------
  function RegionalPanel() {
    var cur = usePref("currency", "GBP");
    var lenUnit = usePref("threadLengthUnit", "in");
    // Measurement units (P2-2): null means "by locale" (imperial for US
    // English only), shown as the locale's choice until the user picks one.
    var unitsPref = usePref("units", null);
    var unitsShown = unitsPref[0] === "metric" || unitsPref[0] === "imperial" ? unitsPref[0]
      : (typeof window.preferredUnits === "function" ? window.preferredUnits()
        : (/^en-US\b/i.test((typeof navigator !== "undefined" && navigator.language) || "") ? "imperial" : "metric"));
    var skeinPrice = usePref("skeinPriceDefault", 0.95);

    return h("div", null,
      h(PageHeader, { title: "Regional & units",
        subtitle: "Currency and measurement units used throughout the app." }),

      h(Section, { title: "Currency" },
        h(Row, { label: "Currency", desc: "Used for thread cost estimates and the stash value summary." },
          h(Segmented, { value: cur[0], onChange: cur[1], options: [
            { value: "GBP", label: "£ GBP" }, { value: "USD", label: "$ USD" }, { value: "EUR", label: "€ EUR" }, { value: "CAD", label: "$ CAD" }, { value: "AUD", label: "$ AUD" }
          ]})
        ),
        h(Row, { last: true, label: "Default skein price", desc: "Cost of a single skein in the currency above." },
          h("input", { type: "number", inputMode: "decimal", min: 0, max: 50, step: 0.05, value: skeinPrice[0],
            onChange: function (e) { skeinPrice[1](parseFloat(e.target.value) || 0); },
            style: Object.assign({}, styles.input, { width: 100 }) })
        )
      ),

      h(Section, { title: "Measurements" },
        h(Row, { label: "Thread length", desc: "Used wherever the app shows how much thread you'll need." },
          h(Segmented, { value: lenUnit[0], onChange: lenUnit[1], options: [
            { value: "in", label: "Inches" }, { value: "cm", label: "Centimetres" }
          ]})
        ),
        h(Row, { last: true, label: "Fabric sizes", desc: "Finished and cut sizes show in both units; this one comes first." },
          h(Segmented, { value: unitsShown, onChange: unitsPref[1], options: [
            { value: "metric", label: "Centimetres" }, { value: "imperial", label: "Inches" }
          ]})
        )
      )
    );
  }

  // --------------------------------------------------------------------
  // SYNC, BACKUP & DATA
  // --------------------------------------------------------------------
  function DataPanel() {
    var autosync = usePref("autoSyncEnabled", true);
    var autoLib = usePref("autoLibraryLink", true);
    var includeStash = usePref("sync.includeStash", true);
    var includePrefs = usePref("sync.includePrefs", false);
    var includePalettes = usePref("sync.includePalettes", true);
    var includeSourceImages = usePref("sync.includeSourceImages", false);
    var conflictBehaviour = usePref("sync.conflictBehaviour", "auto-merge-safe");
    var pollInterval = usePref("sync.pollIntervalSec", 60);
    var defaultConflictAction = usePref("sync.defaultConflictAction", "ask");
    var advancedOpen = useState(false);

    // Encryption state. The toggle is mirrored from SyncEngine, not from
    // UserPrefs, because SyncEngine owns the localStorage flag and the
    // module-scoped session passphrase. We re-poll on cs:syncStatusChanged
    // so flipping the toggle from another tab updates this one.
    function _encStatus() {
      try {
        return (window.SyncEngine && window.SyncEngine.getEncryptionStatus)
          ? window.SyncEngine.getEncryptionStatus()
          : { available: false, enabled: false, hasPassphrase: false };
      } catch (_) { return { available: false, enabled: false, hasPassphrase: false }; }
    }
    var encStatus = useState(_encStatus);
    var encDraft = useState("");
    var encDraft2 = useState("");
    var encMsg = useState(null);

    // Live sync status for the folder section. We poll on focus + on
    // cs:syncStatusChanged so the panel stays accurate without re-rendering
    // the whole modal.
    var syncStatus = useState(function () {
      try { return (window.SyncEngine && window.SyncEngine.getSyncStatus) ? window.SyncEngine.getSyncStatus() : null; }
      catch (_) { return null; }
    });
    var deviceNameDraft = useState(function () {
      try { return (window.SyncEngine && window.SyncEngine.getDeviceName) ? (window.SyncEngine.getDeviceName() || "") : ""; }
      catch (_) { return ""; }
    });
    var importReminder = useState(function () {
      try { return !(window.SyncEngine && window.SyncEngine.isImportReminderEnabled) || window.SyncEngine.isImportReminderEnabled(); }
      catch (_) { return true; }
    });

    useEffect(function () {
      function refresh() {
        try {
          if (window.SyncEngine && window.SyncEngine.getSyncStatus) syncStatus[1](window.SyncEngine.getSyncStatus());
        } catch (_) {}
        encStatus[1](_encStatus());
      }
      window.addEventListener("cs:syncStatusChanged", refresh);
      window.addEventListener("focus", refresh);
      return function () {
        window.removeEventListener("cs:syncStatusChanged", refresh);
        window.removeEventListener("focus", refresh);
      };
    }, []);

    var msg = useState(null);
    var busy = useState(false);
    var fileRef = React.useRef ? React.useRef(null) : null;
    if (!fileRef) fileRef = { current: null };

    function notify(text, kind) {
      msg[1]({ kind: kind || "ok", text: text });
      try {
        window.dispatchEvent(new CustomEvent("cs:syncStatusChanged"));
      } catch (_) {}
    }

    // Encryption handlers. Each notifies via the encMsg slot (separate
    // from the panel-wide msg so other actions don't clobber it). After
    // any state change we dispatch cs:syncStatusChanged so peer tabs
    // also re-poll their encStatus.
    function encEnable() {
      var p1 = String(encDraft[0] || "");
      var p2 = String(encDraft2[0] || "");
      if (p1.length < 8) { encMsg[1]({ kind: "err", text: "Passphrase must be at least 8 characters." }); return; }
      if (p1 !== p2) { encMsg[1]({ kind: "err", text: "The two passphrases don't match." }); return; }
      try {
        window.SyncEngine.setEncryptionPassphrase(p1);
        window.SyncEngine.setEncryptionEnabled(true);
        encDraft[1](""); encDraft2[1]("");
        encStatus[1](_encStatus());
        encMsg[1]({ kind: "ok", text: "Encryption enabled. Sync files written from now on will be encrypted." });
        try { window.dispatchEvent(new CustomEvent("cs:syncStatusChanged")); } catch (_) {}
      } catch (e) {
        encMsg[1]({ kind: "err", text: "Could not enable encryption: " + ((e && e.message) || e) });
      }
    }
    function encUnlock() {
      var p1 = String(encDraft[0] || "");
      if (p1.length < 1) { encMsg[1]({ kind: "err", text: "Enter your passphrase." }); return; }
      try {
        window.SyncEngine.setEncryptionPassphrase(p1);
        encDraft[1](""); encDraft2[1]("");
        encStatus[1](_encStatus());
        encMsg[1]({ kind: "ok", text: "Unlocked for this session." });
        try { window.dispatchEvent(new CustomEvent("cs:syncStatusChanged")); } catch (_) {}
      } catch (e) {
        encMsg[1]({ kind: "err", text: "Could not unlock: " + ((e && e.message) || e) });
      }
    }
    function encLock() {
      try {
        window.SyncEngine.clearEncryptionPassphrase();
        encStatus[1](_encStatus());
        encMsg[1]({ kind: "ok", text: "Locked. The passphrase will be needed again to read or write encrypted sync files." });
        try { window.dispatchEvent(new CustomEvent("cs:syncStatusChanged")); } catch (_) {}
      } catch (_) {}
    }
    function encDisable() {
      window.ConfirmDialog.show({
        title: "Turn off sync encryption?",
        message: "New sync files will be written in plain text. Existing encrypted files won't decrypt without the passphrase.",
        confirmLabel: "Turn off"
      }).then(function (ok) {
        if (!ok) return;
        try {
          window.SyncEngine.setEncryptionEnabled(false);
          window.SyncEngine.clearEncryptionPassphrase();
          encStatus[1](_encStatus());
          encMsg[1]({ kind: "ok", text: "Encryption turned off." });
          try { window.dispatchEvent(new CustomEvent("cs:syncStatusChanged")); } catch (_) {}
        } catch (_) {}
      });
    }

    function chooseSyncFolder() {
      if (typeof window.showDirectoryPicker !== "function") {
        notify((window.Platform ? window.Platform.folderSyncUnavailableMessage() : 'Folder watching needs a Chromium-based browser (Chrome, Edge, Brave, Opera).'), "err");
        return;
      }
      if (!window.SyncEngine) { notify("Sync engine not available on this page.", "err"); return; }
      window.showDirectoryPicker({ mode: "readwrite" }).then(function (handle) {
        return window.SyncEngine.setWatchDirectory(handle).then(function () {
          notify("Sync folder set: " + (handle.name || "folder"));
          syncStatus[1](window.SyncEngine.getSyncStatus());
        });
      }).catch(function (err) {
        if (err && err.name !== "AbortError") notify("Could not set sync folder: " + (err.message || err), "err");
      });
    }
    function disconnectFolder() {
      if (!window.SyncEngine) return;
      window.ConfirmDialog.show({
        title: "Disconnect sync folder?",
        message: "Stop watching the sync folder? Your patterns stay where they are.",
        confirmLabel: "Disconnect"
      }).then(function (ok) {
        if (!ok) return;
        window.SyncEngine.clearWatchDirectory().then(function () {
          notify("Sync folder disconnected.");
          syncStatus[1](window.SyncEngine.getSyncStatus());
        });
      });
    }
    function saveDeviceName() {
      if (!window.SyncEngine) return;
      var trimmed = (deviceNameDraft[0] || "").trim().slice(0, 60);
      window.SyncEngine.setDeviceName(trimmed);
      syncStatus[1](window.SyncEngine.getSyncStatus());
      notify("Device name saved.");
    }

    function downloadBackup() {
      if (!window.BackupRestore || typeof window.BackupRestore.downloadBackup !== "function") {
        msg[1]({ kind: "err", text: "Backup isn't available on this page." });
        return;
      }
      busy[1](true); msg[1](null);
      window.BackupRestore.downloadBackup().then(function () {
        busy[1](false);
        msg[1]({ kind: "ok", text: "Backup download requested. Check that the file was saved and keep it somewhere safe." });
      }).catch(function (e) {
        busy[1](false);
        msg[1]({ kind: "err", text: e && e.message ? e.message : "Could not download the backup." });
      });
    }

    function pickRestoreFile(ev) {
      var f = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!f) return;
      if (!window.BackupRestore || typeof window.BackupRestore.restoreBackup !== "function") {
        msg[1]({ kind: "err", text: "Restore isn't available on this page." });
        return;
      }
      window.ConfirmDialog.show({
        title: "Restore from backup?",
        message: "The archive is validated before import. Existing projects are retained; identical records are skipped and conflicting identifiers stop the import. Portable settings in this file replace your current choices. Legacy files may omit attachments. Continue?",
        confirmLabel: "Restore",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        busy[1](true); msg[1](null);
        window.BackupRestore.restoreBackup(f).then(function (result) {
          busy[1](false);
          msg[1]({ kind: "ok", text: result.unchanged ? "Backup already present; nothing changed." : "Backup restored. Reloading…" });
          if (result.requiresReload) window.location.reload();
        }).catch(function (e) {
          busy[1](false);
          msg[1]({ kind: "err", text: e && e.message ? e.message : "Could not restore the backup." });
        });
      });
    }

    // Deleting every pattern used to be a bare
    // `indexedDB.deleteDatabase("CrossStitchDB")`, which looked like it worked
    // and then let the patterns come straight back:
    //   • it wrote no tombstones, so a connected sync folder re-imported every
    //     deleted pattern on its next tick;
    //   • it left ProjectStorage's session-delete guard empty, so an autosave
    //     already in flight in the Creator/Tracker wrote the open project back
    //     into the freshly recreated database seconds later;
    //   • it fired no cs:projectsChanged, so the Home grid, pattern library and
    //     header switcher all carried on listing the patterns — the modal said
    //     "deleted", the app said otherwise;
    //   • it left the auto-synced Manager library entries pointing at the now
    //     missing projects;
    //   • and deleteDatabase fires `blocked` (not error) when another tab holds
    //     a connection open, so with no onblocked handler nothing happened at
    //     all and no message was ever shown.
    // ProjectStorage.clearAllProjects({ tombstone: true }) is the same code path
    // as a per-pattern delete, so the first four are handled there — and the
    // last one goes away with deleteDatabase itself.
    function clearProjects() {
      window.ConfirmDialog.show({
        title: "Delete every pattern?",
        message: "This will delete EVERY pattern saved in this browser. Stash and settings will be kept. Are you sure?",
        confirmLabel: "Delete patterns",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        if (window.ProjectStorage && typeof window.ProjectStorage.clearAllProjects === "function") {
          busy[1](true); msg[1](null);
          window.ProjectStorage.clearAllProjects({ tombstone: true }).then(function (n) {
            busy[1](false);
            msg[1]({ kind: "ok", text: n === 0
              ? "There were no patterns left to delete."
              : ("Deleted " + n + " pattern" + (n === 1 ? "" : "s") + ".") });
          }).catch(function (e) {
            busy[1](false);
            msg[1]({ kind: "err", text: (e && e.message) || "Could not delete your patterns." });
          });
          return;
        }
        // Fallback for a page without ProjectStorage loaded.
        deleteWholeDatabase("CrossStitchDB",
          "All patterns deleted. Reload the page to start fresh.",
          "Could not clear the project database.");
      });
    }

    function clearStash() {
      window.ConfirmDialog.show({
        title: "Delete stash and pattern library?",
        message: "This will delete your entire thread stash and pattern library. Patterns saved in the Creator are kept. Are you sure?",
        confirmLabel: "Delete stash",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        deleteWholeDatabase("stitch_manager_db",
          "Stash cleared.",
          "Could not clear the stash database.",
          function () {
            // Manager, Home and the stats pages all listen for these, so the
            // emptied stash and pattern library show up without a reload.
            try { window.dispatchEvent(new CustomEvent("cs:stashChanged")); } catch (_) {}
            try { window.dispatchEvent(new CustomEvent("cs:patternsChanged")); } catch (_) {}
          });
      });
    }

    // deleteDatabase resolves in three ways, and `blocked` is the one that bit
    // us: it fires instead of success/error when another connection is still
    // open, and the request then just sits there. Surface it rather than
    // leaving the user staring at an unchanged screen.
    function deleteWholeDatabase(name, okText, errText, onDone) {
      try {
        busy[1](true); msg[1](null);
        var req = indexedDB.deleteDatabase(name);
        req.onsuccess = function () {
          busy[1](false);
          if (onDone) { try { onDone(); } catch (_) {} }
          msg[1]({ kind: "ok", text: okText });
        };
        req.onerror = function () { busy[1](false); msg[1]({ kind: "err", text: errText }); };
        req.onblocked = function () {
          busy[1](false);
          msg[1]({ kind: "err", text: "Another tab of this app is still using the data. Close the other tabs and try again." });
        };
      } catch (e) {
        busy[1](false);
        msg[1]({ kind: "err", text: (e && e.message) || "Could not clear the database." });
      }
    }

    var st = syncStatus[0] || {};
    var hasFolder = !!st.hasWatchDir;
    var folderSupported = (typeof window.showDirectoryPicker === "function");
    // On iOS there is no browser that can do folder watching — every browser
    // there is WebKit — so telling the user to install Chrome is advice they
    // cannot act on. They get the file workflow instead.
    var isIOSDevice = !!(window.Platform && window.Platform.isIOS());
    var folderUnsupportedDesc = (window.Platform ? window.Platform.folderSyncUnavailableMessage() : "Folder watching needs a Chromium-based browser (Chrome, Edge, Brave, Opera).");
    var folderName = hasFolder ? "Sync folder" : "Not connected";
    var lastExport = st.lastExportAt ? new Date(st.lastExportAt).toLocaleString('en-GB') : "Never";
    var lastImport = st.lastImportAt ? new Date(st.lastImportAt).toLocaleString('en-GB') : "Never";
    var currentAutoSync = (window.SyncEngine && typeof window.SyncEngine.isAutoSyncEnabled === "function")
      ? window.SyncEngine.isAutoSyncEnabled()
      : autosync[0];

    return h("div", null,
      h(PageHeader, { title: "Sync, backup & data",
        subtitle: "Move your patterns and stash between devices, or keep a safety copy of everything." }),

      window.SyncRelay ? (function () {
        var relay = window.SyncRelay.getStatus();
        var fmt = function (iso) { return iso ? new Date(iso).toLocaleString('en-GB') : "Not yet"; };
        return h(Section, { title: "Sync by pairing" },
          h(Row, { label: relay.paired ? "Paired" : "Pair your devices",
            desc: relay.paired
              ? relay.message + " Last sent: " + fmt(relay.lastUploadAt) + ". Last received: " + fmt(relay.lastDownloadAt) + "."
              : "Keep this device and your others in step automatically, with no folder or account. Show a code on one device and scan or type it on the other. Your projects are encrypted on this device before they leave it; the stitchx sync relay only passes them on and cannot read them." },
            relay.paired
              ? h("div", { style: { display: "flex", gap: 6, flexWrap: "wrap" } },
                  relay.state === "identity-clash"
                    ? h("button", { style: styles.btnPrimary, onClick: function () { window.SyncRelay.fixIdentity(); } }, "Give this browser its own identity")
                    : h("button", { style: styles.btn, onClick: function () { window.SyncRelay.syncNow(); } }, "Sync now"),
                  h("button", { style: styles.btnDanger, onClick: function () {
                    if (!window.confirm("Unpair this device? It stops syncing and its copy is removed from the relay. Projects on this device stay here, and your other devices keep syncing.")) return;
                    window.SyncRelay.unpair().then(function () { notify("This device is no longer paired."); });
                  } }, "Unpair")
                )
              : null
          ),
          h(Row, { label: relay.paired ? "Add another device" : "Start on this device",
            desc: relay.paired
              ? "Show a code to pair a phone, tablet or computer with this one."
              : "Shows a code for your other device. It works for 10 minutes." },
            h("button", { style: relay.paired ? styles.btn : styles.btnPrimary, onClick: function () { if (window.SyncRelayDialogs) window.SyncRelayDialogs.showCode(); } }, "Show a pairing code")
          ),
          h(Row, { label: "Join from another device",
            desc: relay.paired
              ? "Entering a code from a different pairing moves this device to it."
              : "Have a code showing on your other device? Scan it with this device's camera, or type it in." },
            h("button", { style: styles.btn, onClick: function () { if (window.SyncRelayDialogs) window.SyncRelayDialogs.join(); } }, "Enter a pairing code")
          ),
          h(Row, { label: "Good to know", last: true,
            desc: "Sync runs while stitchx is open. If none of your paired devices syncs for 30 days, the relay deletes its copies; your devices keep theirs and send them again next time. Libraries over 4 MB cannot sync this way, which usually only happens when Source photos are on in What to sync." })
        );
      })() : null,
      window.WebDAVSyncPanel && h(window.WebDAVSyncPanel),
      h(Section, { title: "Sync folder" },
        h(Row, { label: "Sync folder",
          desc: hasFolder
            ? "Connected: " + folderName + ". Other devices that watch the same folder will see your changes."
            : (folderSupported
              ? "Pick a folder (cloud-synced or local) where this device should write its sync file."
              : folderUnsupportedDesc) },
          hasFolder
            ? h("div", { style: { display: "flex", gap: 6 } },
                h("button", { style: styles.btn, onClick: chooseSyncFolder, disabled: !folderSupported }, "Change folder…"),
                h("button", { style: styles.btnDanger, onClick: disconnectFolder }, "Disconnect")
              )
            : h("button", { style: styles.btnPrimary, onClick: chooseSyncFolder, disabled: !folderSupported }, "Choose folder…")
        ),
        h(Row, { label: "This device's name", desc: "Shown to other devices in sync summaries so you can tell them apart." },
          h("div", { style: { display: "flex", gap: 6 } },
            h("input", { type: "text", autoComplete: "off", maxLength: 60,
              style: Object.assign({}, styles.input, { width: 220 }),
              value: deviceNameDraft[0],
              placeholder: "e.g. Studio iMac",
              onChange: function (e) { deviceNameDraft[1](e.target.value); } }),
            h("button", { style: styles.btn, onClick: saveDeviceName }, "Save")
          )
        ),
        // iOS has no folder to join or hand out, so the pairing rows below can
        // never do anything there. Explain the workflow that does work before
        // the user hits two permanently greyed-out buttons.
        isIOSDevice ? h(Row, { label: "How to sync this iPad",
          desc: "Easiest: pair this iPad with your computer in Sync by pairing above, and changes move by themselves. To use files instead, put your sync folder in OneDrive (or another cloud drive) on your computer. On this iPad: tap the cloud icon, then Share sync file, and save into that same folder. This iPad always uses the same file name, so each copy replaces the last one, and your computer picks it up on its own. Coming back the other way, tap Import file and choose your computer's file from that folder. The cloud icon shows a dot when this iPad has changes you have not shared yet." },
          h("span", { style: { fontSize: 11, color: COLOURS.hint, fontStyle: "italic" } }, "By file")
        ) : null,
        !folderSupported ? h(Row, { label: "Remind me to import",
          desc: "When you open the app and your last import is more than 12 hours old, offer to import the latest sync file from your other devices." },
          h(Switch, {
            checked: !!importReminder[0],
            onChange: function (next) {
              var on = !!next;
              if (window.SyncEngine && window.SyncEngine.setImportReminderEnabled) window.SyncEngine.setImportReminderEnabled(on);
              importReminder[1](on);
            }
          })
        ) : null,
        h(Row, { label: "Pair another device",
          desc: isIOSDevice
            ? "Pairing codes only set up folder watching, which iOS cannot do. Use the file workflow above instead."
            : (hasFolder
            ? "Generate a 6-digit code so a phone or other computer can join this same sync folder."
            : "Connect a sync folder first. Then you can hand a code to another device so it joins the same folder.") },
          h("button", {
            style: styles.btn,
            disabled: !hasFolder,
            onClick: function () {
              if (window.HandshakeGeneratorModal) window.HandshakeGeneratorModal.show();
            }
          }, "Show pairing code…")
        ),
        h(Row, { label: "Join existing sync",
          desc: isIOSDevice
            ? "Not available on iOS — this sets up folder watching, which needs a desktop browser."
            : "Have a code from another device? Enter it to set this device up to watch the same folder." },
          h("button", {
            style: styles.btn,
            disabled: !folderSupported,
            onClick: function () {
              if (!window.HandshakeConsumerModal) return;
              window.HandshakeConsumerModal.show().then(function (r) {
                if (r && r.success) {
                  syncStatus[1](window.SyncEngine.getSyncStatus());
                  notify("Joined the sync folder.");
                }
              });
            }
          }, "Enter pairing code…")
        ),
        h(Row, { last: true, label: "Status",
          desc: "Last exported " + lastExport + " · last imported " + lastImport },
          h("span", { style: { fontSize: 12, color: hasFolder ? COLOURS.tealDark : COLOURS.hint } },
            hasFolder ? "Connected" : "Not connected")
        )
      ),

      h(Section, { title: "What to sync" },
        h(Row, { label: "Patterns and tracking progress",
          desc: "Always synced. Without these the sync file would be empty." },
          h("span", { style: { fontSize: 11, color: COLOURS.hint, fontStyle: "italic" } }, "Always on")
        ),
        h(Row, { label: "Thread stash",
          desc: "Owned skeins and shopping list. Off if each device should keep its own stash." },
          h(Switch, { checked: !!includeStash[0], onChange: includeStash[1] })
        ),
        h(Row, { label: "Custom palettes",
          desc: "Saved colour groups created in the Creator's palette manager." },
          h(Switch, { checked: !!includePalettes[0], onChange: includePalettes[1] })
        ),
        h(Row, { label: "Source photos",
          desc: "The original image a pattern was made from. These are by far the largest part of a sync file — leaving them off keeps syncs small and fast. Patterns still sync either way, and turning this off never removes a photo a device already has." },
          h(Switch, { checked: !!includeSourceImages[0], onChange: includeSourceImages[1] })
        ),
        h(Row, { last: true, label: "Preferences",
          desc: "Not currently included in sync files. User preferences such as theme, accent and units stay on this device only." },
          h(Switch, { checked: false, onChange: function () {}, disabled: true })
        )
      ),

      // -- Encryption (opt-in) ---------------------------------------
      // Three states drive the UI here:
      //   • not enabled         ? toggle off, single setup form (passphrase + confirm)
      //   • enabled, locked     ? toggle on, single passphrase field + Unlock
      //   • enabled, unlocked   ? toggle on, Lock button + Turn-off button
      h(Section, { title: "Encryption" },
        !encStatus[0].available
          ? h(Row, { last: true, label: "Encrypt sync files",
              desc: "Encryption needs the Web Crypto API, which this browser doesn't expose." },
              h("span", { style: { fontSize: 11, color: COLOURS.hint, fontStyle: "italic" } }, "Unavailable")
            )
          : !encStatus[0].enabled
            ? h("div", null,
                h(Row, { label: "Encrypt sync files",
                  desc: "Wraps the contents of every sync file in AES-GCM-256 with a passphrase you choose. Cloud providers (Dropbox, OneDrive, iCloud) can no longer read your patterns or stash. Forgetting the passphrase means losing access to encrypted files — there is no recovery." },
                  h("span", { style: { fontSize: 11, color: COLOURS.hint, fontStyle: "italic" } }, "Off")
                ),
                h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "10px 16px" } },
                  h("input", { type: "password", autoComplete: "new-password", placeholder: "Passphrase (min 8 chars)",
                    value: encDraft[0], onChange: function (e) { encDraft[1](e.target.value); },
                    style: Object.assign({}, styles.input, { width: 200 }) }),
                  h("input", { type: "password", autoComplete: "new-password", placeholder: "Confirm passphrase",
                    value: encDraft2[0], onChange: function (e) { encDraft2[1](e.target.value); },
                    style: Object.assign({}, styles.input, { width: 200 }) }),
                  h("button", { type: "button", style: styles.btn, onClick: encEnable }, "Turn on encryption")
                )
              )
            : h("div", null,
                h(Row, { label: "Encrypt sync files",
                  desc: encStatus[0].hasPassphrase
                    ? "Encryption is on and unlocked for this session."
                    : "Encryption is on but locked. Enter the passphrase to read or write sync files this session." },
                  h("span", { style: { fontSize: 11, color: COLOURS.tealDark, fontWeight: 600 } }, "On")
                ),
                !encStatus[0].hasPassphrase
                  ? h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "10px 16px" } },
                      h("input", { type: "password", autoComplete: "current-password", placeholder: "Passphrase",
                        value: encDraft[0], onChange: function (e) { encDraft[1](e.target.value); },
                        onKeyDown: function (e) { if (e.key === "Enter") encUnlock(); },
                        style: Object.assign({}, styles.input, { width: 240 }) }),
                      h("button", { type: "button", style: styles.btn, onClick: encUnlock }, "Unlock")
                    )
                  : h("div", { style: { display: "flex", gap: 8, alignItems: "center", padding: "10px 16px" } },
                      h("button", { type: "button", style: styles.btn, onClick: encLock }, "Lock")
                    ),
                h("div", { style: { padding: "0 16px 12px" } },
                  h("button", { type: "button", style: styles.btnDanger, onClick: encDisable }, "Turn off encryption")
                )
              ),
        encMsg[0] ? h("div", {
          style: {
            margin: "0 16px 12px", padding: "8px 12px", borderRadius: 8, fontSize: 12,
            background: encMsg[0].kind === "err" ? "#FCEFEF" : COLOURS.tealBg,
            border: "1px solid " + (encMsg[0].kind === "err" ? "#ECC8C8" : COLOURS.tealBorder),
            color: encMsg[0].kind === "err" ? COLOURS.danger : COLOURS.tealDark
          }
        }, encMsg[0].text) : null
      ),

      h(Section, { title: "Behaviour" },
        h(Row, { label: "Auto-sync stitch progress",
          desc: "When on, every save writes a fresh sync file to the connected folder." },
          h(Switch, {
            checked: !!currentAutoSync,
            onChange: function (next) {
              var enabled = !!next;
              if (window.SyncEngine && typeof window.SyncEngine.setAutoSyncEnabled === "function") {
                window.SyncEngine.setAutoSyncEnabled(enabled);
              }
              autosync[1](enabled);
            },
            disabled: !hasFolder
          })
        ),
        h(Row, { last: true, label: "Advanced sync behaviour",
          desc: "While this page is open and visible, the app checks the sync folder every 10 seconds, and changes that conflict with this device always open a review screen. Choosing a different check interval or conflict rule is not available yet." },
          h("span", { style: { fontSize: 11, color: COLOURS.hint, fontStyle: "italic" } }, "Coming soon")
        )
      ),

      h(Section, { title: "Library" },
        h(Row, { last: true, label: "Add new patterns to the library automatically",
          desc: "When you save a pattern in the Creator, also link it from the Stash Manager." },
          h(Switch, { checked: autoLib[0], onChange: autoLib[1] })
        )
      ),

      // iOS clears a website's stored data after about a week of not visiting
      // it, which would take the whole library with it. Installing to the Home
      // Screen makes the storage durable, so this needs to be somewhere
      // permanent rather than only in the startup toast.
      isIOSDevice ? h(Section, { title: "Keeping your work on this iPad" },
        h(Row, { last: true, label: "Add to Home Screen",
          desc: window.Platform && window.Platform.isStandalone()
            ? "Installed. Your patterns are stored durably and iPadOS will not clear them."
            : "Your patterns live in this browser, and iPadOS clears that after about a week of not opening the app. In Safari, tap Share then \"Add to Home Screen\", and open stitch. from the icon instead. That makes the storage permanent." },
          h("span", { style: { fontSize: 11, color: (window.Platform && window.Platform.isStandalone()) ? COLOURS.tealDark : COLOURS.hint, fontStyle: "italic" } },
            (window.Platform && window.Platform.isStandalone()) ? "Installed" : "Not installed")
        )
      ) : null,

      h(Section, { title: "Backup" },
        h(Row, { label: "Download a backup", desc: "Saves every pattern, your stash and your settings into a single file." },
          h("button", { style: styles.btn, disabled: busy[0], onClick: downloadBackup }, busy[0] ? "Working…" : "Download backup")
        ),
        h(Row, { last: true, label: "Restore from a backup file", desc: "Replaces everything with the contents of a backup. Choose carefully." },
          h("label", { style: Object.assign({}, styles.btn, { display: "inline-flex", alignItems: "center", cursor: "pointer" }) },
            "Choose file…",
            h("input", { type: "file", accept: window.Platform ? window.Platform.fileAccept("application/json,.json,.csb") : "application/json,.json,.csb", style: { display: "none" }, onChange: pickRestoreFile })
          )
        )
      ),

      h(Section, { title: "Start over" },
        h(Row, { label: "Delete all patterns", desc: "Clears every pattern saved in the Creator and Tracker." },
          h("button", { style: styles.btnDanger, disabled: busy[0], onClick: clearProjects }, "Delete patterns…")
        ),
        h(Row, { last: true, label: "Delete my stash", desc: "Clears the Stash Manager's thread inventory and pattern library." },
          h("button", { style: styles.btnDanger, disabled: busy[0], onClick: clearStash }, "Delete stash…")
        )
      ),
      msg[0] ? h("div", {
        style: {
          marginTop: 8, padding: "10px 14px", borderRadius: 8, fontSize: 12,
          background: msg[0].kind === "err" ? "#FCEFEF" : COLOURS.tealBg,
          border: "1px solid " + (msg[0].kind === "err" ? "#ECC8C8" : COLOURS.tealBorder),
          color: msg[0].kind === "err" ? COLOURS.danger : COLOURS.tealDark
        }
      }, msg[0].text) : null
    );
  }

  // --------------------------------------------------------------------
  // ONBOARDING & HELP
  // --------------------------------------------------------------------
  function OnboardingPanel() {
    var msg = useState(null);
    var hint = useState(function () {
      try { return !!localStorage.getItem("cs_help_hint_dismissed"); } catch (_) { return false; }
    });
    var pview = useState(function () {
      var n = 0;
      try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf("cs_pview_") === 0) n++; } } catch (_) {}
      return n;
    });
    function clearOne(page, friendly) {
      try { if (window.WelcomeWizard && window.WelcomeWizard.reset) window.WelcomeWizard.reset(page); } catch (_) {}
      try { window.dispatchEvent(new CustomEvent("cs:showWelcome", { detail: { page: page } })); } catch (_) {}
      if (page === "tracker") { try { localStorage.removeItem("cs_styleOnboardingDone"); } catch (_) {} }
      msg[1]("Reset the " + friendly + " walkthrough. If that page is already open, the tour will appear now.");
    }
    // Same reset as Help > Getting Started > Restart guided tours: every
    // walkthrough, the style picker, the help hint AND the coachmark tips
    // (coaching.js). Pages without coaching.js fall back to the rest.
    function clearAllTutorials() {
      if (typeof window.resetCoaching === "function") {
        try { window.resetCoaching(); } catch (_) {}
      } else {
        try { if (window.WelcomeWizard && window.WelcomeWizard.resetAll) window.WelcomeWizard.resetAll(); } catch (_) {}
        try { if (window.HelpHintBanner && window.HelpHintBanner.reset) window.HelpHintBanner.reset(); } catch (_) {}
        try { localStorage.removeItem("cs_styleOnboardingDone"); } catch (_) {}
        try {
          if (window.UserPrefs && window.UserPrefs.DEFAULTS) {
            Object.keys(window.UserPrefs.DEFAULTS).forEach(function (k) {
              if (k.indexOf("onboarding.coached.") === 0) window.UserPrefs.set(k, false);
            });
          }
        } catch (_) {}
      }
      hint[1](false);
      msg[1]("All walkthroughs and tips reset. Walkthroughs show the next time you open each page; tips appear as you go.");
    }
    function clearHint() {
      try { if (window.HelpHintBanner && window.HelpHintBanner.reset) window.HelpHintBanner.reset(); } catch (_) {}
      hint[1](false);
      msg[1]("The help hint will reappear next time you visit.");
    }
    function clearPviews() {
      try {
        var toDel = [];
        for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf("cs_pview_") === 0) toDel.push(k); }
        toDel.forEach(function (k) { localStorage.removeItem(k); });
      } catch (_) {}
      pview[1](0);
      msg[1]("Cleared remembered zoom and scroll positions for every pattern.");
    }

    return h("div", null,
      h(PageHeader, { title: "Onboarding & help",
        subtitle: "Replay any walkthrough or restore dismissed hints. Your patterns and stash are not affected." }),

      h(Section, { title: "Walkthroughs" },
        h(Row, { label: "Pattern Creator welcome" },
          h("button", { style: styles.btn, onClick: function () { clearOne("creator", "Pattern Creator"); } }, "Replay")
        ),
        h(Row, { label: "Stash Manager welcome" },
          h("button", { style: styles.btn, onClick: function () { clearOne("manager", "Stash Manager"); } }, "Replay")
        ),
        h(Row, { last: true, label: "Stitch Tracker welcome & style picker" },
          h("button", { style: styles.btn, onClick: function () { clearOne("tracker", "Stitch Tracker"); } }, "Replay")
        )
      ),

      h(Section, { title: "Hints" },
        h(Row, { label: "Help hint banner",
          desc: hint[0] ? "You've dismissed this hint." : "The hint is currently visible." },
          h("button", { style: hint[0] ? styles.btn : Object.assign({}, styles.btn, { opacity: 0.5, cursor: "not-allowed" }),
            disabled: !hint[0], onClick: clearHint }, "Restore")
        ),
        h(Row, { last: true, label: "Remembered chart positions",
          desc: pview[0] ? ("Stored for " + pview[0] + " patterns.") : "Nothing stored yet." },
          h("button", { style: pview[0] ? styles.btnDanger : Object.assign({}, styles.btn, { opacity: 0.5, cursor: "not-allowed" }),
            disabled: !pview[0], onClick: clearPviews }, "Clear")
        )
      ),

      h("div", { style: { marginTop: 4 } },
        h("button", { style: styles.btnPrimary, onClick: clearAllTutorials }, "Reset every walkthrough")
      ),
      msg[0] ? h("div", {
        style: { marginTop: 12, padding: "10px 14px", borderRadius: 8, fontSize: 12, background: COLOURS.tealBg, border: "1px solid " + COLOURS.tealBorder, color: COLOURS.tealDark }
      }, msg[0]) : null
    );
  }

  // Track narrow viewport so =480px gets a stacked single-column layout.
  function useIsMobile() {
    var _m = useState(function () {
      return typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia("(max-width: 480px)").matches : false;
    });
    var isMobile = _m[0], setIsMobile = _m[1];
    React.useEffect(function () {
      if (typeof window === "undefined" || !window.matchMedia) return;
      var mq = window.matchMedia("(max-width: 480px)");
      function on() { setIsMobile(mq.matches); }
      // Older Safari uses addListener
      if (mq.addEventListener) mq.addEventListener("change", on);
      else if (mq.addListener) mq.addListener(on);
      return function () {
        if (mq.removeEventListener) mq.removeEventListener("change", on);
        else if (mq.removeListener) mq.removeListener(on);
      };
    }, []);
    return isMobile;
  }

  // --------------------------------------------------------------------
  // ADVANCED
  // --------------------------------------------------------------------
  function AdvancedPanel() {
    var palette = usePref("commandPaletteHotkey", "ctrl+k");
    var experimental = usePref("flagExperimentalPreview", false);
    var swStatus = useState("Checking…");
    var msg = useState(null);
    var upd = useState(function () { return window.AppUpdate ? window.AppUpdate.getState() : { status: "unsupported" }; });
    var update = upd[0];

    // Check for a new version each time this panel opens; the result (and
    // any download that finishes meanwhile) arrives through subscribe.
    useEffect(function () {
      if (!window.AppUpdate) return;
      var off = window.AppUpdate.subscribe(function (s) { upd[1](s); });
      window.AppUpdate.check();
      return off;
    }, []);

    function checkForUpdate() { if (window.AppUpdate) window.AppUpdate.check(); }
    function updateNow() { if (window.AppUpdate) window.AppUpdate.apply(); }

    var updateText = {
      unsupported: "This browser does not keep an offline copy of stitchx, so reloading the page always gets the latest version.",
      checking: "Checking for a new version…",
      downloading: "Downloading the new version…",
      ready: "A new version has downloaded. Update now reloads stitchx to use it; any other open stitchx tabs will ask to be reloaded.",
      current: "You have the latest version. New versions download in the background and normally take effect once every stitchx tab is closed.",
      failed: update.error || "Could not check for a new version.",
      applying: "Updating… stitchx will reload in a moment."
    }[update.status] || "";
    var busy = update.status === "checking" || update.status === "downloading" || update.status === "applying";
    var updateButton = update.status === "unsupported" ? null
      : update.status === "ready" || update.status === "applying"
        ? h("button", { style: styles.btnPrimary, disabled: update.status === "applying", onClick: updateNow },
            update.status === "applying" ? "Updating…" : "Update now")
        : h("button", { style: styles.btn, disabled: busy, onClick: checkForUpdate },
            update.status === "checking" ? "Checking…" : update.status === "downloading" ? "Downloading…" : "Check for updates");

    useEffect(function () {
      if (!("serviceWorker" in navigator)) { swStatus[1]("Not supported in this browser"); return; }
      navigator.serviceWorker.getRegistration().then(function (reg) {
        swStatus[1](reg ? "Registered (offline ready)" : "Not registered");
      }).catch(function () { swStatus[1]("Unknown"); });
    }, []);

    function clearCacheAndReload() {
      window.ConfirmDialog.show({
        title: "Clear cache and reload?",
        message: "This will clear cached app files and reload the page. Your patterns and settings are not affected. Continue?",
        confirmLabel: "Clear & reload"
      }).then(function (ok) {
        if (!ok) return;
        try {
          if ("caches" in window) {
            caches.keys().then(function (keys) {
              return Promise.all(keys.map(function (k) { return caches.delete(k); }));
            }).then(function () {
              if ("serviceWorker" in navigator) {
                navigator.serviceWorker.getRegistrations().then(function (regs) {
                  regs.forEach(function (r) { try { r.unregister(); } catch (_) {} });
                  window.location.reload();
                });
              } else {
                window.location.reload();
              }
            });
          } else {
            window.location.reload();
          }
        } catch (e) { msg[1]({ kind: "err", text: e.message || "Could not clear caches." }); }
      });
    }

    function factoryReset() {
      window.ConfirmDialog.show({
        title: "Factory reset preferences?",
        message: "Factory reset will erase ALL preferences, walkthroughs and remembered chart positions, but keep your patterns and stash. Continue?",
        confirmLabel: "Reset preferences",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        try {
          if (window.UserPrefs && typeof window.UserPrefs.reset === "function") window.UserPrefs.reset();
          msg[1]({ kind: "ok", text: "Preferences reset to defaults." });
          setTimeout(function () { window.location.reload(); }, 500);
        } catch (e) { msg[1]({ kind: "err", text: e.message || "Could not reset." }); }
      });
    }

    return h("div", null,
      h(PageHeader, { title: "Advanced",
        subtitle: "Settings most stitchers won't need to change. Use these only if you know what you're doing." }),

      // Keyboard hotkey customisation and experimental-preview flag hidden
      // until the underlying features are implemented.

      h(Section, { title: "App updates" },
        h(Row, { last: true, label: "Version " + (window.APP_VERSION || ""), desc: h("span", { role: "status", "aria-live": "polite" }, updateText) },
          updateButton
        )
      ),

      h(Section, { title: "Storage & cache" },
        h(Row, { label: "Service worker", desc: "Lets the app work offline." },
          h("span", { style: { fontSize: 12, color: COLOURS.slate2 } }, swStatus[0])
        ),
        h(Row, { label: "Clear cached app files", desc: "If Update now does not help, this deletes the offline copy of stitchx and downloads every file again. Your patterns and settings are not affected." },
          h("button", { style: styles.btn, onClick: clearCacheAndReload }, "Clear cache & reload")
        ),
        h(Row, { last: true, label: "Reset all preferences to defaults",
          desc: "Patterns and stash data are kept; everything in this Settings window goes back to its factory value." },
          h("button", { style: styles.btnDanger, onClick: factoryReset }, "Factory reset preferences")
        )
      ),
      msg[0] ? h("div", {
        style: {
          marginTop: 12, padding: "10px 14px", borderRadius: 8, fontSize: 12,
          background: msg[0].kind === "err" ? "#FCEFEF" : COLOURS.tealBg,
          border: "1px solid " + (msg[0].kind === "err" ? "#ECC8C8" : COLOURS.tealBorder),
          color: msg[0].kind === "err" ? COLOURS.danger : COLOURS.tealDark
        }
      }, msg[0].text) : null
    );
  }

  // --------------------------------------------------------------------
  // VERSION HISTORY
  // Renders window.APP_CHANGELOG as a collapsible list at the bottom of
  // every settings panel. The list lives in changelog.js and is loaded the
  // first time someone opens it, so pages don't download it up front.
  // --------------------------------------------------------------------
  function VersionHistory() {
    var os = useState(false); var open = os[0]; var setOpen = os[1];
    var cs = useState(function () { return window.APP_CHANGELOG || null; });
    var changelog = cs[0]; var setChangelog = cs[1];
    var lf = useState(false); var loadFailed = lf[0]; var setLoadFailed = lf[1];
    useEffect(function () {
      if (!open || changelog) return;
      var cancelled = false;
      setLoadFailed(false);
      var load = typeof window.loadScript === "function"
        ? window.loadScript("changelog.js", { test: function () { return Array.isArray(window.APP_CHANGELOG); } })
        : Promise.reject(new Error("loadScript unavailable"));
      load.then(function () {
        if (!cancelled) setChangelog(window.APP_CHANGELOG || []);
      }).catch(function () {
        if (!cancelled) setLoadFailed(true);
      });
      return function () { cancelled = true; };
    }, [open, changelog]);
    return h("div", { style: { marginTop: 28, borderTop: "1px solid " + COLOURS.line, paddingTop: 16 } },
      h("button", {
        type: "button",
        onClick: function () { setOpen(function (v) { return !v; }); },
        "aria-expanded": open,
        style: {
          display: "flex", alignItems: "center", gap: 6,
          background: "none", border: "none", padding: 0,
          cursor: "pointer", font: "inherit",
          fontSize: 12, fontWeight: 700, color: COLOURS.slate,
          textTransform: "uppercase", letterSpacing: ".05em"
        }
      },
        h("span", { style: { display: "inline-flex", color: COLOURS.hint }, "aria-hidden": true },
          open ? ico("chevronDown") : ico("chevronRight")
        ),
        "Version history",
        h("span", { style: { fontSize: 11, fontWeight: 400, color: COLOURS.hint, textTransform: "none", letterSpacing: 0, marginLeft: 4 } },
          "(current: v" + (window.APP_VERSION || "") + ")"
        )
      ),
      open && !changelog && h("p", { style: { marginTop: 14, marginBottom: 0, fontSize: 12, color: COLOURS.hint } },
        loadFailed
          ? "Version history couldn't be loaded. Check your connection, then close and reopen it."
          : "Loading version history…"
      ),
      open && changelog && h("div", { style: { marginTop: 14 } },
        changelog.map(function (entry) {
          return h("div", { key: entry.version, style: { marginBottom: 16 } },
            h("div", { style: { display: "flex", gap: 8, alignItems: "baseline", marginBottom: 4 } },
              h("span", { style: { fontSize: 13, fontWeight: 700, color: COLOURS.ink } }, "v" + entry.version),
              h("span", { style: { fontSize: 11, color: COLOURS.hint } }, entry.date)
            ),
            h("ul", { style: { margin: 0, paddingLeft: 18, color: COLOURS.slate2, fontSize: 12, lineHeight: 1.65 } },
              entry.notes.map(function (note, i) { return h("li", { key: i }, note); })
            )
          );
        })
      )
    );
  }

  // --------------------------------------------------------------------
  // CATEGORIES INDEX
  // --------------------------------------------------------------------
  // Each category renders an inline-SVG icon from window.Icons (see icons.js).
  // No emoji — we use icons everywhere for visual consistency.
  var CATEGORIES = [
    { group: "General",   id: "profile",  iconName: "user",          label: "Profile & branding",   Panel: ProfilePanel },
    { group: "General",   id: "regional", iconName: "globe",         label: "Regional & units",     Panel: RegionalPanel },
    { group: "General",   id: "notify",   iconName: "bell",          label: "Notifications",        Panel: NotificationsPanel },
    { group: "General",   id: "a11y",     iconName: "accessibility", label: "Accessibility",        Panel: AccessibilityPanel },
    { group: "Workspaces",id: "creator",  iconName: "palette",       label: "Pattern Creator",      Panel: CreatorPanel },
    { group: "Workspaces",id: "tracker",  iconName: "needle",        label: "Stitch Tracker",       Panel: TrackerPanel },
    { group: "Workspaces",id: "manager",  iconName: "box",           label: "Stash Manager",        Panel: ManagerPanel },
    { group: "Output",    id: "preview",  iconName: "frame",         label: "Preview & display",    Panel: PreviewPanel },
    { group: "Output",    id: "pdf",      iconName: "document",      label: "PDF export",           Panel: PdfPanel },
    { group: "System",    id: "data",     iconName: "cloudSync",     label: "Sync, backup & data",  Panel: DataPanel },
    { group: "System",    id: "onboard",  iconName: "gradCap",       label: "Onboarding & help",    Panel: OnboardingPanel },
    { group: "System",    id: "advanced", iconName: "gear",          label: "Advanced",             Panel: AdvancedPanel }
  ];

  // --------------------------------------------------------------------
  // MODAL SHELL
  // --------------------------------------------------------------------
  function PreferencesModal(props) {
    var onClose = props.onClose;
    // Initial category: respect a passed-in `initialCategory`, otherwise default
    // to a sensible page based on which app surface is being used.
    var defaultId = props.initialCategory || (function () {
      try {
        var p = (window.location.pathname || "").toLowerCase();
        if (p.indexOf("stitch") >= 0) return "tracker";
        if (p.indexOf("manager") >= 0) return "manager";
      } catch (_) {}
      return "creator";
    })();
    var t = useState(defaultId); var tab = t[0], setTab = t[1];

    // ESC + scrim + focus trap + body-scroll-lock delegated to <Overlay>.

    var groups = useMemo(function () {
      var byGroup = {};
      CATEGORIES.forEach(function (c) {
        if (!byGroup[c.group]) byGroup[c.group] = [];
        byGroup[c.group].push(c);
      });
      return ["General", "Workspaces", "Output", "System"].map(function (g) { return { name: g, items: byGroup[g] || [] }; });
    }, []);

    var current = CATEGORIES.find(function (c) { return c.id === tab; }) || CATEGORIES[0];

    var navBtn = function (cat) {
      var active = cat.id === tab;
      return h("button", {
        key: cat.id, type: "button",
        onClick: function () { setTab(cat.id); },
        style: {
          display: "flex", alignItems: "center", gap: 10, width: "100%",
          textAlign: "left", border: 0, background: active ? "#fff" : "transparent",
          color: active ? COLOURS.ink : COLOURS.slate, padding: "8px 12px",
          borderRadius: 8, font: "inherit", cursor: "pointer",
          fontWeight: active ? 600 : 500,
          boxShadow: active ? ("inset 3px 0 0 " + COLOURS.teal) : "none"
        }
      },
        h("span", { style: { width: 18, height: 18, display: "inline-flex", alignItems: "center", justifyContent: "center", color: active ? COLOURS.teal : COLOURS.slate2, fontSize: 16, lineHeight: 1 }, "aria-hidden": true }, ico(cat.iconName)),
        h("span", null, cat.label)
      );
    };

    var isMobile = useIsMobile();

    return h(window.Overlay, {
      onClose: onClose,
      variant: isMobile ? "sheet" : "dialog",
      zIndex: 1100,
      labelledBy: "prefs-modal-title",
      // Legacy hook: html.pref-dark button:not(...):not([data-pref-modal] *)
      // in styles.css excludes buttons inside the prefs modal from the
      // global dark-mode override so the modal can theme its own controls.
      panelProps: { "data-pref-modal": true },
      style: isMobile ? {
        background: COLOURS.card, borderRadius: "12px 12px 0 0",
        width: "100%", maxHeight: "92vh",
        display: "flex", flexDirection: "column",
        boxShadow: "0 -8px 40px rgba(0,0,0,0.35)", overflow: "hidden", padding: 0
      } : {
        background: COLOURS.card, borderRadius: 14,
        width: "100%", maxWidth: 1100, height: "min(92vh, 720px)",
        display: "grid", gridTemplateRows: "auto 1fr auto",
        boxShadow: "0 24px 60px rgba(0,0,0,0.45)", overflow: "hidden", padding: 0
      }
    },
        // Header
        h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 22px", borderBottom: "1px solid " + COLOURS.line } },
          h("h2", { id: "prefs-modal-title", style: { margin: 0, fontSize: 18, color: COLOURS.ink } }, "Settings"),
          h(window.Overlay.CloseButton, { onClose: onClose, style: { position: "static" } })
        ),

        // Body: on mobile stack nav above panel, on desktop use sidebar grid
        h("div", { style: isMobile
          ? { display: "flex", flexDirection: "column", overflowY: "auto", flex: 1 }
          : { display: "grid", gridTemplateColumns: "240px 1fr", minHeight: 0, overflow: "hidden" }
        },
          h("nav", {
            style: isMobile
              ? { borderBottom: "1px solid " + COLOURS.line, background: COLOURS.bg, padding: "6px 8px", display: "flex", flexWrap: "wrap", gap: 2 }
              : { borderRight: "1px solid " + COLOURS.line, background: COLOURS.bg, overflowY: "auto", padding: "10px 8px" }
          },
            groups.map(function (g) {
              return h("div", { key: g.name },
                !isMobile && h("div", { style: { fontSize: 11, textTransform: "uppercase", letterSpacing: ".06em", color: COLOURS.hint, padding: "14px 12px 6px" } }, g.name),
                g.items.map(navBtn)
              );
            })
          ),
          h("main", { style: isMobile ? { overflowY: "auto", padding: "16px 18px" } : { overflowY: "auto", padding: "24px 28px" } },
            h(current.Panel),
            h(VersionHistory)
          )
        ),

        // Footer
        h("div", {
          style: {
            display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "12px 22px", borderTop: "1px solid " + COLOURS.line, background: "#fafbfc"
          }
        },
          h("span", { style: { fontSize: 11, color: COLOURS.hint } }, "Changes save automatically. ‘Coming soon’ settings are remembered but not yet active in the app."),
          h("div", { style: { display: "flex", alignItems: "center", gap: 12 } },
            h("span", { style: { fontSize: 11, color: COLOURS.hint } }, "v" + (window.APP_VERSION || "")),
            h("button", { style: styles.btnPrimary, onClick: onClose }, "Done")
          )
        )
    );
  }

  window.PreferencesModal = PreferencesModal;
})();
