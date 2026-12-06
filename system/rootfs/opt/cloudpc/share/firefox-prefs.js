// Cloud PC defaults for Firefox: light on memory, no first-run pages,
// software rendering, sandboxes off (they clash with proot on Android).
pref("browser.startup.homepage", "https://www.google.com");
pref("browser.startup.page", 1);
pref("browser.shell.checkDefaultBrowser", false);
pref("browser.aboutwelcome.enabled", false);
pref("startup.homepage_welcome_url", "");
pref("startup.homepage_welcome_url.additional", "");
pref("browser.startup.homepage_override.mstone", "ignore");
pref("browser.messaging-system.whatsNewPanel.enabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("datareporting.healthreport.uploadEnabled", false);
pref("toolkit.telemetry.reportingpolicy.firstRun", false);
pref("toolkit.telemetry.enabled", false);
pref("app.normandy.enabled", false);
pref("dom.ipc.processCount", 1);
pref("dom.ipc.processCount.webIsolated", 1);
pref("dom.ipc.processPrelaunch.enabled", false);
pref("fission.autostart", false);
pref("browser.tabs.remote.separatePrivilegedContentProcess", false);
pref("browser.tabs.remote.separatePrivilegedMozillaWebContentProcess", false);
pref("security.sandbox.content.level", 0);
pref("layers.acceleration.disabled", true);
pref("gfx.webrender.software", true);
pref("media.hardware-video-decoding.enabled", false);
pref("browser.cache.disk.capacity", 131072);
pref("browser.sessionstore.interval", 60000);
pref("browser.tabs.unloadOnLowMemory", true);
pref("general.smoothScroll", false);
pref("ui.prefersReducedMotion", 1);
pref("extensions.pocket.enabled", false);
pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
pref("app.update.enabled", false);
pref("extensions.webextensions.remote", false);
pref("media.rdd-process.enabled", false);
pref("media.utility-process.enabled", false);
pref("network.process.enabled", false);
pref("layers.gpu-process.enabled", false);
pref("dom.ipc.keepProcessesAlive.web", 0);
pref("browser.tabs.remote.separatedMozillaDomains", "");
// Fewer background processes (Android stops apps that run more than 32):
// no fork server, no separate JavaScript checker, no preloaded new-tab page,
// no local AI features and no DRM/codec plugin processes.
pref("dom.ipc.forkserver.enable", false);
pref("browser.opaqueResponseBlocking.javascriptValidator", false);
pref("browser.tabs.remote.separateFileUriProcess", false);
pref("browser.newtab.preload", false);
pref("browser.newtabpage.enabled", false);
pref("browser.ml.enable", false);
pref("browser.ml.chat.enabled", false);
pref("browser.ml.linkPreview.enabled", false);
pref("browser.tabs.groups.smart.enabled", false);
pref("media.eme.enabled", false);
pref("media.gmp-gmpopenh264.enabled", false);
pref("media.gmp-widevinecdm.enabled", false);
