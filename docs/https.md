# HTTPS with Caddy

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

**You already have a reverse proxy**, such as Traefik or Nginx Proxy Manager? Then you don't need Caddy. Put `yahey` in the same Docker network as the proxy. If you use the restart button, list `default` under its `networks:` as well, or YAHEY! loses the `docker-proxy`. Then point the proxy at `yahey:8085`, delete `ports:` and set [`HPE_TRUST_PROXY`](../README.md#hpe-trust-proxy) as above.
