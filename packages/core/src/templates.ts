/** Design templates: look only, never groups, services, tabs or titles. Where things stand is the matter of arrangements.ts. */
import { DEFAULT_CONFIG } from './model';
import type { Background, Config, Settings } from './types';

const LOOK_KEYS = ['theme', 'color', 'headerStyle', 'iconStyle', 'statusStyle', 'cardBlur', 'cardStyle', 'blockStyle', 'font',
  'useEqualHeights', 'bookmarksStyle'] as const;
type Look = Pick<Settings, (typeof LOOK_KEYS)[number]>;

/** `source`: the dashboard the look is based on, with the name of its author or project. A `background` without `image` keeps the user's own image, "" removes it.
    `css` goes into a marked block of custom.css and uses the class names of homepage (checked with v2.11.0). */
export interface DesignTemplate { id: string; source?: [name: string, url: string]; settings: Partial<Look>; background: Partial<Background>; css?: string }

const THREAD = 'https://github.com/gethomepage/homepage/discussions/473';

export const DESIGN_TEMPLATES: DesignTemplate[] = [
  {
    id: 'catppuccin',
    source: ['Meikel-Garvey', 'https://gitea.com/Meikel-Garvey/getHomepage-Dashboard'],
    settings: { theme: 'dark', color: 'slate', headerStyle: 'boxedWidgets', statusStyle: 'dot', bookmarksStyle: 'icons', useEqualHeights: true },
    background: { image: '' },
    css: `html.dark { --bg-color: 30 30 46; }
.services-group, .bookmark-group { --edge: #89b4fa; }
.services-group:nth-child(4n+2), .bookmark-group:nth-child(4n+2) { --edge: #cba6f7; }
.services-group:nth-child(4n+3), .bookmark-group:nth-child(4n+3) { --edge: #a6e3a1; }
.services-group:nth-child(4n+4), .bookmark-group:nth-child(4n+4) { --edge: #fab387; }
.widget-container { background: #313244; border: 2px solid #585b70; border-radius: 99px; box-shadow: none; }
.widget-container .widget-container, .information-widget-search { background: none; border: 0; padding: 0; }
.information-widget-search input { background: #313244; border: 2px solid #585b70; border-radius: 99px; padding: 0 16px; }
.service-group-name, .bookmark-group-name { color: var(--edge); }
.service-card { background: rgb(205 214 244 / 0.05); border: 2px solid var(--edge); border-radius: 22px; padding: 10px; box-shadow: none; }
.service-block { background: rgb(17 17 27 / 0.45); border-radius: 12px; padding: 7px 4px; }
.bookmark > a { border: 2px solid var(--edge); border-radius: 16px; box-shadow: none; }
.bookmark-icon { background: none; }`,
  },
  {
    id: 'dracula',
    source: ['Dracula', 'https://draculatheme.com/homepage-app'],
    settings: { theme: 'dark', color: 'gray', headerStyle: 'underlined', blockStyle: 'refined', useEqualHeights: true },
    background: { image: '' },
    css: `html.dark { --bg-color: 40 42 54; }
#information-widgets { --color-200: 189 147 249; border-color: #44475a; }
.service-group-name, .bookmark-group-name { color: #bd93f9; font-weight: 700; }
.service-card { background: #343746; border: 1px solid #44475a; border-radius: 10px; }
.service-card:hover { border-color: #ff79c6; }
.service-icon { width: 44px; height: 44px; margin: 4px; padding: 8px; background: #44475a; border-radius: 50%; }
.service-description { color: #8be9fd; }
.service-block { background: #21222c; border-radius: 6px; }
.service-block-value { color: #50fa7b; font-weight: 600; }
.service-block-label { color: #ff79c6; opacity: 1; }
.bookmark > a { background: none; border: 1px solid #6272a4; border-radius: 99px; box-shadow: none; }
.bookmark-icon { background: none; color: #ffb86c; }`,
  },
  {
    id: 'terminal',
    source: ['10mfox', 'https://github.com/10mfox/Gethomepage-Custom-Css'],
    settings: { theme: 'dark', color: 'green', headerStyle: 'underlined', font: 'plex', statusStyle: 'basic', iconStyle: 'theme' },
    background: { image: '' },
    css: `html.dark { --bg-color: 5 12 8; }
#information-widgets { --color-200: 74 222 128; border-bottom: 1px solid #1d6b3c; }
.information-widget-search input { background: none; border: 1px solid #1d6b3c; border-radius: 0; color: #4ade80; }
.service-group-name, .bookmark-group-name { color: #4ade80; font-size: 17px; }
.service-group-name::before, .bookmark-group-name::before { content: "$"; margin-right: 0.6ch; color: #86a893; }
.service-group-icon, .bookmark-group-icon { display: none; }
.service-card { background: none; border: 1px solid #1d6b3c; border-radius: 0; box-shadow: none; color: #d1fadf; }
.service-icon { filter: grayscale(1) sepia(1) hue-rotate(75deg) saturate(3); }
.service-description { color: #86a893; }
.service-container { flex-direction: column; padding: 0 8px 4px; }
.service-block { flex-direction: row; justify-content: space-between; margin: 0; padding: 2px 0; background: none; border-top: 1px dotted #1d6b3c; border-radius: 0; }
.service-block-value { order: 2; color: #4ade80; }
.service-block-label { color: #86a893; font-size: 13px; font-weight: 400; text-transform: lowercase; }
.bookmark > a { background: none; border-radius: 0; box-shadow: none; color: #4ade80; text-decoration: underline; }
.bookmark-icon { background: none; }`,
  },
  {
    id: 'home-screen',
    settings: { theme: 'dark', color: 'indigo', headerStyle: 'clean', statusStyle: 'dot', bookmarksStyle: 'icons' },
    background: { opacity: '70' },
    css: `#__next { background-image: linear-gradient(#27406f, #6b5b8f 55%, #b9718a); }
.service-group-name, .bookmark-group-name { font-size: 15px; color: rgb(255 255 255 / 0.9); }
.service-group-icon, .bookmark-group-icon { display: none; }
.services-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 14px 8px; }
.service-card { background: none; box-shadow: none; backdrop-filter: none; padding: 4px; color: #fff; }
.service-card:hover { background: none; }
.service-title { flex-direction: column; align-items: center; }
.service-title-text { justify-content: center; }
.service-name { text-align: center; }
.service-icon { width: 76px; height: 76px; border-radius: 22px; background: rgb(255 255 255 / 0.18); box-shadow: 0 6px 14px rgb(0 0 0 / 0.25); }
.service-icon > * { transform: scale(1.4); }
.service-description, .service-container, .service-stats { display: none; }
.service-tags { top: -8px; right: calc(50% - 56px); }
.bookmark > a { border-radius: 18px; background: rgb(255 255 255 / 0.18); }`,
  },
  {
    id: 'newspaper',
    settings: { theme: 'light', color: 'stone', headerStyle: 'underlined', statusStyle: 'dot' },
    background: { image: '' },
    css: `html.light { --bg-color: 250 249 245; }
#information-widgets { border-bottom: 4px double #1c1917; }
.information-widget-search input { background: none; border-width: 0 0 1px; border-radius: 0; }
.service-group-name, .bookmark-group-name { font: 400 30px/1.2 Georgia, serif; color: #1c1917; }
.service-group-icon, .bookmark-group-icon { display: none; }
.services-group, .bookmark-group { padding-left: 12px; padding-right: 12px; }
.services-list { column-gap: 24px; }
.service-card { margin: 0; padding: 8px 0; background: none; border-top: 1px solid #1c1917; border-radius: 0; box-shadow: none; }
.service-name { font-size: 16px; font-weight: 700; }
.service-description { font: italic 400 14px/1.4 Georgia, serif; }
.service-container { gap: 22px; padding: 0 8px; }
.service-block { flex: 0 1 auto; align-items: flex-start; margin: 0; padding: 0; background: none; }
.service-block-value { font: 400 26px/1.1 Georgia, serif; }
.service-block-label { font-size: 13px; font-weight: 400; text-transform: none; }
.bookmark > a { background: none; border-radius: 0; box-shadow: none; text-decoration: underline; }
.bookmark-icon { background: none; }`,
  },
  {
    id: 'control-room',
    source: ['alexdelprete', `${THREAD}#discussioncomment-5344857`],
    settings: { theme: 'dark', color: 'gray', headerStyle: 'boxed', font: 'plexData', statusStyle: 'dot', useEqualHeights: true },
    background: { image: '' },
    css: `html.dark { --bg-color: 13 17 23; }
#information-widgets { background: #161b22; border: 1px solid #30363d; border-radius: 2px; box-shadow: none; }
.service-group-name, .bookmark-group-name { font-size: 14px; color: #9da7b3; }
.service-card, .bookmark > a { background: #161b22; border: 1px solid #30363d; border-radius: 2px; box-shadow: none; }
.service-icon > * { transform: scale(0.75); }
.service-name { padding: 6px 4px; }
.service-description { display: none; }
.service-block { align-items: flex-start; margin: 0; padding: 2px 10px 4px; background: none; border-radius: 0; }
.service-block + .service-block { border-left: 1px solid #30363d; }
.service-block-value { font-size: 25px; font-weight: 600; line-height: 1.2; color: #58a6ff; white-space: nowrap; }
.service-block-label { color: #9da7b3; font-weight: 400; }`,
  },
  {
    id: 'matrix',
    source: ['karolhel', `${THREAD}#discussioncomment-19294810`],
    settings: { theme: 'dark', color: 'green', headerStyle: 'boxed', font: 'plex', statusStyle: 'basic', iconStyle: 'theme', useEqualHeights: true },
    background: { image: '' },
    css: `html.dark { --bg-color: 0 5 1; }
@keyframes yahey-rain { to { transform: translateY(600px); } }
#page_wrapper { overflow: clip; }
#page_wrapper::before { content: ""; position: absolute; inset: -600px 0 0; opacity: 0.35; pointer-events: none; animation: yahey-rain 24s linear infinite; background: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='340' height='600' font-family='monospace' font-size='15' writing-mode='vertical-rl' fill='%2300ff41'><text x='14' y='30'><tspan fill-opacity='.3'>アカ７サ</tspan><tspan fill-opacity='.6'>タナ０ハ</tspan>マヤ３ラワン</text><text x='58' y='290'><tspan fill-opacity='.3'>キシ１チ</tspan><tspan fill-opacity='.6'>ニヒ８ミ</tspan>リヲ４エ</text><text x='96' y='120'><tspan fill-opacity='.3'>ウク５スツ</tspan><tspan fill-opacity='.6'>９ヌフムユ</tspan>２ルアコ６ソト</text><text x='142' y='360'><tspan fill-opacity='.3'>ケセ０</tspan><tspan fill-opacity='.6'>テネヘ</tspan>メ７レオ</text><text x='186' y='10'><tspan fill-opacity='.3'>ナハ３マ</tspan><tspan fill-opacity='.6'>ヤラ１ワ</tspan>ンカサ８タ</text><text x='228' y='230'><tspan fill-opacity='.3'>ミリ４キシ</tspan><tspan fill-opacity='.6'>チ６ニヒイ</tspan>０ウクスツヌ９</text><text x='272' y='70'><tspan fill-opacity='.3'>フム２</tspan><tspan fill-opacity='.6'>ユルエ</tspan>５ケセ</text><text x='314' y='330'><tspan fill-opacity='.3'>ロヲ７ノ</tspan><tspan fill-opacity='.6'>ホモヨ１</tspan>コソトオ</text></svg>"); }
@media (prefers-reduced-motion: reduce) { #page_wrapper::before { animation: none; } }
#inner_wrapper { position: relative; }
#information-widgets { --color-200: 51 255 102; background: rgb(0 20 6 / 0.85); border: 1px solid #0b5c22; border-radius: 0; box-shadow: none; }
.information-widget-search input { background: #000; border: 1px solid #0b5c22; border-radius: 0; color: #33ff66; }
#myTab { background: rgb(0 20 6 / 0.85); border: 1px solid #0b5c22; border-radius: 0; }
.service-group-name, .bookmark-group-name { font-size: 16px; letter-spacing: 0.15em; text-transform: uppercase; color: #33ff66; text-shadow: 0 0 8px rgb(0 255 65 / 0.6); }
.service-group-name::before, .bookmark-group-name::before { content: "~#"; margin-right: 1ch; color: #2f9e4f; }
.service-card, .bookmark > a { border: 1px solid #0b5c22; border-radius: 0; box-shadow: none; color: #8dffab; background: linear-gradient(#33ff66, #33ff66) 0 0 / 10px 2px no-repeat, linear-gradient(#33ff66, #33ff66) 0 0 / 2px 10px no-repeat, linear-gradient(#33ff66, #33ff66) 100% 100% / 10px 2px no-repeat, linear-gradient(#33ff66, #33ff66) 100% 100% / 2px 10px no-repeat, rgb(0 14 4 / 0.88); }
.service-card:hover, .bookmark > a:hover { border-color: #33ff66; box-shadow: 0 0 14px rgb(0 255 65 / 0.35); }
.service-icon, .bookmark-icon { filter: grayscale(1) sepia(1) hue-rotate(75deg) saturate(5); }
.service-name { text-transform: uppercase; }
.service-description, .bookmark-description { color: #4fc06d; text-transform: none; }
.service-block { background: rgb(0 60 18 / 0.45); border: 1px solid #0a3d18; border-radius: 0; }
.service-block-value { color: #33ff66; font-weight: 600; text-shadow: 0 0 6px rgb(0 255 65 / 0.5); }
.service-block-label { color: #4fc06d; font-weight: 400; text-transform: lowercase; }
.bookmark-icon { background: none; }`,
  },
  {
    id: 'aurora',
    source: ['mlofjard', `${THREAD}#discussioncomment-11681460`],
    settings: { theme: 'dark', color: 'gray', headerStyle: 'boxedWidgets', statusStyle: 'basic', useEqualHeights: true },
    background: { image: '' },
    css: `html.dark { --bg-color: 20 22 25; }
#__next { background-image: radial-gradient(ellipse at 0 0, #2c6b68, transparent 55%), radial-gradient(ellipse at 100% 100%, #4d1a58, transparent 60%), radial-gradient(ellipse at 50% 50%, #5d636d, transparent 65%); }
.widget-container, .service-card, .bookmark > a { background: rgb(255 255 255 / 0.09); box-shadow: 0 2px 5px rgb(0 0 0 / 0.3); }
.widget-container .widget-container { background: none; box-shadow: none; }
.service-group-name, .bookmark-group-name { color: #eef0f3; font-weight: 400; }
.service-icon, .bookmark-icon { filter: grayscale(1) contrast(0.6) brightness(1.7); }
.service-card { color: #f3f4f6; }
.service-description, .bookmark-description { color: #d4d8de; }
.service-block { background: rgb(10 12 18 / 0.38); border-radius: 3px; }
.service-block-value { font-weight: 300; }`,
  },
  {
    id: 'capsules',
    source: ['Fernando-Checa', `${THREAD}#discussioncomment-11811572`],
    settings: { theme: 'dark', color: 'slate', headerStyle: 'clean', statusStyle: 'dot', useEqualHeights: true },
    background: { image: '' },
    css: `html.dark { --bg-color: 31 41 59; }
#myTab { border-radius: 99px; background: #2f3a4f; }
#myTab button { border-radius: 99px; text-transform: uppercase; font-weight: 700; }
.services-group:not(.subgroup), .bookmark-group { padding: 14px; background: #18212c padding-box; border: 5px solid transparent; border-radius: 32px; }
.service-group-name, .bookmark-group-name { flex: 1; padding: 0 16px; border-radius: 99px; font-size: 17px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: #f1f5f9; background: repeating-linear-gradient(45deg, #414c63 0 3px, #4a556d 3px 6px); }
.bookmark-group-name { justify-content: center; background: #3f5f5b; }
.service-card { background: #2a303d; border-radius: 10px 24px; padding: 8px; box-shadow: none; }
.service-card:hover { background: #353d4d; }
.service-block { background: #1c222d; border-radius: 16px; }
.bookmark > a { background: #262626; border-radius: 99px; box-shadow: none; }
.bookmark > a:hover { background: #363636; }
.bookmark-icon { background: #161b28; border: 2px solid #2b3a48; border-radius: 99px; }`,
  },
  {
    id: 'fjord',
    source: ['mattdmoore', `${THREAD}#discussioncomment-12999136`],
    settings: { theme: 'light', color: 'stone', headerStyle: 'boxed', statusStyle: 'dot', cardBlur: 'md', useEqualHeights: true },
    background: { opacity: '100' },
    css: `#__next { background-image: linear-gradient(#f1e3c4, #a9c4bd 40%, #5d95a0); }
#information-widgets, .service-card, .bookmark > a { background: rgb(240 243 236 / 0.62); box-shadow: 0 3px 8px rgb(28 25 23 / 0.2); }
.service-card:hover, .bookmark > a:hover { background: rgb(250 250 245 / 0.82); }
.service-group-name, .bookmark-group-name { font: 700 19px/28px "Courier New", Courier, monospace; color: #1c1917; text-shadow: 0 0 6px #f1e3c4, 0 0 12px #f1e3c4; }
.service-icon, .bookmark-icon { filter: grayscale(0.85) sepia(0.35); }
.service-card, .bookmark > a { color: #292524; }
.service-description, .bookmark-description { color: #44403c; font-weight: 400; }
.service-block { background: rgb(255 255 255 / 0.55); }
.service-block-value { font-weight: 400; }
.bookmark-icon { background: none; }`,
  },
  {
    id: 'stained-glass',
    source: ['TheoGal', `${THREAD}#discussioncomment-16826962`],
    settings: { theme: 'dark', color: 'slate', headerStyle: 'clean', statusStyle: 'dot', cardBlur: 'md', bookmarksStyle: 'icons', useEqualHeights: true },
    background: { opacity: '80' },
    css: `#__next { background-image: linear-gradient(160deg, #10182b, #3b1d3f 45%, #7a3527 75%, #1a1426); }
.service, .bookmark-group { --tint: 146 84 30; }
.service:nth-child(6n+2), .bookmark-group:nth-child(6n+2) { --tint: 84 52 140; }
.service:nth-child(6n+3), .bookmark-group:nth-child(6n+3) { --tint: 44 110 82; }
.service:nth-child(6n+4), .bookmark-group:nth-child(6n+4) { --tint: 150 40 40; }
.service:nth-child(6n+5), .bookmark-group:nth-child(6n+5) { --tint: 62 84 136; }
.service:nth-child(6n+6), .bookmark-group:nth-child(6n+6) { --tint: 132 112 32; }
.services-group:nth-child(3n+2) .service:nth-child(6n+1) { --tint: 44 110 82; }
.services-group:nth-child(3n+2) .service:nth-child(6n+2) { --tint: 150 40 40; }
.services-group:nth-child(3n+2) .service:nth-child(6n+3) { --tint: 62 84 136; }
.services-group:nth-child(3n+2) .service:nth-child(6n+4) { --tint: 132 112 32; }
.services-group:nth-child(3n+2) .service:nth-child(6n+5) { --tint: 146 84 30; }
.services-group:nth-child(3n+2) .service:nth-child(6n+6) { --tint: 84 52 140; }
.services-group:nth-child(3n+3) .service:nth-child(6n+1) { --tint: 62 84 136; }
.services-group:nth-child(3n+3) .service:nth-child(6n+2) { --tint: 132 112 32; }
.services-group:nth-child(3n+3) .service:nth-child(6n+3) { --tint: 146 84 30; }
.services-group:nth-child(3n+3) .service:nth-child(6n+4) { --tint: 84 52 140; }
.services-group:nth-child(3n+3) .service:nth-child(6n+5) { --tint: 44 110 82; }
.services-group:nth-child(3n+3) .service:nth-child(6n+6) { --tint: 150 40 40; }
.service-card, .bookmark > a { background: linear-gradient(rgb(var(--tint) / 0.75), rgb(var(--tint) / 0.5)), rgb(15 15 25 / 0.5); color: #fff; }
.service-card:hover, .bookmark > a:hover { background: rgb(var(--tint) / 0.95); }
.service-group-name, .bookmark-group-name { color: #f1f5f9; }
.service-description { color: #f1f5f9; }
.service-block { background: rgb(0 0 0 / 0.25); }
.service-block-value { font-weight: 400; }`,
  },
  {
    id: 'amber',
    source: ['gwa99a9', `${THREAD}#discussioncomment-16894527`],
    settings: { theme: 'dark', color: 'neutral', headerStyle: 'underlined', font: 'plexData', statusStyle: 'basic', useEqualHeights: true },
    background: { image: '' },
    css: `html.dark { --bg-color: 10 10 11; }
#information-widgets { border-bottom: 2px solid #e8a33d; }
.information-widget-resource svg, #information-widgets .tabular-nums { color: #e8a33d; }
#myTab { background: #111113; border-radius: 4px; }
#myTab button[aria-selected="true"] { background: #1d1912; border-bottom: 2px solid #e8a33d; border-radius: 4px; color: #f0b65c; }
.service-group-name, .bookmark-group-name { padding-left: 10px; border-left: 3px solid #e8a33d; font: 500 13px/18px ui-monospace, Consolas, monospace; letter-spacing: 0.22em; text-transform: uppercase; color: #b5b5ba; }
.service-card { padding: 8px; background: #161618; border: 1px solid #242427; border-left: 3px solid #e8a33d; border-radius: 6px; }
.service-card:hover { background: #1d1d20; }
.service-name { color: #f4f4f5; font-weight: 700; }
.service-description { color: #a1a1aa; }
.service-block { background: #0c0c0d; border-radius: 3px; }
.service-block-value { color: #fafafa; font-size: 16px; font-weight: 600; }
.service-block-label { color: #a1a1aa; font-size: 11px; font-weight: 400; letter-spacing: 0.1em; }
.bookmark > a { background: #161618; border: 1px solid #242427; border-radius: 6px; box-shadow: none; }
.bookmark > a:hover { border-color: #e8a33d; }
.bookmark-icon { background: none; color: #e8a33d; }`,
  },
  {
    id: 'colour-code',
    source: ['My-Random-Thoughts', `${THREAD}#discussioncomment-17241375`],
    settings: { theme: 'dark', color: 'neutral', headerStyle: 'underlined', statusStyle: 'dot', useEqualHeights: true },
    background: { image: '' },
    css: `html.dark { --bg-color: 38 38 38; }
.services-group, .bookmark-group { --tint: 62 62 112; }
.services-group:nth-child(6n+2), .bookmark-group:nth-child(6n+2) { --tint: 98 58 104; }
.services-group:nth-child(6n+3), .bookmark-group:nth-child(6n+3) { --tint: 112 58 58; }
.services-group:nth-child(6n+4), .bookmark-group:nth-child(6n+4) { --tint: 60 100 60; }
.services-group:nth-child(6n+5), .bookmark-group:nth-child(6n+5) { --tint: 58 98 100; }
.services-group:nth-child(6n+6), .bookmark-group:nth-child(6n+6) { --tint: 100 98 54; }
#myTab { gap: 10px; background: none; }
#myTab button { margin: 0; border: 1px solid #6b6b6b; }
#myTab button[aria-selected="true"] { background: linear-gradient(#4a4a4a, #6a6a6a 50%, #555); }
.service-group-name, .bookmark-group-name { color: #ececec; font-weight: 400; }
.service-card, .bookmark > a { background: linear-gradient(rgb(255 255 255 / 0.1), transparent 45%, rgb(0 0 0 / 0.18) 55%, rgb(0 0 0 / 0.12)), rgb(var(--tint)); color: #fff; }
.service-card:hover, .bookmark > a:hover { background: rgb(var(--tint)); box-shadow: 0 0 0 1px rgb(255 255 255 / 0.5); }
.service-description, .bookmark-description { color: #ececec; }
.service-block { padding: 3px; background: rgb(0 0 0 / 0.3); border: 1px solid rgb(255 255 255 / 0.28); border-radius: 2px; }
.service-block-value { font-weight: 700; }
.service-block-label { font-weight: 400; }`,
  },
  {
    id: 'switchboard',
    source: ['ketomagasaki', `${THREAD}#discussioncomment-17382590`],
    settings: { theme: 'dark', color: 'slate', headerStyle: 'underlined', statusStyle: 'basic', cardBlur: 'sm' },
    background: { opacity: '45' },
    css: `html.dark { --bg-color: 24 32 48; }
.services-group { --edge: #4fae7f; flex-basis: 100%; }
.services-group:nth-child(3n+2) { --edge: #d9873f; }
.services-group:nth-child(3n+3) { --edge: #d9696b; }
#myTab { background: rgb(71 85 110 / 0.35); }
#myTab button { margin: 0; }
#myTab button[aria-selected="true"] { background: #475570; border-radius: 8px 8px 0 0; }
.service-group-name { flex: 1; padding: 2px 16px; font-size: 17px; color: #e2e8f0; background: rgb(71 85 110 / 0.4); border: 1px solid rgb(148 163 184 / 0.25); border-left: 4px solid var(--edge); border-radius: 5px; }
.services-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 0 8px; margin-top: 8px; }
.service-card { background: rgb(71 85 110 / 0.28); border: 1px solid rgb(148 163 184 / 0.18); border-radius: 5px; box-shadow: none; }
.service-container { flex-wrap: wrap; gap: 4px; padding: 0 6px 6px; }
.service-block { flex: 0 1 auto; flex-direction: row; gap: 5px; margin: 0; padding: 1px 9px; background: rgb(52 211 153 / 0.16); border-radius: 99px; color: #a7f3d0; }
.service-block-value { order: 2; font-size: 12px; font-weight: 700; }
.service-block-label { font-size: 11px; font-weight: 600; text-transform: none; }
.bookmark > a { background: rgb(71 85 110 / 0.28); border: 1px solid rgb(148 163 184 / 0.18); box-shadow: none; }`,
  },
  {
    id: 'neon-night',
    source: ['HaltCatch', `${THREAD}#discussioncomment-17637008`],
    settings: { theme: 'dark', color: 'cyan', headerStyle: 'boxed', font: 'plex', statusStyle: 'basic', cardBlur: 'sm', bookmarksStyle: 'icons', useEqualHeights: true },
    background: { opacity: '60' },
    css: `html.dark { --bg-color: 13 18 32; }
#__next { background-image: radial-gradient(ellipse at 22% 12%, rgb(190 40 130 / 0.5), transparent 38%), radial-gradient(ellipse at 65% 45%, rgb(30 110 150 / 0.55), transparent 50%); }
#information-widgets, #myTab, .service-card, .bookmark > a { background: rgb(16 23 42 / 0.66); border: 1px solid rgb(148 190 220 / 0.25); border-radius: 16px; box-shadow: inset 0 1px 0 rgb(190 235 255 / 0.4), 0 6px 16px rgb(0 0 0 / 0.35); }
.service-card:hover, .bookmark > a:hover { border-color: #38e1ee; box-shadow: 0 0 14px rgb(56 225 238 / 0.4); }
.service-group-name, .bookmark-group-name { font-size: 16px; color: #5ce9f2; text-shadow: 0 0 10px rgb(56 225 238 / 0.7); }
.service-card { padding: 6px; color: #f0f9ff; }
.service-description { color: #b6cbdc; }
.service-description::before { content: "• "; color: #f472b6; }
.service-block { background: none; margin: 0 4px; }
.service-block-value { font-weight: 500; }
.service-block-label { color: #c9dbe8; font-size: 11px; }`,
  },
  {
    id: 'opal',
    source: ['Matttx', `${THREAD}#discussioncomment-17748858`],
    settings: { theme: 'light', color: 'slate', headerStyle: 'boxedWidgets', statusStyle: 'dot', cardBlur: 'md', bookmarksStyle: 'icons', useEqualHeights: true },
    background: { opacity: '85' },
    css: `#__next { background-image: radial-gradient(ellipse at 0 75%, #dcb0e6, transparent 50%), linear-gradient(120deg, #fdfefb 25%, #e4e6f1 50%, #b4dcf0 75%, #86aecb); }
.widget-container { background: rgb(255 255 255 / 0.6); border-radius: 18px; box-shadow: 0 2px 10px rgb(51 65 85 / 0.12); }
.widget-container .widget-container { background: none; box-shadow: none; }
.information-widget-search input { background: rgb(255 255 255 / 0.6); border: 1px solid #fff; border-radius: 12px; }
#myTab { background: rgb(255 255 255 / 0.45); border-radius: 18px; }
#myTab button { border-radius: 14px; }
.service-group-name, .bookmark-group-name { font-size: 17px; font-weight: 700; color: #1e293b; }
.service-card { padding: 6px; background: rgb(255 255 255 / 0.45); border: 1.5px solid rgb(255 255 255 / 0.9); border-radius: 18px; color: #0f172a; }
.service-card:hover, .bookmark > a:hover { background: rgb(255 255 255 / 0.75); }
.service-description { color: #334155; font-weight: 400; }
.service-block { background: rgb(255 255 255 / 0.4); border: 1px solid rgb(255 255 255 / 0.8); border-radius: 13px; }
.service-block-value { font-weight: 400; }
.bookmark > a { background: rgb(255 255 255 / 0.6); border: 1px solid #fff; border-radius: 16px; }`,
  },
  {
    id: 'garden',
    source: ['ichasecorals', `${THREAD}#discussioncomment-18831380`],
    settings: { theme: 'light', color: 'stone', headerStyle: 'underlined', statusStyle: 'dot', useEqualHeights: true },
    background: { image: '' },
    css: `html.light { --bg-color: 241 239 233; }
#information-widgets { border-bottom: 1px solid #9dbcae; }
.information-widget-search input { background: #fff; border-color: #cfd8d2; border-radius: 99px; }
#myTab { background: #e8e6e1; border-radius: 99px; }
#myTab button { margin: 0; border-radius: 99px; }
#myTab button[aria-selected="true"] { background: #00704a; color: #fff; }
.service-group-name, .bookmark-group-name { color: #0b5c40; font-weight: 700; }
.service-group-icon, .bookmark-group-icon { color: #0b5c40; }
.service-card, .bookmark > a { background: #fff; border-radius: 10px; box-shadow: 0 1px 3px rgb(30 57 50 / 0.2); color: #1f2925; }
.service-card:hover, .bookmark > a:hover { background: #fff; box-shadow: 0 2px 8px rgb(30 57 50 / 0.3); }
.service-description, .bookmark-description { color: #00704a; font-weight: 400; }
.service-block { padding: 6px 4px; background: #f1efe9; border-radius: 7px; }
.service-block:first-child { background: #d4e9e2; color: #0b5c40; }
.service-block-value { font-weight: 500; }
.bookmark-icon { background: #d4e9e2; color: #0b5c40; border-radius: 10px 0 0 10px; }`,
  },
  {
    id: 'glass',
    source: ['homepage', 'https://gethomepage.dev'],
    settings: { theme: 'dark', color: 'slate', headerStyle: 'clean', cardBlur: 'lg', useEqualHeights: true },
    background: { opacity: '80' },
  },
  {
    id: 'basalt',
    source: ['sgastol', `${THREAD}#discussioncomment-4711688`],
    settings: { theme: 'dark', color: 'stone', headerStyle: 'underlined', useEqualHeights: true },
    background: { image: '' },
  },
  {
    id: 'evening-violet',
    source: ['ArbiterGR', `${THREAD}#discussioncomment-5496649`],
    settings: { theme: 'dark', color: 'violet', headerStyle: 'underlined', statusStyle: 'dot', useEqualHeights: true },
    background: { opacity: '85' },
  },
  {
    id: 'daylight',
    source: ['javijuji', `${THREAD}#discussion-4526046`],
    settings: { theme: 'light', color: 'teal', headerStyle: 'underlined', statusStyle: 'dot', cardBlur: 'sm', useEqualHeights: true },
    background: { opacity: '75' },
  },
];

/* ---- The marked block in custom.css ---- */

const BLOCK = /\/\* YAHEY! template: ([\w-]+) \*\/\r?\n[\s\S]*?\r?\n\/\* YAHEY! template end \*\/(?:\r?\n|$)/;
/* @charset and @import only count at the very start of a file, so the block goes after them. A comment must end at its first end mark: with [\s\S]*? the time doubles with every comment. */
const LEADING = /^(?:(?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/)*@(?:charset|import)\b(?:"[^"]*"|'[^']*'|url\([^)]*\)|[^;"'])*;(?:[ \t]*\r?\n)?)+/;

/** Id of the template whose block is in custom.css, "" without one */
export const templateCssId = (css: string): string => BLOCK.exec(css)?.[1] ?? '';

/** custom.css with the block of template `id` instead of the present one, "" only removes it. All other rules stay, and as they follow the block they win over it. */
export function withTemplateCss(css: string, id: string): string {
  const rest = css.replace(BLOCK, '');
  const block = DESIGN_TEMPLATES.find((x) => x.id === id)?.css;
  if (!block) return rest;
  const at = LEADING.exec(rest)?.[0].length ?? 0;
  return `${rest.slice(0, at)}/* YAHEY! template: ${id} */\n${block}\n/* YAHEY! template end */\n${rest.slice(at)}`;
}

/* ---- Filter of the background image in custom.css ---- */

const FILTER_RULE = /\/\* YAHEY! background filter \*\/\r?\n#background \{ filter: ([^;}]*)[^}]*\}(?:\r?\n|$)/;

/** Filter that custom.css puts on the background image, "" without one */
export const imageFilter = (css: string): string => FILTER_RULE.exec(css)?.[1] ?? '';

/** custom.css with `filter` on the background image only, "" removes it. homepage's own filters lie over the whole page, and frosted cards then no longer see the image behind them. */
export function withImageFilter(css: string, filter: string): string {
  const rest = css.replace(FILTER_RULE, '');
  if (!filter) return rest;
  const edge = filter.includes('blur') ? ' scale: 1.1;' : ''; // a blurred image fades out at its edges: they go outside the window
  return `${rest}${rest && !rest.endsWith('\n') ? '\n' : ''}/* YAHEY! background filter */\n#background { filter: ${filter};${edge} }\n`;
}

/** The configuration with the look of a template. Look settings the template does not name go back to homepage's defaults, so no two looks mix. */
export function applyTemplate(cfg: Config, id: string, keepImage: boolean): Config {
  const tpl = DESIGN_TEMPLATES.find((x) => x.id === id);
  if (!tpl) return cfg;
  const base = Object.fromEntries(LOOK_KEYS.map((k) => [k, DEFAULT_CONFIG.settings[k]])) as unknown as Look;
  const image = keepImage ? cfg.background.image : tpl.background.image ?? cfg.background.image;
  /* a design made for a plain ground stays readable on a picture only if the picture is faint */
  const opacity = image && tpl.background.image === '' ? '15' : '';
  return {
    ...cfg,
    settings: { ...cfg.settings, ...base, ...tpl.settings },
    background: { blur: '', saturate: '', brightness: '', opacity, ...tpl.background, image },
    customCss: withTemplateCss(cfg.customCss, id),
  };
}

/* ---- The user's own templates ---- */

/** A look as it is saved. Without `customCss` the template leaves the user's own CSS rules alone. */
export interface SavedLook { settings: Partial<Look>; background: Partial<Background>; customCss?: string }
export interface OwnTemplate { id: string; name: string; look: SavedLook }

/** The present look of a configuration */
export const lookOf = (cfg: Config, withCss: boolean): SavedLook => ({
  settings: Object.fromEntries(LOOK_KEYS.map((k) => [k, cfg.settings[k]])),
  background: { ...cfg.background },
  ...(withCss && { customCss: cfg.customCss }),
});

/** Only the known keys, and only values of the right type: a saved look may come from another version */
const known = <T extends object>(defaults: T, saved: Partial<T>): T =>
  Object.fromEntries(Object.entries(defaults).map(([k, d]) => { const v = saved[k as keyof T]; return [k, typeof v === typeof d ? v : d]; })) as T;

/** The configuration with a saved look. Without saved CSS only the parts that belong to another look go: the block of a template and the image filter. */
export function applyLook(cfg: Config, look: SavedLook): Config {
  const base = Object.fromEntries(LOOK_KEYS.map((k) => [k, DEFAULT_CONFIG.settings[k]])) as unknown as Look;
  return {
    ...cfg,
    settings: { ...cfg.settings, ...known(base, look.settings) },
    background: known(DEFAULT_CONFIG.background, look.background),
    customCss: look.customCss ?? withImageFilter(withTemplateCss(cfg.customCss, ''), ''),
  };
}
