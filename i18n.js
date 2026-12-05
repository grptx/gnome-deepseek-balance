// Selective translation lookup: reads the bundled .mo catalogs directly so the
// language can change at runtime without touching the shell process locale.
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

export function initTranslation(extensionPath) {
    localeDir = GLib.build_filenamev([extensionPath, 'locale']);
    catalogs.clear();
}

export function setLanguage(value) {
    language = LANGUAGES.includes(value) ? value : 'system';
}

export function languageLabel(value) {
    if (value === 'system')
        return _('System');
    return ENDONYMS[value] ?? value;
}

export function _(msgid) {
    const lang = language === 'system' ? systemLanguage() : language;
    if (lang === 'en')
        return msgid;
    return loadCatalog(lang).get(msgid) || msgid;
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
        return catalogs.get(lang);

    const catalog = new Map();
    catalogs.set(lang, catalog);
    if (!localeDir)
        return catalog;

    const file = GLib.build_filenamev([localeDir, lang, 'LC_MESSAGES', `${DOMAIN}.mo`]);
    let contents;
    try {
        [, contents] = GLib.file_get_contents(file);
    } catch {
        return catalog;
    }

    const view = new DataView(contents.buffer, contents.byteOffset, contents.byteLength);
    if (view.getUint32(0, true) !== 0x950412de)
        return catalog;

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

    return catalog;
}
