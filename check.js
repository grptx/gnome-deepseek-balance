#!/usr/bin/env -S gjs -m
// Diagnostica: verifica key + API + JSON fuori da GNOME Shell.
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import system from 'system';

const path = GLib.build_filenamev([GLib.get_user_config_dir(), 'gnome-deepseek-balance', 'key']);
const [, contents] = GLib.file_get_contents(path);
const key = new TextDecoder().decode(contents).trim();

const loop = GLib.MainLoop.new(null, false);
const session = new Soup.Session();
session.timeout = 15;
const msg = Soup.Message.new('GET', 'https://api.deepseek.com/user/balance');
msg.request_headers.append('Authorization', `Bearer ${key}`);
msg.request_headers.append('Accept', 'application/json');

let ok = true;
session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (s, res) => {
    try {
        const bytes = s.send_and_read_finish(res);
        if (msg.get_status() !== Soup.Status.OK)
            throw new Error(`HTTP ${msg.get_status()}`);
        const data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
        const i = data.balance_infos?.[0];
        console.log(i ? `${i.currency} ${i.total_balance}` : 'nessun saldo restituito');
    } catch (e) {
        console.log(`ERRORE: ${e.message}`);
        ok = false;
    }
    loop.quit();
});

loop.run();
if (!ok)
    system.exit(1);
