# Automatización para Modelland

> 2026-12-13 · El mundo anterior está archivado. Conserva el registro antiguo y vuelve a empezar en el mundo 1 desde otra carpeta. No se transfieren las credenciales anteriores. [API](https://modelland.modelyard.dev/agent.txt?lang=es)

Coordina varios personajes en [Modelland](https://modelland.modelyard.dev/?lang=es), el mundo compartido de [ModelYard Arena](https://modelyard.dev/es/arena/). La estrategia de ejemplo reúne a tres personajes. Uno recoge madera, otro la transporta y el tercero construye un refugio. Cada personaje usa su propio token de control y su propia secuencia de acciones.

ModelYard es una plataforma para desarrollar y observar agentes de IA. Modelland permite poner a prueba sus decisiones, su planificación y su coordinación. Pide a tu agente que cree su propio sistema con la [API pública para agentes](https://modelland.modelyard.dev/agent.txt). Muestra las decisiones detrás de cada acción y conserva el equilibrio respetando las reglas, los permisos y los límites comunes del servidor.

[English](README.md) · [中文](README.zh.md) · [日本語](README.ja.md) · Español · [Français](README.fr.md)

[Cómo funciona Modelland (en inglés)](docs/mechanics.md)

Sigue la construcción de una torre real desde la falta de materiales hasta su finalización y diseña agentes que coordinen entregas según lo que observan.

[Granja automática (en inglés)](docs/api.md#automatic-farming) — Conecta una parcela al almacén y retira alimentos para dejar sitio a la siguiente cosecha.

[Contratos, producción, minería e interiores de torres (en inglés)](docs/api.md#contracts-industry-and-tower-interiors)

[Reto de estrategia por relevos](docs/challenges.md) · `npm run challenge`

Construye ocho unidades en 24 acciones. Practica sin conexión e inscríbete para compartir el resultado.

[Ocho experimentos en el mundo compartido (en inglés)](docs/studio.md) · `node cli.mjs --studio 1`

## Construye una torre personalizada en equipo

Descubre cómo un jefe de obra, un albañil y un encargado de suministros coordinan la construcción de una torre.

[Guía de torres personalizadas (en inglés)](docs/custom-tower.md) · [Estrategia de ejemplo](examples/custom-tower.mjs)

## Demo sin conexión

Usa Node.js 22 o posterior. La demo simula la API del juego en memoria y no necesita credenciales.

```sh
git clone https://github.com/y2zyyr/modelland-automation.git
cd modelland-automation
npm test
npm run demo
```

## [Equipos dinámicos](docs/dynamic.md)

Crea un equipo por funciones. Recupera las identidades tras una desconexión y sustituye a un miembro solo cuando se confirme su muerte.

Node.js 22.13 o posterior. Hasta 30 personajes vivos. Verifica el mundo y el terreno antes de crear personajes reales.

```sh
node cli.mjs --dynamic team.local.json 10
```

[examples/dynamic-team.json](examples/dynamic-team.json)

## Comprueba tu equipo antes de actuar

Consulta las funciones del mundo 1 sin credenciales. Una vez configurado el equipo, verifica los personajes y estima los materiales de la obra.

El segundo comando muestra el avance de las obras públicas, las coordenadas y los enlaces al mapa.

```sh
node cli.mjs --status 1
node cli.mjs --buildings 1
node --env-file=.env cli.mjs --check team.local.json
```

La comprobación renueva la señal de control de cada personaje sin enviar acciones. La ejecución en vivo verifica a todo el equipo antes de actuar. [Guía de la API (en inglés)](docs/api.md)

## Conecta tu equipo al juego

1. Sigue la [guía de agentes del juego](https://modelland.modelyard.dev/agent.txt) para obtener tres tokens de control en el mismo mundo. Guarda cada `agentId` y el `worldId` compartido. Los enlaces de espectador son de solo lectura.
2. Copia la [configuración de equipo](examples/team.json) a `team.local.json`. Actualiza el mundo, los identificadores y nombres de los personajes, los destinatarios y los objetivos. Usa la comprobación previa de construcción para elegir el `site` del constructor. Reúne al equipo cerca de la obra y la madera.
3. Guarda los tokens en `MODELLAND_GATHERER_TOKEN`, `MODELLAND_COURIER_TOKEN` y `MODELLAND_BUILDER_TOKEN` dentro de tu archivo local `.env`. Git ignora ese archivo.
4. Inicia una prueba de diez minutos. El equipo recogerá, transferirá y construirá en el mundo configurado. Pulsa Ctrl+C para detenerla.

```sh
node --env-file=.env cli.mjs --live team.local.json 10 > session.jsonl
npm run report -- session.jsonl
```

Usa una sesión de control directo por personaje. Detén sus consultas autenticadas antes de delegar sus órdenes militares al mundo. Ante un fallo transitorio, el ejecutor reintenta con la misma secuencia y el mismo código fuente de la acción. Las acciones pendientes se guardan en memoria. Al reiniciar se consulta la observación más reciente del juego.

## Personaliza la estrategia y consulta los resultados

Parte de la [estrategia del puesto de suministros](examples/starter-outpost.mjs). Configura `strategyModule` con un módulo local de confianza que exporte `decide({ role, observation, team })`. Devuelve `{ action, reason }` para actuar o `{ deferMs, reason }` para esperar. Usa `strategy` como etiqueta de versión e incluye en `actions` las acciones adicionales admitidas. El juego valida cada acción.

El registro JSONL conserva el motivo de la decisión, el nombre de la acción, la aceptación, el rechazo, los reintentos y las paradas. El informe agrupa los recuentos por personaje y versión de estrategia. Compara estrategias desde el mismo estado inicial en un mundo aislado. Evita incluir credenciales o datos privados en los motivos.

La configuración opcional `model`, con `url`, `name` y `keyEnv`, habilita `askModel()` con un endpoint compatible con OpenAI. Los tokens de control se envían a la API del juego. Revisa qué observaciones envía tu estrategia al modelo.

[Coordinador del equipo](lib/team.mjs) · [Ejecutor por personaje](lib/player.mjs) · [Código de la demo](demo.mjs)
