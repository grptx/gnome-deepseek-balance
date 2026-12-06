# DeepSeek Balance

A GNOME Shell extension that displays the remaining balance of your DeepSeek API account in the top panel.

- Balance refreshed automatically (default every 5 minutes; 1–60 minutes from the menu)
- Click the indicator for a breakdown (total, granted, topped up) and a manual refresh
- Preferences window for refresh interval, panel position and language (changes apply live)
- Language also selectable from the panel menu (System follows the session locale)
- No external dependencies: uses libsoup, already shipped with GNOME

## Requirements

- GNOME Shell 50 (tested on Ubuntu 26.04, Wayland)
- A DeepSeek API key

## Installation

```sh
git clone https://github.com/grptx/gnome-deepseek-balance.git
cd deepseek-indicator
mkdir -p ~/.local/share/gnome-shell/extensions/deepseek-balance@grptx.github.io
cp metadata.json extension.js prefs.js config.js i18n.js ~/.local/share/gnome-shell/extensions/deepseek-balance@grptx.github.io/
```

Log out and back in (on Wayland the shell cannot be reloaded in place), then enable the extension:

```sh
gnome-extensions enable deepseek-balance@grptx.github.io
```

## Uninstall

Remove the extension (this also disables it):

```sh
gnome-extensions uninstall deepseek-balance@grptx.github.io
```

Optionally delete the saved configuration and API key:

```sh
rm -rf ~/.config/gnome-deepseek-balance
```

If you installed it from extensions.gnome.org, you can also remove it from the Extensions app.
The indicator disappears immediately; no logout is needed.

## Configuration

The API key goes in `~/.config/gnome-deepseek-balance/key`:

```sh
mkdir -p ~/.config/gnome-deepseek-balance
printf '%s' 'sk-...' > ~/.config/gnome-deepseek-balance/key
chmod 700 ~/.config/gnome-deepseek-balance
chmod 600 ~/.config/gnome-deepseek-balance/key
```

`$DEEPSEEK_API_KEY` is used as a fallback. The key is never written to the repository.

The key is read locally and sent only to `api.deepseek.com` over HTTPS.

The refresh interval and panel position (left/center/right) are saved in
`~/.config/gnome-deepseek-balance/config`; change them from the panel menu or from the
extension preferences (Extensions app → gear icon). Changes apply live.

## Check

```sh
gjs -m check.js
```

Prints the currency and balance, or the error (missing key, HTTP, JSON).

## Troubleshooting

- `DS —` in the panel: run `check.js` and check the state with
  `gnome-extensions info deepseek-balance@grptx.github.io`.
- Shell log: `journalctl -b -o cat /usr/bin/gnome-shell | grep -i deepseek`

## Development

Load-test without logging out (GNOME 50 dropped `--nested`):

```sh
timeout -s TERM 45 dbus-run-session -- bash -c '
  gnome-shell --headless >/tmp/shell.log 2>&1 &
  sleep 5
  gnome-extensions info deepseek-balance@grptx.github.io
  kill %1
'
```

After each change, copy `extension.js` to the extension directory again and repeat the test
(killing the headless shell does not touch your real session).

## Translations

UI strings use gettext; English is the source language. Translations included: Italian, French,
German, Spanish, Russian and Simplified Chinese (`po/*.po`).
Building the package with translations requires `gettext` (`msgfmt`).

The language can be selected from the panel menu or preferences; `System` follows the session
locale. To add a language, copy `po/it.po` to `po/<language>.po`, translate the `msgstr` entries,
add it to `LANGUAGES`/`ENDONYMS` in `config.js`/`i18n.js` and rebuild the package.
`gnome-extensions pack` compiles the files in `po/` into `locale/`:

```sh
gnome-extensions pack --podir=po --gettext-domain=gnome-deepseek-balance \
    --extra-source=config.js --extra-source=i18n.js --extra-source=LICENSE --force -o dist .
```

## License

MIT — see [LICENSE](LICENSE).
