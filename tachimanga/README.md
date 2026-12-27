# Tachimanga extension repository

Tachimanga (iOS/iPadOS) es un lector de manga estilo Tachiyomi/Mihon. **No ejecuta los módulos JavaScript de Sora/Luna/Shirox**: usa extensiones `.jar` del ecosistema Tachiyomi/Mihon y repositorios de extensiones con un índice `index.pb` (moderno) o `index.min.json` (legado).

Este directorio publica un **repositorio curado para Tachimanga** que agrega las extensiones de [Keiyoushi](https://github.com/keiyoushi/extensions) correspondientes a las fuentes manga de nuestro catálogo. No se copian binarios: el índice apunta a los `.jar`/`.apk` oficiales publicados por Keiyoushi y conserva su `signingKey` para que la verificación de firma de Tachimanga/Mihon siga funcionando.

## Agregar en Tachimanga

URL del repositorio:

```text
https://raw.githubusercontent.com/xdfkenny/xdfkenny-Modules/main/tachimanga/index.pb
```

1. Abre **Tachimanga → Browse → Extensions**.
2. Abre los ajustes de la lista de extensiones → **Extension Repos**.
3. Pulsa **+** y pega la URL anterior (debe terminar en `index.pb`).
4. Pulsa **Add**, vuelve a **Extensions** y desliza hacia abajo para refrescar.
5. Instala las extensiones que quieras; aparecerán en **Browse → Sources**.

Requisitos y notas:

- Usa una versión actual de Tachimanga (extension lib `1.6`; app `4.16+`; la línea actual es `5.x`). En versiones antiguas `index.pb`/lib 1.6 puede no cargar.
- La lista se ve filtrada por el idioma configurado en **Extensions**; si no ves una fuente, revisa el filtro de idioma.
- También puedes agregar directamente el repositorio original de Keiyoushi:
  `https://github.com/keiyoushi/extensions/raw/repo/index.pb`
- Si quieres una sola extensión, Tachimanga permite instalar un `.jar` local desde el botón **+** de Extensions.

## Arquitectura y alcance real

Tachimanga no ejecuta módulos JavaScript de Sora. Su runtime carga extensiones **Kotlin/JVM `.jar`** del ecosistema Tachiyomi/Mihon dentro de un entorno JVM con una capa de compatibilidad Android, y esa capa **no implementa todas las APIs Android** (por ejemplo, no hay un WebView Android real).

Por eso un índice válido y una firma correcta solo garantizan que la extensión se lista e instala. La compatibilidad de ejecución depende de las APIs Android que use cada extensión:

- Extensiones que llaman a WebView/CookieManager/Cronet o UI Android nativa pueden fallar en Tachimanga aunque instalen.
- Extensiones Kotlin/OkHttp/JSoup puras son las candidatas compatibles.
- Este repositorio **no publica ni recompila** las extensiones; solo agrega enlaces a los `.jar` oficiales de Keiyoushi, por eso la `signingKey` del índice es la de Keiyoushi.

Referencia del fallo de WebView en Tachimanga: [Keiyoushi extensions-source #15755](https://github.com/keiyoushi/extensions-source/issues/15755).

## Cobertura actual

Solo se publican en el índice las extensiones sin dependencias Android específicas (Kotlin/OkHttp/JSoup):

| Módulo en este repo | Extensión Keiyoushi | `packageName` |
| :--- | :--- | :--- |
| `mangataro` | MangaTaro | `eu.kanade.tachiyomi.extension.all.mangataro` |
| `kaliscan` | KaliScan.org (unoriginal) | `eu.kanade.tachiyomi.extension.en.kaliscanorg` |
| `mangadot` | MangaDot | `eu.kanade.tachiyomi.extension.en.mangadotnet` |
| `mangafreak` | Mangafreak | `eu.kanade.tachiyomi.extension.en.mangafreak` |
| `mangaworld` | Mangaworld | `eu.kanade.tachiyomi.extension.it.mangaworld` |
| `rumanhua1` | Rumanhua | `eu.kanade.tachiyomi.extension.zh.rumanhua` |

Las variantes `-eclipse`, `allmanga-novels-shirox` y `weebcentral-kanzen` comparten la misma fuente que su módulo base, así que no necesitan una entrada adicional.

### Excluidas del índice (documentadas en `mapping.json`)

| Módulo | Motivo arquitectónico |
| :--- | :--- |
| `comix` | Usa `runWebView` de WebView Android + `lib:cronet` para firmar/descifrar peticiones. Falla en Tachimanga (#15755). |
| `mangafire` | `ChallengeSolverInterceptor` y `VrfSigner` usan `runWebViewBlocking` (WebView Android) para resolver anti-bot. |
| `batcave` | `DleGuardResolver` usa `android.webkit.CookieManager` + `runWebViewBlocking`. |
| `mangadex` | Usa `PreferenceManager`, `EditTextPreference`, `TextWatcher`, `Button` y `SharedPreferences`; requiere probar ajustes/UI en Tachimanga antes de publicarla. |
| `allmanga-novels` | Usa `android.util.Base64` y `SharedPreferences`; compatible en teoría con la capa Android-compat, pendiente de prueba en dispositivo. |
| `mangaball` | Usa `SharedPreferences`/`PreferenceScreen`; pendiente de prueba en dispositivo. |
| `mangakatana` | Usa `SharedPreferences`; pendiente de prueba en dispositivo. |
| `weebcentral` | Usa `SharedPreferences`; pendiente de prueba en dispositivo. |

Estas quedan en `mapping.json` bajo `excluded.androidWebViewOrCronet` y `excluded.needsDeviceVerification` (con el `packageName` y el motivo), pero `build-index.js` **no** las incluye en `index.json`/`index.pb` y falla si un paquete aparece a la vez en `modules` y `excluded`.

Sin extensión equivalente en el índice actual de Keiyoushi (por eso no aparecen):

- `mangabuddy`: el paquete upstream `eu.kanade.tachiyomi.extension.en.mangabuddy` ahora corresponde a MangaK (`mangak.io`), no a MangaBuddy (`comizy.io`).
- `scan-sama` y `readfreecomicsonline`: no aparecen en el índice de Keiyoushi.

Si se prueba una extensión de `needsDeviceVerification` en Tachimanga y funciona (browse, detalle, capítulos y páginas), basta moverla de `excluded.needsDeviceVerification` a `modules` y regenerar.

## Formato del repositorio

Archivos generados por `build-index.js`:

- **`index.pb`**: protobuf comprimido con gzip. Es el formato moderno que Tachimanga usa para extension lib `1.6` y el que se pega como URL del repositorio.
- **`index.json`**: el mismo índice en JSON legible (para inspección/depuración). El esquema es el de `index.proto` de `mihonapp/tachiyomix` más `Resources.jarUrl = 501` (la extensión de Keiyoushi/Yuzono para JAR de Tachimanga/Suwayomi).
- **`repo.json`**: metadatos del repositorio (`meta.name`, `shortName`, `website`, `signingKeyFingerprint`).
- **`mapping.json`**: tabla editable `módulo del repo → packageName(s) de Keiyoushi`.
- **`build-index.js`**: generador sin dependencias npm.

Esquema moderno resumido:

```proto
message Index {
  string name = 1;
  string badgeLabel = 2;
  string signingKey = 3;
  Contact contact = 4;
  optional string iconUrl = 5;
  oneof extensions {
    ExtensionList extensionList = 101;
    string extensionListUrl = 102;
  }
}
message Contact { string website = 1; optional string discord = 2; }
message ExtensionList { repeated Extension extensions = 1; }
message Extension {
  string name = 1;
  string packageName = 2;
  Resources resources = 3;
  string extensionLib = 4;
  int64 versionCode = 5;
  string versionName = 6;
  ContentWarning contentWarning = 7;
  repeated Source sources = 8;
}
message Resources {
  string apkUrl = 1;
  string iconUrl = 2;
  string jarUrl = 501;
}
message Source {
  int64 id = 1;
  string name = 2;
  string language = 3;
  string homeUrl = 4;
  repeated string mirrorUrls = 5;
  optional string message = 7;
}
enum ContentWarning {
  CONTENT_WARNING_UNSPECIFIED = 0;
  CONTENT_WARNING_SAFE = 1;
  CONTENT_WARNING_MIXED = 2;
  CONTENT_WARNING_NSFW = 3;
}
```

Cada extensión del índice actual tiene `extensionLib: "1.6"`, `resources.jarUrl` apuntando al release de Keiyoushi y `signingKey` tomado del índice de Keiyoushi (`9add655a…`). Si Keiyoushi rota su firma, hay que regenerar el índice para tomar la nueva.

### Formato legado `index.min.json`

Tachimanga también lee el índice JSON legado (el que aparece en su guía oficial):

```json
[
  {
    "name": "Tachiyomi: Komga",
    "pkg": "eu.kanade.tachiyomi.extension.all.komga",
    "apk": "tachiyomi-all.komga-v1.4.50.apk",
    "lang": "all",
    "code": 50,
    "version": "1.4.50",
    "sources": [
      {
        "name": "Komga",
        "lang": "all",
        "id": "4508733312114627536",
        "baseUrl": "",
        "versionId": 1
      }
    ]
  }
]
```

En el formato legado `apk`/`jar` es un nombre de archivo relativo al directorio `apk/` del repositorio; por eso este repo **no** publica `index.min.json`: no aloja los `.jar` de Keiyoushi. El índice moderno `index.pb`/`index.json` sí admite URLs absolutas (`resources.jarUrl`) y es el recomendado.

## Regenerar el índice

No requiere `npm install`; solo Node 18+ (usa `fetch` global) o un `index.json` local de Keiyoushi:

```bash
node tachimanga/build-index.js
# o sin red, usando un index.json ya descargado:
TACHIMANGA_UPSTREAM=/tmp/kei-index.json node tachimanga/build-index.js
```

El script:

1. Descarga (o lee) el `index.json` de Keiyoushi.
2. Filtra las extensiones listadas en `mapping.json` y falla si algún `packageName` mapeado desapareció upstream.
3. Reescribe `tachimanga/index.json`, `tachimanga/index.pb` (gzip) y `tachimanga/repo.json`.

El workflow `.github/workflows/tachimanga-index.yml` ejecuta esta regeneración semanalmente (y con `workflow_dispatch`).

Referencias: [Tachimanga — Extension Repositories](https://tachimanga.app/help/guides/repositories.html) y [mihonapp/tachiyomix — index.proto](https://github.com/mihonapp/tachiyomix/blob/main/index/index.proto).
