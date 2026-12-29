/* ---------------------- Data of homepage ---------------------- */

import type { Pair } from './types';

/* Shades 50, 100, 200 … 900 of each palette as "r g b", from theme.css of homepage v2.11.0. A dark page uses 800 as its ground, a light one 50. */
export const PALETTES: Record<string, string> = {
  slate: "248 250 252, 241 245 249, 226 232 240, 203 213 225, 148 163 184, 100 116 139, 71 85 105, 51 65 85, 30 41 59, 15 23 42",
  gray: "249 250 251, 243 244 246, 229 231 235, 209 213 219, 156 163 175, 107 114 128, 75 85 99, 55 65 81, 31 41 55, 17 24 39",
  zinc: "250 250 250, 244 244 245, 228 228 231, 212 212 216, 161 161 170, 113 113 122, 82 82 91, 63 63 70, 39 39 42, 24 24 27",
  neutral: "250 250 250, 245 245 245, 229 229 229, 212 212 212, 163 163 163, 115 115 115, 82 82 82, 64 64 64, 38 38 38, 23 23 23",
  stone: "250 250 249, 245 245 244, 231 229 228, 214 211 209, 168 162 158, 120 113 108, 87 83 78, 68 64 60, 41 37 36, 28 25 23",
  red: "254 242 242, 254 226 226, 254 202 202, 252 165 165, 248 113 113, 239 68 68, 220 38 38, 185 28 28, 153 27 27, 127 29 29",
  orange: "255 247 237, 255 237 213, 254 215 170, 253 186 116, 251 146 60, 249 115 22, 234 88 12, 194 65 12, 154 52 18, 124 45 18",
  amber: "255 251 235, 254 243 199, 253 230 138, 252 211 77, 251 191 36, 245 158 11, 217 119 6, 180 83 9, 146 64 14, 120 53 15",
  yellow: "254 252 232, 254 249 195, 254 240 138, 253 224 71, 250 204 21, 234 179 8, 202 138 4, 161 98 7, 133 77 14, 113 63 18",
  lime: "247 254 231, 236 252 203, 217 249 157, 190 242 100, 163 230 53, 132 204 22, 101 163 13, 77 124 15, 63 98 18, 54 83 20",
  green: "240 253 244, 220 252 231, 187 247 208, 134 239 172, 74 222 128, 34 197 94, 22 163 74, 21 128 61, 22 101 52, 20 83 45",
  emerald: "236 253 245, 209 250 229, 167 243 208, 110 231 183, 52 211 153, 16 185 129, 5 150 105, 4 120 87, 6 95 70, 6 78 59",
  teal: "240 253 250, 204 251 241, 153 246 228, 94 234 212, 45 212 191, 20 184 166, 13 148 136, 15 118 110, 17 94 89, 19 78 74",
  cyan: "236 254 255, 207 250 254, 165 243 252, 103 232 249, 34 211 238, 6 182 212, 8 145 178, 14 116 144, 21 94 117, 22 78 99",
  sky: "240 249 255, 224 242 254, 186 230 253, 125 211 252, 56 189 248, 14 165 233, 2 132 199, 3 105 161, 7 89 133, 12 74 110",
  blue: "239 246 255, 219 234 254, 191 219 254, 147 197 253, 96 165 250, 59 130 246, 37 99 235, 29 78 216, 30 64 175, 30 58 138",
  indigo: "238 242 255, 224 231 255, 199 210 254, 165 180 252, 129 140 248, 99 102 241, 79 70 229, 67 56 202, 55 48 163, 49 46 129",
  violet: "245 243 255, 237 233 254, 221 214 254, 196 181 253, 167 139 250, 139 92 246, 124 58 237, 109 40 217, 91 33 182, 76 29 149",
  purple: "250 245 255, 243 232 255, 233 213 255, 216 180 254, 192 132 252, 168 85 247, 147 51 234, 126 34 206, 107 33 168, 88 28 135",
  fuchsia: "253 244 255, 250 232 255, 245 208 254, 240 171 252, 232 121 249, 217 70 239, 192 38 211, 162 28 175, 134 25 143, 112 26 117",
  pink: "253 242 248, 252 231 243, 251 207 232, 249 168 212, 244 114 182, 236 72 153, 219 39 119, 190 24 93, 157 23 77, 131 24 67",
  rose: "255 241 242, 255 228 230, 254 205 211, 253 164 175, 251 113 133, 244 63 94, 225 29 72, 190 18 60, 159 18 57, 136 19 55",
  white: "255 255 255, 120 120 120, 120 120 120, 120 120 120, 120 120 120, 60 60 60, 120 120 120, 40 40 40, 255 255 255, 120 120 120",
};
export const LANGUAGES = ["ca","de","en","es","fr","he","hr","hu","it","nb-NO","nl","pt","ru","sv","vi","zh-Hans","zh-Hant"];

/** What is known about an option: a free text, true or false, one of a list, text with suggestions, several values.
    v its values, d the default if it is one of them, e an example (only where the template has none). Any other value stays possible. */
export interface OptionInfo { k: 'text' | 'switch' | 'list' | 'free' | 'multi'; v?: string[]; d?: string; e?: string }
/** A service widget: s docs page, d docs page of the target (alias), t type value, n display name, f config keys with example, a allowed fields, b nested block, o what is known about options beyond the examples */
export interface CatalogEntry { s: string; d?: string; t: string; n: string; f: Array<[string, string]>; a?: string[]; b?: string; o?: Record<string, OptionInfo> }
export interface InfoWidgetEntry { type: string; label: string; doc: string; verified: boolean; fields: Array<[string, string]>; o?: Record<string, OptionInfo> }

/* Catalog of all service widgets.
   Stand: homepage v2.11.0 (97a6982), 2026-12-22. Erzeugt am 2026-12-28.
   s = docs page, d = docs page of the target for aliases, t = type value, n = display name, f = fields,
   a = allowed fields values, b = nested block, o = kinds and values of options. */
export const CATALOG_META = {"ref":"v2.11.0","sha":"97a69822f95b7ca62e8f1b1e6f551875b92433c0","date":"2026-12-22"};
export const WIDGET_CATALOG: CatalogEntry[] = [
  {s:"adguard-home", t:"adguard", n:"Adguard Home", f:[["url","http://adguard.host.or.ip"],["username","admin"],["password","password"]], a:["queries", "blocked", "filtered", "latency"]},
  {s:"apcups", t:"apcups", n:"APC UPS Monitoring", f:[["url","tcp://your.acpupsd.host:3551"]], a:["status", "load", "bcharge", "timeleft"]},
  {s:"arcane", t:"arcane", n:"Arcane", f:[["url","http://localhost:3552"],["env","0"],["key","your-api-key"],["version","2"],["fields","[\"running\", \"stopped\", \"total\", \"image_updates\"]"]], a:["running", "stopped", "total", "images", "images_used", "images_unused", "image_updates"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"argocd", t:"argocd", n:"ArgoCD", f:[["url","http://argocd.host.or.ip:port"],["key","argocdapikey"]], a:["apps", "synced", "outOfSync", "healthy", "progressing", "degraded", "suspended", "missing"]},
  {s:"atsumeru", t:"atsumeru", n:"Atsumeru", f:[["url","http://atsumeru.host.or.ip:port"],["username","username"],["password","password"]], a:["series", "archives", "chapters", "categories"]},
  {s:"audiobookshelf", t:"audiobookshelf", n:"Audiobookshelf", f:[["url","http://audiobookshelf.host.or.ip:port"],["key","audiobookshelflapikey"]], a:["podcasts", "podcastsDuration", "books", "booksDuration"]},
  {s:"authentik", t:"authentik", n:"Authentik", f:[["url","http://authentik.host.or.ip:port"],["key","api_token"],["version","2"]], a:["users", "loginsLast24H", "failedLoginsLast24H", "authorizationsLast24H"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"autobrr", t:"autobrr", n:"Autobrr", f:[["url","http://autobrr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["approvedPushes", "rejectedPushes", "filters", "indexers"]},
  {s:"azuredevops", t:"azuredevops", n:"Azure DevOps", f:[["organization","myOrganization"],["project","myProject"],["definitionId","pipelineDefinitionId"],["branchName","branchName"],["userEmail","email"],["repositoryId","prRepositoryId"],["key","personalaccesstoken"]], a:["result", "status", "totalPrs", "myPrs", "approved"]},
  {s:"backrest", t:"backrest", n:"Backrest", f:[["url","http://backrest.host.or.ip"],["username","admin"],["password","admin"]], a:["num_plans", "num_success_latest", "num_failure_latest", "num_success_30", "num_failure_30", "bytes_added_30"]},
  {s:"bazarr", t:"bazarr", n:"Bazarr", f:[["url","http://bazarr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["missingEpisodes", "missingMovies"]},
  {s:"beszel", t:"beszel", n:"Beszel", f:[["url","http://beszel.host.or.ip"],["username","username"],["password","password"],["systemId","systemId"],["version","2"]], a:["systems", "up", "name", "status", "updated", "cpu", "memory", "disk", "network", "temp", "load", "gpu", "uptime", "services", "updates", "battery", "agent"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"booklore", t:"booklore", n:"Booklore", f:[["url","https://booklore.host.or.ip"],["username","username"],["password","password"]], a:["libraries", "books", "reading", "finished"]},
  {s:"bookorbit", t:"bookorbit", n:"BookOrbit", f:[["version","2"],["url","http://bookorbit.host.or.ip:3000"],["username","username"],["password","password"],["key","bookorbitapikey"],["fields","[\"books\", \"authors\", \"reading\", \"finished\"]"]], a:["books", "authors", "series", "storage", "reading", "finished"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"caddy", t:"caddy", n:"Caddy", f:[["url","http://caddy.host.or.ip:adminport"]], a:["upstreams", "requests", "requests_failed"]},
  {s:"calendar", t:"calendar", n:"Calendar", f:[["firstDayInWeek","sunday"],["view","monthly"],["maxEvents","10"],["showTime","true"],["timezone","America/Los_Angeles"]], b:"integrations:\n  - type: sonarr\n    service_group: Media\n    service_name: Sonarr\n    color: teal\n    baseUrl: https://sonarr.domain.url\n    params:\n      unmonitored: true\n  - type: ical\n    url: https://domain.url/with/link/to.ics\n    name: My Events\n    color: zinc\n    params:\n      showName: true", o:{"firstDayInWeek":{"k":"list","v":["monday","tuesday","wednesday","thursday","friday","saturday","sunday"],"d":"monday"},"view":{"k":"list","v":["monthly","agenda"]},"previousDays":{"k":"text","e":"3"}}},
  {s:"calibre-web", t:"calibreweb", n:"Calibre-web", f:[["url","http://your.calibreweb.host:port"],["username","username"],["password","password"]], a:["books", "authors", "categories", "series"]},
  {s:"changedetectionio", t:"changedetectionio", n:"Changedetection.io", f:[["url","http://changedetection.host.or.ip:port"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["diffsDetected", "totalObserved"]},
  {s:"channelsdvrserver", t:"channelsdvrserver", n:"Channels DVR Server", f:[["url","http://server.host.or.ip:port"]], a:["shows", "recordings", "scheduled", "passes"]},
  {s:"checkmk", t:"checkmk", n:"Checkmk", f:[["url","http://checkmk.host.or.ip:port"],["site","your-site-name-cla-by-default"],["username","username"],["password","password"]], a:["serviceErrors", "hostErrors"]},
  {s:"cloudflared", t:"cloudflared", n:"Cloudflare Tunnels", f:[["accountid","accountid"],["tunnelid","tunnelid"],["key","cloudflareapitoken"]], a:["status", "origin_ip"]},
  {s:"coin-market-cap", t:"coinmarketcap", n:"Coin Market Cap", f:[["currency","GBP"],["symbols","[BTC, LTC, ETH]"],["key","apikeyapikeyapikeyapikeyapikey"],["defaultinterval","7d"]], o:{"symbols":{"k":"multi"},"defaultinterval":{"k":"list","v":["1h","24h","7d","30d"],"d":"1h"},"slugs":{"k":"multi","e":"[chia-network, uniswap]"}}},
  {s:"crowdsec", t:"crowdsec", n:"Crowdsec", f:[["url","http://crowdsechostorip:port"],["username","localhost"],["password","password"]], a:["alerts", "bans"]},
  {s:"customapi", t:"customapi", n:"Custom API", f:[["url","http://custom.api.host.or.ip:port/path/to/exact/api/endpoint"],["refreshInterval","10000"],["username","username"],["password","password"],["method","GET"]], b:"headers:\nrequestBody:\ndisplay:\nmappings:\n  - field: key\n    label: Field 1\n    format: text\n  - field: path.to.key2\n    format: number\n    label: Field 2\n  - field: path.to.another.key3\n    label: Field 3\n    format: percent\n  - field: key\n    label: Field 4\n    format: date\n    locale: nl\n    dateStyle: long\n    timeStyle: medium\n  - field: key\n    label: Field 5\n    format: relativeDate\n    locale: nl\n    style: short\n    numeric: auto\n  - field: key\n    label: Field 6\n    format: text\n    additionalField:\n      field: hourly.time.key\n      color: theme\n      format: date\n  - field: key\n    label: Number of things in array\n    format: size\n  - label: Number of items\n    format: size", o:{"method":{"k":"free","v":["GET","POST"],"d":"GET"},"display":{"k":"list","v":["block","list","dynamic-list"],"d":"block"}}},
  {s:"deluge", t:"deluge", n:"Deluge", f:[["url","http://deluge.host.or.ip"],["password","password"],["enableLeechProgress","true"]], a:["leech", "download", "seed", "upload"]},
  {s:"develancacheui", t:"develancacheui", n:"DeveLanCacheUI", f:[["url","http://your.develancacheui_backend.host:port"]], a:["cachehitbytes", "cachemissbytes"]},
  {s:"diskstation", t:"diskstation", n:"Synology Disk Station", f:[["url","http://diskstation.host.or.ip:port"],["username","username"],["password","password"],["volume","volume_N"]], a:["uptime", "volumeAvailable", "resources.cpu", "resources.mem"]},
  {s:"dispatcharr", t:"dispatcharr", n:"Dispatcharr", f:[["url","http://dispatcharr.host.or.ip"],["username","username"],["password","password"],["enableActiveStreams","true"]], a:["channels", "streams"]},
  {s:"dockhand", t:"dockhand", n:"Dockhand", f:[["url","http://localhost:3001"],["environment","local"],["username","your-user"],["password","your-pass"],["key","dockhandapikey"]], a:["running", "total", "stopped", "paused", "pending_updates", "cpu", "memory", "images", "volumes", "stacks", "events_today"]},
  {s:"downloadstation", t:"downloadstation", n:"Synology Download Station", f:[["url","http://downloadstation.host.or.ip:port"],["username","username"],["password","password"]], a:["leech", "download", "seed", "upload"]},
  {s:"duplicati", t:"duplicati", n:"Duplicati", f:[["url","http://duplicati.host.or.ip:8200"],["password","your_duplicati_ui_password"],["fields","[\"jobs\", \"errors\", \"lastBackup\", \"nextRun\"]"]], a:["jobs", "stored", "lastBackup", "nextRun", "running", "warnings", "errors"]},
  {s:"emby", t:"emby", n:"Emby", f:[["url","http://emby.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"],["enableBlocks","true"],["enableNowPlaying","true"],["enableUser","true"],["enableMediaControl","false"],["showEpisodeNumber","true"],["expandOneStreamToTwoRows","false"]], a:["movies", "series", "episodes", "songs"]},
  {s:"esphome", t:"esphome", n:"ESPHome", f:[["url","http://esphome.host.or.ip:port"],["username","myesphomeuser"],["password","myesphomepass"]], a:["total", "online", "offline", "offline_alt", "unknown"]},
  {s:"evcc", t:"evcc", n:"EVCC", f:[["url","http://evcc.host.or.ip:port"]], a:["pv_power", "grid_power", "home_power", "charge_power"]},
  {s:"feed", t:"feed", n:"Feed", f:[["url","https://feeds.bbci.co.uk/news/rss.xml"],["maxItems","5"],["layout","list"],["images","true"]], o:{"layout":{"k":"list","v":["list","grid"],"d":"list"}}},
  {s:"filebrowser", t:"filebrowser", n:"Filebrowser", f:[["url","http://filebrowserhostorip:port"],["username","username"],["password","password"],["authHeader","X-My-Header"]], a:["available", "used", "total"]},
  {s:"fileflows", t:"fileflows", n:"Fileflows", f:[["url","http://your.fileflows.host:port"],["version","2"],["key","yourfenrustoken"]], a:["queue", "processing", "processed", "time", "failed"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"firefly", t:"firefly", n:"Firefly III", f:[["url","https://firefly.host.or.ip"],["key","personalaccesstoken.personalaccesstoken.personalaccesstoken"]], a:["networth", "budget"]},
  {s:"flood", t:"flood", n:"Flood", f:[["url","http://flood.host.or.ip"],["username","username"],["password","password"]], a:["leech", "download", "seed", "upload"]},
  {s:"freshrss", t:"freshrss", n:"FreshRSS", f:[["url","http://freshrss.host.or.ip:port"],["username","username"],["password","password"]], a:["subscriptions", "unread"]},
  {s:"frigate", t:"frigate", n:"Frigate", f:[["url","http://frigate.host.or.ip:port"],["enableRecentEvents","true"],["username","username"],["password","password"]], a:["cameras", "uptime", "version"]},
  {s:"fritzbox", t:"fritzbox", n:"FRITZ!Box", f:[["url","http://192.168.178.1"]], a:["connectionStatus", "uptime", "maxDown", "maxUp", "down", "up", "received", "sent", "externalIPAddress", "externalIPv6Address", "externalIPv6Prefix"]},
  {s:"gamedig", t:"gamedig", n:"GameDig", f:[["serverType","csgo"],["url","udp://server.host.or.ip:port"]], a:["status", "name", "map", "currentPlayers", "players", "maxPlayers", "bots", "ping"]},
  {s:"gatus", t:"gatus", n:"Gatus", f:[["url","http://gatus.host.or.ip:port"]], a:["up", "down", "uptime"]},
  {s:"ghostfolio", t:"ghostfolio", n:"Ghostfolio", f:[["url","http://ghostfoliohost:port"],["key","ghostfoliobearertoken"]], a:["gross_percent_today", "gross_percent_1y", "gross_percent_max", "net_worth"]},
  {s:"gitea", t:"gitea", n:"Gitea", f:[["url","http://gitea.host.or.ip:port"],["key","giteaapitoken"]], a:["repositories", "notifications", "issues", "pulls"]},
  {s:"gitlab", t:"gitlab", n:"Gitlab", f:[["url","http://gitlab.host.or.ip:port"],["key","personal-access-token"],["user_id","123456"]], a:["issues", "merges", "projects", "groups"]},
  {s:"glances", t:"glances", n:"Glances", f:[["url","http://glances.host.or.ip:port"],["username","user"],["password","pass"],["version","5"],["metric","cpu"],["diskUnits","bytes"],["refreshInterval","5000"],["pointsLimit","15"],["chartMin","0"],["chartMax","100"]], o:{"version":{"k":"free","v":["3","4","5"],"d":"3"},"metric":{"k":"free","v":["info","cpu","memory","process","containers","network:","sensor:","disk:","gpu:","fs:"]},"diskUnits":{"k":"list","v":["bytes","bbytes"],"d":"bytes"},"chart":{"k":"switch","e":"false"}}},
  {s:"gluetun", t:"gluetun", n:"Gluetun", f:[["url","http://gluetun.host.or.ip:port"],["key","gluetunkey"],["version","2"]], a:["public_ip", "region", "country", "port_forwarded"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"gotify", t:"gotify", n:"Gotify", f:[["url","http://gotify.host.or.ip"],["key","clientoken"]], a:["apps", "clients", "messages"]},
  {s:"grafana", t:"grafana", n:"Grafana", f:[["version","2"],["alerts","alertmanager"],["url","http://grafana.host.or.ip:port"],["username","username"],["password","password"]], a:["dashboards", "datasources", "totalalerts", "alertstriggered"], o:{"version":{"k":"free","v":["1","2"],"d":"1"},"alerts":{"k":"list","v":["grafana","alertmanager"],"d":"grafana"}}},
  {s:"hdhomerun", t:"hdhomerun", n:"HDHomerun", f:[["url","http://hdhomerun.host.or.ip"],["tuner","0"],["fields","[\"channels\", \"hd\"]"]], a:["channels", "hd", "tunerCount", "channelNumber", "channelNetwork", "signalStrength", "signalQuality", "symbolQuality", "networkRate", "clientIP"]},
  {s:"headscale", t:"headscale", n:"Headscale", f:[["url","http://headscale.host.or.ip:port"],["nodeId","nodeid"],["key","headscaleapiaccesstoken"]], a:["name", "address", "last_seen", "status"]},
  {s:"healthchecks", t:"healthchecks", n:"Health checks", f:[["url","http://healthchecks.host.or.ip:port"],["key","<YOUR_API_KEY>"],["uuid","<CHECK_UUID>"]], a:["status", "last_ping", "up", "down"]},
  {s:"hoarder", d:"karakeep", t:"hoarder", n:"Karakeep (Alias hoarder)", f:[["url","http[s]://karakeep.host.or.ip[:port]"],["key","karakeep_api_key"]], a:["bookmarks", "favorites", "archived", "highlights", "lists", "tags"]},
  {s:"homeassistant", t:"homeassistant", n:"Home Assistant", f:[["url","http://homeassistant.host.or.ip:port"],["key","access_token"]], a:["people_home", "lights_on", "switches_on"], b:"custom:\n  - state: sensor.total_power\n  - state: sensor.total_energy_today\n    label: energy today\n  - template: \"{{ states.switch|selectattr('state','equalto','on')|list|length }}\"\n    label: switches on\n  - state: weather.forecast_home\n    label: wind speed\n    value: \"{attributes.wind_speed} {attributes.wind_speed_unit}\""},
  {s:"homebox", t:"homebox", n:"Homebox", f:[["url","http://homebox.host.or.ip:port"],["username","username"],["password","password"],["fields","[\"items\", \"locations\", \"totalValue\"]"]], a:["items", "totalWithWarranty", "locations", "labels", "users", "totalValue"]},
  {s:"homebridge", t:"homebridge", n:"Homebridge", f:[["url","http://homebridge.host.or.ip:port"],["username","username"],["password","password"]], a:["updates", "child_bridges", "widget.status"]},
  {s:"ical", t:"ical", n:"iCal", f:[]},
  {s:"iframe", t:"iframe", n:"iFrame", f:[["name","myIframe"],["src","http://example.com"]], o:{"classes":{"k":"text","e":"h-60 sm:h-60 md:h-60 lg:h-60 xl:h-60 2xl:h-72"},"referrerPolicy":{"k":"list","e":"same-origin","v":["no-referrer","no-referrer-when-downgrade","origin","origin-when-cross-origin","same-origin","strict-origin","strict-origin-when-cross-origin","unsafe-url"]},"allowPolicy":{"k":"text","e":"autoplay; fullscreen; gamepad"},"allowFullscreen":{"k":"switch","e":"false"},"loadingStrategy":{"k":"list","e":"eager","v":["eager","lazy"]},"allowScrolling":{"k":"list","v":["yes","no"],"d":"yes","e":"no"},"refreshInterval":{"k":"text","e":"2000"}}},
  {s:"immich", t:"immich", n:"Immich", f:[["url","http://immich.host.or.ip"],["key","adminapikeyadminapikeyadminapikey"],["version","2"]], a:["users", "photos", "videos", "storage"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"jackett", t:"jackett", n:"Jackett", f:[["url","http://jackett.host.or.ip"],["password","jackettadminpassword"]], a:["configured", "errored"]},
  {s:"jdownloader", t:"jdownloader", n:"JDownloader", f:[["username","JDownloader Username"],["password","JDownloader Password"],["client","Name of JDownloader Instance"]], a:["downloadCount", "downloadTotalBytes", "downloadBytesRemaining", "downloadSpeed"]},
  {s:"jellyfin", t:"jellyfin", n:"Jellyfin", f:[["url","http://jellyfin.host.or.ip:port"],["key","apikeyapikeyapikeyapikeyapikey"],["version","2"],["enableBlocks","true"],["enableNowPlaying","true"],["enableUser","true"],["enableMediaControl","false"],["showEpisodeNumber","true"],["expandOneStreamToTwoRows","false"]], a:["movies", "series", "episodes", "songs", "albums"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"jellyseerr", d:"seerr", t:"jellyseerr", n:"Seerr Widget (Alias jellyseerr)", f:[["url","http://seerr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["pending", "approved", "available", "completed", "processing", "issues"]},
  {s:"jellystat", t:"jellystat", n:"Jellystat", f:[["url","http://jellystat.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"],["days","30"]], a:["songs", "movies", "episodes", "other"]},
  {s:"karakeep", t:"karakeep", n:"Karakeep", f:[["url","http[s]://karakeep.host.or.ip[:port]"],["key","karakeep_api_key"]], a:["bookmarks", "favorites", "archived", "highlights", "lists", "tags"]},
  {s:"kavita", t:"kavita", n:"Kavita", f:[["url","http://kavita.host.or.ip:port"],["username","username"],["password","password"],["key","kavitaapikey"]], a:["seriesCount", "totalFiles"]},
  {s:"komga", t:"komga", n:"Komga", f:[["url","http://komga.host.or.ip:port"],["username","username"],["password","password"],["key","komgaapikey"]], a:["libraries", "series", "books"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"komodo", t:"komodo", n:"Komodo", f:[["url","http://komodo.hostname.or.ip:port"],["key","K-xxxxxx..."],["secret","S-xxxxxx..."],["showSummary","true"],["showStacks","true"]], a:["servers", "stacks", "containers", "total", "running", "down", "unhealthy", "stopped", "unknown"]},
  {s:"kopia", t:"kopia", n:"Kopia", f:[["url","http://kopia.host.or.ip:port"],["username","username"],["password","password"],["snapshotHost","hostname"],["snapshotPath","path"]], a:["status", "size", "lastrun", "nextrun"]},
  {s:"lidarr", t:"lidarr", n:"Lidarr", f:[["url","http://lidarr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["wanted", "queued", "artists"]},
  {s:"linkwarden", t:"linkwarden", n:"Linkwarden", f:[["url","http://linkwarden.host.or.ip"],["key","myApiKeyHere"]], a:["links", "collections", "tags"]},
  {s:"lubelogger", t:"lubelogger", n:"LubeLogger", f:[["url","https://lubelogger.host.or.ip"],["username","lubeloggerusername"],["password","lubeloggerpassword"],["vehicleID","1"]], a:["vehicles", "serviceRecords", "reminders", "vehicle", "nextReminder"]},
  {s:"mailcow", t:"mailcow", n:"Mailcow", f:[["url","https://mailcow.host.or.ip"],["key","mailcowapikey"]], a:["domains", "mailboxes", "mails", "storage", "aliases", "quarantined"]},
  {s:"maintainerr", t:"maintainerr", n:"Maintainerr", f:[["url","http://maintainerr.host.or.ip:port"],["fields","[\"itemsHandled\", \"episodesHandled\", \"moviesHandled\", \"reclaimable\"]"]], a:["itemsHandled", "episodesHandled", "moviesHandled", "showsHandled", "seasonsHandled", "reclaimable", "movieReclaimable", "showReclaimable", "totalCapacity"]},
  {s:"mastodon", t:"mastodon", n:"Mastodon", f:[["url","https://mastodon.host.name"]], a:["user_count", "status_count", "domain_count"]},
  {s:"mealie", t:"mealie", n:"Mealie", f:[["url","http://mealie-frontend.host.or.ip"],["key","mealieapitoken"],["version","2"]], a:["recipes", "users", "categories", "tags"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"medusa", t:"medusa", n:"Medusa", f:[["url","http://medusa.host.or.ip:port"],["key","medusaapikeyapikeyapikeyapikeyapikey"]], a:["wanted", "queued", "series"]},
  {s:"mikrotik", t:"mikrotik", n:"Mikrotik", f:[["url","https://mikrotik.host.or.ip"],["username","username"],["password","password"]], a:["uptime", "cpuLoad", "memoryUsed", "numberOfLeases"]},
  {s:"minecraft", t:"minecraft", n:"Minecraft", f:[["url","udp://minecraftserveripordomain:port"]], a:["players", "version", "status", "latency"]},
  {s:"miniflux", t:"miniflux", n:"Miniflux", f:[["url","http://miniflux.host.or.ip:port"],["key","minifluxapikey"]], a:["unread", "read"]},
  {s:"mjpeg", t:"mjpeg", n:"MJPEG", f:[["stream","http://mjpeg.host.or.ip/webcam/stream"]], o:{"fit":{"k":"list","v":["contain","cover","fill","none","scale-down"],"d":"contain"}}},
  {s:"moonraker", t:"moonraker", n:"Moonraker (Klipper)", f:[["url","http://moonraker.host.or.ip:port"]], a:["printer_state", "print_status", "print_progress", "layers"], o:{"key":{"k":"text","e":"api_keymoonraker"}}},
  {s:"mylar", t:"mylar", n:"Mylar3", f:[["url","http://mylar3.host.or.ip:port"],["key","yourmylar3apikey"]], a:["series", "issues", "wanted"]},
  {s:"myspeed", t:"myspeed", n:"MySpeed", f:[["url","http://myspeed.host.or.ip:port"],["password","password"]], a:["ping", "download", "upload"]},
  {s:"navidrome", t:"navidrome", n:"Navidrome", f:[["url","http://navidrome.host.or.ip:port"],["user","username"],["token","token"],["salt","randomsalt"]]},
  {s:"netalertx", t:"netalertx", n:"NetAlertX", f:[["url","http://ip:port"],["key","yournetalertxapitoken"],["version","2"]], a:["total", "connected", "new_devices", "down_alerts"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"netbird", t:"netbird", n:"NetBird", f:[["url","https://netbird.host.or.ip"],["key","netbirdpersonalaccesstoken"]], a:["online", "users", "login_expired"]},
  {s:"netdata", t:"netdata", n:"Netdata", f:[["url","http://netdata.host.or.ip"]], a:["warnings", "criticals"]},
  {s:"nextcloud", t:"nextcloud", n:"Nextcloud", f:[["url","https://nextcloud.host.or.ip:port"],["key","token"]], a:["cpuload", "memoryusage", "freespace", "activeusers", "numfiles", "numshares"], o:{"username":{"k":"text","e":"username"},"password":{"k":"text","e":"password"}}},
  {s:"nextdns", t:"nextdns", n:"NextDNS", f:[["profile","profileid"],["key","yourapikeyhere"]], a:["widget.status"]},
  {s:"nginx-proxy-manager", t:"npm", n:"Nginx Proxy Manager", f:[["url","http://npm.host.or.ip"],["username","view_only_username"],["password","view_only_password"]], a:["enabled", "disabled", "total"]},
  {s:"ntfy", t:"ntfy", n:"ntfy", f:[["url","http://ntfy.host.or.ip:port"],["topic","mytopic"]], a:["title", "message", "priority", "lastReceived", "tags"], o:{"key":{"k":"text"},"password":{"k":"text"},"username":{"k":"text"}}},
  {s:"nzbget", t:"nzbget", n:"NZBget", f:[["url","http://nzbget.host.or.ip"],["username","controlusername"],["password","controlpassword"]], a:["rate", "remaining", "downloaded"]},
  {s:"octoprint", t:"octoprint", n:"OctoPrint", f:[["url","http://octoprint.host.or.ip:port"],["key","youroctoprintapikey"]], a:["printer_state", "temp_tool", "temp_bed", "job_completion"]},
  {s:"omada", t:"omada", n:"Omada", f:[["url","http://omada.host.or.ip:port"],["username","username"],["password","password"],["site","sitename"]], a:["connectedAp", "activeUser", "alerts", "connectedGateways", "connectedSwitches"]},
  {s:"ombi", t:"ombi", n:"Ombi", f:[["url","http://ombi.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["pending", "approved", "available"]},
  {s:"opendtu", t:"opendtu", n:"OpenDTU", f:[["url","http://opendtu.host.or.ip"]], a:["yieldDay", "relativePower", "absolutePower", "limit"]},
  {s:"openmediavault", t:"openmediavault", n:"OpenMediaVault", f:[["url","http://omv.host.or.ip"],["username","admin"],["password","pass"],["method","services.getStatus"]], a:["running", "stopped", "total"], o:{"method":{"k":"list","v":["services.getStatus","smart.getListBg","downloader.getDownloadList"]}}},
  {s:"openwrt", t:"openwrt", n:"OpenWRT", f:[["url","http://host.or.ip"],["username","homepage"],["password","pass"],["interfaceName","eth0"]]},
  {s:"opnsense", t:"opnsense", n:"OPNSense", f:[["url","http://opnsense.host.or.ip"],["username","key"],["password","secret"],["wan","opt1"]], a:["cpu", "memory", "wanUpload", "wanDownload"]},
  {s:"overseerr", d:"seerr", t:"overseerr", n:"Seerr Widget (Alias overseerr)", f:[["url","http://seerr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["pending", "approved", "available", "completed", "processing", "issues"]},
  {s:"pangolin", t:"pangolin", n:"Pangolin", f:[["url","https://api.pangolin.net"],["key","your-api-key"],["org","your-org-id"]], a:["sites", "resources", "targets", "traffic", "in", "out"]},
  {s:"paperlessngx", t:"paperlessngx", n:"Paperless-ngx", f:[["url","http://paperlessngx.host.or.ip:port"],["username","username"],["password","password"]], a:["total", "inbox"], o:{"key":{"k":"text","e":"token"}}},
  {s:"peanut", t:"peanut", n:"PeaNUT", f:[["url","http://peanut.host.or.ip:port"],["key","nameofyourups"],["username","username"],["password","password"]], a:["battery_charge", "ups_load", "ups_status"]},
  {s:"pfsense", t:"pfsense", n:"pfSense", f:[["url","http://pfsense.host.or.ip:port"],["username","user"],["password","pass"],["wan","igb0"],["version","2"],["fields","[\"load\", \"memory\", \"temp\", \"wanStatus\"]"]], a:["load", "memory", "temp", "wanStatus", "wanIP", "disk"], b:"headers:\n  X-API-Key: key", o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"photoprism", t:"photoprism", n:"PhotoPrism", f:[["url","http://photoprism.host.or.ip:port"],["username","admin"],["password","password"]], a:["albums", "photos", "videos", "people"], o:{"key":{"k":"text"}}},
  {s:"pialert", d:"netalertx", t:"pialert", n:"NetAlertX (Alias pialert)", f:[["url","http://ip:port"],["key","yournetalertxapitoken"],["version","2"]], a:["total", "connected", "new_devices", "down_alerts"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"pihole", t:"pihole", n:"PiHole", f:[["url","http://pi.hole.or.ip"],["version","6"],["key","yourpiholeapikey"]], a:["queries", "blocked", "blocked_percent", "gravity"], o:{"version":{"k":"free","v":["5","6"],"d":"5"}}},
  {s:"plantit", t:"plantit", n:"Plant-it", f:[["url","http://plant-it.host.or.ip:port"],["key","plantit-api-key"]], a:["events", "plants", "photos", "species"]},
  {s:"plex", t:"plex", n:"Plex", f:[["url","http://plex.host.or.ip:32400"],["key","mytokenhere"]], a:["streams", "albums", "movies", "tv"]},
  {s:"plex-tautulli", t:"tautulli", n:"Tautulli (Plex)", f:[["url","http://tautulli.host.or.ip:port"],["key","apikeyapikeyapikeyapikeyapikey"],["enableUser","true"],["showEpisodeNumber","true"],["expandOneStreamToTwoRows","false"]]},
  {s:"portainer", t:"portainer", n:"Portainer", f:[["url","https://portainer.host.or.ip:9443"],["env","1"],["kubernetes","true"],["key","ptr_accesskeyaccesskeyaccesskeyaccesskey"]], a:["applications", "services", "namespaces", "running", "stopped", "total"]},
  {s:"prometheus", t:"prometheus", n:"Prometheus", f:[["url","http://prometheushost:port"]], a:["targets_up", "targets_down", "targets_total"]},
  {s:"prometheusmetric", t:"prometheusmetric", n:"Prometheus Metric", f:[["url","https://prometheus.host.or.ip"],["refreshInterval","10000"]], b:"metrics:\n  - label: Metric 1\n    query: alertmanager_alerts{state=\"active\"}\n  - label: Metric 2\n    query: apiserver_storage_size_bytes{node=\"mynode\"}\n    format:\n      type: bytes\n  - label: Metric 3\n    query: avg(prometheus_notifications_latency_seconds)\n    format:\n      type: number\n      suffix: s\n      options:\n        maximumFractionDigits: 4\n  - label: Metric 4\n    query: time()\n    refreshInterval: 1000\n    format:\n      type: date\n      scale: 1000\n      options:\n        timeStyle: medium"},
  {s:"prowlarr", t:"prowlarr", n:"Prowlarr", f:[["url","http://prowlarr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["numberOfGrabs", "numberOfQueries", "numberOfFailGrabs", "numberOfFailQueries"]},
  {s:"proxmox", t:"proxmox", n:"Proxmox", f:[["url","https://proxmox.host.or.ip:8006"],["username","api_token_id"],["password","api_token_secret"],["node","pve-1"]], a:["vms", "lxc", "resources.cpu", "resources.mem"]},
  {s:"proxmoxbackupserver", t:"proxmoxbackupserver", n:"Proxmox Backup Server", f:[["url","https://proxmoxbackupserver.host:port"],["username","api_token_id"],["password","api_token_secret"],["datastore","datastore_name"]], a:["datastore_usage", "failed_tasks_24h", "cpu_usage", "memory_usage"]},
  {s:"pterodactyl", t:"pterodactyl", n:"Pterodactyl", f:[["url","http://pterodactylhost:port"],["key","pterodactylapikey"]], a:["nodes", "servers"]},
  {s:"pulse", t:"pulse", n:"Pulse", f:[["url","http://pulse.host.or.ip:7655"],["key","your-api-token"],["version","2"],["fields","[\"nodes\", \"vms\", \"lxcs\"]"]], a:["nodes", "vms", "lxcs"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"pyload", t:"pyload", n:"Pyload", f:[["url","http://pyload.host.or.ip:port"],["username","username"],["password","password"],["key","pyloadapikey"]], a:["speed", "active", "queue", "total"]},
  {s:"qbittorrent", t:"qbittorrent", n:"qBittorrent", f:[["url","http://qbittorrent.host.or.ip"],["username","username"],["password","password"],["key","qbt_apikey"],["enableLeechProgress","true"],["enableLeechSize","true"]], a:["leech", "download", "seed", "upload", "complete"]},
  {s:"qnap", t:"qnap", n:"QNAP", f:[["url","http://qnap.host.or.ip:port"],["username","user"],["password","pass"]], a:["cpuUsage", "memUsage", "systemTempC", "poolUsage", "volumeUsage"], o:{"volume":{"k":"text"}}},
  {s:"qui", t:"qui", n:"qui", f:[["url","http://qui.host.or.ip:7476"],["key","quiapikeyquiapikeyquiapikey"],["instance","1"],["fields","[\"leech\", \"download\", \"seed\", \"upload\"]"]], a:["leech", "download", "seed", "upload", "total", "errored", "ratio", "freeSpace"]},
  {s:"radarr", t:"radarr", n:"Radarr", f:[["url","http://radarr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"],["enableQueue","true"]], a:["wanted", "missing", "queued", "movies"]},
  {s:"readarr", t:"readarr", n:"Readarr", f:[["url","http://readarr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["wanted", "queued", "books"]},
  {s:"romm", t:"romm", n:"Romm", f:[["url","http://romm.host.or.ip"],["key","rmm_yourtoken"],["username","username"],["password","password"],["fields","[\"platforms\", \"totalRoms\", \"saves\", \"states\"]"]], a:["platforms", "totalRoms", "saves", "states", "screenshots", "totalfilesize"]},
  {s:"rutorrent", t:"rutorrent", n:"ruTorrent", f:[["url","http://rutorrent.host.or.ip"],["username","username"],["password","password"]], a:["active", "upload", "download"]},
  {s:"sabnzbd", t:"sabnzbd", n:"SABnzbd", f:[["url","http://sabnzbd.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["rate", "queue", "timeleft"]},
  {s:"scrutiny", t:"scrutiny", n:"Scrutiny", f:[["url","http://scrutiny.host.or.ip"]], a:["passed", "failed", "unknown"]},
  {s:"seerr", t:"seerr", n:"Seerr", f:[["url","http://seerr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["pending", "approved", "available", "completed", "processing", "issues"]},
  {s:"slskd", t:"slskd", n:"Slskd", f:[["url","http[s]://slskd.host.or.ip[:5030]"],["key","generatedapikey"]], a:["slskStatus", "updateStatus", "downloads", "uploads", "sharedFiles"]},
  {s:"sonarr", t:"sonarr", n:"Sonarr", f:[["url","http://sonarr.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"],["enableQueue","true"]], a:["wanted", "queued", "series"]},
  {s:"sparkyfitness", t:"sparkyfitness", n:"SparkyFitness", f:[["url","http://sparkyfitness.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["eaten", "burned", "remaining", "steps"]},
  {s:"speedtest-tracker", t:"speedtest", n:"Speedtest Tracker", f:[["url","http://speedtest.host.or.ip"],["version","1"],["key","speedtestapikey"],["bitratePrecision","3"]], a:["download", "upload", "ping"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"spoolman", t:"spoolman", n:"Spoolman", f:[["url","http://spoolman.host.or.ip"],["spoolIds","[1, 2, 3, 4]"]], a:["loading", "noSpools"], o:{"spoolIds":{"k":"multi"}}},
  {s:"sportarr", t:"sportarr", n:"Sportarr", f:[["url","http://sportarr.host.or.ip:1867"],["key","sportarrapikeyapikeyapikeyapikeyapikey"]], a:["wanted", "queued", "leagues"]},
  {s:"stash", t:"stash", n:"Stash", f:[["url","http://stash.host.or.ip"],["key","stashapikey"],["fields","[\"scenes\", \"images\"]"]], a:["scenes", "scenesPlayed", "playCount", "playDuration", "sceneSize", "sceneDuration", "images", "imageSize", "galleries", "performers", "studios", "movies", "tags", "oCount"]},
  {s:"stocks", t:"stocks", n:"Stocks", f:[["provider","finnhub"],["showUSMarketStatus","true"],["watchlist","[GME, AMC, NVDA, TSM, BRK.A, TSLA, AAPL, MSFT, AMZN, BRK.B]"]], o:{"watchlist":{"k":"multi"}}},
  {s:"suwayomi", t:"suwayomi", n:"Suwayomi", f:[["url","http://suwayomi.host.or.ip"],["username","username"],["password","password"],["category","0"]], a:["download", "nondownload", "read", "unread", "downloadedread", "downloadedunread", "nondownloadedread", "nondownloadedunread"]},
  {s:"swagdashboard", t:"swagdashboard", n:"SWAG Dashboard", f:[["url","http://swagdashboard.host.or.ip:adminport"]], a:["proxied", "auth", "outdated", "banned"]},
  {s:"syncthing", t:"syncthing", n:"Syncthing", f:[["url","http://syncthing.host.or.ip"],["key","syncthingapikey"]], a:["connected", "synced", "errors", "storage"]},
  {s:"syncthing-relay-server", t:"strelaysrv", n:"Syncthing Relay Server", f:[["url","http://syncthing.host.or.ip:22070"]], a:["numActiveSessions", "numConnections", "bytesProxied", "dataRelayed", "transferRate"]},
  {s:"tailscale", t:"tailscale", n:"Tailscale", f:[["deviceid","deviceid"],["key","tailscalekey"]], a:["address", "last_seen", "expires", "user", "hostname", "name", "client_version", "os", "created", "authorized", "is_external", "update_available", "tags"]},
  {s:"tandoor", t:"tandoor", n:"Tandoor", f:[["url","http://tandoor-frontend.host.or.ip"],["key","tandoor-api-token"]], a:["users", "recipes", "keywords"]},
  {s:"tdarr", t:"tdarr", n:"Tdarr", f:[["url","http://tdarr.host.or.ip"],["key","tdarrapikey"]], a:["queue", "processed", "errored", "saved"]},
  {s:"technitium", t:"technitium", n:"Technitium DNS Server", f:[["url","<url to dns server>"],["key","biglongapitoken"],["node","<node dns name or cluster>"],["range","LastDay"]], a:["totalQueries", "totalNoError", "totalServerFailure", "totalNxDomain", "totalRefused", "totalAuthoritative", "totalRecursive", "totalCached", "totalBlocked", "totalDropped", "totalClients"], o:{"node":{"k":"free","v":["cluster"]},"range":{"k":"list","v":["LastHour","LastDay","LastWeek","LastMonth","LastYear"],"d":"LastHour"}}},
  {s:"tracearr", t:"tracearr", n:"Tracearr", f:[["url","http://tracearr.host.or.ip:3000"],["key","apikeyapikeyapikeyapikeyapikey"],["view","both"],["enableUser","true"],["showEpisodeNumber","true"],["expandOneStreamToTwoRows","false"]], a:["streams", "transcodes", "directplay", "bitrate"], o:{"view":{"k":"list","v":["summary","details","both"],"d":"details"}}},
  {s:"traefik", t:"traefik", n:"Traefik", f:[["url","http://traefik.host.or.ip"],["username","username"],["password","password"]], a:["routers", "services", "middleware"]},
  {s:"transmission", t:"transmission", n:"Transmission", f:[["url","http://transmission.host.or.ip"],["username","username"],["password","password"],["rpcUrl","/transmission/"]], a:["leech", "download", "seed", "upload"]},
  {s:"trilium", t:"trilium", n:"Trilium", f:[["url","https://trilium.host.or.ip"],["key","etapi_token"]], a:["version", "notesCount", "dbSize"]},
  {s:"truenas", t:"truenas", n:"TrueNas", f:[["url","http://truenas.host.or.ip"],["version","2"],["username","user"],["password","pass"],["key","yourtruenasapikey"],["enablePools","true"],["nasType","scale"]], a:["load", "uptime", "alerts"], o:{"version":{"k":"free","v":["1","2"],"d":"1"},"nasType":{"k":"list","v":["scale","core"],"d":"scale"}}},
  {s:"tubearchivist", t:"tubearchivist", n:"Tube Archivist", f:[["url","http://tubearchivist.host.or.ip"],["key","tubearchivistapikey"]], a:["downloads", "videos", "channels", "playlists"]},
  {s:"unifi_console", t:"unifi_console", n:"UniFi Console", f:[], a:["uptime", "wan", "lan_users", "wlan_users", "lan_devices", "lan", "wlan_devices", "wlan"]},
  {s:"unifi-controller", t:"unifi", n:"Unifi Controller", f:[["url","https://unifi.host.or.ip:port"],["site","Site Name"],["username","user"],["password","pass"],["key","unifiapikey"]], a:["uptime", "wan", "lan", "lan_users", "lan_devices", "wlan", "wlan_users", "wlan_devices"]},
  {s:"unifi-drive", t:"unifi_drive", n:"UniFi Drive", f:[["url","https://unifi.host.or.ip"],["username","your_username"],["password","your_password"]], a:["total", "used", "available", "status"]},
  {s:"unmanic", t:"unmanic", n:"Unmanic", f:[["url","http://unmanic.host.or.ip:port"]], a:["active_workers", "total_workers", "records_total"]},
  {s:"unraid", t:"unraid", n:"Unraid", f:[["url","https://unraid.host.or.ip"],["key","api-key"],["pool1","pool1name"],["pool2","pool2name"],["pool3","pool3name"],["pool4","pool4name"]], a:["cpu", "memoryPercent", "memoryAvailable", "memoryUsed", "notifications", "arrayFree", "arrayUsedSpace", "arrayUsedPercent", "status", "pool1UsedSpace", "pool1FreeSpace", "pool1UsedPercent", "pool2UsedSpace", "pool2FreeSpace", "pool2UsedPercent", "pool3UsedSpace", "pool3FreeSpace", "pool3UsedPercent", "pool4UsedSpace", "pool4FreeSpace", "pool4UsedPercent"]},
  {s:"uptime-kuma", t:"uptimekuma", n:"Uptime Kuma", f:[["url","http://uptimekuma.host.or.ip:port"],["slug","statuspageslug"]], a:["up", "down", "uptime", "incident", "incidents"]},
  {s:"uptimerobot", t:"uptimerobot", n:"UptimeRobot", f:[["url","https://api.uptimerobot.com"],["key","uptimerobotapitoken"]], a:["status", "uptime", "lastDown", "downDuration", "sitesUp", "sitesDown"]},
  {s:"urbackup", t:"urbackup", n:"UrBackup", f:[["username","urbackupUsername"],["password","urbackupPassword"],["url","http://urbackupUrl:55414"],["maxDays","5"]], a:["ok", "errored", "noRecent", "totalUsed"]},
  {s:"vikunja", t:"vikunja", n:"Vikunja", f:[["url","http[s]://vikunja.host.or.ip[:port]"],["key","vikunjaapikey"],["enableTaskList","true"],["version","2"]], a:["projects", "tasks7d", "tasksOverdue", "tasksInProgress"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"wallos", t:"wallos", n:"Wallos", f:[["url","http://wallos.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"]], a:["activeSubscriptions", "nextRenewingSubscription", "previousMonthlyCost", "thisMonthlyCost", "nextMonthlyCost"]},
  {s:"watchtower", t:"watchtower", n:"Watchtower", f:[["url","http://your-ip-address:8080"],["key","demotoken"]], a:["containers_scanned", "containers_updated", "containers_failed"]},
  {s:"wgeasy", t:"wgeasy", n:"Wg-Easy", f:[["url","http://wg.easy.or.ip"],["version","2"],["username","yourwgusername"],["password","yourwgeasypassword"],["threshold","2"]], a:["connected", "enabled", "disabled", "total"], o:{"version":{"k":"free","v":["1","2"],"d":"1"}}},
  {s:"whatsupdocker", t:"whatsupdocker", n:"What's Up Docker", f:[["url","http://whatsupdocker:port"],["username","username"],["password","password"],["key","bearer-token"]], a:["monitoring", "updates"]},
  {s:"xteve", t:"xteve", n:"Xteve", f:[["url","http://xteve.host.or.ip"],["username","username"],["password","password"]], a:["streams_all", "streams_active", "streams_xepg"]},
  {s:"yourspotify", t:"yourspotify", n:"Your Spotify", f:[["url","http://your-spotify-server.host.or.ip"],["key","apikeyapikeyapikeyapikeyapikey"],["interval","month"]], a:["songs", "time", "artists"], o:{"interval":{"k":"list","v":["day","week","month","year","all"],"d":"week"}}},
  {s:"zabbix", t:"zabbix", n:"Zabbix", f:[["url","http://zabbix.host.or.ip/zabbix"],["key","your-api-key"]], a:["unclassified", "information", "warning", "average", "high", "disaster"]},
];

/* Derivations from the catalog. Without a prototype: the type is typed by the user, and `constructor` is no widget */
export const WIDGET_TYPES = [...new Set(WIDGET_CATALOG.map((w) => w.t))].sort();
export const DOC_SLUG_BY_TYPE = WIDGET_CATALOG.reduce<Record<string, string>>((a, w) => (a[w.t] ? a : Object.assign(a, { [w.t]: w.d || w.s })), Object.create(null));
export const CATALOG_BY_TYPE = WIDGET_CATALOG.reduce<Record<string, CatalogEntry>>((a, w) => (a[w.t] ? a : Object.assign(a, { [w.t]: w })), Object.create(null));

/** Keys every service widget takes, whatever its type. */
const COMMON_WIDGET_KEYS = ["fields", "refreshInterval", "hideErrors"];
/** Every info widget can be a link, only the search has an address of its own. */
const INFO_LINK: Record<string, OptionInfo> = { href: { k: "text" }, target: { k: "list", v: ["_blank", "_self", "_parent", "_top"] } };
/** Names of the options an info widget can have. */
export const infoOptions = (w: InfoWidgetEntry): string[] => [...new Set([...w.fields.map(([k]) => k), ...Object.keys(w.o ?? {}), ...(w.type === "search" ? [] : Object.keys(INFO_LINK))])];
/**
 * Compares the keys of a widget with what the docs list for its type: `extra` are not listed, `missing` are listed but absent.
 * The docs show the usual keys, not every optional one, so `extra` is a hint and no error. An unknown type has nothing to compare.
 * `inBlock`: names that are set in the YAML block of the widget.
 */
export function fieldMismatch(type: string, keys: string[], inBlock: string[] = []): { extra: string[]; missing: string[] } {
  const cat = CATALOG_BY_TYPE[type];
  if (!cat) return { extra: [], missing: [] };
  const listed = cat.f.map(([k]) => k);
  const have = [...new Set(keys.map((k) => k.trim()).filter(Boolean))];
  return { extra: have.filter((k) => !optionKind(type, k)), missing: listed.filter((k) => !have.includes(k) && !inBlock.includes(k)) };
}

/** Does the last word of the key name a secret (key, apiKey, X-Api-Key, access_token)? */
export const isSecretKey = (key: string): boolean =>
  /(^|[^a-z0-9])(key|apikey|password|pass|passwd|token|secret|pin|authorization|cookie)$/.test(key.trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase());

/** A secret written out in the file. With a placeholder of homepage or Docker Compose the value lives elsewhere. */
export const isPlainSecret = (key: string, value: string): boolean =>
  isSecretKey(key) && !!value.trim() && !/\{\{HOMEPAGE_(VAR|FILE)_[^}]*\}\}|\$\{[^}]*\}/.test(value);

const own = <T,>(o: Record<string, T> | undefined, key: string): T | undefined => (o && Object.hasOwn(o, key) ? o[key] : undefined); // names come from the user

/** What is known about an option of a widget, undefined if nothing is. Without a word in the docs the example decides. */
export function optionInfo(type: string, key: string, info = false): OptionInfo | undefined {
  const entry = info ? INFO_WIDGETS.find((x) => x.type === type) : CATALOG_BY_TYPE[type];
  if (!entry) return undefined;
  if (!info && key === "hideErrors") return { k: "switch" };
  if (!info && key === "fields") return { k: "multi", v: (entry as CatalogEntry).a };
  const e = ("f" in entry ? entry.f : entry.fields).find(([k]) => k === key)?.[1];
  const o = own(entry.o, key);
  if (o) return e === undefined ? o : { ...o, e };
  if (e !== undefined) return { k: /^(true|false)$/.test(e) ? "switch" : "text", e };
  if (info) return type === "search" ? undefined : own(INFO_LINK, key);
  return COMMON_WIDGET_KEYS.includes(key) ? { k: "text" } : undefined;
}
/** `switch` takes true or false, `known` has a fixed name, undefined is anything else. */
export const optionKind = (type: string, key: string, info = false): 'switch' | 'known' | undefined => {
  const o = optionInfo(type, key, info);
  return o && (o.k === "switch" ? "switch" : "known");
};

/** Value of an option that is added. homepage parses many switches as JSON: an empty one makes it show no services at all,
    and with an empty `fields` the widget shows no values. */
export const newOption = (type: string, key: string, info = false): Pair => {
  const o = optionInfo(type, key, info);
  if (o?.k === "list" || o?.k === "free") return [key, o.d ?? (o.k === "list" ? (o.v?.includes(o.e ?? "") ? o.e! : o.v?.[0] ?? "") : "")];
  return [key, o?.k === "switch" ? o.e ?? "true" : key === "fields" && !info ? (o?.v ?? []).join(", ") : ""];
};

/** A value that homepage or Compose replaces, like {{HOMEPAGE_VAR_X}} or ${X} */
export const isPlaceholder = (value: string): boolean => /\{\{.*\}\}|\$\{.*\}/.test(value);

/** A switch with a value homepage may stumble over: anything but true or false. What a placeholder stands for is not known here. */
export const isBadSwitch = (value: string): boolean => !/^(true|false)$/.test(value) && !isPlaceholder(value);

/* The catalog as built in, kept so that entries loaded later from the docs can be taken back. */
const BUILT_IN = WIDGET_CATALOG.slice();
const BUILT_IN_REF = CATALOG_META.ref;

/**
 * Lays entries loaded from the homepage docs over the built-in catalog (same type replaces, new types are added)
 * and updates the lists above in place. Without entries the built-in catalog is back.
 */
export function applyCatalogOverlay(entries: CatalogEntry[] = [], ref: string | null = null, info: InfoWidgetEntry[] = []): void {
  const overInfo = new Map(info.map((w) => [w.type, w]));
  INFO_WIDGETS.splice(0, INFO_WIDGETS.length, ...BUILT_IN_INFO.map((w) => overInfo.get(w.type) ?? w), ...info.filter((w) => !BUILT_IN_INFO.some((b) => b.type === w.type)));
  const over = new Map(entries.map((w) => [w.t, w]));
  const list = [...BUILT_IN.map((w) => over.get(w.t) ?? w), ...entries.filter((w) => !BUILT_IN.some((b) => b.t === w.t))]
    .sort((a, b) => a.s.localeCompare(b.s) || a.t.localeCompare(b.t));
  WIDGET_CATALOG.splice(0, WIDGET_CATALOG.length, ...list);
  WIDGET_TYPES.splice(0, WIDGET_TYPES.length, ...[...new Set(list.map((w) => w.t))].sort());
  for (const k of Object.keys(CATALOG_BY_TYPE)) { delete CATALOG_BY_TYPE[k]; delete DOC_SLUG_BY_TYPE[k]; }
  for (const w of list) { CATALOG_BY_TYPE[w.t] ??= w; DOC_SLUG_BY_TYPE[w.t] ??= w.d || w.s; }
  CATALOG_META.ref = ref || BUILT_IN_REF;
}
/** Version of homepage the built-in catalog was made from, whatever is laid over it. */
export const BUILT_IN_CATALOG_REF = BUILT_IN_REF;
/** The built-in entries, whatever is laid over them. */
export const builtInCatalog = (): CatalogEntry[] => BUILT_IN.slice();
export const builtInInfoWidgets = (): InfoWidgetEntry[] => BUILT_IN_INFO.slice();

/* Special blocks that only certain types know. Determined from the docs sources:
   headers exists for customapi and pfsense, requestBody, mappings and
   display only for customapi. */
/** Info widgets that homepage aligns to the right of the header (src/pages/index.jsx, rightAlignedWidgets); all others sit on the left. */
export const RIGHT_ALIGNED_INFO = ["weatherapi", "openweathermap", "weather", "openmeteo", "search", "datetime"];

export const HEADER_TYPES = ["customapi", "pfsense"];

/* Block highlighting, values from docs/configs/services.md and src/utils/highlights.js */
export const HL_LEVELS = ["good", "warn", "danger"];
export const HL_NUM_OPS = ["gt", "gte", "lt", "lte", "eq", "ne", "between", "outside"];
export const HL_STR_OPS = ["equals", "includes", "startsWith", "endsWith", "regex"];
export const BODY_TYPES = ["customapi"];

/* Generic scaffolds for types the catalog does not know */
export const GENERIC_PRESETS: Array<{ id: string; label: string; fields: Array<[string, string]> }> = [
  { id: "g-key", label: "URL + API-Key", fields: [["url", "http://service.host:port"], ["key", "apikey"]] },
  { id: "g-login", label: "URL + Login", fields: [["url", "http://service.host:port"], ["username", "admin"], ["password", "password"]] },
  { id: "g-url", label: "URL", fields: [["url", "http://service.host:port"]] },
];

/* Info widgets, generated from docs/widgets/info/*.md and src/components/widgets/widget.jsx */
export const INFO_WIDGETS: InfoWidgetEntry[] = [
  { type: "customapi", label: "Custom API", doc: "customapi", verified: false, fields: [["url","http://custom.api.host.or.ip:port/path/to/exact/api/endpoint"],["icon","mdi-api"],["label","My API"],["href","https://custom.api.host"],["refreshInterval","10000"],["username","username"],["password","password"],["method","GET"],["headers.X-API-Token","token"],["mappings","[{ field: key, label: Field 1 }, { field: path.to.key2, label: Field 2, format: number }]"]], o:{"method":{"k":"free","v":["GET","POST"],"d":"GET"}} },
  { type: "datetime", label: "Date & Time", doc: "datetime", verified: true, fields: [["text_size","xl"],["format.timeStyle","short"]], o:{"text_size":{"k":"list","v":["4xl","3xl","2xl","xl","lg","md","sm","xs"],"d":"lg"},"format.timeStyle":{"k":"list","v":["full","long","medium","short"]},"format.hourCycle":{"k":"list","e":"h23","v":["h11","h12","h23","h24"]},"format.hour12":{"k":"switch","e":"true"},"format.dateStyle":{"k":"list","e":"short","v":["full","long","medium","short"]},"locale":{"k":"text","e":"nl"},"format.weekday":{"k":"list","v":["long","short","narrow"]},"format.year":{"k":"list","v":["numeric","2-digit"]},"format.month":{"k":"list","v":["numeric","2-digit","long","short","narrow"]},"format.day":{"k":"list","v":["numeric","2-digit"]},"format.hour":{"k":"list","v":["numeric","2-digit"]},"format.minute":{"k":"list","v":["numeric","2-digit"]},"format.second":{"k":"list","v":["numeric","2-digit"]},"format.timeZoneName":{"k":"list","v":["long","short","shortOffset","longOffset","shortGeneric","longGeneric"]},"format.timeZone":{"k":"text","e":"Europe/Vienna"}} },
  { type: "glances", label: "Glances", doc: "glances", verified: true, fields: [["url","http://host.or.ip:port"],["username","user"],["password","pass"],["version","5"],["cpu","true"],["mem","true"],["cputemp","true"],["cpuSensorLabel","Package id"],["uptime","true"],["disk","/"],["diskUnits","bytes"],["expanded","true"],["label","MyMachine"]], o:{"version":{"k":"free","v":["3","4","5"],"d":"3"},"disk":{"k":"multi"},"diskUnits":{"k":"list","v":["bytes","bbytes"],"d":"bytes"},"units":{"k":"list","v":["metric","imperial"],"d":"metric"}} },
  { type: "greeting", label: "Greeting", doc: "greeting", verified: true, fields: [["text_size","xl"],["text","Greeting Text"]], o:{"text_size":{"k":"list","v":["4xl","3xl","2xl","xl","lg","md","sm","xs"],"d":"xl"}} },
  { type: "kubernetes", label: "Kubernetes", doc: "kubernetes", verified: true, fields: [["cluster.show","true"],["cluster.cpu","true"],["cluster.memory","true"],["cluster.showLabel","true"],["cluster.label","\"cluster\""],["nodes.show","true"],["nodes.cpu","true"],["nodes.memory","true"],["nodes.showLabel","true"]] },
  { type: "logo", label: "Logo", doc: "logo", verified: true, fields: [["icon","https://upload.wikimedia.org/wikipedia/commons/thumb/d/d5/I_Love_New_York.svg/1101px-I_Love_New_York.svg.png"]] },
  { type: "longhorn", label: "Longhorn", doc: "longhorn", verified: true, fields: [["expanded","true"],["total","true"],["labels","true"],["nodes","true"]], o:{"include":{"k":"multi","e":"[node1, node2]"}} },
  { type: "openmeteo", label: "Open-Meteo", doc: "openmeteo", verified: true, fields: [["label","Kyiv"],["latitude","50.449684"],["longitude","30.525026"],["timezone","Europe/Kiev"],["units","metric"],["cache","5"],["format.maximumFractionDigits","1"]], o:{"units":{"k":"list","v":["metric","imperial"]}} },
  { type: "openweathermap", label: "OpenWeatherMap", doc: "openweathermap", verified: true, fields: [["label","Kyiv"],["latitude","50.449684"],["longitude","30.525026"],["units","metric"],["provider","openweathermap"],["apiKey","youropenweathermapkey"],["cache","5"],["format.maximumFractionDigits","1"]], o:{"units":{"k":"list","v":["metric","imperial"]}} },
  { type: "resources", label: "Resources", doc: "resources", verified: true, fields: [["cpu","true"],["memory","true"],["disk","/disk/mount/path"],["cputemp","true"],["tempmin","0"],["tempmax","100"],["uptime","true"],["units","imperial"],["refresh","3000"],["diskUnits","bytes"],["network","true"]], o:{"disk":{"k":"multi"},"units":{"k":"list","v":["imperial","metric"]},"diskUnits":{"k":"list","v":["bytes","bbytes"],"d":"bytes"},"network":{"k":"text"},"label":{"k":"text","e":"System"},"expanded":{"k":"switch","e":"true"}} },
  { type: "search", label: "Search", doc: "search", verified: true, fields: [["provider","google"],["focus","true"],["showSearchSuggestions","true"],["target","_blank"]], o:{"provider":{"k":"multi","v":["google","duckduckgo","bing","baidu","brave","custom"]},"target":{"k":"list","v":["_self","_blank","_parent","_top"]},"url":{"k":"text","e":"https://www.ecosia.org/search?q="},"suggestionUrl":{"k":"text","e":"https://ac.ecosia.org/autocomplete?type=list&q="}} },
  { type: "stocks", label: "Stocks", doc: "stocks", verified: true, fields: [["provider","finnhub"],["color","true"],["cache","1"]], o:{"watchlist":{"k":"multi","e":"[GME, AMC, NVDA, AMD, TSM, MSFT, AAPL, BRK.A]"}} },
  { type: "unifi_console", label: "UniFi Controller", doc: "unifi_controller", verified: true, fields: [["url","https://unifi.host.or.ip:port"],["site","Site Name"],["username","user"],["password","pass"],["key","unifiapikey"]] },
  { type: "weatherapi", label: "WeatherAPI", doc: "weatherapi", verified: false, fields: [] },
];

const BUILT_IN_INFO = INFO_WIDGETS.slice();

/* The only steps homepage has a class for (tailwindSafelist in its _app.jsx, v2.11.0); any other value does nothing. */
export const SATURATE_STEPS = ["0", "50", "100", "150", "200"];
export const BRIGHTNESS_STEPS = ["0", "50", "75", "90", "95", "100", "105", "110", "125", "150", "200"];
/* Tailwind blur steps, pixel values from Tailwind v4 (tailwindcss.com/docs/backdrop-filter-blur). */
export const BLUR_STEPS: Array<[string, string]> = [
  ["none", "0"], ["xs", "4px"], ["sm", "8px"], ["md", "12px"],
  ["lg", "16px"], ["xl", "24px"], ["2xl", "40px"], ["3xl", "64px"],
];
