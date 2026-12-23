# Panel images

Put your own panel images here, for example `logo.png` or `banner.png`.
Supported formats: PNG, JPG, GIF, WEBP (the dashboard upload also takes SVG and converts it to PNG)

The bot looks for the file named in the config in this folder first and then in
`default/`, which holds the MSK logo. So `"file": "logo.png"` shows the MSK logo
until you put your own `logo.png` here. Images you add here are ignored by git,
and the update routine (`npm run update` or the dashboard's Update button) sets a
replaced `logo.png` aside and puts it back, so your images never block an update.

El logo del panel puede seguir cargándose como archivo local en `assets/`.
Para el banner principal, se recomienda usar el enlace HTTPS público
`CAFE_PANEL_BANNER_URL` en X Systems → Environment. No necesitas subir ese
banner al repositorio ni editar JSONC. El archivo local de `panel.banner.file`
se conserva como alternativa heredada.

The other images in this folder (`msk-ticket-bot-banner.png`, `bot-hosting-*.png`)
belong to the documentation.


## Café Soporte ticket banners

The bot can also post two state banners below the ticket's action menu. The
recommended setup is to paste public direct HTTPS image links in X Systems →
Environment:

- `CAFE_TICKET_OPEN_BANNER_URL` — shown while the ticket is open.
- `CAFE_TICKET_CLOSED_BANNER_URL` — shown after the ticket is closed.

The links must point directly to PNG, JPG, JPEG, GIF or WEBP files and must not
require login. Local files `ticket-open.png` and `ticket-closed.png` in this
folder remain supported as a fallback. The panel banner is configured separately
with `CAFE_PANEL_BANNER_URL`.


## Dirección visual de Cafetería Humilde

Para las imágenes propias del panel y los banners de Café Soporte, mantener una estética de cafetería anime con personajes gatita anime como motivo visual: ilustración cuidada, acogedora y simpática, paleta cálida coordinada con el panel y composición limpia. Mantenerlo apto para todo público, sin contenido sugerente. No usar emojis en textos, embeds ni botones: preferir glifos tipográficos sencillos (◇, ▸, ─) y separadores discretos. La ilustración debe complementar la interfaz, nunca sustituir etiquetas ni información funcional.
