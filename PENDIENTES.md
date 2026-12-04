# Pendientes

Cosas vivas que no están en el repo o que esperan una decisión.

## Material fuera de git

Estas carpetas existen en local y están en `.gitignore` por peso (37 MB de
binarios que se quedarían para siempre en el historial). Si hay que compartirlas,
van a Drive o a Git LFS, no a `git add`.

- **`borradores/reel-azahar/`** (31 MB) — reel del Edificio Azahar: 8 fotos
  mejoradas, 3 clips de Kling, el montaje final `reel-edificio-azahar-interroom.mp4`,
  `kling/PROMPTS.md` y `voz/GUION-VOZ.md`.
  Pendiente: publicarlo (se sube a mano, con audio trending).
- **`guia-propietario/`** (5,8 MB) — Guía y Checklist del Propietario en PDF,
  la calculadora en HTML y sus scripts de build (`build.cjs`, `build-checklist.cjs`).
  Pendiente: decidir dónde se vende/descarga y cerrar la revisión antes de publicarla.

## Oficina virtual

`/admin/oficina` lista los agentes desde `lib/oficina.ts`. Al añadir un agente
nuevo al código hay que añadirlo también ahí y darle una casilla en `PUESTOS`.

Trabajo que hoy no hace ningún agente (sale en "Mesas vacías"):

- Contactar leads por llamada o WhatsApp.
- Publicar en redes: el guion se genera, subir el vídeo es manual.
- Captación de casas.
- Revisar y categorizar la contabilidad.
