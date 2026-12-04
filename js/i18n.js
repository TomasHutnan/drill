// To add a language: drop a locales/<code>.json file and list it here.
import { load, save } from './store.js';

export const LANGS = { en: 'English', sk: 'Slovenčina', cs: 'Čeština', uk: 'Українська' };

let lang = 'en';
let strings = {};
let fallback = {};

const fetchLocale = async (code) => (await fetch(`locales/${code}.json`)).json();

export const currentLang = () => lang;

export async function setLang(code) {
  lang = code;
  strings = code === 'en' ? fallback : await fetchLocale(code);
  document.documentElement.lang = code;
  save('lang', code);
}

export async function initI18n() {
  fallback = await fetchLocale('en');
  const browser = navigator.language.slice(0, 2);
  await setLang(load('lang') ?? (browser in LANGS ? browser : 'en'));
}

export function t(key, params = {}) {
  const text = strings[key] ?? fallback[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? '');
}

// dd/mm/yyyy hh:mm in local time, whatever the language (owner's choice).
export function formatDate(iso) {
  const d = new Date(iso);
  const two = (n) => String(n).padStart(2, '0');
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
