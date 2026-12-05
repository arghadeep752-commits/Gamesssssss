/*
 * Asset Digger - glue between the engine's web interface (AssetRipper) and Android.
 * Injected by MainActivity after every page load (safe to run more than once).
 *
 *  - Dark theme switch (the colours themselves come from theme.css).
 *  - The engine's "native dialog" endpoints (/Dialogs/OpenFile ...) need desktop tools
 *    (zenity/kdialog); they are answered by Android file pickers instead.
 *  - The Commands page gets Android "Choose" buttons, a default export folder, ZIP export,
 *    and a guard for non-empty export folders (nothing is ever deleted).
 *  - "Save" links (<a download>) are saved to Download/AssetDigger by the app.
 */
(function () {
  'use strict';
  document.documentElement.setAttribute('data-bs-theme', 'dark');
  var B = window.AndroidBridge;
  if (!B) {
    return;
  }
  var CFG = window.__arConfig || {};

  // ---------------------------------------------------------------- native round-trips
  if (!window.__arPending) {
    window.__arPending = {};
    window.__arSeq = 0;
    window.__arResolve = function (id, value) {
      var cb = window.__arPending[id];
      if (cb) {
        delete window.__arPending[id];
        try { cb(value); } catch (e) { console.error(e); }
      }
    };
  }

  function ask(action, arg) {
    return new Promise(function (resolve) {
      var id = 'r' + (++window.__arSeq) + '_' + Date.now();
      window.__arPending[id] = resolve;
      try {
        B.request(id, action, arg || '');
      } catch (e) {
        delete window.__arPending[id];
        resolve('');
      }
    });
  }

  // ---------------------------------------------------------------- /Dialogs/* -> Android pickers
  if (window.fetch && !window.__arFetchPatched) {
    window.__arFetchPatched = true;
    var originalFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var m = /\/Dialogs\/(OpenFiles|OpenFile|OpenFolders|OpenFolder|SaveFile)(?:[?#]|$)/.exec(url);
      if (!m) {
        return originalFetch(input, init);
      }
      var kind = m[1];
      var action = kind.indexOf('Folder') >= 0 ? 'pickFolder' : (kind === 'SaveFile' ? 'pickSave' : 'pickLoad');
      return ask(action, '').then(function (path) {
        var multi = kind === 'OpenFiles' || kind === 'OpenFolders';
        var body = multi ? JSON.stringify(path ? [path] : []) : JSON.stringify(path || '');
        return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
      });
    };
  }

  // fallback look for our cards if theme.css could not be applied
  if (!document.getElementById('ar-android-style')) {
    var st = document.createElement('style');
    st.id = 'ar-android-style';
    st.textContent =
      '.ar-android-box{margin:.9rem 0;padding:1rem;border:1px solid rgba(127,127,127,.35);border-radius:1.2rem}' +
      '.ar-android-box .btn{margin:0 .5rem .5rem 0}.ar-android-box .ar-title{font-weight:700}' +
      '.ar-android-hint{font-size:.85rem;opacity:.7;margin-top:.25rem}';
    (document.head || document.documentElement).appendChild(st);
  }

  // ---------------------------------------------------------------- "Save" links
  if (!window.__arClickPatched) {
    window.__arClickPatched = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      var a = t && t.closest ? t.closest('a[download]') : null;
      if (!a || !a.href || a.href.indexOf('blob:') === 0 || a.href.indexOf('data:') === 0) {
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      B.download(a.href, a.getAttribute('download') || '');
    }, true);
  }

  // ---------------------------------------------------------------- helpers
  function vueApp() {
    try {
      // commands_page.js declares `const mountedApp = app.mount('#app')`
      // eslint-disable-next-line no-undef
      return typeof mountedApp !== 'undefined' ? mountedApp : null;
    } catch (e) {
      return null;
    }
  }

  function call(obj, name) {
    try {
      if (obj && typeof obj[name] === 'function') {
        obj[name]();
      }
    } catch (e) {
      console.error(e);
    }
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text) { e.textContent = text; }
    return e;
  }

  function button(text, cls, onClick) {
    var b = el('button', 'btn ' + cls, text);
    b.type = 'button';
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      onClick();
    });
    return b;
  }

  function card(id, title, sub) {
    var box = el('div', 'ar-android-box');
    box.id = id;
    if (title) { box.appendChild(el('div', 'ar-title', title)); }
    if (sub) { box.appendChild(el('div', 'ar-sub', sub)); }
    return box;
  }

  function setInput(input, value) {
    if (!input) {
      return;
    }
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---------------------------------------------------------------- Commands page
  function enhanceCommandsPage() {
    var app = vueApp();

    // Load section (shown while no game is loaded)
    var loadForm = document.querySelector('form[action="/LoadFolder"]');
    if (loadForm && !document.getElementById('ar-android-load')) {
      var loadInput = loadForm.querySelector('input[type="text"]');
      var box = card('ar-android-load', 'Open a game', 'APK, XAPK, APKS, OBB, asset bundles or a whole data folder.');
      var loadChosen = function (p) {
        if (!p) {
          return;
        }
        if (app) {
          app.load_path = p;
        } else {
          setInput(loadInput, p);
        }
        B.loadPath(p);
      };
      box.appendChild(button('Browse files', 'btn-primary', function () {
        ask('pickLoad', loadInput ? loadInput.value : '').then(loadChosen);
      }));
      box.appendChild(button('Installed game', 'btn-secondary', function () {
        ask('pickApp', '').then(loadChosen);
      }));
      box.appendChild(el('div', 'ar-android-hint', 'Or type a path above and tap Load.'));
      loadForm.parentNode.insertBefore(box, loadForm.nextSibling);
      // The engine's own Load button: let the app send it (no timeout, progress overlay).
      loadForm.addEventListener('submit', function (ev) {
        var a = vueApp();
        var p = (a && a.load_path) || (loadInput && loadInput.value) || '';
        if (!p) {
          return;
        }
        ev.preventDefault();
        B.loadPath(p);
      });
    }

    // Export section (shown once a game is loaded)
    var exportInput = null;
    var texts = document.querySelectorAll('input[type="text"][name="Path"]');
    for (var i = 0; i < texts.length; i++) {
      var f = texts[i].form;
      if (!f || !f.getAttribute('action')) {
        exportInput = texts[i];
      }
    }
    if (exportInput && !document.getElementById('ar-android-export')) {
      var zbox = card('ar-android-zip', 'Export as ZIP',
        'One file with everything: unzip it and open the folder in Unity Hub.');
      zbox.appendChild(button('Unity project (ZIP)', 'btn-primary', function () { B.exportZip('UnityProject'); }));
      zbox.appendChild(button('Assets only (ZIP)', 'btn-secondary', function () { B.exportZip('PrimaryContent'); }));
      var ebox = card('ar-android-export', 'Export to a folder', null);
      ebox.appendChild(button('Choose export folder', 'btn-secondary', function () {
        ask('pickFolder', exportInput.value || CFG.exportDir || '').then(function (p) {
          if (!p) {
            return;
          }
          if (app) {
            app.export_path = p;
            call(app, 'handleExportPathChange');
          } else {
            setInput(exportInput, p);
          }
        });
      }));
      ebox.appendChild(el('div', 'ar-android-hint',
        'Default: Internal storage/AssetDigger/Exports, each export in its own new subfolder.'));
      var holder = exportInput.form || exportInput;
      holder.parentNode.insertBefore(ebox, holder.nextSibling);
      holder.parentNode.insertBefore(zbox, holder);

      if (app && !app.export_path) {
        var dir = '';
        try { dir = B.defaultExportDir(); } catch (e) { dir = CFG.exportDir || ''; }
        if (dir) {
          app.export_path = dir;
          app.create_subfolder = true;
          call(app, 'handleExportPathChange');
        }
      }

      // Export buttons: the app runs the export (no WebView timeout) and reports where the
      // files went. A non-empty folder is never emptied: we offer a new subfolder instead.
      var exportForms = document.querySelectorAll('form[action^="/Export/"]');
      Array.prototype.forEach.call(exportForms, function (form) {
        form.addEventListener('submit', function (ev) {
          ev.preventDefault();
          var kind = (form.getAttribute('action') || '').replace('/Export/', '');
          var a = vueApp();
          var pathInput = form.querySelector('input[name="Path"]');
          var subInput = form.querySelector('input[name="CreateSubfolder"]');
          var exportPath = (a ? a.export_path : (pathInput && pathInput.value)) || '';
          var sub = a ? !!a.create_subfolder : (subInput && subInput.value === 'true');
          var hasFiles = a ? !!a.export_path_has_files : false;
          if (!exportPath) {
            B.toast('Choose an export folder first');
            return;
          }
          if (hasFiles && !sub) {
            ask('confirmExport', exportPath).then(function (answer) {
              if (answer !== 'subfolder') {
                return;
              }
              if (a) {
                a.create_subfolder = true;
                call(a, 'handleExportPathChange');
              }
              B.exportGame(kind, exportPath, 'true');
            });
            return;
          }
          B.exportGame(kind, exportPath, sub ? 'true' : 'false');
        });
      });
    }
  }

  // ---------------------------------------------------------------- Home page
  function enhanceHomePage() {
    if (document.getElementById('ar-android-home')) {
      return;
    }
    var main = document.querySelector('main') || document.body;
    var loaded = !!document.querySelector('a[href^="/Bundles/View"]');
    var box;
    if (loaded) {
      box = card('ar-android-home', 'Game opened', 'Browse the files below, export everything in one tap, or play it.');
      box.appendChild(button('Unity project (ZIP)', 'btn-primary', function () { B.exportZip('UnityProject'); }));
      box.appendChild(button('Play & 3D preview', 'btn-success', function () { B.openPlay(); }));
      box.appendChild(button('More export options', 'btn-secondary', function () { B.openExport(); }));
    } else {
      box = card('ar-android-home', 'Open a game to get started',
        'Pick an APK, XAPK, OBB or asset bundle, or a game that is installed on this phone.');
      box.appendChild(button('Browse files', 'btn-primary', function () {
        ask('pickLoad', '').then(function (p) { if (p) { B.loadPath(p); } });
      }));
      box.appendChild(button('Installed game', 'btn-secondary', function () {
        ask('pickApp', '').then(function (p) { if (p) { B.loadPath(p); } });
      }));
    }
    main.insertBefore(box, main.firstChild);
  }

  var path = window.location.pathname;
  if (path === '/Commands') {
    enhanceCommandsPage();
  } else if (path === '/' || path === '') {
    enhanceHomePage();
  }
})();
