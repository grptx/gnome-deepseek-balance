// DeepSeek API credit in the top panel.
// Key: $XDG_CONFIG_HOME/deepseek-indicator/key (or $DEEPSEEK_API_KEY).
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const API_URL = 'https://api.deepseek.com/user/balance';
const CONFIG_FILE = GLib.build_filenamev([GLib.get_user_config_dir(), 'deepseek-indicator', 'config']);
const DEFAULT_REFRESH_SECONDS = 300;
const REFRESH_CHOICES = [60, 300, 900, 1800, 3600];
const CURRENCY_SYMBOL = {USD: '$', CNY: '¥'};

function formatAmount(info) {
    return `${CURRENCY_SYMBOL[info.currency] ?? `${info.currency} `}${info.total_balance}`;
}

function loadRefreshSeconds() {
    try {
        const keyFile = new GLib.KeyFile();
        keyFile.load_from_file(CONFIG_FILE, GLib.KeyFileFlags.NONE);
        const seconds = keyFile.get_integer('main', 'refresh_seconds');
        if (REFRESH_CHOICES.includes(seconds))
            return seconds;
    } catch {
        // no config yet: use the default
    }
    return DEFAULT_REFRESH_SECONDS;
}

function saveRefreshSeconds(seconds) {
    try {
        const keyFile = new GLib.KeyFile();
        try {
            keyFile.load_from_file(CONFIG_FILE, GLib.KeyFileFlags.NONE);
        } catch {
            // first write
        }
        keyFile.set_integer('main', 'refresh_seconds', seconds);
        GLib.mkdir_with_parents(GLib.path_get_dirname(CONFIG_FILE), 0o700);
        keyFile.save_to_file(CONFIG_FILE);
    } catch (e) {
        console.error(`DeepSeek Balance: impossibile salvare la configurazione: ${e.message}`);
    }
}

export default class DeepSeekBalanceExtension extends Extension {
    enable() {
        this._refreshSeconds = loadRefreshSeconds();
        this._refreshItems = [];

        this._button = new PanelMenu.Button(0.0, 'DeepSeek Balance', false);
        this._label = new St.Label({
            text: 'DS …',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._button.add_child(this._label);
        Main.panel.addToStatusArea(this.uuid, this._button);

        this._details = new PopupMenu.PopupMenuItem('Aggiornamento…', {reactive: false});
        this._button.menu.addMenuItem(this._details);
        this._button.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const refresh = new PopupMenu.PopupMenuItem('Aggiorna ora');
        refresh.connect('activate', () => this._refresh());
        this._button.menu.addMenuItem(refresh);

        this._intervalMenu = new PopupMenu.PopupSubMenuMenuItem('Intervallo di aggiornamento');
        for (const seconds of REFRESH_CHOICES) {
            const item = new PopupMenu.PopupMenuItem(`${seconds / 60} min`);
            item.connect('activate', () => this._setRefreshSeconds(seconds));
            this._intervalMenu.menu.addMenuItem(item);
            this._refreshItems.push([seconds, item]);
        }
        this._button.menu.addMenuItem(this._intervalMenu);
        this._syncRefreshOrnament();

        this._session = new Soup.Session();
        this._session.timeout = 15;

        this._refresh();
        // ponytail: interval only; panel position/prefs window skipped until requested.
        this._startTimer();
    }

    disable() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }
        this._session?.abort();
        this._session = null;
        this._button?.destroy();
        this._button = null;
    }

    _startTimer() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = 0;
        }
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, this._refreshSeconds, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _setRefreshSeconds(seconds) {
        if (seconds === this._refreshSeconds)
            return;
        this._refreshSeconds = seconds;
        saveRefreshSeconds(seconds);
        this._syncRefreshOrnament();
        this._startTimer();
        this._refresh();
    }

    _syncRefreshOrnament() {
        for (const [seconds, item] of this._refreshItems) {
            item.setOrnament(seconds === this._refreshSeconds
                ? PopupMenu.Ornament.DOT
                : PopupMenu.Ornament.NO_DOT);
        }
    }

    _readKey() {
        const path = GLib.build_filenamev([GLib.get_user_config_dir(), 'deepseek-indicator', 'key']);
        try {
            const [, contents] = GLib.file_get_contents(path);
            const key = new TextDecoder().decode(contents).trim();
            if (key)
                return key;
        } catch {
            // fall through to the env var
        }
        return GLib.getenv('DEEPSEEK_API_KEY') ?? '';
    }

    _refresh() {
        if (!this._button)
            return;

        const key = this._readKey();
        if (!key) {
            this._fail('API key non trovata in ~/.config/deepseek-indicator/key');
            return;
        }

        const msg = Soup.Message.new('GET', API_URL);
        msg.request_headers.append('Authorization', `Bearer ${key}`);
        msg.request_headers.append('Accept', 'application/json');

        this._session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (session, res) => {
            if (!this._button)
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
            this._fail('Nessun saldo restituito');
            return;
        }

        this._label.set_text(formatAmount(infos[0]));
        const lines = infos.map(i =>
            `Totale: ${formatAmount(i)}\nOmaggio: ${CURRENCY_SYMBOL[i.currency] ?? ''}${i.granted_balance}\nRicarica: ${CURRENCY_SYMBOL[i.currency] ?? ''}${i.topped_up_balance}`);
        if (data.is_available === false)
            lines.unshift('⚠ Account non disponibile');
        this._details.label.text = lines.join('\n\n');
    }

    _fail(message) {
        if (!this._button)
            return;
        this._label.set_text('DS —');
        this._details.label.text = `Errore: ${message}`;
    }
}
