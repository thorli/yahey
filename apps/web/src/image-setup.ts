// What the basic setup offers to copy for homepage's picture folders and the restart button.
import { IMAGE_KINDS } from "@hpe/core";
import type { ImageDirs } from "./local-image";

/** Entries for `volumes:` that mount the folders of the host in homepage or in YAHEY! */
export const volumeLines = (host: ImageDirs, target: "homepage" | "yahey"): string =>
  IMAGE_KINDS.filter((k) => host[k]).map((k) => `- ${host[k]}:${target === "homepage" ? "/app/public" : ""}/${k}`).join("\n");

const quote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
/** Creates the folders for this user. Existing ones only change their owner (`install -d` would reset their mode too) */
export const ownerCommand = (user: string, dirs: ImageDirs): string => {
  const paths = IMAGE_KINDS.map((k) => dirs[k]).filter(Boolean).map(quote).join(" ");
  return `sudo mkdir -p ${paths} && sudo chown ${quote(user)} ${paths}`;
};

const each = (value: (k: keyof ImageDirs) => string): ImageDirs => ({ icons: value("icons"), images: value("images") });
/** The fields without the folders that were created for another machine or config folder */
export const withoutCreated = (dirs: ImageDirs, created: ImageDirs): ImageDirs => each((k) => (dirs[k] === created[k] ? "" : dirs[k]));
/** Host folders to offer lines for when YAHEY! uses mounted folders. None where the user keeps the pictures elsewhere: homepage has a mount for that already, and the line would replace it */
export const linesFor = (host: ImageDirs, entered: ImageDirs, found: ImageDirs): ImageDirs => each((k) => (entered[k].trim() && entered[k].trim() !== found[k] ? "" : host[k]));

/** The Docker proxy for the restart button. The same block as in the README (tested). */
export const proxyCompose = (container: string): string => `services:
  yahey:
    environment:
      HPE_DOCKER_PROXY: "http://docker-proxy:2375"

  docker-proxy:
    image: wollomatic/socket-proxy:1
    container_name: yahey-docker-proxy
    restart: unless-stopped
    user: "0:0"
    read_only: true
    cap_drop: [ALL]
    environment:
      SP_LISTENIP: "0.0.0.0"
      SP_ALLOWFROM: "yahey"
      SP_ALLOW_POST: "/containers/${container}/restart"
      SP_ALLOW_GET: "/containers/${container}/json"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro`;
