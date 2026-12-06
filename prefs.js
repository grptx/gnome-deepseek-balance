// Preferences window, backed by the same KeyFile config as the extension.
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    LANGUAGES,
    POSITIONS,
    REFRESH_CHOICES,
    loadConfig,
    saveConfig,
} from './config.js';
import {initTranslation, languageLabel, preloadCatalog, setLanguage, _} from './i18n.js';

function positionLabel(position) {
    switch (position) {
    case 'left':
        return _('Left');
    case 'center':
        return _('Center');
    case 'right':
        return _('Right');
    default:
        return position;
    }
}

export default class DeepSeekBalancePreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        initTranslation(this.path);
        const config = loadConfig();
        setLanguage(config.language);
        await preloadCatalog();

        const page = new Adw.PreferencesPage();
        const group = new Adw.PreferencesGroup({title: 'DeepSeek Balance'});
        page.add(group);
        window.add(page);

        const intervalRow = new Adw.ComboRow({
            title: _('Refresh interval'),
            subtitle: _('How often the balance is fetched'),
            model: new Gtk.StringList({
                strings: REFRESH_CHOICES.map(s => _('%d min').replace('%d', s / 60)),
            }),
            selected: Math.max(0, REFRESH_CHOICES.indexOf(config.refreshSeconds)),
        });
        group.add(intervalRow);

        const positionRow = new Adw.ComboRow({
            title: _('Panel position'),
            model: new Gtk.StringList({
                strings: POSITIONS.map(p => positionLabel(p)),
            }),
            selected: Math.max(0, POSITIONS.indexOf(config.panelPosition)),
        });
        group.add(positionRow);

        const languageRow = new Adw.ComboRow({
            title: _('Language'),
            model: new Gtk.StringList({
                strings: LANGUAGES.map(l => languageLabel(l)),
            }),
            selected: Math.max(0, LANGUAGES.indexOf(config.language)),
        });
        group.add(languageRow);

        intervalRow.connect('notify::selected', () => {
            config.refreshSeconds = REFRESH_CHOICES[intervalRow.selected];
            saveConfig(config);
        });

        positionRow.connect('notify::selected', () => {
            config.panelPosition = POSITIONS[positionRow.selected];
            saveConfig(config);
        });

        languageRow.connect('notify::selected', () => {
            config.language = LANGUAGES[languageRow.selected];
            saveConfig(config);
        });
    }
}
