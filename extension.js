// DeepSeek API credit in the top panel.
// Key: $XDG_CONFIG_HOME/gnome-deepseek-balance/key (or $DEEPSEEK_API_KEY).
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {CONFIG_FILE, LANGUAGES, REFRESH_CHOICES, loadConfig, saveConfig} from './config.js';
import {initTranslation, languageLabel, preloadCatalog, setLanguage, _} from './i18n.js';

const API_URL = 'https://api.deepseek.com/user/balance';
const CURRENCY_SYMBOL = {USD: '$', CNY: '¥'};

function formatAmount(info) {
    return `${CURRENCY_SYMBOL[info.currency] ?? `${info.currency} `}${info.total_balance}`;
}

export default class DeepSeekBalanceExtension extends Extension {
    async enable() {
        this._enabled = true;
        initTranslation(this.path);
        this._config = loadConfig();
        setLanguage(this._config.language);
        await preloadCatalog();
        if (!this._enabled)
            return;

        this._session = new Soup.Session();
        this._session.timeout = 15;

        this._addButton();
        this._startConfigMonitor();
        this._refresh();
        this._startTimer();
    }

    disable() {
        this._enabled = false;
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }
        if (this._configMonitor) {
            if (this._configChangedId) {
                this._configMonitor.disconnect(this._configChangedId);
                this._configChangedId = 0;
            }
            this._configMonitor.cancel();
            this._configMonitor = null;
        }
        this._session?.abort();
        this._session = null;
        this._clearButton();
        this._config = null;
    }

    _addButton() {
        this._button = new PanelMenu.Button(0.0, 'DeepSeek Balance', false);
        this._label = new St.Label({
            text: 'DS …',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._button.add_child(this._label);

        this._details = new PopupMenu.PopupMenuItem(_('Updating…'), {reactive: false});
        this._button.menu.addMenuItem(this._details);
        this._button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const refresh = new PopupMenu.PopupMenuItem(_('Refresh now'));
        refresh.connect('activate', () => this._refresh());
        this._button.menu.addMenuItem(refresh);

        this._intervalMenu = new PopupMenu.PopupSubMenuMenuItem(_('Refresh interval'));
        this._refreshItems = [];
        for (const seconds of REFRESH_CHOICES) {
            const item = new PopupMenu.PopupMenuItem(_('%d min').replace('%d', seconds / 60));
            item.connect('activate', () => this._setRefreshSeconds(seconds));
            this._intervalMenu.menu.addMenuItem(item);
            this._refreshItems.push([seconds, item]);
        }
        this._button.menu.addMenuItem(this._intervalMenu);
        this._syncRefreshOrnament();

        this._languageMenu = new PopupMenu.PopupSubMenuMenuItem(_('Language'));
        this._languageItems = [];
        for (const lang of LANGUAGES) {
            const item = new PopupMenu.PopupMenuItem(languageLabel(lang));
            item.connect('activate', () => this._setLanguage(lang));
            this._languageMenu.menu.addMenuItem(item);
            this._languageItems.push([lang, item]);
        }
        this._button.menu.addMenuItem(this._languageMenu);
        this._syncLanguageOrnament();

        Main.panel.addToStatusArea(this.uuid, this._button, 0, this._config.panelPosition);
    }

    _recreateButton() {
        this._clearButton();
        this._addButton();
        this._refresh();
    }

    _clearButton() {
        this._details?.destroy();
        this._details = null;
        this._intervalMenu?.destroy();
        this._intervalMenu = null;
        this._languageMenu?.destroy();
        this._languageMenu = null;
        this._label?.destroy();
        this._label = null;
        this._button?.destroy();
        this._button = null;
        this._refreshItems = [];
        this._languageItems = [];
    }

    _startTimer() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, this._config.refreshSeconds, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _setRefreshSeconds(seconds) {
        if (seconds === this._config.refreshSeconds)
            return;
        this._config.refreshSeconds = seconds;
        saveConfig(this._config);
        this._syncRefreshOrnament();
        this._startTimer();
        this._refresh();
    }

    async _setLanguage(lang) {
        if (lang === this._config.language)
            return;
        this._config.language = lang;
        saveConfig(this._config);
        setLanguage(lang);
        await preloadCatalog();
        if (this._enabled && this._button)
            this._recreateButton();
    }

    _syncRefreshOrnament() {
        for (const [seconds, item] of this._refreshItems) {
            item.setOrnament(seconds === this._config.refreshSeconds
                ? PopupMenu.Ornament.DOT
                : PopupMenu.Ornament.NO_DOT);
        }
    }

    _syncLanguageOrnament() {
        for (const [lang, item] of this._languageItems) {
            item.setOrnament(lang === this._config.language
                ? PopupMenu.Ornament.DOT
                : PopupMenu.Ornament.NO_DOT);
        }
    }

    _startConfigMonitor() {
        const dirPath = GLib.path_get_dirname(CONFIG_FILE);
        try {
            GLib.mkdir_with_parents(dirPath, 0o700);
            this._configMonitor = Gio.File.new_for_path(dirPath).monitor_directory(
                Gio.FileMonitorFlags.WATCH_MOVES, null);
            this._configChangedId = this._configMonitor.connect('changed', (monitor, file) => {
                if (file && file.get_basename() === GLib.path_get_basename(CONFIG_FILE))
                    this._onConfigChanged();
            });
        } catch (e) {
            console.error(`DeepSeek Balance: cannot monitor config: ${e.message}`);
        }
    }

    async _onConfigChanged() {
        if (!this._enabled || !this._button)
            return;
        const config = loadConfig();
        let rebuild = false;

        if (config.refreshSeconds !== this._config.refreshSeconds) {
            this._config.refreshSeconds = config.refreshSeconds;
            this._syncRefreshOrnament();
            this._startTimer();
        }
        if (config.language !== this._config.language) {
            this._config.language = config.language;
            setLanguage(config.language);
            await preloadCatalog();
            if (!this._enabled || !this._button)
                return;
            rebuild = true;
        }
        if (config.panelPosition !== this._config.panelPosition) {
            this._config.panelPosition = config.panelPosition;
            rebuild = true;
        }
        if (rebuild)
            this._recreateButton();
    }

    _readKey() {
        return new Promise(resolve => {
            const path = GLib.build_filenamev([GLib.get_user_config_dir(), 'gnome-deepseek-balance', 'key']);
            const file = Gio.File.new_for_path(path);
            file.load_contents_async(null, (source, res) => {
                try {
                    const [ok, contents] = source.load_contents_finish(res);
                    if (ok) {
                        const key = new TextDecoder().decode(contents).trim();
                        if (key) {
                            resolve(key);
                            return;
                        }
                    }
                } catch {
                    // fall through to the env var
                }
                resolve(GLib.getenv('DEEPSEEK_API_KEY') ?? '');
            });
        });
    }

    async _refresh() {
        if (!this._enabled || !this._button)
            return;

        const key = await this._readKey();
        if (!this._enabled || !this._button || !this._session)
            return;
        if (!key) {
            this._fail(_('API key not found in ~/.config/gnome-deepseek-balance/key'));
            return;
        }

        const msg = Soup.Message.new('GET', API_URL);
        msg.request_headers.append('Authorization', `Bearer ${key}`);
        msg.request_headers.append('Accept', 'application/json');

        this._session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (session, res) => {
            if (!this._enabled || !this._button)
                return;
            try {
                const bytes = session.send_and_read_finish(res);
                if (msg.get_status() !== Soup.Status.OK)
                    throw new Error(`HTTP ${msg.get_status()}`);
                this._show(JSON.parse(new TextDecoder().decode(bytes.get_data())));
            } catch (e) {
                this._fail(e.message ?? String(e));
            }
        });
    }

    _show(data) {
        if (!this._button)
            return;
        const infos = data.balance_infos ?? [];
        if (!infos.length) {
            this._fail(_('No balance returned'));
            return;
        }

        this._label.set_text(formatAmount(infos[0]));
        const lines = infos.map(i =>
            `${_('Total')}: ${formatAmount(i)}\n${_('Granted')}: ${CURRENCY_SYMBOL[i.currency] ?? ''}${i.granted_balance}\n${_('Topped up')}: ${CURRENCY_SYMBOL[i.currency] ?? ''}${i.topped_up_balance}`);
        if (data.is_available === false)
            lines.unshift(_('⚠ Account unavailable'));
        this._details.label.text = lines.join('\n\n');
    }

    _fail(message) {
        if (!this._button)
            return;
        this._label.set_text('DS —');
        this._details.label.text = `${_('Error')}: ${message}`;
    }
}
