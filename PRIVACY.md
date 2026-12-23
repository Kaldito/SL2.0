# Aviso de privacidad de SL2.0

Última actualización: 23 de diciembre de 2026.

SL2.0 es una app de escritorio gratuita para ver tu biblioteca de Steam. **SL2.0 no está afiliada, patrocinada ni respaldada por Valve Corporation ni por Steam.** Steam y el logotipo de Steam son marcas registradas de Valve Corporation en Estados Unidos y otros países.

## Responsable

Dante Kaled, en México, es el responsable de los datos personales que se describen aquí. Para cualquier duda o solicitud escribe a **dantekaled100@gmail.com**.

## Lo que no sale de tu computadora

- **Tu contraseña de Steam.** La escribes sólo en la página oficial de Steam; SL2.0 no la ve ni la guarda.
- **Tu sesión de Steam.** Se queda en el navegador interno de la app, en tu computadora.
- **Cuándo jugaste cada juego por última vez.** La app se lo pide a Steam sólo para proponerte la fecha en que lo terminaste, y no lo manda a nuestro servidor. Si te pones una meta de juego, sí guardamos qué días jugaste tu juego principal y el secundario (ver abajo).
- **Tu biblioteca y tus horas jugadas.** La app se las pide directamente a Steam desde tu computadora y no las manda a nuestro servidor, salvo los juegos que elijas en Descubrir o en Biblioteca, salvo que te pongas una meta de juego y salvo que actives **Compartir mi perfil** (ver abajo).

## Lo que guardamos en nuestro servidor

Sólo si pulsas **Unirme con Steam** en la pestaña Usuarios:

- Tu **SteamID**, el número público de tu cuenta de Steam. Steam nos lo confirma con su inicio de sesión (OpenID).
- Tu **nombre de perfil** y la **dirección de tu avatar**, que le pedimos a la Web API de Steam en ese momento.
- La **fecha en que te uniste** y la de tu **último inicio de sesión** en el servidor.
- Los **juegos que elijas en las pestañas Descubrir y Biblioteca**: el número de cada juego en Steam (su appid), si es tu juego principal, el secundario, uno que terminaste o uno que vetaste, si estás volviendo a jugar uno que ya terminaste, si marcaste que aún no terminas uno que ya pasó tu meta de horas, si marcaste uno como fuera de juego (que no se puede terminar), si marcaste que volverías a jugar uno, y la fecha del último cambio. Si vuelves a jugar uno que ya terminaste o que ya pasó tu meta, también la meta de horas que le pongas a esa vuelta, las horas jugadas que tenías en Steam al empezarla y la fecha en que la empezaste.
- La **calificación** (de 0.5 a 5 estrellas) y la **reseña** que escribas, si escribes una, de cada vez que termines un juego (hasta 20 por juego), con la fecha en que lo terminaste (la que tú pongas, o la marca de que no la recuerdas junto con la fecha en que lo registraste), cuántas horas jugaste esa vez, la meta que tenía esa vuelta y si también la publicaste en Steam. Puedes corregirlas, agregar otras veces y borrar una desde la pestaña Perfil. Se borran todas si desmarcas el juego como terminado o lo vetas (si lo vuelves a jugar, se conservan); si la publicaste en Steam, al desmarcarlo la app también la borra de Steam.
- Un **historial de lo que haces en Descubrir**: qué juegos te sugirió la app, cuáles aceptaste, cambiaste, dejaste, terminaste o vetaste, cuándo pediste otro y cuándo cambiaste el filtro de juegos sin completar, y qué juegos elegiste como principal o secundario desde Biblioteca, cada uno con su fecha.

Sólo si además te pones una **meta de juego** en la pestaña Perfil:

- Tu **meta**: cuántos minutos quieres jugar al día, cuántos días de la semana y desde qué fecha vale cada meta que hayas puesto.
- **Cuánto juegas cada día** a los juegos que tengas como principal y secundario: el día (en tu hora local), el número de cada juego en Steam (su appid) y los segundos que jugaste, medidos por la app en tu computadora. Con ellos va un número al azar que distingue a cada una de tus computadoras, para no sumar dos veces lo mismo; no dice nada de tu equipo.

Si quitas la meta dejamos de guardar cuánto juegas; lo de los días anteriores se conserva para tu calendario hasta que nos pidas borrarlo.

Sólo si además activas **Compartir mi perfil** en Ajustes (viene apagado):

- Tu **biblioteca** como la ve la app: el número (appid) y el nombre de cada juego, si es tuyo o te lo presta tu familia de Steam, y tus **horas jugadas** en cada uno. No guardamos quién de tu familia es dueño de cada juego.
- Las **horas a partir de las que cuentas un juego como completado** (tu meta, que cambias en Ajustes).
- La fecha de la última actualización. La app los vuelve a subir cada vez que la abres y cuando cambias tu meta.

Al apagar **Compartir mi perfil** borramos del servidor tu biblioteca, tus horas y tu meta.

En tu computadora queda además un token con el que la app se identifica ante el servidor.

## Para qué los usamos

Para mostrar tu nombre y tu avatar en la lista de usuarios de SL2.0, que sólo ven los usuarios que también se unieron, para recordar los juegos que elegiste en Descubrir y en Biblioteca y cómo calificaste los que terminaste, para llevar tu historial en Descubrir, que sólo ves tú mientras no compartas tu perfil, y para mostrarte qué días cumpliste tu meta de juego. Tu meta de juego y lo que juegas cada día sólo los ves tú, aunque compartas tu perfil.

Si activas **Compartir mi perfil**, los usuarios que también se unieron pueden abrir tu perfil en la pestaña Usuarios y ver tu biblioteca, tus horas jugadas, tu meta, los juegos que elegiste (principal, secundario, terminados, vetados, los que aún no terminas, los que están fuera de juego y los que volverías a jugar), tus calificaciones y reseñas de cada vez que terminaste un juego (con su fecha, sus horas y su meta) y tu historial en Descubrir. Si lo apagas, dejan de verlos. No los usamos para publicidad, no los vendemos y no los compartimos con nadie más que el proveedor que aloja el servidor.

## Dónde se guardan

En una base de datos de Cloudflare (Cloudflare D1) alojada en Estados Unidos. Cloudflare es el proveedor de alojamiento y no usa estos datos para fines propios.

## Tus derechos

Puedes pedir el acceso a tus datos, corregirlos, borrarlos (y con eso salir de la lista) u oponerte a su uso escribiendo a **dantekaled100@gmail.com**. Incluye tu SteamID o el enlace a tu perfil de Steam. Responderemos en un máximo de 20 días hábiles.

## Los datos de Steam se ofrecen "tal cual"

Los datos de Steam que muestra SL2.0 (tu biblioteca, tus horas jugadas, los nombres y avatares) vienen de Steam y se ofrecen "tal cual", "con todos sus defectos" y "según disponibilidad". Todo el riesgo en cuanto a su calidad, rendimiento y exactitud es tuyo. En la máxima medida permitida por la ley, ni Valve, ni los editores y desarrolladores de juegos de Steam, ni sus proveedores, ni SL2.0 otorgan garantías ni condiciones de ningún tipo, expresas, legales o implícitas, incluidas las de comerciabilidad, idoneidad para un fin determinado, esfuerzo profesional, exactitud, titularidad, disfrute pacífico, ausencia de gravámenes, no infracción, las que surjan de la costumbre o de los usos del comercio, y las de acceso o uso ininterrumpido o sin errores.

En ningún caso Valve, sus proveedores o SL2.0 serán responsables de daño alguno, incluidos los daños indirectos, consecuentes, especiales, incidentales o punitivos, que resulten del uso de SL2.0 o de los datos de Steam, aunque se les haya advertido de esa posibilidad, sea por incumplimiento de contrato, de garantía, por negligencia o por cualquier otra causa, en la medida en que la ley lo permita. Si no estás de acuerdo con algo de esto, tu único recurso es dejar de usar SL2.0.

## Cambios a este aviso

Cualquier cambio se publica en esta página con su fecha.
