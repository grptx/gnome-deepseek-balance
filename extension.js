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
const REFRESH_SECONDS = 300;
const CURRENCY_SYMBOL = {USD: '$', CNY: '¥'};

function formatAmount(info) {
    return `${CURRENCY_SYMBOL[info.currency] ?? `${info.currency} `}${info.total_balance}`;
}

export default class DeepSeekBalanceExtension extends Extension {
    enable() {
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

        this._session = new Soup.Session();
        this._session.timeout = 15;

        this._refresh();
        // ponytail: fixed 5-min poll, no settings UI; add a prefs page if the interval must change.
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, REFRESH_SECONDS, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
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
