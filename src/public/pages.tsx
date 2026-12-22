import { CONTACT, LANG_NAMES, LANGS, TEXTS, WELCOME, type Lang, type MenuId } from "../content";
import { pdfUrl } from "../lib/api";
import PdfViewer from "../lib/PdfViewer";
import type { MenusState } from "./PublicApp";

export function Welcome() {
  return (
    <>
      <div className="eyebrow">{WELCOME.eyebrow}</div>
      <h1>{WELCOME.title}</h1>
      <p className="intro">{WELCOME.intro}</p>
      <nav className="language-grid" aria-label="Idiomes · Idiomas · Languages">
        {LANGS.map((lang) => <a key={lang} href={`#${lang}`} lang={lang}>{LANG_NAMES[lang]}</a>)}
      </nav>
    </>
  );
}

const seasonText = (lang: Lang, menu: MenuId) =>
  menu === "calcotada" ? TEXTS[lang].calcotSeason : TEXTS[lang].season;

function LoadState({ lang, state }: { lang: Lang; state: MenusState }) {
  const t = TEXTS[lang];
  if (!state.failed) return <p role="status">{t.loading}</p>;
  return (
    <div className="pending" role="alert">
      {t.loadError} <button className="link" onClick={state.retry}>{t.retry}</button>
    </div>
  );
}

export function MenuList({ lang, state }: { lang: Lang; state: MenusState }) {
  const t = TEXTS[lang];
  return (
    <>
      <div className="eyebrow">{t.eyebrow}</div>
      <h1>{t.choose}</h1>
      <p className="intro">{t.lead}</p>
      {!state.menus ? <LoadState lang={lang} state={state} /> : (
        <nav className="choices" aria-label={t.lead}>
          {state.menus.map(({ id, status }) => (
            <a key={id} className="choice" href={`#${lang}/${id}`}>
              <span>
                <strong>{t.titles[id]}</strong>
                <small>{t.descs[id]}</small>
                {status === "seasonal" && <span className="season">{seasonText(lang, id)}</span>}
                {status === "unavailable" && <span className="season off">{t.unavailable}</span>}
              </span>
              <span className="arrow" aria-hidden="true">↗</span>
            </a>
          ))}
        </nav>
      )}
    </>
  );
}

export function MenuDetail({ lang, menu, state }: { lang: Lang; menu: MenuId; state: MenusState }) {
  const t = TEXTS[lang];
  const title = t.titles[menu];
  return (
    <>
      <div className="eyebrow">{t.eyebrow}</div>
      <a className="back" href={`#${lang}`}>← {t.back}</a>
      <h1>{title}</h1>
      <MenuDocument lang={lang} menu={menu} state={state} />
      <Reserve lang={lang} title={title} />
    </>
  );
}

function MenuDocument({ lang, menu, state }: { lang: Lang; menu: MenuId; state: MenusState }) {
  const t = TEXTS[lang];
  if (!state.menus) return <LoadState lang={lang} state={state} />;
  const info = state.menus.find((item) => item.id === menu);
  if (!info) return <div className="pending">{t.hidden}</div>;
  if (info.status === "unavailable") return <div className="pending">{t.unavailableText}</div>;

  const version = info.documents[lang];
  const url = pdfUrl(menu, lang);
  return (
    <>
      {info.status === "seasonal" && <div className="season">{seasonText(lang, menu)}</div>}
      {!version ? <div className="pending">{t.pending}</div> : (
        <>
          <PdfViewer key={version + lang} source={url} title={t.titles[menu]} pageLabel={t.page}
            loading={t.loading} error={t.viewerError} />
          <a className="button secondary" href={url} target="_blank" rel="noopener">{t.pdf}</a>
        </>
      )}
    </>
  );
}

function Reserve({ lang, title }: { lang: Lang; title: string }) {
  const t = TEXTS[lang];
  const message = t.message.replace("{menu}", title);
  // mailto exige CRLF en los saltos de línea (RFC 6068).
  const body = encodeURIComponent(message.replace(/\n/g, "\r\n"));
  return (
    <section className="reserve">
      <h2>{t.reserve}</h2>
      <p>{t.reserveText}</p>
      <div className="actions">
        <a className="button" target="_blank" rel="noopener"
          href={`https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(message)}`}>{t.wa}</a>
        <a className="button secondary"
          href={`mailto:${CONTACT.email}?subject=${encodeURIComponent(t.subject)}&body=${body}`}>{t.email}</a>
      </div>
    </section>
  );
}
