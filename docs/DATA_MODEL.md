# Modelo de datos

Clave de persistencia del historial: **`goldwing_gas_state`** (JSON en `localStorage`).

Si esa clave existe pero el JSON no se puede parsear o el objeto no tiene forma de estado (`fuelLogs`/`maintLogs` arrays, `settings` objeto), la app **no** la sobrescribe al cargar. Copia el texto crudo a **`goldwing_gas_state_corrupted_backup`** (si la cuota lo permite; si falla, no lanza) y trabaja en memoria con un estado vacío. El tablero muestra un aviso para descargar el respaldo crudo o restaurar un JSON.

Fotos de boletas/notas: IndexedDB **`goldwing_gas_photos`**, store `photos` (clave = `log.id`, valor = data URL).

## Objeto `state`

```js
{
  fuelLogs: FuelLog[],
  maintLogs: MaintLog[],
  rides: Ride[],
  shelterChecks: {
    airFilter: string,   // '' | ISO date u otra marca de inspección
    fuses: string,
    radiator: string
  },
  settings: {
    modelYear: string,   // '1975' … '1979'
    initialOdo: number,  // km de referencia / baseline
    currency: string,    // símbolo, p. ej. '$'
    lastBackupAt: string, // ISO datetime del último JSON descargado/compartido, o ''
    lang: string,         // 'es' | 'en' — idioma de la interfaz
    bikeName: string,     // nombre opcional de la moto; '' por defecto, nunca hardcodeado
    customMaintTypes: { name: string, interval: number }[]
  }
}
```

### `FuelLog`

| Campo | Tipo | Notas |
|-------|------|--------|
| `id` | string | UUID estable (se genera al crear o al migrar) |
| `date` | string | `YYYY-MM-DD` (día civil local; no se convierte con UTC) |
| `odometer` | number | km; `0` permitido (no entra en dedupe ni en eficiencia) |
| `liters` | number | litros cargados |
| `cost` | number | entero en moneda local |
| `type` | string | p. ej. `Turismo`, `Ciudad`, `Autopista` |
| `station` | string | opcional |
| `notes` | string | opcional |
| `photoId` | string | `id` del log si hay foto en IndexedDB; si no, `''` |
| `image` | string | **legado**: data URL. Tras migrar queda `''`; no se persiste en `localStorage` si IndexedDB funciona |
| `efficiency` | number \| null | **calculado** en runtime por `calculateStats`; se omite al guardar |
| `gpsKm` / `gpsEfficiency` | number \| null | **calculados** si hay un `Ride` ligado; no se persisten |
| `isSeed` | boolean | `true` solo en registros de ejemplo (`seed-fuel-*`). Ausente o distinto de `true` = dato real del usuario |

### `Ride` (GPX Beeline)

Solo resumen para complementar bencina. **No** se guarda la traza GPS.

| Campo | Tipo | Notas |
|-------|------|--------|
| `id` | string | UUID |
| `source` | string | `beeline` |
| `name` | string | nombre del track o del archivo |
| `date` | string | `YYYY-MM-DD` del primer punto con hora |
| `distanceKm` | number | haversine de la traza |
| `durationMin` | number \| null | si el GPX trae timestamps |
| `pointCount` | number | |
| `fuelLogId` | string | id de la carga ligada, o `''` |

Al importar: si hay una carga el mismo día o al día siguiente, se asigna `fuelLogId`. Duplicado = misma fecha y distancia &lt; 1 km.

### `MaintLog`

| Campo | Tipo | Notas |
|-------|------|--------|
| `id` | string | UUID |
| `date` | string | `YYYY-MM-DD` |
| `type` | string | Debe alinear con claves de `MAINTENANCE_SCHEDULES` cuando sea un servicio del tablero |
| `odometer` | number | km |
| `cost` | number | |
| `notes` | string | |
| `photoId` | string | igual que en FuelLog |
| `image` | string | legado; ver FuelLog |
| `isSeed` | boolean | `true` solo en registros de ejemplo (`seed-maint-*`). Ausente o distinto de `true` = dato real del usuario |

Tipos de mantenimiento conocidos (luces del tablero):

- `Correas de Distribución`
- `Sincronización Carburadores`
- `Ajuste de Válvulas`
- `Cambio de Aceite y Filtro`
- `Aceite Transmisión Final`
- `Platinos y Bujías`

## Seed

Si no hay `localStorage`, `seedState()` carga `SEED_FUEL_LOGS` y `SEED_MAINT_LOGS` (odómetro ~45 000 km, año 1978). Cada entrada seed lleva `isSeed: true` para que resúmenes posteriores puedan excluir datos de ejemplo. El reset desde Ajustes **vacía** logs, limpia IndexedDB de fotos y pone `initialOdo` en 0 (no vuelve a seedear).

Si `goldwing_gas_state` está corrupto, **no** se aplica seed ni se pisa la clave: ver el respaldo `goldwing_gas_state_corrupted_backup` arriba.

## Migraciones / compatibilidad

En `loadData()`:

- Si falta `shelterChecks`, se inicializa.
- Si falta `settings.lastBackupAt`, queda `''`.
- Si falta `rides`, se inicializa `[]`.
- Si falta `settings.customMaintTypes`, queda `[]`.
- Si falta `settings.bikeName` o no es string, queda `''`.
- Cada log sin `id` recibe un UUID.
- Si un log tiene `id` `seed-fuel-*` o `seed-maint-*` y aún no declara `isSeed`, se marca `isSeed: true`. Los logs del usuario no se marcan.
- Si `log.image` es un data URL, se mueve a IndexedDB (`photoId = id`) y se borra del JSON de `localStorage`.
- Si el JSON es ilegible o estructuralmente inválido, se respalda el texto crudo y se carga un estado vacío en memoria, sin escribir `seedState()` encima.

Al añadir campos nuevos:

1. Extiende el default en `seedState` / objeto inicial.
2. Añade un fallback en `loadData` / `ensureSettingsDefaults`.
3. Actualiza esta página y el ejemplo de JSON de backup.

**No renombres** claves existentes sin un paso de migración que copie el valor antiguo.

## Backup JSON

Export descarga el `state` **más** las fotos:

```json
{
  "exportedAt": "2026-08-15T16:00:00.000Z",
  "fuelLogs": [ /* sin data URLs; con id, photoId y, si aplica, isSeed */ ],
  "maintLogs": [ /* ... */ ],
  "rides": [ /* resumen GPX: date, distanceKm, fuelLogId */ ],
  "shelterChecks": { "airFilter": "", "fuses": "", "radiator": "" },
  "settings": { "modelYear": "1978", "initialOdo": 45000, "currency": "$", "lastBackupAt": "...", "bikeName": "" },
  "photos": {
    "<log.id>": "data:image/jpeg;base64,..."
  }
}
```

Import exige un objeto plano con `fuelLogs` y `maintLogs` como arrays y `settings` como objeto. Si `rides`, `shelterChecks` o `photos` vienen presentes, deben tener la forma esperada (array / objeto). Cada registro se valida **antes** de reemplazar `state`: objeto plano, fecha civil real (`YYYY-MM-DD`), odómetro finito `>= 0`, litros de bencina `> 0`, costo finito `>= 0`. Campos opcionales de versiones anteriores pueden faltar. Las claves `__proto__`, `constructor` y `prototype` se eliminan al copiar. Un JSON malformado (`null`, primitivo, `fuelLogs: "not-an-array"`, `date: "2026-02-30"`, `odometer: -5`, litros/costo no finitos) se rechaza y el historial actual queda intacto. Restaura `photos` a IndexedDB. Los JSON antiguos con `image` embebido en cada log también se migran.

Aviso de respaldo: si nunca se exportó o pasaron **14 días**, el tablero muestra un banner (se puede posponer en la sesión).

## CSV / TSV de bencina

Plantilla generada por la app:

```csv
Fecha;Kilometraje;Litros;Costo;Tipo;Notas
2026-05-15;45150;15.2;16500;Turismo;Carga inicial
```

### Separadores

Detección automática: tab → `;` → `,` (si hay ambos `,` y `;`, gana `;`).

Los campos pueden ir entre comillas (`"Copec, Ruta 5"`); una comilla dentro del campo se escapa como `""`.

Números: se acepta el formato chileno de miles (`45.150` → `45150`, `$16.500` → `16500`) y decimales con coma o punto (`15,2` / `15.2` → `15.2`). En litros, tres decimales sobre una cantidad pequeña (`15.200`) se leen como `15.2`, no como miles. Un odómetro vacío o no numérico se rechaza (`errorCount`); el `0` explícito (`0` / `0 km`) sí se acepta. También se rechazan `litros <= 0`, `costo <= 0` y `odómetro < 0`.

### Cabeceras (match flexible, minúsculas)

| Campo | Palabras clave en header |
|-------|---------------------------|
| Fecha | `fech`, `date` |
| Odómetro | `kilomet`, `odo`, `read`, `km` |
| Litros | `litr`, `cant`, `vol`, `add` |
| Costo | `cost`, `tot`, `prec`, `val` |
| Tipo | `tipo`, `modo`, `style` (opcional) |
| Notas | `not`, `coment`, `detall` (opcional) |

Requeridos: fecha, kilometraje, litros, costo.

### Fechas aceptadas (`parseExcelDate`)

- `YYYY-MM-DD` / `YYYY/MM/DD`
- `DD/MM/YYYY` o `DD-MM-YYYY` (año 2 dígitos → `20xx`)
- Verbales: `14-Nov-2023`, `3-Ene-2024`, etc. (EN/ES)
- Fallback `Date` del motor JS
- Solo días civiles reales: se rechazan `2026-02-30`, `2026-02-29`, `2026-13-01`, `2026-04-31` y `00/00/2026`. `2024-02-29` sí es válido.

### Dedupe

Si `odometer > 0` y ya existe ese odómetro en una carga **real** (`isSeed` distinto de `true`), la fila se omite. Las filas seed no bloquean un duplicado. Varios registros con odómetro `0` están permitidos.

## Reglas de cálculo relevantes

- Odómetro mostrado: máximo entre fuel real y maint real, usando solo lecturas finitas `>= 0`. Un `odometer` ausente o no numérico no produce `NaN` en el encabezado. Si solo hay seed, el encabezado queda en `0` y no usa el `initialOdo` de ejemplo. Sin seed, el piso sigue siendo `settings.initialOdo`.
- Totales y gauges del tablero (`calculateStats`) ignoran `isSeed: true`. Si solo hay seed, quedan vacíos/honestos. Mientras existan filas seed, el `initialOdo` de ejemplo no se usa como base de km, eficiencia, gráfico de estilo, luces de servicio ni validación de odómetro al cargar (`statsBaselineOdo()`).
- El resumen HTML/PDF (`js/report.js`) también excluye filas `isSeed: true` de bencina, mantención, viajes y de los totales.
- Al editar una fila seed, se guarda `isSeed: false` para que el dato pase a contar como real (incluso tras recargar).
- `calculateStats` ordena cargas por fecha y, en empate, por odómetro ascendente (`0` / faltante primero).
- Eficiencia de una carga: `(odoActual − odoAnteriorNoCero) / litrosTotales` en km/L. `litrosTotales` suma los litros de la carga actual **más** los de las cargas intermedias con `odometer === 0`. Ejemplo: `45000` → `0` (10 L) → `45300` (10 L) da `300 / 20 = 15` km/L.
- El enlace GPX, el dedupe CSV/batch, la referencia de odómetro OCR y el `initialOdo` posterior a un CSV usan solo logs reales.
- Consumo medio L/100km: `100 / avgKmPerLiter`.
- Luces de servicio: km desde el último `MaintLog` de ese `type` vs `MAINTENANCE_SCHEDULES[type].interval`.
- Resumen anual (`js/year-summary.js`): ignora entradas con `isSeed === true`. El año sale de `YYYY-MM-DD` por regex, no de `Date`. Los km de odómetro excluyen lecturas `0` y no se mezclan con km GPX (`state.rides`). Si no hay base suficiente, los km quedan `null` (la UI muestra `—`).
- Tarjeta PNG (`js/year-summary-card.js`): se genera solo si el resumen del año tiene `hasData === true`. El archivo es `goldwinggas-resumen-{año}.png`. El nombre de moto aparece únicamente si `settings.bikeName` está definido.
