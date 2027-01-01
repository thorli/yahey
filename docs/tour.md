# A tour of YAHEY!

Here is what you can do with YAHEY!, one feature at a time and with pictures. The screenshots show the demo dashboard from [`examples/demo-config`](../examples/demo-config), so you can try all of it yourself.

**Contents:** [Set up](#set-up-and-connect) · [Main view](#the-main-view) · [Preview](#edit-in-the-preview) · [YAML](#see-the-yaml) · [Changes](#review-your-changes) · [Publish](#publish) · [Backups](#backups) · [Design](#design) · [CSS and JS](#custom-css-and-javascript) · [Services](#edit-a-service) · [Icons](#pick-an-icon) · [Widgets](#widgets-from-the-catalogue) · [Docker and status](#docker-proxmox-and-status-checks) · [Info widgets](#info-widgets) · [Several entries](#several-entries-at-once) · [Check](#check-for-mistakes) · [Import](#import-existing-files) · [Search](#search-and-commands) · [Settings](#settings) · [Appearance](#appearance) · [Navigation](#navigation) · [Catalogue update](#help-and-catalogue-update) · [Log](#log)

## Set up and connect

After the first start you create your account, and then you tell YAHEY! where your homepage files are. They can be on the same server or on another machine that you reach over SSH. You don't have to know the exact path, you can browse for the folder. YAHEY! tests the connection before you go on, so you know right away whether it works.

There is only one account, and whoever opens the page first gets to create it. If others can reach the port before you do, set [`HPE_SETUP_CODE=1`](../README.md#hpe-setup-code) in your `docker-compose.yml`. Creating the account then needs a one-time code from the server log (second picture).

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/setup.png"><img src="images/tour/setup.png" alt="Creating the account: user name and password" width="300"></picture> <picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/setup-code.png"><img src="images/tour/setup-code.png" alt="Creating the account with HPE_SETUP_CODE=1: the page also asks for the setup code" width="300"></picture></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/connect.png"><img src="images/tour/connect.png" alt="Setup assistant: on this server or over SSH" width="490"></picture></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/folder.png"><img src="images/tour/folder.png" alt="Folder dialog: current folder, the folder on the Docker host and the subfolders" width="524"></picture></p>

Do you want to use your own icons and backgrounds? They need two folders on the machine where homepage runs. How they get there depends on your connection:

- **On the same server**, you mount the folders in YAHEY!, as in the [example](../README.md#homepage-runs-on-the-same-machine).
- **Over SSH**, YAHEY! creates them on the other machine with one click. You don't have to mount anything in YAHEY!.

Either way, homepage has to see the folders too. YAHEY! shows you the two lines for **homepage's** `docker-compose.yml`, ready to copy.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/picture-folders.png"><img src="images/tour/picture-folders.png" alt="Setup assistant: the folders for icons and backgrounds, and the lines for docker-compose.yml" width="490"></picture></p>

The last step adds two buttons above the preview: a link to your dashboard, and one that restarts homepage. Both are optional. If the restart button needs a [Docker proxy](../README.md#why-the-docker-proxy) and you don't have one yet, YAHEY! shows you an example for your `docker-compose.yml`.

You can change all of this later. Open **Basic setup** in the gear menu and go straight to the part you need. YAHEY! only tests the connection again if you've changed it.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/basic-setup.png"><img src="images/tour/basic-setup.png" alt="Basic setup: connection, folders and homepage on the left, the dashboard link and the restart button on the right" width="620"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## The main view

You see your whole dashboard at once: how it is built, the entry you're working on and what it will look like. Click anything to edit it, and the preview shows the result while you type. You can add groups of services, groups of bookmarks and info widgets, and put services and bookmarks in any order you like.

Your real dashboard is one click away. If you've entered the name of homepage's container, you can restart homepage from here as well.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/dashboard.png"><img src="images/dashboard.png" alt="Structure, form and live preview side by side" width="800"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Edit in the preview

You don't have to look for an entry in a list or a file. Change it where you see it: drag cards and groups to a new place, delete them, copy a card, or give a group another name, right in the preview. It behaves like the real dashboard, with your tabs, groups and themes.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/preview-hover.png"><img src="images/tour/preview-hover.png" alt="Preview with the handles of a card shown on hover" width="785"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## See the YAML

Sometimes it's just quicker to type, or you want to paste something from the docs. You can edit every file as text and switch back to the forms whenever you like, both always show the same state. If there is a mistake in your YAML, YAHEY! tells you the line before it can break anything.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/yaml.png"><img src="images/tour/yaml.png" alt="YAML view of services.yaml" width="792"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Review your changes

Before anything goes live, you can check every line that is going to change. YAHEY! only rewrites what you've touched. Your comments, the order of the keys and the formatting stay as they are, so your files still look like your files.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/changes.png"><img src="images/tour/changes.png" alt="Diff of one changed line, the comment above it stays" width="792"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Publish

Try whatever you want, nothing reaches homepage until you publish. Until then your work is kept as a draft, and you can carry on later or on another device.

When you publish, YAHEY! makes a backup first. If someone has edited the files in the meantime, you get a warning, so you don't overwrite their work by accident.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/publish-bar.png"><img src="images/tour/publish-bar.png" alt="Header: draft saved, one file changed" width="560"></picture></p>

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/publish.png"><img src="images/tour/publish.png" alt="Publish dialog listing the changed file" width="524"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Backups

If you don't like the result, you get the old version back with one click. YAHEY! makes a backup every time you publish, and you can make one yourself before you try something bigger. You see what is different before you restore it.

Restoring throws away changes you haven't published yet and deletes files that aren't in the backup, but YAHEY! backs up the current files first. You decide how many automatic backups to keep. The ones you made yourself stay until you delete them.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/backups.png"><img src="images/tour/backups.png" alt="Backups: list, files of one backup, restore" width="800"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Design

Give your dashboard a new look without writing any CSS. There are 21 ready-made **design templates**, and you try them with your own services before you decide. Your services and groups stay as they are, and so do your own CSS rules. If you change your mind, just undo it.

Seventeen of the templates bring some CSS of their own. It goes into a marked block of `custom.css`, and the next template replaces it.

Happy with your own look? Save it under **My templates** and go back to it any time, for example after trying something new or to switch between a light and a dark design. A template holds the colours, the style, the background settings and, if you like, your `custom.css`. Of a background picture it only keeps the address, so don't delete the file.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/templates.png"><img src="images/tour/templates.png" alt="Gallery of design templates with small pictures of the dashboard" width="732"></picture></p>

With **Layout** you change where things go. You can put services and bookmarks on two tabs, give every group its own tab, make the first group large, close the gaps between the rows or turn your bookmarks into a dock of icons. You try these the same way before you apply one.

A layout replaces the columns, tabs and style of your groups, resets the page width and may change the order of your groups. You can also set all of that yourself, group by group.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/arrangement.png"><img src="images/tour/arrangement.png" alt="The design area with the five ready-made layouts" width="732"></picture></p>

Or make it your own: choose the colours, the cards, the font and the icons under **Colours and style**.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/look.png"><img src="images/tour/look.png" alt="The page Colours and style with picture tiles and colour swatches" width="732"></picture></p>

Add a **background** picture and make it as strong or as subtle as you like, so you can still read your cards in front of it:

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/background.png"><img src="images/tour/background.png" alt="The page Background with sliders for visibility, blur, saturation and brightness" width="732"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Custom CSS and JavaScript

If the templates aren't enough, write your own CSS and see right away what it does to your dashboard. You can add your own JavaScript too, but it only runs in homepage itself and not in the preview.

A few other things look different in the preview. `@import`, rules for homepage's utility classes (such as `.text-xl`) and fonts from other hosts have no effect there. Media queries follow the width of your browser window.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/css-js.png"><img src="images/tour/css-js.png" alt="Editor for custom.css" width="732"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Edit a service

Add a service without looking up a single key. You fill in the name, the link and whatever else you need, and YAHEY! writes the YAML. If you're not sure what something does, there is a short hint for it and a link to the right page of the homepage docs.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/form-general.png"><img src="images/tour/form-general.png" alt="Form of a service: name, description, icon, link" width="392"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Pick an icon

Find the right icon without leaving the editor. You search Dashboard Icons, Material Design Icons, Simple Icons and selfh.st all at once, and YAHEY! already starts with the name of your service. If an icon is set, you see it at the top, with similar ones below. You can also use any picture from the web, or upload your own if you've set up the [picture folders](#set-up-and-connect).

The picture for the browser tab, the favicon, has the same search under Settings → General. It shows you beforehand how the icon looks in a light and a dark tab.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/icon-picker.png"><img src="images/tour/icon-picker.png" alt="Icon picker with results from several icon sets" width="692"></picture></p>

homepage only shows new pictures after a restart. YAHEY! reminds you, so you don't wonder why your icon is missing. If it [may ask Docker about homepage](../README.md#restart-button), it also tells you when homepage can't see your folder at all.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/restart-note.png"><img src="images/tour/restart-note.png" alt="Note above the preview: new pictures uploaded, homepage shows them after a restart" width="785"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Widgets from the catalogue

Which widget needs which keys? With the catalogue you don't have to remember. It knows 170 service widgets, fills in what they need and gives you examples. You also see which options and values are possible, so you can discover things you didn't know a widget could do.

You're not limited to the catalogue. You can enter your own options and values, and what is already in your file stays as it is.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/form-widgets.png"><img src="images/tour/form-widgets.png" alt="Widget form: template, type, keys and allowed fields from the catalogue" width="392"></picture> <picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/widget-search.png"><img src="images/tour/widget-search.png" alt="Template search with matching widgets and their type" width="392"></picture></p>

API keys don't have to stay in your YAML file. YAHEY! helps you move them to homepage's `.env` file or to Docker secrets. It shows you what to copy where, and puts a placeholder into the file instead of the key.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/secret.png"><img src="images/tour/secret.png" alt="Dialog that moves a key out of the file: a choice of .env file or Docker secret and the lines to copy" width="600"></picture></p>

If you replace one widget with another, YAHEY! tells you which fields no longer fit and which ones are missing. It can fix that for you, but it doesn't remove anything without asking.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/widget-mismatch.png"><img src="images/tour/widget-mismatch.png" alt="Warning after changing the type from sonarr to proxmox: fields that do not fit are marked" width="392"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Docker, Proxmox and status checks

See on your dashboard whether a service is up. You can have homepage ping it or check its address, and connect it to its Docker container or its virtual machine in Proxmox to see the status and how much CPU and memory it uses. If your Docker servers are already in `docker.yaml`, you just pick the right one.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/form-docker.png"><img src="images/tour/form-docker.png" alt="Docker tab: server and container of a service" width="392"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Info widgets

Put the things you want to see first at the top of your dashboard: the time, the weather, a search box, a greeting, your logo or how busy your server is. You choose their order. Only the side is up to homepage, it always puts some of them on the left and others on the right.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/info-widgets.png"><img src="images/tour/info-widgets.png" alt="Structure with the info bar open, its widgets on the left and right side, and the form of the search widget" width="675"></picture></p>

Not sure which one you need? The list tells you what each widget shows, where it will appear and whether it needs an API key.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/info-menu.png"><img src="images/tour/info-menu.png" alt="List of the info widgets to add, sorted by left and right side" width="398"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Several entries at once

Tidying up? Select as many entries as you like and move them to another group or delete them in one go. If that was a mistake, undo brings them back.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/select.png"><img src="images/tour/select.png" alt="Structure with two selected services and the buttons Move to, Delete and Done" width="317"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Check for mistakes

Find mistakes before you see them on your dashboard. YAHEY! looks for names that occur twice, Docker servers that don't exist, incomplete widgets and keys in plain text, and takes you to the right place to fix them. It can also try all your links and icons and tell you which ones are dead. The number on the “Check” tab counts what is probably wrong, and you see it again before you publish.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/check.png"><img src="images/tour/check.png" alt="Check with its findings: an unknown Docker server, a name used twice and a key in plain text" width="632"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Import existing files

Already have a homepage configuration somewhere else, or found a nice one on the web? Bring it in as a folder, as single files or as text you paste. YAHEY! works out which file is which.

Keep in mind that an import replaces what is there: importing `services.yaml` replaces all your service groups. Your live files only change when you publish.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/import.png"><img src="images/tour/import.png" alt="Import dialog: folder, files or pasted text" width="692"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Search and commands

Get anywhere without the mouse. Press `Ctrl+K`, type a few letters and jump to any service, bookmark, group or setting. You can also run commands, such as switching the theme.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/command-palette.png"><img src="images/tour/command-palette.png" alt="Command palette searching for an entry" width="608"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Settings

Set up how your start page behaves: its title and language, the quick search and what happens when you click a link. This is also where you connect homepage to Docker, Proxmox and Kubernetes, and where you keep API keys that several widgets share.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/settings.png"><img src="images/tour/settings.png" alt="Settings in three groups, with the page Behaviour open" width="744"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Appearance

You'll look at the editor for a while, so make it comfortable. Use it light or dark, in one of three tones, with smaller or larger text, in English or German. This only changes YAHEY!, not your dashboard.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/appearance.png"><img src="images/tour/appearance.png" alt="Appearance menu" width="296"></picture></p>

<p align="center"><img src="images/themes-top.png" alt="The same view in all six combinations of theme and tone" width="800"></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Navigation

Do you need more room for the preview? Hide everything else with `Ctrl+B`. You can also choose whether you want the navigation at the top or on the left.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/navigation.png"><img src="images/navigation.png" alt="Navigation as a rail on the left and as tabs in the header" width="800"></picture></p>

<p align="center"><img src="images/themes-left.png" alt="All six combinations of theme and tone with the navigation on the left" width="800"></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Help and catalogue update

New to YAHEY!? The help menu (the question mark in the header) explains the editor in two ways. **Show overview** labels every part of the screen at once. **Start tour** walks you through all areas step by step. You can skip a section or stop at any time, and you end up where you started. Neither changes anything in your configuration.

After an update, a note next to the question mark says which version is new. It opens the release notes, including those of versions you skipped. YAHEY! brings the notes along and doesn't go online for them.

It can also tell you when a newer version is out, but only if you want that: YAHEY! asks you once. If you say yes, it looks on GitHub once a day. The note then names the new version and shows what changes and the command to update. YAHEY! never updates itself. You can change your answer, check at once, or hide the note for one version in the same window (**Help → Release notes**).

homepage keeps getting new widgets and options. You don't have to wait for a new version of YAHEY! to use them: it can read the homepage docs and add what is new to the catalogue. You see the changes first and choose what you want, for all widgets or just for one. Your YAML files aren't touched.

The docs always describe the newest homepage. If yours is older, a new option may not do anything yet.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/help-menu.png"><img src="images/tour/help-menu.png" alt="Help menu" width="296"></picture> <picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/widget-catalog.png"><img src="images/tour/widget-catalog.png" alt="Widget catalogue dialog" width="480"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>

## Log

If something doesn't work, find out why without opening a terminal. The log shows what YAHEY! has done and why something failed, and you can make it say more while you're looking for a problem.

You can read the end of homepage's own log here too, for example when a widget only shows an error.

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="images/dark/log.png"><img src="images/tour/log.png" alt="The log of YAHEY! with level, filters and entries" width="744"></picture></p>

<p align="right"><a href="#a-tour-of-yahey">↑ back to top</a></p>
