# Using Tecnativa's proxy

The [examples in the README](../README.md#homepage-runs-on-the-same-machine) use wollomatic/socket-proxy, and I recommend staying with it.

[Tecnativa/docker-socket-proxy](https://github.com/Tecnativa/docker-socket-proxy), the one in homepage's docs, can do the same, but **only if you allow almost everything**. It has coarse switches that always apply to all containers. For the restart button alone, YAHEY! may already restart and stop every one of them. For the [extras](../README.md#restart-button) as well, it may even create and delete containers, and that means control over the whole machine. That's why the block below only has the restart button.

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
