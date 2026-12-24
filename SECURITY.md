# Seguridad

## Cómo reportar una falla

No abras un issue público: cualquiera podría leer la falla antes de que esté corregida. Repórtala en privado por una de estas vías:

- El [formulario de reportes privados de GitHub](https://github.com/Kaldito/SL2.0/security/advisories/new).
- Un correo a **dantekaled100@gmail.com**, si no usas GitHub o el formulario no te funciona.

Incluye:

- La versión de SL2.0. La ves en Ajustes, en **Ver novedades**: es la primera de la lista.
- Los pasos para reproducir la falla.
- Qué podría hacer alguien que la aproveche.

**No envíes contraseñas, cookies, tokens ni códigos de Steam Guard**, ni tuyos ni de otra persona. Si salen en un registro o en una captura, tápalos antes.

SL2.0 es un proyecto personal y gratuito: no hay plazos garantizados de respuesta ni recompensas. Las correcciones salen sólo en la [última versión](https://github.com/Kaldito/SL2.0/releases/latest).

## Cómo usa la app tu sesión de Steam

1. **Inicias sesión en la página oficial de Steam**, que se abre en una ventana de la app. La contraseña la escribes ahí; SL2.0 no la lee ni la guarda.
2. **La sesión se queda en tu computadora**, en las cookies del navegador interno de la app (WebView2).
3. **La app lee de esas cookies el token de tu sesión** y lo usa para hacerle peticiones a Steam. Cuando caduca, abre la página de Steam en una ventana oculta para renovarlo.
4. **Ni el token ni las cookies se envían al servidor de SL2.0.** Si pulsas **Unirme con Steam**, tu cuenta se confirma aparte, con el inicio de sesión de Steam para otros sitios (OpenID). Los datos que sí guarda el servidor están en el [aviso de privacidad](PRIVACY.md).

Con tu sesión, la app consulta tu biblioteca, la de tu familia de Steam, tu perfil, tus logros y qué juegos y DLC tienes. Lo único que cambia en tu cuenta son tus reseñas, y siempre porque tú lo pides:

- **Publicar:** tú escribes el texto, eliges si recomiendas el juego y pulsas **Publicar en Steam**. La app agrega al final tu calificación en estrellas.
- **Borrar:** si desmarcas como terminado un juego cuya reseña publicaste en Steam, la app te avisa de que también la borrará de ahí y te pide confirmar.

SL2.0 no compra, no intercambia, no chatea y no cambia los datos de tu cuenta. Aun así, el token es el de una sesión normal de Steam, así que permite más de lo que la app utiliza.

## Qué riesgos tiene

**Valve podría restringir tu cuenta.** SL2.0 no está afiliada con Valve ni con Steam, y Valve no ha autorizado esta forma de acceso. Esto es lo que hay que saber de sus reglas, según las leímos el 24 de diciembre de 2026:

- El [Acuerdo de Suscriptor de Steam](https://store.steampowered.com/subscriber_agreement/) limita el uso de programas de terceros no autorizados y de herramientas automáticas para interactuar con Steam, en términos muy amplios. También permite a Valve restringir o cerrar cuentas, y no la obliga a avisar antes de cerrarlas.
- Los [términos de la Steam Web API](https://steamcommunity.com/dev/apiterms) piden respetar ese acuerdo, y Valve puede cambiar o cortar la API en cualquier momento.
- La [documentación de la Web API](https://partner.steamgames.com/doc/webapi_overview/auth) describe el acceso con claves; no menciona usar el token de la sesión, que es lo que hace SL2.0.
- Las reseñas las escribes y las envías tú, pero Valve no ofrece una vía oficial para publicarlas desde otra app: SL2.0 envía por su cuenta el mismo formulario que usa la página de Steam.

No sabemos qué tan probable es que Valve restrinja una cuenta por esto, y no podemos garantizar que no pase. Si no quieres correr ese riesgo, no inicies sesión con esa cuenta.

**Un programa malicioso en tu computadora podría robar tu sesión.** Pasa lo mismo con las sesiones que guarda cualquier navegador.

**La ventana de inicio de sesión no muestra la dirección de la página**, así que no puedes comprobar ahí que es la de Steam. Descarga SL2.0 sólo desde los [releases de este repositorio](https://github.com/Kaldito/SL2.0/releases); si tienes dudas, el código está aquí para revisarlo.

**Un cambio en Steam puede hacer que la app deje de funcionar**, porque parte de lo que usa no es una vía oficial.

## Cómo cerrar la sesión del todo

**Cerrar sesión** en SL2.0 borra las cookies de Steam de la app en esa computadora, pero no anula la sesión en Steam. Si crees que alguien la copió:

1. Cierra sesión en SL2.0.
2. En los ajustes de tu cuenta de Steam, quita el acceso a los demás dispositivos.
3. Cambia tu contraseña de Steam.

Cerrar sesión tampoco borra lo que guarda el servidor de SL2.0 si te uniste. Para eso, sigue los pasos del [aviso de privacidad](PRIVACY.md#tus-derechos).
