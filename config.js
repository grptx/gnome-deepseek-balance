// Shared configuration (KeyFile, no GSettings schema needed).
import GLib from 'gi://GLib';

export const CONFIG_FILE = GLib.build_filenamev([GLib.get_user_config_dir(), 'gnome-deepseek-balance', 'config']);
export const DEFAULT_REFRESH_SECONDS = 300;
export const REFRESH_CHOICES = [60, 300, 900, 1800, 3600];
export const POSITIONS = ['left', 'center', 'right'];
export const DEFAULT_POSITION = 'right';
export const LANGUAGES = ['system', 'en', 'it', 'fr', 'de', 'es', 'ru', 'zh_CN'];
export const DEFAULT_LANGUAGE = 'system';

export function loadConfig() {
    const config = {
        refreshSeconds: DEFAULT_REFRESH_SECONDS,
        panelPosition: DEFAULT_POSITION,
        language: DEFAULT_LANGUAGE,
    };

    const keyFile = new GLib.KeyFile();
    try {
        keyFile.load_from_file(CONFIG_FILE, GLib.KeyFileFlags.NONE);
    } catch {
        return config;
    }

    try {
        const seconds = keyFile.get_integer('main', 'refresh_seconds');
        if (REFRESH_CHOICES.includes(seconds))
            config.refreshSeconds = seconds;
    } catch {
        // keep the default
    }

    try {
        const position = keyFile.get_string('main', 'panel_position');
        if (POSITIONS.includes(position))
            config.panelPosition = position;
    } catch {
        // keep the default
    }

    try {
        const language = keyFile.get_string('main', 'language');
        if (LANGUAGES.includes(language))
            config.language = language;
    } catch {
        // keep the default
    }

    return config;
}

export function saveConfig(config) {
    try {
        const keyFile = new GLib.KeyFile();
        try {
            keyFile.load_from_file(CONFIG_FILE, GLib.KeyFileFlags.NONE);
        } catch {
            // first write
        }
        keyFile.set_integer('main', 'refresh_seconds', config.refreshSeconds);
        keyFile.set_string('main', 'panel_position', config.panelPosition);
        keyFile.set_string('main', 'language', config.language);

        GLib.mkdir_with_parents(GLib.path_get_dirname(CONFIG_FILE), 0o700);
        // Atomic replace so the running extension never reads a half-written file.
        const tmp = `${CONFIG_FILE}.tmp`;
        keyFile.save_to_file(tmp);
        GLib.rename(tmp, CONFIG_FILE);
    } catch (e) {
        console.error(`DeepSeek Balance: cannot save config: ${e.message}`);
    }
}
