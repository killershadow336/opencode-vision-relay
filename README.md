# opencode2-vision-relay

[![npm version](https://img.shields.io/npm/v/opencode2-vision-relay?label=npm&logo=npm)](https://www.npmjs.com/package/opencode2-vision-relay)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![OpenCode V2](https://img.shields.io/badge/OpenCode-V2-111111)](https://opencode.ai/)

**Español** · [English](README.en.md)

> 🧩 Plugin nativo de **OpenCode V2** que da visión a modelos que solo aceptan texto.

Adjuntas una imagen y el plugin la envía al **proveedor de visión** que elijas
(**Gemini** por defecto, OpenCode Go, o cualquier API compatible con OpenAI:
OpenAI, Groq, OpenRouter, Ollama, LM Studio…). El modelo principal recibe una
descripción textual detallada antes de responder. Así **cualquier modelo
text-only** puede "ver" la imagen. Si el modelo ya soporta imágenes, el plugin
no interviene.

```text
📎 Usuario adjunta una imagen
        │
        ▼
🧩 OpenCode V2 — hook de contexto (antes del dispatch)
        │
        ▼
👁️ Plugin detecta media parts image/*  ──►  solo si el modelo activo NO ve imágenes
        │
        ▼
📡 Proveedor de visión (Gemini / OpenAI-compatible / OpenCode Go / custom)
        │
        ▼
📝 [IMAGE 1 ANALYSIS] … [/IMAGE 1 ANALYSIS]
        │
        ▼
💬 El modelo text-only recibe solo texto y responde
```

## ✨ Lo esencial

- ✅ **Multi-proveedor**: Gemini (por defecto), OpenAI-compatible genérico, proveedores personalizados y **OpenCode Go**.
- ✅ **Auto-redimensionado**: las capturas PNG/JPEG demasiado anchas se reducen antes de enviarse (menos latencia y coste).
- ✅ **Solo actúa cuando hace falta**: si el modelo activo ya ve imágenes, no se toca la petición.
- ✅ **Sin hacks**: no modifica OpenCode, no usa proxy externo, no altera la conversación guardada.
- ✅ **A prueba de fallos**: si el proveedor falla, la imagen se sustituye por un aviso de texto en vez de romper la petición.
- ✅ **Reintentos inteligentes**: respeta `Retry-After` en 429/503, añade jitter y no malgasta reintentos con timeouts.
- ✅ **Privacidad**: las claves se leen de entorno/archivo y se redactan en los logs.

---

## 📋 Requisitos

- OpenCode V2 (CLI actual `opencode`). Probado con **2.6.7** y la API actual de plugins (`@opencode/plugin` 2.x). También tolera betas tempranas de V2 (`ctx.catalog` y media parts planos), aunque esas versiones ya no reciben mantenimiento.
- Node.js ≥ 20 (para resolver dependencias del plugin).
- Una API key del proveedor de visión elegido (Gemini tiene capa gratuita).

---

## 📦 Instalación

### Desde npm (recomendado)

```sh
npm install -g opencode2-vision-relay
```

Añade el paquete a tu `opencode.json` (global en `~/.config/opencode/opencode.json` o por proyecto):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode2-vision-relay"]
}
```

### Desde GitHub

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:killershadow336/opencode-vision-relay"]
}
```

### Desde una copia local (fork / desarrollo)

```sh
git clone https://github.com/killershadow336/opencode-vision-relay.git
cd opencode-vision-relay
npm install
npm run build      # genera dist/
```

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    { "package": "./opencode-vision-relay", "options": {} }
  ]
}
```

> 💡 La ruta local apunta al **directorio del paquete** (no a `dist/index.js`):
> OpenCode V2 lee su `package.json` y carga el `exports` publicado. `dist/index.js`
> es el artefacto compilado que usa esa entrada.

**Verifica que cargó** (reinicia OpenCode antes):

```sh
opencode api get /api/plugin
```

Debe aparecer `opencode.vision-relay` en la lista.

---

## 🚀 Empezar con Gemini (5 minutos)

### 1 · Consigue la API key (gratis)

1. Entra a **https://aistudio.google.com/apikey** e inicia sesión con tu cuenta de Google.
2. Pulsa **Create API key** → elige un proyecto (o crea uno).
3. Copia la clave que empieza por **`AIza...`** y guárdala en un sitio seguro. **No la subas a ningún repo.**

### 2 · Configura la key

El plugin la busca en este orden: **variable de entorno → archivo de respaldo**. El archivo es el método estable: aunque el servicio de OpenCode se reinicie desde cualquier proceso, el plugin siempre encuentra la key.

**Método recomendado — archivo:**

```sh
mkdir -p ~/.config/opencode
printf '%s' 'AIza...tu-clave-real' > ~/.config/opencode/vision-relay.key
```

**Alternativa — variable de entorno:**

```sh
export GOOGLE_AI_STUDIO_API_KEY="AIza...tu-clave-real"
```

> 💡 En **Windows nativo** (PowerShell): `setx GOOGLE_AI_STUDIO_API_KEY "AIza..."`, y cierra/vuelve a abrir la terminal.

**Comprueba que la key funciona:**

```sh
curl -s "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer TU_API_KEY" \
  -d '{"model":"gemini-3.6-flash","messages":[{"role":"user","content":"di hola"}]}'
```

Si ves una respuesta con `"choices"`, la key es válida. ✅

> Opcional: otro modelo de Gemini → `export VISION_MODEL="gemini-3.6-flash"` (por defecto ya es ese).

### 3 · ¡A usarlo!

1. Abre `opencode` y elige un modelo **sin visión** (text-only).
2. **Adjunta una imagen** (arrastra el archivo o pega una captura).
3. Pregunta, por ejemplo: *"¿Qué error aparece en esta captura?"*, *"Transcribe el texto de esta imagen"* o *"Explícame este diagrama"*.
4. El modelo recibe la descripción del proveedor y responde.

> Con modelos que **ya** ven imágenes (p. ej. `opencode/mimo-v2.5-free`) el plugin se calla y no interviene.

---

## 🔌 Elegir proveedor (`provider`)

El plugin distingue dos familias nativas y permite proveedores personalizados:

| `provider` | Qué es | Key por defecto |
| --- | --- | --- |
| `"gemini"` (default) | Google AI Studio, endpoint OpenAI-compatible | `GOOGLE_AI_STUDIO_API_KEY` |
| `"openai"` | Cualquier API OpenAI-compatible (OpenAI, Groq, OpenRouter, Ollama…) | `OPENAI_API_KEY` |
| `"opencode-go"` (custom) | OpenCode Go (requiere cabeceras de sesión; el plugin las añade solo) | la que definas, p. ej. `OPENCODE_GO_API_KEY` |
| `<cualquier nombre>` | Entrada personalizada en `providers` | la que definas |

### Ejemplo 1 — Gemini (por defecto, sin config extra)

```jsonc
{
  "plugins": [
    { "package": "opencode2-vision-relay", "options": {} }
  ]
}
```

### Ejemplo 2 — OpenAI

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "openai",
        "model": "gpt-4o"   // opcional; por defecto gpt-4o
      }
    }
  ]
}
```

Key: `OPENAI_API_KEY` (env) o `~/.config/opencode/openai.key`.

### Ejemplo 3 — OpenCode Go (`/inference/go` o `/zen/go`)

OpenCode Go exige un `User-Agent` propio y una cabecera `x-opencode-session`
estable por conversación. **El plugin los añade automáticamente** para los
endpoints de Go en `opencode.ai`:

- `https://opencode.ai/zen/go/v1`
- `https://opencode.ai/inference/go/v1`
- `https://opencode.ai/inference/go/openai/v1`

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "opencode-go",
        "providers": {
          "opencode-go": {
            "type": "openai",
            "baseUrl": "https://opencode.ai/inference/go/openai/v1",
            "model": "glm-5.3-flash",
            "apiKeyEnv": "OPENCODE_GO_API_KEY"
          }
        }
      }
    }
  ]
}
```

> 🔐 Pon la key en `OPENCODE_GO_API_KEY` o en un archivo y apunta
> `apiKeyFile` a él (por ejemplo `~/.config/opencode/opencode-go.key`).

### Ejemplo 4 — Ollama (local, sin API key)

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "ollama",
        "providers": {
          "ollama": {
            "type": "openai",
            "baseUrl": "http://localhost:11434/v1",
            "model": "llava"
          }
        }
      }
    }
  ]
}
```

### Ejemplo 5 — Groq (baseUrl + key propia)

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "groq",
        "providers": {
          "groq": {
            "type": "openai",
            "baseUrl": "https://api.groq.com/openai",
            "model": "llama-3.2-90b-vision-preview",
            "apiKeyEnv": "GROQ_API_KEY"
          }
        }
      }
    }
  ]
}
```

### Ejemplo 6 — Cabeceras personalizadas (gateway propio)

Puedes enviar cabeceras extra globales (`headers`) o por proveedor
(`providers.<nombre>.headers`). Las del proveedor tienen prioridad sobre las
globales. `Authorization`, `Content-Type`, `Content-Length` y `Host` están
reservadas y se ignoran si las pones a mano.

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "mi-gateway",
        "headers": { "X-Team": "platform" },
        "providers": {
          "mi-gateway": {
            "type": "openai",
            "baseUrl": "https://vision.mi-empresa.internal/v1",
            "model": "gemini-3.6-flash",
            "apiKeyEnv": "VISION_GATEWAY_KEY",
            "headers": { "X-Route": "vision" }
          }
        }
      }
    }
  ]
}
```

> 💡 Un proveedor personalizado es **"openai" con defaults propios**: pon
> `type: "openai"`, un `baseUrl` (recibirá `/chat/completions` al final) o un
> `endpoint` completo, el `model` que quieras y opcionalmente dónde leer la key.
> También puedes sobrescribir un built-in: `providers: { gemini: { model: "…" } }`.

---

## 🔑 Variables de entorno y archivo de key

El plugin resuelve la API key **en cada envío**: env var → archivo de respaldo.
El archivo hace el sistema estable ante reinicios del servicio.

| Proveedor | Variable por defecto | Archivo por defecto |
| --- | --- | --- |
| Gemini (default) | `GOOGLE_AI_STUDIO_API_KEY` | `~/.config/opencode/vision-relay.key` |
| OpenAI genérico | `OPENAI_API_KEY` | `~/.config/opencode/openai.key` |
| Personalizado / OpenCode Go | la `apiKeyEnv` que definas | la `apiKeyFile` que definas |

El plugin nunca imprime las claves en logs.

---

## ⚙️ Configuración (opciones)

| Opción | Default | Descripción |
| --- | --- | --- |
| `enabled` | `true` | Apaga el plugin por completo. |
| `provider` | `"gemini"` | Proveedor activo: `"gemini"`, `"openai"` o un nombre de `providers`. |
| `providers` | `{}` | Mapa nombre → config (`type`, `model`, `endpoint`/`baseUrl`, `apiKeyEnv`, `apiKeyFile`, `maxTokens`, `visionPrompt`, `headers`). |
| `headers` | `{}` | Cabeceras HTTP extra para el proveedor activo (se fusionan con `providers.<nombre>.headers`). |
| `model` | por proveedor | Sobrescribe el modelo del proveedor activo (`gemini-3.6-flash` / `gpt-4o`). |
| `endpoint` | por proveedor | Sobrescribe el endpoint OpenAI-compatible completo. |
| `apiKeyEnv` | por proveedor | Sobrescribe la variable de entorno de la key. |
| `apiKeyFile` | por proveedor | Sobrescribe el archivo de respaldo de la key. |
| `timeoutMs` | `190000` | Timeout por imagen (mín. 1000). Solo acota el análisis de cada imagen; el stream del modelo no se corta por este valor. |
| `maxTokens` | `2048` | `max_tokens` de la respuesta (mín. 64). |
| `maxImagesPerMessage` | `10` | Máx. imágenes analizadas por mensaje; el resto se marca como omitidas (mín. 1). |
| `maxImageBytes` | `15728640` (15 MiB) | Máx. bytes decodificados por imagen; por encima se omite con aviso (mín. 1024). |
| `maxResizeWidth` | `2000` | Máx. ancho (px) que se envía al proveedor; las capturas PNG/JPEG más anchas se **reducen antes** de analizar (baja muchísimo latencia/coste). `0` desactiva el redimensionado. |
| `skipModels` | `[]` | IDs de modelo que nunca se procesan (ya ven imágenes). |
| `alwaysProcessModels` | `[]` | IDs de modelo que siempre se procesan, aunque el catálogo diga que ven imágenes. |
| `processUnknownModels` | `true` | Si el modelo no aparece en el catálogo, se procesa igualmente. |
| `visionPrompt` | prompt interno | Prompt exacto enviado al proveedor de visión. |
| `cacheMaxEntries` | `256` | Entradas de la caché de análisis por sesión. |
| `maxRetries` | `3` | Reintentos ante 429/5xx (con backoff exponencial + jitter). Los timeouts/aborts no se reintentan. |
| `retryDelayMs` | `1200` | Retardo base del backoff (se multiplica por 2 en cada intento y se le añade jitter). Si el proveedor envía `Retry-After`, se respeta (tope 60 s). |
| `debug` | `false` | Logs de depuración y traza en archivo. Nunca imprime claves (se redactan). |
| `debugLogFile` | `~/.config/opencode/vision-relay.log` | Archivo de traza cuando `debug: true`. |

---

## 🧠 Cómo se comporta

1. **Solo actúa con imágenes**: sin `media` parts de tipo `image/*` no se llama al proveedor.
2. **No interviene con modelos con visión**: la detección usa el **catálogo completo de modelos** de tu OpenCode (`ctx.model.list()`) — cualquier provider que conectes y declare `image`/`media` en `capabilities.input` se respeta automáticamente. Los modelos sin capacidades declaradas (o desconocidos) se procesan igualmente (`processUnknownModels`, default `true`), con `skipModels` como override manual.
3. **Modelos text-only**: cada imagen se analiza (una llamada por imagen) y se reemplaza *in situ* por un bloque de texto:

   ```text
   [IMAGE 1 ANALYSIS]
   <análisis estructurado>
   [/IMAGE 1 ANALYSIS]
   ```

4. **Auto-redimensionado**: las imágenes PNG/JPEG más anchas que `maxResizeWidth` se reducen antes de enviarlas — una captura a pantalla completa se analiza en segundos con calidad suficiente para leer texto/UI. Otros formatos pasan intactos.
5. **Se conserva el texto original** del usuario: solo se reemplazan las partes `media`, nunca las de texto.
6. **Múltiples imágenes**: se numeran en orden de aparición y cada una genera su bloque independiente.
7. **La conversación guardada no se modifica**: la transformación ocurre solo sobre la petición saliente hacia el modelo.
8. **Caché por sesión**: la misma imagen en turnos posteriores no se vuelve a enviar al proveedor.
9. **Errores limpios**: si el proveedor falla, la imagen se sustituye por un aviso `ERROR: …` visible para el modelo; el plugin nunca lanza hacia el dispatcher.
10. **Seguridad**: la API key solo se lee de `process.env`/archivo; los logs redactan secretos y cuerpos de error.

### Cómo se analizan las imágenes (incluye modelos AI SDK)

El análisis ocurre en un **hook de contexto, antes** del dispatch del modelo:
las imágenes se envían al proveedor y, al terminar, la petición al modelo sale
con los bloques `[IMAGE N ANALYSIS]` — **el modelo nunca recibe bytes de
imagen**. No hay un panel de razonamiento mientras se analiza: la espera es muda
y depende del proveedor (normalmente segundos por imagen). El `timeoutMs` acota
el análisis de cada imagen; el stream del modelo final no se interrumpe aunque
una imagen tarde más (esa imagen se marca `ERROR: …` y el resto continúa).

---

## 🛠️ Solución de problemas

| Problema | Solución |
| --- | --- |
| `GOOGLE_AI_STUDIO_API_KEY is not set` | Ni la env var ni `~/.config/opencode/vision-relay.key` tienen la key. Usa el método de archivo (rápido y estable). |
| El plugin vuelve a pedir la key tras reiniciar | El archivo de key se relee en cada envío; verifica que exista y contenga solo la clave. |
| No aparece `opencode.vision-relay` en `/api/plugin` | `opencode service restart`; si sigue faltando, activa `debug: true` y revisa `debugLogFile`. En desarrollo, recuerda ejecutar `npm run build` antes de cargar el plugin. |
| `HTTP 429` del proveedor | Límite de peticiones. El plugin respeta `Retry-After`; si persiste, espera o baja `maxImagesPerMessage`. |
| `HTTP 401` | La API key es inválida. Regenera la del proveedor (p. ej. en Google AI Studio). |
| `MissingSessionID` con OpenCode Go | Asegúrate de usar un endpoint de Go en `opencode.ai` (`/zen/go/...` o `/inference/go/...`). El plugin añade `x-opencode-session` y `User-Agent` automáticamente. |
| La imagen no se analiza | Comprueba formato (PNG/JPEG/GIF/WebP) y que no supere `maxImageBytes` (15 MiB por defecto). |
| El análisis tarda demasiado | Baja `maxResizeWidth` (default 2000) para enviar menos píxeles; también puedes bajar `timeoutMs` si prefieres fallar rápido. |

Para logs detallados: `{ "options": { "debug": true } }` muestra líneas
`[vision-relay]` y escribe la traza en `debugLogFile` (por defecto
`~/.config/opencode/vision-relay.log`), redactando claves y cabeceras.

---

## 🗑️ Desinstalación

1. Quita la entrada del plugin de `opencode.json` (o la clave `plugins`).
2. Opcional: `npm uninstall -g opencode2-vision-relay` o elimina la carpeta.
3. Reinicia OpenCode. La lista `/api/plugin` deja de incluirlo.

---

## ⚠️ Limitaciones

- **API de plugins**: compatible con la API actual de OpenCode V2 (`@opencode/plugin` 2.x; probado con OpenCode **2.6.7**). El contrato que usa el plugin está tipado localmente en `opencode.ts`, sin dependencia de runtime de `@opencode/plugin`; las únicas dependencias de producción son `jpeg-js` y `pngjs`. Las betas tempranas de V2 que usaban `ctx.catalog` y media parts planos siguen funcionando por compatibilidad, pero no reciben mantenimiento. **OpenCode V1 (`@opencode-ai/plugin` 1.x) no está soportado.**
- **Imágenes**: OpenCode V2 convierte en `media` parts (`Media.Asset`) los archivos `image/png`, `image/jpeg`, `image/gif` y `image/webp` adjuntos. Otros formatos siguen el flujo estándar de OpenCode. Las fuentes de imagen remotas (`url`) o por referencia (`ref`) que no se puedan leer se reemplazan por un aviso de error para no dejar bytes de imagen al modelo text-only.
- **Coste**: cada imagen nueva consume una llamada al proveedor (la caché por sesión evita reanálisis en turnos posteriores).
- **Ruta defensiva AI SDK**: si algún día OpenCode enruta imágenes por el hook `aisdk.language`, esa ruta no recibe `sessionID` del hook; usa un ID de sesión estable de respaldo para el proceso. La ruta principal (`context`) sí reenvía el `sessionID` real.
- El plugin procesa imágenes presentes en **cualquier** dispatch con el modelo activo (incluida la conversación previa si el modelo es text-only), siempre bajo los límites configurados.

---

## 📄 Licencia

MIT — ver [LICENSE](LICENSE).

## 🧑‍💻 Desarrollo y contribución

¿Quieres probar más a fondo, reportar un bug o publicar una versión nueva?
Tests (`npm test`), typecheck, build, arquitectura y proceso de release están en
[`CONTRIBUTING.md`](https://github.com/killershadow336/opencode-vision-relay/blob/main/CONTRIBUTING.md).

---

[🇬🇧 Read this README in English](README.en.md)
