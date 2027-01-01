/** Data model of the editor: the configuration as it is edited in the UI. */

/** Key-value pair (widget fields, headers, providers) */
export type Pair = [string, string];

export interface Remap { value: string; any: boolean; to: string }
export interface AdditionalField { field: string; color: string; format: string }

/** Display mapping of a customapi widget */
export interface Mapping {
  id: string;
  /** text taken over unchanged if the entry could not be split up */
  raw: string;
  field: string; label: string; format: string; locale: string; dateStyle: string; timeStyle: string;
  style: string; numeric: string; prefix: string; suffix: string; scale: string;
  remap: Remap[];
  additionalField: AdditionalField | null;
}
export type MappingKey = 'field' | 'label' | 'format' | 'locale' | 'dateStyle' | 'timeStyle' | 'style' | 'numeric' | 'prefix' | 'suffix' | 'scale';

export interface HlRule {
  id: string;
  kind: 'numeric' | 'string' | string;
  level: string; when: string; value: string; min: string; max: string;
  negate: boolean; caseSensitive: boolean; flags: string;
}
export interface HlField { id: string; field: string; valueOnly: boolean; rules: HlRule[] }

/** Mapping for mappings as an object (dynamic-list) */
export type DynamicMap = Record<string, string>;

export interface Widget {
  id: string;
  type: string;
  fields: Pair[];
  headers: Pair[];
  /** remaining nested lines, unchanged */
  block: string;
  requestBody: string;
  mappingsMode: string;
  mappings: Mapping[];
  dynamic: DynamicMap | null;
  highlight: HlField[];
}

export interface Service {
  id: string; name: string; elementId: string; href: string; description: string; icon: string;
  ping: string; siteMonitor: string; server: string; container: string; target: string; statusStyle: string;
  /** null = not set on the service, the global setting applies */
  showStats: boolean | null; proxmoxNode: string; proxmoxVMID: string; proxmoxType: string;
  namespace: string; app: string;
  /** null = not set, "" = all pods of the namespace */
  podSelector: string | null;
  widgets: Widget[];
  /** the file wrote `widgets:` (a list) and gets it back, also with a single widget */
  widgetsList?: boolean;
}
export interface Bookmark {
  id: string; name: string; elementId: string; abbr: string; href: string; icon: string; description: string;
}

interface GroupBase {
  id: string; name: string; icon: string; style: string; columns: number; header: boolean; tab: string;
  initiallyCollapsed: boolean | null; iconsOnly: boolean; useEqualHeights: boolean | null;
}
/** `parent`: id of the group this one is nested in. cfg.groups stays a flat list, see childGroups. Only services can be nested */
export interface ServiceGroup extends GroupBase { kind: 'service'; items: Service[]; parent?: string }
export interface BookmarkGroup extends GroupBase { kind: 'bookmark'; items: Bookmark[]; parent?: undefined }
export type Group = ServiceGroup | BookmarkGroup;
export type GroupKind = Group['kind'];

export interface InfoWidget { id: string; type: string; fields: Pair[] }

export interface DockerServer {
  id: string; name: string; mode: string; socket: string; host: string; port: string; protocol: string;
  swarm: boolean; headers: Pair[]; tlsCa: string; tlsCert: string; tlsKey: string;
}

/** Entry in proxmox.yaml */
export interface ProxmoxNode { id: string; name: string; url: string; token: string; secret: string }

/** kubernetes.yaml. mode: "" = not set, "disabled", "default" or "cluster"; null = not set, text = anything but true or false, such as a placeholder */
export interface Kubernetes { mode: string; ingress: boolean | string | null; traefik: boolean | string | null; gateway: boolean | string | null }

export interface Settings {
  title: string; description: string; startUrl: string; favicon: string; theme: string; color: string;
  headerStyle: string; iconStyle: string; target: string; statusStyle: string;
  language: string; base: string; instanceName: string; cardBlur: string;
  fullWidth: boolean; useEqualHeights: boolean; disableCollapse: boolean; groupsInitiallyCollapsed: boolean;
  maxGroupColumns: number; maxBookmarkGroupColumns: number; bookmarksStyle: string;
  /** "" = default (shadowed cards), "hairline" */
  cardStyle: string;
  /** "" = default, "refined" */
  blockStyle: string;
  /** "" = Manrope, "plex" or "plexData" */
  font: string;
  hideVersion: boolean; disableUpdateCheck: boolean; showStats: boolean; hideErrors: boolean; disableIndexing: boolean;
}
export interface Background { image: string; blur: string; saturate: string; brightness: string; opacity: string }
export interface Quicklaunch {
  enabled: boolean; provider: string; url: string; target: string; suggestionUrl: string; searchDescriptions: boolean;
  hideInternetSearch: boolean; /** empty: as in the search widget. Text, because drafts from before hold false for "not set" */ showSearchSuggestions: string; hideVisitURL: boolean; mobileButtonPosition: string;
}

/** Name of a configuration file -> text (raw: as read, snap: what the editor generated from it) */
export type FileTexts = Record<string, string>;

export interface Config {
  settings: Settings;
  background: Background;
  quicklaunch: Quicklaunch;
  providers: Pair[];
  infoWidgets: InfoWidget[];
  groups: Group[];
  customCss: string;
  customJs: string;
  dockerServers: DockerServer[];
  proxmoxNodes: ProxmoxNode[];
  kubernetes: Kubernetes;
  raw: FileTexts;
  snap: FileTexts;
  /** Ids of the entries in `snap`, see entryIds. Missing in drafts of older versions */
  snapIds?: Record<string, string[][]>;
  /** Files edited as text and not published yet, see edited.ts. `snap` then belongs to this text instead of `raw` */
  edited?: FileTexts;
}
