# QA manual — GoldwingGas

Checklist reproducible antes de merge o deploy. Servir con `python3 -m http.server 8080` y abrir `http://localhost:8080` (o la URL de GitHub Pages).

## Arranque y persistencia

- [ ] Primera carga muestra filas seed en las tablas (o vacío tras reset). Gauges, totales y **Resumen {año}** no usan cifras seed: quedan vacíos/honestos hasta que haya registros reales. El botón de tarjeta PNG permanece oculto mientras no haya datos reales.
- [ ] Con cargas reales del año, **Compartir / Descargar tarjeta** (o **Descargar tarjeta PNG**) genera `goldwinggas-resumen-{año}.png` de 1080×1350.
- [ ] Cambiar año/odómetro/moneda/nombre de moto en **Ajustes** → Guardar → recargar página → valores persisten. El nombre aparece en la tarjeta PNG solo si está definido.
- [ ] Cambiar idioma ES ↔ EN → menú y tablas se actualizan → recargar → idioma persiste.

## Bencina (CRUD)

- [ ] Alta de carga con fecha, odómetro, litros, costo.
- [ ] Edición y borrado desde la tabla.
- [ ] Rechaza litros ≤ 0 o costo ≤ 0.
- [ ] Rechaza odómetro menor al inicial configurado. Mientras existan filas seed, el `initialOdo` de ejemplo (45 000 km) no bloquea una carga real menor, p. ej. 12 000 km.
- [ ] Avisa (confirm) si odómetro es menor al último registro.
- [ ] Avisa (confirm) si la fecha es futura.
- [ ] Odómetro `0` permitido (sin eficiencia en gráfico).

## Mantenimiento (CRUD)

- [ ] Alta, edición y borrado de servicio.
- [ ] Validación de odómetro y fecha (igual que bencina).
- [ ] Luces de servicio en tablero reflejan intervalos GL-1000.

## Respaldo

- [ ] Export JSON descarga archivo con `photos` si hay boletas.
- [ ] Un JSON malformado (p. ej. `fuelLogs` que no es array, fecha `2026-02-30`, odómetro negativo o litros/costo no finitos) se rechaza y no pisa el historial actual.
- [ ] Borrar `localStorage` + IndexedDB → import JSON → fotos visibles de nuevo.
- [ ] Banner de respaldo aparece sin `lastBackupAt`; desaparece tras descargar JSON.

## CSV

- [ ] Descargar plantilla CSV.
- [ ] Importar plantilla (separador `;`) → cargas en tabla.
- [ ] Importar TSV (tabulador) funciona.
- [ ] Duplicados de odómetro (> 0) se omiten.
- [ ] Varios registros con odómetro `0` permitidos.

## GPX Beeline

- [ ] Importar `.gpx` con km y fecha desde **Bencina** y desde Ajustes.
- [ ] Si hay carga el mismo día (o día siguiente), se liga a la bencina.
- [ ] Duplicado (misma fecha + km) se omite.
- [ ] En Xiaomi: Beeline → Share/download → ridden → Compartir a GoldwingGas (PWA) o elegir archivo.

## Filtros y gráficos

- [ ] Filtrar cargas por texto, fechas y tipo; Limpiar restaura la tabla.
- [ ] Filtrar mantenimientos por texto, fechas y servicio.
- [ ] Tablero muestra costo acumulado, histograma L/100km y km entre servicios.

## Tipos de mantención propios

- [ ] Añadir tipo extra en Ajustes (nombre + intervalo km) → aparece en preventivo y en el formulario.
- [ ] Quitar tipo extra no borra logs históricos.

## Resumen HTML

- [ ] Ajustes → Resumen HTML / PDF abre ventana imprimible y descarga `.html`.

## OCR (si se tocó el parser)

- [ ] Foto de boleta rellena campos editables antes de guardar.
- [ ] Foto de nota de mantenimiento rellena tipo/fecha/km.
- [ ] `localStorage` no contiene data URLs enormes (fotos en IndexedDB).
- [ ] Boletas Copec/Shell/Petrobras rellenan estación si el texto lo trae.

## PWA / móvil

- [ ] Manifest válido (DevTools → Application); `id`, `start_url` y `scope` relativos (`./`).
- [ ] Service worker registrado.
- [ ] Una versión nueva muestra **Nueva versión disponible** y no recarga sola a mitad de un formulario.
- [ ] Sin Chart.js (CDN bloqueado) el tablero sigue pintando y los gráficos muestran un aviso offline.
- [ ] Sin Tesseract.js, el OCR avisa y permite ingreso manual; no queda un spinner trabado.
- [ ] **Android / Xiaomi (Chrome):** ⋮ → Instalar o Añadir a pantalla de inicio.
- [ ] App instalada abre a pantalla completa (`display-mode: standalone`).
- [ ] Menú de 5 tabs alineado con header y contenido en ancho ~390px.

## Regresión rápida post-deploy

1. Abrir demo en HTTPS.
2. Una carga de bencina + export JSON.
3. Recargar instalada / en navegador.
