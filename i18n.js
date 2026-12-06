// Selective translation lookup: reads the bundled .mo catalogs directly so the
// language can change at runtime without touching the shell process locale.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {LANGUAGES} from './config.js';

const DOMAIN = 'gnome-deepseek-balance';
const ENDONYMS = {
    en: 'English',
    it: 'Italiano',
    fr: 'Français',
    de: 'Deutsch',
    es: 'Español',
    ru: 'Русский',
    zh_CN: '中文',
};

let localeDir = null;
let language = 'system';
const catalogs = new Map();
const pending = new Map();

export function initTranslation(extensionPath) {
    localeDir = GLib.build_filenamev([extensionPath, 'locale']);
    catalogs.clear();
    pending.clear();
}

export function setLanguage(value) {
    language = LANGUAGES.includes(value) ? value : 'system';
}

export function languageLabel(value) {
    if (value === 'system')
        return _('System');
    return ENDONYMS[value] ?? value;
}

export async function preloadCatalog() {
    const lang = currentLanguage();
    if (lang !== 'en')
        await loadCatalog(lang);
}

export function _(msgid) {
    const lang = currentLanguage();
    if (lang === 'en')
        return msgid;
    return catalogs.get(lang)?.get(msgid) || msgid;
}

function currentLanguage() {
    return language === 'system' ? systemLanguage() : language;
}

function systemLanguage() {
    for (const name of GLib.get_language_names()) {
        const normalized = name.split('.')[0].replace(/-/g, '_');
        if (LANGUAGES.includes(normalized))
            return normalized;
        const base = normalized.split('_')[0];
        if (base === 'zh')
            return 'zh_CN';
        if (LANGUAGES.includes(base))
            return base;
    }
    return 'en';
}

function loadCatalog(lang) {
    if (catalogs.has(lang))
        return Promise.resolve(catalogs.get(lang));
    if (pending.has(lang))
        return pending.get(lang);

    const promise = new Promise(resolve => {
        const catalog = new Map();
        if (!localeDir) {
            catalogs.set(lang, catalog);
            resolve(catalog);
            return;
        }

        const file = Gio.File.new_for_path(
            GLib.build_filenamev([localeDir, lang, 'LC_MESSAGES', `${DOMAIN}.mo`]));
        file.load_contents_async(null, (source, res) => {
            try {
                const [ok, contents] = source.load_contents_finish(res);
                if (ok)
                    parseCatalog(contents, catalog);
            } catch {
                // missing or unreadable catalog: keep msgids
            }
            catalogs.set(lang, catalog);
            pending.delete(lang);
            resolve(catalog);
        });
    });
    pending.set(lang, promise);
    return promise;
}

function parseCatalog(contents, catalog) {
    const view = new DataView(contents.buffer, contents.byteOffset, contents.byteLength);
    if (view.getUint32(0, true) !== 0x950412de)
        return;

    const count = view.getUint32(8, true);
    const originalsOffset = view.getUint32(12, true);
    const translationsOffset = view.getUint32(16, true);
    const decoder = new TextDecoder('utf-8');
    const readString = (tableOffset, index) => {
        const entry = tableOffset + index * 8;
        const length = view.getUint32(entry, true);
        const offset = view.getUint32(entry + 4, true);
        return decoder.decode(contents.subarray(offset, offset + length));
    };

    for (let i = 0; i < count; i++) {
        const msgid = readString(originalsOffset, i);
        if (msgid)
            catalog.set(msgid, readString(translationsOffset, i));
    }
}
