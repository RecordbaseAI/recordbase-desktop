import { app } from "electron";

/**
 * The shell's own text (menus, context menu, offline and sign-in pages) in the
 * system language, like the menu items Electron and macOS provide (Edit, Hide,
 * Quit). The pages inside the window follow the Recordbase profile language.
 * Same languages as recordbase-web; style: web/locales/STYLE.md.
 */
const en = {
  menu: {
    file: "File",
    newTab: "New Tab",
    closeTab: "Close Tab",
    closeWindow: "Close Window",
    view: "View",
    history: "History",
    back: "Back",
    forward: "Forward",
    window: "Window",
    showNextTab: "Show Next Tab",
    showPreviousTab: "Show Previous Tab",
    selectTab: "Select Tab",
    tab: (n: number) => `Tab ${n}`,
    lastTab: "Last Tab",
  },
  context: {
    openLinkInBrowser: "Open Link in Browser",
    copyLink: "Copy Link",
    addToDictionary: "Add to Dictionary",
  },
  offline: {
    title: "Can't reach Recordbase",
    tryAgain: "Try again",
  },
  signIn: {
    linkExpiredTitle: "Link expired",
    linkExpiredMessage: "Start signing in again from Recordbase.",
    signedInTitle: "You're signed in",
    signedInMessage: "You can close this tab and return to Recordbase.",
    unfinishedTitle: "Sign-in didn't finish",
    unfinishedMessage: "Return to Recordbase to try again.",
    unfinished: "Sign-in didn't finish.",
    cancelled: "Sign-in was cancelled.",
    finishInBrowser: "Finish signing in in your browser.",
    couldNotStart: "Couldn't start sign-in.",
    timedOut: "Sign-in timed out.",
    notStarted: "Sign-in wasn't started.",
    invalidLink: "Invalid sign-in link.",
    mustUseHttps: "The sign-in page must use HTTPS.",
  },
};

type ShellStrings = typeof en;

const es: ShellStrings = {
  menu: {
    file: "Archivo",
    newTab: "Nueva pestaña",
    closeTab: "Cerrar pestaña",
    closeWindow: "Cerrar ventana",
    view: "Ver",
    history: "Historial",
    back: "Atrás",
    forward: "Adelante",
    window: "Ventana",
    showNextTab: "Mostrar pestaña siguiente",
    showPreviousTab: "Mostrar pestaña anterior",
    selectTab: "Seleccionar pestaña",
    tab: (n) => `Pestaña ${n}`,
    lastTab: "Última pestaña",
  },
  context: {
    openLinkInBrowser: "Abrir enlace en el navegador",
    copyLink: "Copiar enlace",
    addToDictionary: "Añadir al diccionario",
  },
  offline: {
    title: "No se puede conectar con Recordbase",
    tryAgain: "Reintentar",
  },
  signIn: {
    linkExpiredTitle: "El enlace caducó",
    linkExpiredMessage: "Vuelve a iniciar sesión desde Recordbase.",
    signedInTitle: "Iniciaste sesión",
    signedInMessage: "Puedes cerrar esta pestaña y volver a Recordbase.",
    unfinishedTitle: "No se completó el inicio de sesión",
    unfinishedMessage: "Vuelve a Recordbase para intentarlo de nuevo.",
    unfinished: "No se completó el inicio de sesión.",
    cancelled: "Se canceló el inicio de sesión.",
    finishInBrowser: "Termina de iniciar sesión en tu navegador.",
    couldNotStart: "No se pudo iniciar sesión.",
    timedOut: "Se agotó el tiempo para iniciar sesión.",
    notStarted: "No se inició el inicio de sesión.",
    invalidLink: "Enlace de inicio de sesión no válido.",
    mustUseHttps: "La página de inicio de sesión debe usar HTTPS.",
  },
};

const fi: ShellStrings = {
  menu: {
    file: "Tiedosto",
    newTab: "Uusi välilehti",
    closeTab: "Sulje välilehti",
    closeWindow: "Sulje ikkuna",
    view: "Näytä",
    history: "Historia",
    back: "Takaisin",
    forward: "Eteenpäin",
    window: "Ikkuna",
    showNextTab: "Näytä seuraava välilehti",
    showPreviousTab: "Näytä edellinen välilehti",
    selectTab: "Valitse välilehti",
    tab: (n) => `Välilehti ${n}`,
    lastTab: "Viimeinen välilehti",
  },
  context: {
    openLinkInBrowser: "Avaa linkki selaimessa",
    copyLink: "Kopioi linkki",
    addToDictionary: "Lisää sanastoon",
  },
  offline: {
    title: "Recordbaseen ei saada yhteyttä",
    tryAgain: "Yritä uudelleen",
  },
  signIn: {
    linkExpiredTitle: "Linkki vanheni",
    linkExpiredMessage: "Aloita kirjautuminen uudelleen Recordbasesta.",
    signedInTitle: "Olet kirjautunut sisään",
    signedInMessage: "Voit sulkea tämän välilehden ja palata Recordbaseen.",
    unfinishedTitle: "Kirjautuminen jäi kesken",
    unfinishedMessage: "Palaa Recordbaseen ja yritä uudelleen.",
    unfinished: "Kirjautuminen jäi kesken.",
    cancelled: "Kirjautuminen peruttiin.",
    finishInBrowser: "Viimeistele kirjautuminen selaimessa.",
    couldNotStart: "Kirjautumista ei voitu aloittaa.",
    timedOut: "Kirjautumisen aikaraja ylittyi.",
    notStarted: "Kirjautumista ei aloitettu.",
    invalidLink: "Virheellinen kirjautumislinkki.",
    mustUseHttps: "Kirjautumissivun on käytettävä HTTPS:ää.",
  },
};

const CATALOGS = { en, es, fi } satisfies Record<string, ShellStrings>;

type ShellLocale = keyof typeof CATALOGS;

function isShellLocale(value: string): value is ShellLocale {
  return value in CATALOGS;
}

/** First supported language in the system's preference list, else English. */
export function systemShellLocale(preferred: readonly string[]): ShellLocale {
  for (const tag of preferred) {
    const language = tag.toLowerCase().split(/[-_]/)[0];
    if (isShellLocale(language)) return language;
  }
  return "en";
}

let cached: ShellStrings | null = null;

/** The shell's strings. Call after `app` is ready (the system languages are known then). */
export function strings(): ShellStrings {
  if (cached) return cached;
  if (!app.isReady()) return en;
  const preferred = app.getPreferredSystemLanguages();
  cached = CATALOGS[systemShellLocale(preferred.length ? preferred : [app.getLocale()])];
  return cached;
}
