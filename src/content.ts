// Todos los textos públicos, traducciones y datos de contacto se editan aquí.

export const LANGS = ["ca", "es", "en"] as const;
export type Lang = (typeof LANGS)[number];

/** Estos identificadores forman parte de las URL y de los QR impresos: no se deben cambiar. */
export const MENUS = ["clos", "pairing", "carte", "calcotada"] as const;
export type MenuId = (typeof MENUS)[number];

export type MenuStatus = "available" | "unavailable" | "seasonal" | "hidden";

export const CONTACT = { whatsapp: "34671491081", email: "closfigueras@gmail.com" };
export const LANG_NAMES: Record<Lang, string> = { ca: "Català", es: "Español", en: "English" };

export const WELCOME = {
  eyebrow: "RESTAURANT LES FIGUERES",
  title: "Benvinguts.\nBienvenidos.\nWelcome.",
  intro: "Escull el teu idioma · Escoge tu idioma · Choose your language",
};

type Texts = {
  languages: string; home: string; eyebrow: string; choose: string; lead: string; back: string;
  titles: Record<MenuId, string>; descs: Record<MenuId, string>;
  calcotSeason: string; season: string; unavailable: string; unavailableText: string;
  pending: string; hidden: string; loading: string; loadError: string; retry: string;
  viewerError: string; page: string; pdf: string;
  reserve: string; reserveText: string; wa: string; email: string; subject: string; message: string;
};

export const TEXTS: Record<Lang, Texts> = {
  ca: {
    languages: "Idiomes",
    home: "Clos Figueras, inici",
    eyebrow: "A TAULA, A CLOS FIGUERAS",
    choose: "Què et ve de gust?",
    lead: "Descobreix els nostres menús i la carta.",
    back: "Tornar als menús",
    titles: { clos: "Menú Clos Figueras", pairing: "Menú maridatge", carte: "Carta", calcotada: "Menú calçotada" },
    descs: {
      clos: "La nostra proposta gastronòmica",
      pairing: "Gastronomia i vins de Clos Figueras",
      carte: "Tria els teus plats",
      calcotada: "Per gaudir dels calçots a taula",
    },
    calcotSeason: "Disponible en temporada de calçots",
    season: "Disponible en temporada",
    unavailable: "No disponible",
    unavailableText: "Aquest menú no està disponible en aquests moments.",
    pending: "Aquest document encara no està disponible.",
    hidden: "Aquest menú no es pot consultar.",
    loading: "Carregant…",
    loadError: "No s’han pogut carregar els menús. Torna-ho a provar més tard.",
    retry: "Tornar-ho a provar",
    viewerError: "No s’ha pogut mostrar el menú aquí. El pots obrir en PDF.",
    page: "pàgina",
    pdf: "Obrir el menú en PDF",
    reserve: "Reserva la teva taula",
    reserveText: "Escriu-nos per consultar disponibilitat i demanar la teva reserva.",
    wa: "Reservar per WhatsApp",
    email: "Reservar per correu",
    subject: "Sol·licitud de reserva · Clos Figueras",
    message: "Hola! Voldria consultar disponibilitat per reservar una taula.\n\nMenú: {menu}\nData:\nHora:\nPersones:\nNom:",
  },
  es: {
    languages: "Idiomas",
    home: "Clos Figueras, inicio",
    eyebrow: "A LA MESA, EN CLOS FIGUERAS",
    choose: "¿Qué te apetece?",
    lead: "Descubre nuestros menús y la carta.",
    back: "Volver a los menús",
    titles: { clos: "Menú Clos Figueras", pairing: "Menú maridaje", carte: "Carta", calcotada: "Menú calçotada" },
    descs: {
      clos: "Nuestra propuesta gastronómica",
      pairing: "Gastronomía y vinos de Clos Figueras",
      carte: "Escoge tus platos",
      calcotada: "Para disfrutar de los calçots en la mesa",
    },
    calcotSeason: "Disponible en temporada de calçots",
    season: "Disponible en temporada",
    unavailable: "No disponible",
    unavailableText: "Este menú no está disponible en estos momentos.",
    pending: "Este documento todavía no está disponible.",
    hidden: "Este menú no se puede consultar.",
    loading: "Cargando…",
    loadError: "No se han podido cargar los menús. Vuelve a intentarlo más tarde.",
    retry: "Volver a intentarlo",
    viewerError: "No se ha podido mostrar el menú aquí. Puedes abrirlo en PDF.",
    page: "página",
    pdf: "Abrir el menú en PDF",
    reserve: "Reserva tu mesa",
    reserveText: "Escríbenos para consultar disponibilidad y solicitar tu reserva.",
    wa: "Reservar por WhatsApp",
    email: "Reservar por correo",
    subject: "Solicitud de reserva · Clos Figueras",
    message: "¡Hola! Quisiera consultar disponibilidad para reservar una mesa.\n\nMenú: {menu}\nFecha:\nHora:\nPersonas:\nNombre:",
  },
  en: {
    languages: "Languages",
    home: "Clos Figueras, home",
    eyebrow: "AT THE TABLE, AT CLOS FIGUERAS",
    choose: "What takes your fancy?",
    lead: "Explore our set menus and à la carte dishes.",
    back: "Back to menus",
    titles: { clos: "Clos Figueras menu", pairing: "Wine pairing menu", carte: "À la carte", calcotada: "Calçotada menu" },
    descs: {
      clos: "Our dining menu",
      pairing: "Food and wines from Clos Figueras",
      carte: "Choose your dishes",
      calcotada: "Enjoy a traditional calçot feast",
    },
    calcotSeason: "Available during calçot season",
    season: "Available in season",
    unavailable: "Not available",
    unavailableText: "This menu is not available at the moment.",
    pending: "This document is not available yet.",
    hidden: "This menu cannot be viewed.",
    loading: "Loading…",
    loadError: "Menus could not be loaded. Please try again later.",
    retry: "Try again",
    viewerError: "The menu could not be displayed here. You can open the PDF.",
    page: "page",
    pdf: "Open the PDF menu",
    reserve: "Book your table",
    reserveText: "Contact us to check availability and request a reservation.",
    wa: "Book via WhatsApp",
    email: "Book by email",
    subject: "Reservation request · Clos Figueras",
    message: "Hello! I would like to check availability for a table.\n\nMenu: {menu}\nDate:\nTime:\nGuests:\nName:",
  },
};
