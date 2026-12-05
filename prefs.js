// Preferences window, backed by the same KeyFile config as the extension.
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    POSITIONS,
    REFRESH_CHOICES,
    loadConfig,
    saveConfig,
} from './config.js';

const POSITION_LABELS = {left: 'Sinistra', center: 'Centro', right: 'Destra'};

export default class DeepSeekBalancePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const config = loadConfig();

        const page = new Adw.PreferencesPage();
        const group = new Adw.PreferencesGroup({title: 'DeepSeek Balance'});
        page.add(group);
        window.add(page);

        const intervalRow = new Adw.ComboRow({
            title: 'Intervallo di aggiornamento',
            subtitle: 'Ogni quanto viene letto il saldo',
            model: new Gtk.StringList({strings: REFRESH_CHOICES.map(s => `${s / 60} min`)}),
            selected: Math.max(0, REFRESH_CHOICES.indexOf(config.refreshSeconds)),
        });
        group.add(intervalRow);

        const positionRow = new Adw.ComboRow({
            title: 'Posizione nella barra',
            model: new Gtk.StringList({strings: POSITIONS.map(p => POSITION_LABELS[p])}),
            selected: Math.max(0, POSITIONS.indexOf(config.panelPosition)),
        });
        group.add(positionRow);

        intervalRow.connect('notify::selected', () => {
            config.refreshSeconds = REFRESH_CHOICES[intervalRow.selected];
            saveConfig(config);
        });

        positionRow.connect('notify::selected', () => {
            config.panelPosition = POSITIONS[positionRow.selected];
            saveConfig(config);
        });
    }
}
