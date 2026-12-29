<p align="center">
  <img src="apps/web/public/logo.svg" alt="YAHEY!" width="96">
</p>

<h1 align="center">YAHEY!</h1>
<p align="center"><b>Yet Another Homepage Editor, Yeah!</b><br>
A graphical editor for the YAML files of <a href="https://gethomepage.dev/">homepage</a> – with a live preview, safe publishing and automatic backups.</p>

<p align="center">
  <img src="docs/images/dashboard-themes.webp" alt="YAHEY! editing a service: structure tree, form and live preview, cycling through the six light and dark themes" width="900">
</p>

> Not affiliated with the homepage project. YAHEY! reads and writes the configuration files of [gethomepage/homepage](https://github.com/gethomepage/homepage); the widget catalogue is derived from it.

## Why

<a href="https://gethomepage.dev/">homepage</a> is a great tool, but I always found it harder to set up than it should be.
Everything lives in a bunch of YAML files: `services.yaml`, `bookmarks.yaml`, `widgets.yaml`, `settings.yaml`, `docker.yaml` and so on. One wrong indent can break them, and I often can't remember which key goes where. 🤯

So I built an editor for it. In YAHEY! you fill in forms instead of editing the files by hand, and you pick your widgets from a catalogue that already provides their keys and allowed fields. The preview behaves like the real dashboard, so you can see what you are doing.
Before you publish, you can check every line that is going to change. YAHEY! also **makes a backup each time**, so if you don't like the result, you get the old version back with one click.

### Why I built it

Until 19 years ago I built business websites and customer portals for a living, the whole stack from front end to back end. Then I changed careers and wrote less and less code.
For a long time I've only contributed to existing GitHub projects, and I thought it was time to build something of my own again.

YAHEY! is my first project built with agentic coding, or "vibe coding": I wanted to see for myself how a modern web application comes together today, and experiment with different AI tools during the process.

I hope you like it and have some fun with YAHEY! 😉

## Features

- **Live preview**: see what your dashboard is going to look like while you edit it. Drag cards and groups to a new place, or click one to change it.
- **YAML editing**: edit the files as text when typing is quicker. YAHEY! tells you the line if something is wrong. A **diff** shows every line that is going to change.
- **Keeps your comments**: YAHEY! only rewrites the lines you've changed. The order of the keys and even keys it doesn't know stay as they are.
- **Backups** every time you publish, and one click to restore them. If someone has edited the files in the meantime, you get a warning first.
- **Design templates**: 21 ready-made looks and five arrangements, such as tabs or bookmarks as a dock of icons. Try them with your own services before you apply one, or set colours, cards, background and columns yourself. Save your own look as a template to switch back to it later. You can also write your own CSS and JavaScript.
- **Forms instead of YAML** for services, bookmarks, info widgets, groups and settings, and also for Docker, Proxmox and Kubernetes.
- **170 service widgets** with their keys, possible values and examples. When homepage gets new ones, YAHEY! can load them from the homepage docs.
- **Icon search** in Dashboard Icons, Material Design Icons, Simple Icons and selfh.st. You can also upload [your own icons and backgrounds](#your-own-icons-and-backgrounds).
- **Check** for duplicate names, unknown Docker servers, incomplete widgets, keys in plain text, dead links and missing icons.
- **API keys out of the YAML**: YAHEY! helps you move them to homepage's `.env` file or to Docker secrets.
- **Restart homepage** with [one button](#restart-button), and read the end of its log when something doesn't work.
- **Import** the configuration you already have, from a folder, single files or pasted text.
- **Undo and redo**, and `Ctrl+K` to jump to any entry or setting.
- **Works over SSH too**, if homepage runs on another machine.
- **Protected by a sign-in**, so not everyone in your network can change your dashboard.
- **English and German**, light and dark.

## A quick tour

Would you rather see it than read about it? The [tour](docs/tour.md) shows you YAHEY! one feature at a time, with pictures.

## Install with Docker

You need Docker with Compose. The ready-made image runs on **x86-64** and **arm64** (Raspberry Pi 4/5 with a 64-bit OS; 32-bit is not built or tested).

The examples below have everything in them: editing, uploading your own icons and backgrounds, and the button that restarts homepage. You can [leave parts out](#what-the-lines-mean).

### 1. Create a `docker-compose.yml`

Create a folder for YAHEY!, for example `/opt/yahey`, and put a file named `docker-compose.yml` into it. Copy the example that matches your setup.

#### homepage runs on the same machine

```yaml
services:
  yahey:
    image: ghcr.io/thorli/yahey:latest
    container_name: yahey
    restart: unless-stopped
    ports:
      - "8085:8085"                      # open YAHEY! at http://your-server:8085
    environment:
      PUID: "1000"                       # the Linux user YAHEY! runs as:
      PGID: "1000"                       # the owner of homepage's config folder
      HPE_DOCKER_PROXY: "http://docker-proxy:2375"   # for the restart button
    volumes:
      - /opt/yahey/data:/data            # YAHEY!'s own files
      - /opt/homepage/config:/config     # homepage's config folder  <- CHANGE THIS
      - /opt/homepage/icons:/icons       # your own icons            <- CHANGE THIS
      - /opt/homepage/images:/images     # your own backgrounds      <- CHANGE THIS

  docker-proxy:                          # lets YAHEY! restart homepage, see "Why the Docker proxy?"
    image: wollomatic/socket-proxy:1
    container_name: yahey-docker-proxy
    restart: unless-stopped
    user: "0:0"                          # needed to open the Docker socket
    read_only: true
    cap_drop: [ALL]
    environment:
      SP_LISTENIP: "0.0.0.0"
      SP_ALLOWFROM: "yahey"              # only YAHEY! may ask
      SP_ALLOW_POST: "/containers/homepage/restart"   # name of homepage's container  <- CHECK THIS
      SP_ALLOW_GET: "/containers/homepage/json"       # the same name; see "Two things to know"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
```

**Good to know:** [what the lines mean](#what-the-lines-mean) · [why there is a Docker proxy, and which one](#why-the-docker-proxy) · [how to update and stop YAHEY!](#update-and-stop)

#### homepage runs on another machine

YAHEY! connects over SSH, so there is nothing to mount and you don't need a proxy. Pictures and the restart button work over the same connection.

```yaml
services:
  yahey:
    image: ghcr.io/thorli/yahey:latest
    container_name: yahey
    restart: unless-stopped
    ports:
      - "8085:8085"                      # open YAHEY! at http://your-server:8085
    volumes:
      - /opt/yahey/data:/data            # YAHEY!'s own files
```

**Good to know:** [what the lines mean](#what-the-lines-mean) · [what the restart button needs over SSH](#restart-button) · [how to update and stop YAHEY!](#update-and-stop)

#### You do not have homepage yet

This installs homepage and YAHEY! together. Folders, users and the restart button already fit, you only have to change the address.

<details>
<summary>The <code>docker-compose.yml</code> with homepage and YAHEY!</summary>

```yaml
services:
  homepage:
    image: ghcr.io/gethomepage/homepage:latest
    container_name: homepage
    restart: unless-stopped
    ports:
      - "3000:3000"                      # open homepage at http://your-server:3000
    environment:
      HOMEPAGE_ALLOWED_HOSTS: "your-server:3000"     # the address you type in the browser  <- CHANGE THIS
      PUID: "1000"                       # the same user as for YAHEY!
      PGID: "1000"
    volumes:
      - /opt/homepage/config:/app/config
      - /opt/homepage/icons:/app/public/icons
      - /opt/homepage/images:/app/public/images

  yahey:
    image: ghcr.io/thorli/yahey:latest
    container_name: yahey
    restart: unless-stopped
    ports:
      - "8085:8085"                      # open YAHEY! at http://your-server:8085
    environment:
      PUID: "1000"
      PGID: "1000"
      HPE_DOCKER_PROXY: "http://docker-proxy:2375"   # for the restart button
    volumes:
      - /opt/yahey/data:/data            # YAHEY!'s own files
      - /opt/homepage/config:/config     # the same three folders as above
      - /opt/homepage/icons:/icons
      - /opt/homepage/images:/images

  docker-proxy:                          # lets YAHEY! restart homepage, see "Why the Docker proxy?"
    image: wollomatic/socket-proxy:1
    container_name: yahey-docker-proxy
    restart: unless-stopped
    user: "0:0"                          # needed to open the Docker socket
    read_only: true
    cap_drop: [ALL]
    environment:
      SP_LISTENIP: "0.0.0.0"
      SP_ALLOWFROM: "yahey"              # only YAHEY! may ask
      SP_ALLOW_POST: "/containers/homepage/restart"
      SP_ALLOW_GET: "/containers/homepage/json"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
```

</details>

**Good to know:** [what the lines mean](#what-the-lines-mean) · [why there is a Docker proxy, and which one](#why-the-docker-proxy) · [how to update and stop YAHEY!](#update-and-stop)

#### Your own icons and backgrounds: two lines for homepage

You can [upload your own icons and background pictures](#your-own-icons-and-backgrounds) in YAHEY!, but homepage has to find them too. YAHEY! puts them into two folders on your server, one for icons and one for backgrounds. homepage only shows them if its container has the same two folders mounted.

If you took the example with homepage and YAHEY! together, that's already done. If you use SSH, wait for [step 3](#3-create-your-account-and-connect), where the assistant creates the folders and shows you the lines. Otherwise add these two lines to the `volumes:` in **homepage's own** `docker-compose.yml`, not in the one of YAHEY!:

```yaml
      - /opt/homepage/icons:/app/public/icons
      - /opt/homepage/images:/app/public/images
```

If there are already lines that end in `/app/public/icons` or `/app/public/images`, keep them and use their folders for YAHEY! instead.

Just save the file for now. [Step 2](#2-start-it) tells you when homepage needs a new start.

#### What the lines mean

A line with two parts separated by `:` always reads **on your server : inside the container**. You only ever change the **left** part.

| Line | What it does | Do you change it? |
|---|---|---|
| `/opt/homepage/config:/config` | The folder with homepage's `services.yaml`, `settings.yaml` and so on. YAHEY! reads and writes these files. | **Yes.** Put your own folder on the left. |
| `/opt/homepage/icons:/icons`<br>`/opt/homepage/images:/images` | The folders for [your own icons and backgrounds](#your-own-icons-and-backgrounds). | **Yes**, to the same folders as in homepage's file. Leave both lines out if you do not want to upload pictures. |
| `/opt/yahey/data:/data` | Where YAHEY! keeps its own things: your login, the SSH key, the backups and your own design templates. | Only if you want another place, for example `/srv/yahey:/data`. |
| `"8085:8085"` | The port you type in the browser. | Only if 8085 is taken. `"9000:8085"` gives you `http://your-server:9000`. |
| [`PUID` / `PGID`](#puid) | The Linux user and group YAHEY! works as. That user must be allowed to write the config folder. | Only if your config folder belongs to someone else (see below). |
| [`HPE_DOCKER_PROXY`](#hpe-docker-proxy) and the whole `docker-proxy` block | Needed for the [restart button](#restart-button), so that YAHEY! does not get the Docker socket itself. [Why, and which one](#why-the-docker-proxy). | Only the name in the two lines with `/containers/homepage/`, if homepage's container is not called `homepage`; `docker ps` lists the names. Leave both out if you do not want the button. |
| `image: …/yahey:latest` | Which version is downloaded. `latest` is always the newest release that has an image. | Only if you want to stay on one version: `ghcr.io/thorli/yahey:1.0.0`. |

**Where is my homepage config folder?** Open the `docker-compose.yml` of homepage itself and look for the line that ends in `:/app/config`. The part before the colon is your folder:

```yaml
# homepage's own file says:
      - /home/pi/homepage/config:/app/config
# so YAHEY! gets:
      - /home/pi/homepage/config:/config
```

**Which user?** `ls -ln` shows who owns the folder as two numbers:

```bash
ls -ln /opt/homepage/config
# -rw-r--r-- 1 1000 1000  2318 services.yaml   ->  PUID: "1000", PGID: "1000"
# -rw-r--r-- 1 1001 1001  2318 services.yaml   ->  PUID: "1001", PGID: "1001"
```

### 2. Start it

In the folder with your `docker-compose.yml`:

```bash
docker compose up -d
```

If you've added the two lines for homepage, run the same command in the folder of homepage's file afterwards. A plain restart isn't enough for that. With homepage on another machine, wait until the assistant has created the folders in step 3.

Docker downloads the image and creates missing folders. The container only starts as root to give the `PUID` user its data folder, and the picture folders if they are still empty. After that, YAHEY! runs as that user.

<details>
<summary>Never run the container as root</summary>

Replace `PUID`/`PGID` with a `user: "1000:1000"` line. Then you create the folders yourself before the first start:

```bash
sudo mkdir -p /opt/yahey/data /opt/homepage/icons /opt/homepage/images
sudo chown 1000:1000 /opt/yahey/data /opt/homepage/icons /opt/homepage/images
```
</details>

### 3. Create your account and connect

1. Open `http://<your-server>:8085` and choose a user name and password. Do this right after the first start, because whoever opens the page first creates the account.
2. The setup assistant asks where your homepage files are:
   - **On this server:** pick `/config`.
   - **SSH:** enter the machine, the user and the config folder **on that machine** (for example `/opt/homepage/config`). The user must be allowed to write that folder. The assistant shows you a public key. Add it to the user's `~/.ssh/authorized_keys`, then confirm the fingerprint of the machine.
3. For your own pictures, click **Use /icons, /images**. With SSH, click **Create folders** instead. **Lines for docker-compose.yml** then shows you the two lines for homepage. Add them to its file and run `docker compose up -d` there.
4. For the restart button, enter the name of homepage's container in the last step, usually `homepage`. If you use the proxy, it must be the same name as in `SP_ALLOW_POST` and `SP_ALLOW_GET`.

The assistant tests the connection, and then YAHEY! loads your files. The content of your files stays as it is until you press **Publish**. You can change all of this later under **Basic setup** in the gear menu, or with the plug icon in the header.

### Update and stop

Update to the newest release:

```bash
docker compose pull && docker compose up -d
```

`docker compose down` stops YAHEY!. Your data stays.

### Your own icons and backgrounds

Once the two folders are set up, you find **Upload** and **Manage** in the icon picker and under Design → Background. Design → Own pictures shows both folders together. A picture can have up to 10 MB, as PNG, JPG, WebP, GIF, SVG or ICO.

- homepage only sees new pictures after a restart, for example with the [restart button](#restart-button).
- **Replace** keeps the file name, so every entry with that picture shows the new one. It has to be the same type of file.
- **Delete** first tells you which entries use the picture. They keep the path and show no picture until you change it.
- Pictures aren't part of the backups. Uploading, replacing and deleting work at once, not when you publish.

### Restart button

The button above the preview restarts homepage. You see it once you've entered the name of homepage's container under **Basic setup** → **homepage** (gear menu). After you've uploaded a picture, a note reminds you to restart.

If YAHEY! may also ask Docker about homepage (over SSH, or with `SP_ALLOW_GET`), it can do a bit more:

- It waits after a restart until homepage is ready, and tells you if it doesn't come back.
- It notices when you've restarted homepage somewhere else, and removes the note.
- It tells you if homepage hasn't mounted the folders for your pictures or uses different ones.
- It shows homepage's version under Help → Widget catalogue, and whether the catalogue is newer.

**With a mounted folder**, YAHEY! asks a small proxy in front of Docker. That's the `docker-proxy` block in the example, and [here is why](#why-the-docker-proxy).

**With SSH**, YAHEY! runs `docker restart <name>` and `docker container inspect <name>` as the SSH user. That user must be allowed to run `docker` without `sudo`, usually as a member of the `docker` group. Be aware that members of that group effectively have root rights on the machine.

### Why the Docker proxy?

You can edit and publish without any access to Docker. YAHEY! only needs it for two things:

- **Restarting homepage.** homepage looks for icons and backgrounds only when it starts. If you upload a new picture, it doesn't show up until homepage has been restarted. With access to Docker, that's one click in YAHEY!.
- **Asking how homepage is doing.** Docker knows whether homepage is running again after a restart, which version it is and which folders it has mounted. That's how YAHEY! can tell you that homepage can't see your picture folders, or that the widget catalogue is newer than your homepage.

Mounting the Docker socket straight into a container isn't best practice, because whoever has the socket controls the whole machine, even with `:ro`. homepage's docs [don't recommend it](https://gethomepage.dev/installation/docker/#running-as-non-root) either and describe a proxy as the safer way. So YAHEY! only talks to a proxy, which passes on nothing but what you allow.

You don't need the proxy if you connect over **SSH**, because YAHEY! then asks Docker over that connection. You can also do without all this and restart homepage yourself. In both cases leave out the `docker-proxy` block and `HPE_DOCKER_PROXY`.

I prefer [wollomatic/socket-proxy](https://github.com/wollomatic/socket-proxy), because it's the more elegant solution and lets me set exactly what is allowed: restart homepage, read its details, nothing else.

[Tecnativa/docker-socket-proxy](https://github.com/Tecnativa/docker-socket-proxy), the one in homepage's docs, can do the same, but **only if you allow almost everything**. It has coarse switches that always apply to all containers. For the restart button alone, YAHEY! may already restart and stop every one of them. For the [extras](#restart-button) as well, it may even create and delete containers, and that means control over the whole machine. That's why the block below only has the restart button.

<details>
<summary>The <code>docker-proxy</code> block with Tecnativa</summary>

Replace the whole `docker-proxy` block of the example with this one. The rest stays the same.

```yaml
  docker-proxy:
    image: tecnativa/docker-socket-proxy:latest
    container_name: yahey-docker-proxy
    restart: unless-stopped
    environment:
      POST: "1"
      ALLOW_RESTARTS: "1"                # stop, restart and kill containers, no other changes
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
```

`CONTAINERS: "1"` would switch on the extras, but I advise against it for the reason above. If you already run such a proxy for homepage's Docker status, give YAHEY! its own.
</details>

#### Two things to know

- **No `ports:` for the proxy.** Only YAHEY! should reach it, not your whole network.
- **`SP_ALLOW_GET` also shows YAHEY! homepage's environment variables**, because Docker always sends them along. YAHEY! doesn't save, log or show them. If you keep passwords there as `HOMEPAGE_VAR_…`, you can leave the line out. The restart button works without it.

### HTTPS with Caddy

YAHEY! itself speaks plain HTTP, like homepage. That's fine in a home network you trust. If you'd rather have HTTPS, put a reverse proxy in front. [Caddy](https://caddyserver.com) needs very little for it.

First create a folder called `caddy` next to your `docker-compose.yml`, and in it a file called `Caddyfile`:

```
yahey.home.arpa {              # the name you want to open       <- CHANGE THIS
    tls internal               # Caddy makes the certificate itself
    reverse_proxy yahey:8085
}
```

Ports 80 and 443 have to be free on your server. Pi-hole or a NAS often use them already. If 80 is taken, leave its line out below and type the `https://` yourself. If 443 is taken, leave out the line with 80 as well, write `"8443:443"` and open `https://yahey.home.arpa:8443`.

Then change three things in the `docker-compose.yml`:

```yaml
services:
  yahey:
    # 1. delete "ports:" and the line with 8085 below it: only Caddy may reach YAHEY!
    environment:
      HPE_TRUST_PROXY: "1"               # 2. add this line, keep the others

  caddy:                                 # 3. add this block
    image: caddy:2
    container_name: yahey-caddy
    restart: unless-stopped
    ports:
      - "80:80"                          # only sends you on to HTTPS
      - "443:443"
    volumes:
      - ./caddy:/etc/caddy:ro            # the folder with your Caddyfile
      - caddy-data:/data                 # Caddy's certificates

volumes:
  caddy-data:
```

The name has to point to your server, for example with a DNS entry in your router or Pi-hole. Run `docker compose up -d` and open `https://yahey.home.arpa`. If you change the `Caddyfile` later, run `docker compose restart caddy`.

Your browser is going to warn you, because it doesn't know Caddy's certificate yet. Don't get used to clicking that away. Copy the root certificate out of the container and install it on every device you use YAHEY! on:

```bash
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt caddy-root.crt
```

Some browsers, such as Firefox, may want it in their own settings too. Pictures with an `http://` address can stay empty in the preview, because browsers don't like mixing the two. Your homepage isn't affected.

**With your own domain** there is no warning. Delete the line `tls internal`, and Caddy gets a certificate from Let's Encrypt. For that, the domain has to lead to your server and ports 80 and 443 have to be reachable from the internet, so your sign-in page is too. I don't recommend that: stay with `tls internal`, or use a VPN when you're out. If you do it anyway, create your account before you open the ports.

**You already have a reverse proxy**, such as Traefik or Nginx Proxy Manager? Then you don't need Caddy. Put `yahey` in the same Docker network as the proxy. If you use the restart button, list `default` under its `networks:` as well, or YAHEY! loses the `docker-proxy`. Then point the proxy at `yahey:8085`, delete `ports:` and set [`HPE_TRUST_PROXY`](#hpe-trust-proxy) as above.

### Troubleshooting

| Problem | Solution |
|---|---|
| The container stops right after starting | YAHEY! may not write its data folder; `docker compose logs yahey` names the user and the command. This only happens with a `user:` line or a folder that cannot change owner (some network shares): `sudo chown -R 1000:1000 /opt/yahey/data` |
| "Publish" or the connection test fails on a mounted folder | The `PUID` user may not write the config folder. Put the two numbers that `ls -ln /opt/homepage/config` shows into `PUID` and `PGID` |
| Uploading a picture fails on a mounted folder | The `PUID` user may not write the picture folders: `sudo chown 1000:1000 /opt/homepage/icons /opt/homepage/images`, with your own `PUID` and `PGID` if you set them |
| The restart button says that the Docker proxy does not allow it | The container name under **Basic setup** → **homepage** and the one in `SP_ALLOW_POST` differ. After changing the file, run `docker compose up -d` again |
| Help → Widget catalogue does not show homepage's version | YAHEY! may not ask Docker about homepage: check the name in `SP_ALLOW_GET`. With [`HPE_LOG_LEVEL: "debug"`](#hpe-log-level) the log gives the reason |
| The page asks for a setup code | You set [`HPE_SETUP_CODE`](#hpe-setup-code). The code is in `docker compose logs yahey`, printed while no account exists |
| Something fails and the message on the page does not say why | **Settings → Log** names the reason. If not, set the level there to `debug` and try again. If you cannot sign in, use `docker compose logs yahey` and [`HPE_LOG_LEVEL: "debug"`](#hpe-log-level) |
| Forgot the password | Delete `auth.json` in the data folder and restart the container |

### Other ways to get the image

<details>
<summary><b>Build the image yourself</b></summary>

Replace the `image:` line with a `build:` line. Docker then fetches the source of that version and builds it, which takes a few minutes:

```yaml
    build: https://github.com/thorli/yahey.git#v1.0.0
```

```bash
docker compose up -d --build
```
</details>

<details>
<summary><b>Image files for machines without internet access</b></summary>

Most [releases](https://github.com/thorli/yahey/releases) have image files for x86-64 and arm64 and their SHA-256 sums. For example:

```bash
docker load < yahey-1.0.0-amd64.tar.gz      # or ...-arm64.tar.gz on a Raspberry Pi
```

Then use `image: yahey:1.0.0-amd64` as the `image:` line.
</details>

<details>
<summary><b>Build on a faster computer for a Raspberry Pi</b></summary>

```bash
docker buildx build --platform linux/arm64 -t yahey:arm64 --load .
```

```bash
docker save yahey:arm64 | ssh pi@raspberrypi.local docker load
```

Then use `image: yahey:arm64` as the `image:` line.
</details>

## Install without Docker

<details>
<summary><b>Windows (script)</b></summary>

Needs [Node.js](https://nodejs.org) 22 or newer. Double-click `scripts\start-app.bat`, or run it in a terminal. The script installs missing packages, builds the app when needed, starts the server and opens <http://127.0.0.1:8085/>. Options (port, data folder, config folder, `-Stop` …) are listed in [docs/development.md](docs/development.md#windows-start-script).
</details>

<details>
<summary><b>Node.js (Linux, macOS, Windows)</b></summary>

```bash
git clone https://github.com/thorli/yahey.git
cd yahey
npm ci
npm run build
HPE_WEB_DIR=apps/web/dist HPE_DATA_DIR=./data node apps/server/dist/server.mjs
```

Open <http://127.0.0.1:8085>. The server listens on `127.0.0.1` only unless you set [`HPE_HOST`](#hpe-host).
</details>

## Environment variables

You don't need any of these to get started, the examples already have what they need. With Docker they go into the `environment:` block of `yahey`, for example `HPE_LOG_LEVEL: "debug"`. Without Docker you set them before you start the server.

| Variable | What it does | When you set it | Default |
|---|---|---|---|
| <a id="puid"></a>`PUID`, `PGID` | The Linux user and group YAHEY! works as. Docker only. | Your config folder belongs to someone else ([how to find out](#what-the-lines-mean)). | `1000` |
| <a id="hpe-docker-proxy"></a>`HPE_DOCKER_PROXY` | Address of the [Docker proxy](#why-the-docker-proxy), for example `http://docker-proxy:2375`. | You want the [restart button](#restart-button) with a mounted folder. | – |
| <a id="hpe-trust-proxy"></a>`HPE_TRUST_PROXY` | `1` tells YAHEY! that it runs behind a reverse proxy with HTTPS. | You open YAHEY! through Caddy, Traefik, Nginx Proxy Manager or similar ([example with Caddy](#https-with-caddy)). **Only** set it if nobody can reach port 8085 directly, otherwise the limit on wrong passwords can be bypassed. | off |
| <a id="hpe-setup-code"></a>`HPE_SETUP_CODE` | With `1` you need a one-time code from the log (`docker compose logs yahey`) to create the account. | Others can reach the port before you have created your account. | off |
| <a id="hpe-log-level"></a>`HPE_LOG_LEVEL` | How much the log says: `error`, `warn`, `info` or `debug`. A level you choose under **Settings → Log** wins. | `debug` when you are hunting a problem, `warn` for a quiet log. | `info` |
| <a id="hpe-debug"></a>`HPE_DEBUG` | `1` adds views that show internal state. `Alt+Shift+D` switches them on and off. | You are hunting a problem. | off |
| <a id="hpe-host"></a>`HPE_HOST`, `HPE_PORT` | Address and port the server listens on. | Without Docker: `0.0.0.0` if other devices should reach YAHEY!. | `127.0.0.1`, `8085` |
| <a id="hpe-data-dir"></a>`HPE_DATA_DIR` | Folder for your account, settings, SSH key, drafts and backups. | Without Docker, if you want another place. | `./data` |
| <a id="hpe-web-dir"></a>`HPE_WEB_DIR` | Folder with the built web interface. | Without Docker: `apps/web/dist`. | – |
| <a id="hpe-config-dir"></a>`HPE_CONFIG_DIR` | homepage's config folder, until you save a connection in the setup assistant. | Without Docker, if you want it filled in already. | – |
| <a id="hpe-browse-roots"></a>`HPE_BROWSE_ROOTS` | The only folders the setup assistant may use on this server, separated by commas. | Without Docker. The folders for icons and backgrounds must be in the list too. | `HPE_CONFIG_DIR` |

With Docker you don't need the last five rows, the image already fits the examples.

## Settings in the editor

| What | Where |
|---|---|
| Connection, folders, dashboard link and restart button | gear menu → Basic setup, or the plug icon |
| Number of automatic backups kept (default 5) | Backups |
| User name and password | account menu (person icon) → Change credentials… |
| Theme, font size, language, navigation position | gear menu |
| Bring the widget catalogue up to a newer homepage version | help menu → Widget catalogue |
| Get told about newer versions of YAHEY! | help menu → Release notes |

## Security

YAHEY! is meant for your home network. It speaks plain HTTP and **should not be exposed to the internet**. Whoever can sign in can change your dashboard and, with SSH, write files on the connected machine. Details in [docs/security.md](docs/security.md).

## Development

```bash
npm ci
npm run dev          # web interface on http://127.0.0.1:5173
npm run dev:server   # server on http://127.0.0.1:8085
npm test             # unit tests of all packages
```

The repository is an npm workspace: `packages/core` (model, YAML reading and writing, catalogue), `apps/web` (React, Vite, Tailwind) and `apps/server` (Fastify). More in [docs/development.md](docs/development.md).

Bug reports, ideas and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

YAHEY! is free software under the [GNU General Public License v3.0](LICENSE) (GPL-3.0-only), the same licence as homepage. The licences of the packages and fonts it contains are in every image and at `http://<your-server>:8085/licenses.txt`. The widget catalogue and several hint texts are derived from [gethomepage/homepage](https://github.com/gethomepage/homepage).

The design templates are our own work, inspired by dashboards other people have shared: thanks to [Meikel-Garvey](https://gitea.com/Meikel-Garvey/getHomepage-Dashboard), [Dracula](https://draculatheme.com/homepage-app), [10mfox](https://github.com/10mfox/Gethomepage-Custom-Css), and javijuji, alexdelprete, sgastol, ArbiterGR, karolhel, mlofjard, Fernando-Checa, mattdmoore, TheoGal, gwa99a9, My-Random-Thoughts, ketomagasaki, HaltCatch, Matttx and ichasecorals from the thread [Share your homepage](https://github.com/gethomepage/homepage/discussions/473) in the GitHub discussions of the homepage project. They contain no code or pictures from these projects. The colours of two templates follow the palettes of [Catppuccin](https://github.com/catppuccin/catppuccin) and Dracula; YAHEY! is not affiliated with or endorsed by either project.
