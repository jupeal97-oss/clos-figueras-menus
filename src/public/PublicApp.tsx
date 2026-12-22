import { useCallback, useEffect, useRef, useState } from "react";
import { LANGS, MENUS, TEXTS, type Lang, type MenuId } from "../content";
import { fetchPublicMenus, type PublicMenu } from "../lib/api";
import { MenuDetail, MenuList, Welcome } from "./pages";

type Route = { lang?: Lang; menu?: MenuId };
export type MenusState = { menus?: PublicMenu[]; failed: boolean; retry: () => void };

function readRoute(): Route {
  const [lang, menu] = location.hash.replace(/^#\/?/, "").split("/");
  if (!LANGS.includes(lang as Lang)) return {};
  return { lang: lang as Lang, menu: MENUS.includes(menu as MenuId) ? (menu as MenuId) : undefined };
}

export default function PublicApp() {
  const [route, setRoute] = useState(readRoute);
  const [menus, setMenus] = useState<PublicMenu[]>();
  const [failed, setFailed] = useState(false);
  const main = useRef<HTMLElement>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await fetchPublicMenus();
      if (request === latest.current) { setMenus(data); setFailed(false); }
    } catch (error) {
      console.error(error);
      if (request === latest.current) setFailed(true);
    }
  }, []);

  // El estado se vuelve a consultar al navegar y al regresar a la pestaña.
  useEffect(() => {
    void load();
    const onHash = () => {
      setRoute(readRoute());
      scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
      void load();
    };
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    addEventListener("hashchange", onHash);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      removeEventListener("hashchange", onHash);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const { lang, menu } = route;
  const t = TEXTS[lang ?? "ca"];
  useEffect(() => {
    document.documentElement.lang = lang ?? "ca";
    document.title = lang ? `Clos Figueras · ${menu ? t.titles[menu] : t.choose}` : "Clos Figueras · Menús";
  }, [lang, menu, t]);

  const state: MenusState = { menus, failed, retry: load };
  return (
    <>
      <header>
        <a className="brand" href="#" aria-label={t.home}>
          <img src="/brand/clos-figueras-logo.png" alt="Clos Figueras" width="224" height="48" />
        </a>
        {lang && <a className="language" href="#">{t.languages}</a>}
      </header>
      <main ref={main} tabIndex={-1} className={!lang ? "welcome" : menu ? "menu-detail" : "menu-list"}>
        {!lang ? <Welcome /> : menu
          ? <MenuDetail lang={lang} menu={menu} state={state} />
          : <MenuList lang={lang} state={state} />}
      </main>
      <footer>
        <div>
          <strong>Restaurant Les Figueres</strong>
          <p>Carrer de la Font, 38 · Gratallops · Priorat</p>
        </div>
        <a href="https://closfigueras.info/" target="_blank" rel="noopener">closfigueras.info ↗</a>
      </footer>
    </>
  );
}
