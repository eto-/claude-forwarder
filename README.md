# claude-forwarder

Send command output and files from any shell straight into a claude.ai chat,
as attachments, without going through the clipboard and without X11.

    make 2>&1 | cf             # stdin -> attachment in the last focused tab
    cf ./run_test args         # run, show and attach the output (file: host_cmd_time[_rcN].txt)
    cf -c ptolemy data.csv d/  # attach a file and a directory (as d.zip) to the chat
                               # whose title matches /ptolemy/i
    cf -f ./script.sh          # attach an executable instead of running it

Nothing is ever sent automatically: files appear in the chat's composer and
you write and send the message yourself.

## How it works

    cf --ssh -C--> cf-relay --unix socket--> cf-hub <--wss-- userscript (claude.ai tab)

1. `cf` (bash) packs stdin, command output or files and pipes them to
   `cf-relay` on the hub host over `ssh -C` (agent forwarding works fine).
2. `cf-relay` hands them to `cf-hub` over a unix socket; the hub learns the
   caller's user from the kernel (SO_PEERCRED), so every user with an ssh
   account on the hub host can use it with no extra setup.
3. `cf-hub` (Ruby, standard library only) keeps a WebSocket to every claude.ai
   tab running the userscript, authenticated by a per-user token, and routes
   the files to the last focused tab or to the tab whose chat title matches
   `-c REGEXP` (no match or more than one match is an error).
4. The userscript attaches the files through the composer's file input.

## Installation

One Debian package for both clients and hub:

    dpkg-buildpackage -us -uc -b      # needs debhelper
    sudo apt install ../claude-forwarder_*_all.deb

It installs `cf`, `cf-hub`, `cf-relay`, the userscript in
`/usr/share/claude-forwarder/` and the `cf-hub.service` unit (systemd
`DynamicUser`, no system user to create), which is neither enabled nor started. Ruby and
openssh-server are only suggested: install them on the hub host.

### Hub

1. Edit `/etc/claude-forwarder/hub.yaml` (port) and open the port in the firewall.
2. The browser needs a valid certificate for the hub's name, e.g. from Let's
   Encrypt (certbot). systemd hands it to the hub (`LoadCredential=`), so link it:

       sudo ln -s /etc/letsencrypt/live/HOST/fullchain.pem /etc/claude-forwarder/fullchain.pem
       sudo ln -s /etc/letsencrypt/live/HOST/privkey.pem /etc/claude-forwarder/privkey.pem

   and restart the hub on renewal, e.g. with certbot's
   `--deploy-hook "systemctl try-restart cf-hub"`.
   Behind a TLS reverse proxy instead, clear both `LoadCredential=` lines
   with `systemctl edit cf-hub`.
3. `sudo systemctl enable --now cf-hub`

### Clients

Set the hub's ssh destination on every machine you work from:

    mkdir -p ~/.config/claude-forwarder
    echo 'CF_HOST=user@hub.example.org' > ~/.config/claude-forwarder/config

On the hub host itself use `CF_HOST=-` (no ssh). Without the package, copying
`bin/cf` into the `PATH` is enough on a client.

## Browser

1. Install `userscript/claude-forwarder.user.js` in Tampermonkey.
2. Run `cf --token` and, from the Tampermonkey menu on claude.ai, set the hub
   URL (`wss://hub.example.org:PORT/`) and the token. Running `cf --token`
   again replaces the token and disconnects the tabs using the old one.

## Security notes

1. Anyone with your token can receive what you send: keep it as secret as an ssh key.
2. Agent forwarding (`ssh -A`) avoids keys on remote machines. A key that
   must live on an untrusted machine can be limited to cf in
   `~/.ssh/authorized_keys` on the hub host, so that a stolen key gives no shell:
   `restrict,command="cf-relay" ssh-ed25519 AAAA...`
3. The hub only accepts WebSocket connections whose Origin is `https://claude.ai`.

`test/cf-test.user.js` is the feasibility test used for the browser side.

## License

MIT
