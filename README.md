# DOMI por AKORA

Plataforma de domicilios para Popayán, según la *Especificación de requisitos y arquitectura v1.0*. Funciona de dos maneras con el mismo código:

- **Conectada** a Supabase, con cuentas, contraseñas y varios equipos a la vez. Se activa si existen `VITE_SUPABASE_URL` y `VITE_SUPABASE_CLAVE_PUBLICA`.
- **Demostración**, sin esas variables: datos ficticios guardados en el navegador y sin contraseñas.

## Usarla

```
npm install
npm run dev
```

Abre la dirección que aparece y entra con tu usuario o correo. La sesión es una por navegador: para probar varios perfiles a la vez usa ventanas de incógnito, otro navegador u otro equipo. En la demostración, en cambio, basta con una pestaña por perfil.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Abre la aplicación para desarrollar |
| `npm test` | Prueba las reglas, la seguridad del servidor y que servidor y demo den lo mismo |
| `npm run build` | Revisa tipos y genera `dist/` |
| `npm run preview` | Sirve `dist/` (necesario para probar la instalación como PWA) |
| `npm run servidor:aplicar` | Aplica en Supabase las migraciones que falten |
| `npm run servidor:cuentas` | Crea la administración, si no existe, y cuentas de prueba con pedidos de ejemplo |
| `npm run servidor:quitar-pruebas` | Muestra qué datos de prueba borraría; con `-- --confirmar`, los borra |

## Servidor

Los datos de conexión van en `.env.local`, que no se publica ni se sube a Git. La contraseña de la base de datos solo la usan los comandos `servidor:*`; la aplicación nunca la recibe.

- `supabase/migrations/`: tablas, reglas, lectura por perfil y permisos. Una migración ya aplicada no se edita: los cambios van en un archivo nuevo.
- Las tablas están cerradas. La aplicación solo puede llamar a unas pocas funciones, que comprueban quién es la persona y qué puede hacer.
- Se entra con usuario. Supabase exige un correo, así que cada cuenta tiene uno interno (`usuario@usuarios.domi.invalid`); el real se guarda en `usuarios` y también sirve para entrar.
- No hay recuperación por correo: la administración cambia la de cualquier cuenta en *Configuración → Usuarios y contraseñas*, y se cierran sus sesiones. Si la administración pierde la suya, se cambia desde el panel de Supabase.
- Las acciones se procesan de una en una, y repetir una no duplica sus efectos.
- Las pantallas reciben los servicios de los últimos 62 días y todo lo que siga pendiente. Lo anterior se conserva en la base de datos, pero aún no se consulta desde la aplicación.

### Antes de usar datos reales

1. Borra las pruebas con `npm run servidor:quitar-pruebas -- --confirmar`.
2. Cambia la contraseña de la administración.
3. En Supabase, en *Authentication*, desactiva el registro de usuarios nuevos: DOMI registra por su cuenta.
4. Define copias de seguridad: el plan gratuito no las incluye y pausa los proyectos sin uso.
5. Prepara el aviso y la autorización de tratamiento de datos personales.

## Límites actuales

- **En la demostración no hay servidor ni contraseñas**: no la uses con datos reales.
- **El mapa y los recorridos usan servicios públicos sin garantía**: teselas de [OpenFreeMap](https://openfreemap.org) y rutas del servidor de demostración de [OSRM](https://project-osrm.org). Para operar, contrata proveedores y define las variables de abajo.
- Al servicio de rutas solo se envían puntos de recogida y entrega, y posiciones simuladas. La ubicación real de un móvil no se le envía. El proveedor del mapa sí sabe qué zona se está mirando.
- Si el servicio de rutas no responde, la aplicación lo dice y no dibuja ningún trazado.
- **Las direcciones se ubican de forma aproximada**, con las calles y lugares de OpenStreetMap: en 159 direcciones conocidas de Popayán, la mitad quedó a menos de 20 metros, 9 de cada 10 a menos de 150 y unas pocas no se encontraron. Los barrios nuevos pueden faltar. La persona siempre puede corregir el punto en el mapa.
- De los enlaces de Google Maps solo se usan las coordenadas que traen. Si un enlace trae solo el nombre, se busca entre los lugares propios. Los enlaces cortos necesitan el servidor: en la demostración no se abren.
- **El dictado depende del navegador.** Chrome puede enviar el audio al servicio de voz de su fabricante; la pantalla lo avisa. Donde no existe, el botón no aparece y queda el micrófono del teclado. No se ha probado en celulares reales.
- **Los pedidos no se reciben como archivo de audio**: transcribirlos exige contratar un servicio y llamarlo desde el servidor, para no publicar su clave.
- El mensaje escrito o pegado se interpreta en el propio equipo, con reglas. Puede equivocarse: lo que llena queda marcado para revisar y nada se envía solo.
- El GPS funciona solo con la aplicación abierta en pantalla. El recorrido simulado siempre aparece rotulado y no existe en la versión conectada publicada.
- Faltan: recuperación de contraseña por correo, logo de cada negocio, verificación en dos pasos, fotos de los documentos de los móviles, notificaciones push y consulta del historial antiguo.

## Configuración del mapa

Variables opcionales, en un archivo `.env`:

| Variable | Qué define |
| --- | --- |
| `VITE_MAPA_TESELAS` | TileJSON de teselas vectoriales con esquema OpenMapTiles |
| `VITE_MAPA_LETRAS` | Plantilla de las tipografías del mapa |
| `VITE_RUTAS_URL` | Servicio compatible con la API `route` de OSRM |

### Calles y lugares

El buscador de direcciones usa `src/mapa/popayan.json`: lo que se escribe no se envía a ningún servicio. Para actualizarlo con los cambios de OpenStreetMap, ejecuta `npm run mapa:actualizar` y luego `npm test`. Los datos son © colaboradores de OpenStreetMap, con [licencia ODbL](https://www.openstreetmap.org/copyright): hay que mantener el crédito que aparece en el mapa.

## Cómo está organizada

- `src/dominio/`: reglas de negocio sin interfaz. `motor.ts` recibe un comando y devuelve el estado nuevo, o lo rechaza entero. `consultas.ts` define qué ve cada perfil. `mensaje.ts` saca los datos de un pedido escrito o dictado.
- `src/datos/`: `servidor.ts` habla con Supabase; `almacen.ts` guarda los datos, los mantiene al día y maneja la cola sin conexión.
- `src/estilos.css`: tokens del sistema de diseño (colores, radios, sombras, movimiento) y estilos de los marcadores.
- `src/ui/`: componentes reutilizables. `pantalla.tsx` arma cada pantalla (cabecera, cuerpo, acción fija) y reparte las listas en páginas según el alto; `base.tsx` tiene botones, formularios, estados y diálogos; `iconos.tsx`, un icono por concepto; `Ficha.tsx`, el detalle de un domicilio en computador; `voz.ts`, el dictado.
- `src/mapa/`: estilo cartográfico, marcadores, rutas y movimiento sobre MapLibre. `direcciones.ts` interpreta y ubica direcciones; `enlaces.ts` lee enlaces de Google Maps.
- `src/paginas/`: pantallas de cada perfil. Las rutas están en `src/App.tsx`.
- `pruebas/`: `paridad` lanza las mismas acciones al azar contra `motor.ts` y contra las migraciones, en un PostgreSQL local, y exige el mismo resultado. `acceso` prueba la seguridad. El resto cubre reglas, rutas y paradas.

### Una pantalla, un propósito

- En el celular cada tarea es una ruta propia. La barra inferior solo aparece en las pestañas principales, nunca en medio de una tarea.
- En uso normal ninguna pantalla se desplaza, desde 360 × 640: los formularios van por pasos y las listas, por páginas (`Paginas`). El desplazamiento queda como respaldo con letra ampliada, teclado abierto o pantallas más bajas; no lo ocultes con `overflow: hidden`.
- En computador la central trabaja con lista, mapa y panel a la vez.
- La cabecera es una sola para todos (`src/ui/cabecera.tsx`): icono o flecha, nombre de la pantalla y usuario. Cada pantalla solo escribe su nombre; no agregues otro título debajo.
- Las listas y los bloques de datos van sobre superficies blancas (`.lista` y `.superficie` en `src/estilos.css`): de borde a borde en el celular, hoja con esquinas en computador. Dentro de un panel que ya es blanco, el contenedor lleva `plana`.
- El ingreso es `src/ui/Portada.tsx`, con la ilustración propia de `src/ui/Escena.tsx` (SVG, sin imágenes externas).

### A cuánto está el domiciliario

Cuando el cliente acepta la cotización, a cada móvil disponible y con cupo le sube una tarjeta (`paginas/movil/Solicitud.tsx`). Abre la ruta y se ofrece, o la deja pasar; la central escoge. El aviso solo funciona con la aplicación abierta.

Antes de asignarse, el móvil ve el negocio con su dirección. De la entrega ve solo el sector: el centro de una cuadrícula de unos 550 m. La dirección y el teléfono del cliente llegan con la asignación.

Con varios domicilios, `dominio/recorrido.ts` busca el orden más corto en línea recta, siempre recogiendo antes de entregar. Las paradas a menos de 60 m salen juntas y cada pedido tiene su color. El domiciliario puede escoger cuál atender primero.
 La distancia sale de su última ubicación, redondeada a 100 m. La vía y los minutos son un cálculo propio (`cercania` en `consultas.ts`): supone 25 km/h y no conoce el tráfico. Así la ubicación real no se envía a un servicio de rutas.

### Varias entregas en un envío

Una recogida, un domiciliario y hasta 5 entregas. Cada entrega es un domicilio propio, con su destinatario, su cobro y su seguimiento; las une `envioId`. La central pone un valor por entrega y la recogida no se cobra. Se cotizan, se responden, se asignan y se recogen juntas, y ocupan un solo cupo del domiciliario. Después cada una se entrega o se reporta por separado.

### Invitados

Quien no tiene cuenta entra con nombre, teléfono y dirección (`paginas/Invitado.tsx`). Es un emprendimiento con `invitado: true` y una clave que solo guarda ese navegador: si borra los datos o cierra la sesión, no puede volver a entrar. Puede enviar algo, encargar una compra o pedir una vuelta, y escoge quién paga. Lo que le toque pagar se le cobra al recoger. En una compra, el domiciliario adelanta el dinero hasta el máximo autorizado y lo recupera al entregar.

### Pedir solo un domiciliario

Un negocio registrado pide que vaya alguien, sin decir a dónde (`pedirMovil`). No se cotiza: se ofrece enseguida a los móviles y la central asigna. El domiciliario anota la entrega, quién recibe y cuánto cobrar (`completarEntrega`), y sin eso no puede confirmar la recogida. El precio es la tarifa de la zona de entrega, que el negocio acepta al pedir; al anotarse, le llega un aviso con los valores. El domiciliario puede corregirla hasta que recoge. En los datos, `destino` queda `pendiente` y luego `registrado`.

### Notas de voz

El domiciliario le habla a la central desde un servicio o desde *Avisos* (`paginas/movil/NotaVoz.tsx`), hasta un minuto y con el vehículo detenido. La central la oye en *Avisos → Notas* o dentro del pedido. El audio se guarda en la tabla `notas_voz`, sin dirección pública: `ver_nota` lo entrega solo a administración, a despacho y a quien lo envió. Al llegar una nota nueva se borran las de más de 30 días. No se transcriben. Sin señal, la nota queda guardada y se envía después.

### Aceptar la cotización de forma automática

Quien pide puede autorizar el primer precio que mande la central (`aceptarPrimeraCotizacion`): el pedido pasa de una vez a los domiciliarios. Una segunda cotización sí hay que responderla. En un pago compartido, cada parte paga la mitad.

Las reglas viven en dos sitios: `motor.ts` (demo) y `supabase/migrations/` (servidor). Si cambias una, cambia la otra; `npm test` falla si dejan de coincidir.

## La plata

La central solo cobra una **cuota diaria** a cada móvil. El domicilio es del domiciliario y el producto es del negocio: ninguno pasa por la central. No hay comisiones, mensualidades ni liquidaciones.

- **Cuota** (`cuotas`): cualquier persona de la central la fija en *Caja*. En cero no se cobra y todos pueden trabajar. Sin la cuota del día, que cambia a medianoche en Colombia, al móvil no le llegan solicitudes, pero termina lo que ya lleva. El móvil avisa que pagó y la central confirma; también puede registrar el pago ella misma, habilitarlo sin pago o quitarle el acceso.
- **Contraentrega** (`rendiciones`): al recoger, el móvil escoge entre pagarle el producto al negocio de una vez, y recuperarlo al entregar, o llevárselo después. En los dos casos el negocio confirma que lo recibió. Si dice que no, sigue como pendiente y la central lo ve en *Faltantes*.
- Quien envía y paga el domicilio se lo da al domiciliario al recoger.
- Al entregar, el cliente le puede transferir al móvil, o el producto al negocio, que confirma si le llegó. Si el móvil ya había pagado el producto, todo es para él.
- En una devolución, el negocio le paga el servicio al móvil y le repone lo que había adelantado. Si el pedido cambia de móvil después de recogido, quien lo recibe repone ese dinero al anterior.

Las tablas `movimientos`, `liquidaciones`, `entregas_dinero` y los acuerdos quedan solo como historia.

## Reglas supuestas, por confirmar con la empresa

La especificación deja estos puntos abiertos. La demo eligió una opción para poder funcionar:

| Tema | Qué hace la demo |
| --- | --- |
| Zonas y tarifas | Cuatro círculos y precios inventados; se editan en Configuración |
| Horario | Avisa fuera de horario, pero no bloquea |
| Devolución | Reemplaza la tarifa original por un pago único al móvil, que fija despacho |
| Cancelación | Gratis antes de asignar; después solo la central, con un pago opcional al móvil |
| Cliente que no paga completo | Primero se cubre el domicilio; lo que falte es del producto |
| Varias entregas | Máximo 5 por envío; ocupan un solo cupo del domiciliario |
| Invitados | Máximo 3 pedidos abiertos; pagan al recoger |
| Domiciliario sin destino | Cobra la tarifa de la zona, sin que la central la confirme |

## Publicar

`.github/workflows/publicar.yml` prueba, compila y publica en GitHub Pages con cada cambio en `main`. En el repositorio, elige *Settings → Pages → Source: GitHub Actions*.

Se publica la versión conectada: el flujo lleva la dirección y la clave pública de Supabase, que son visibles en cualquier página. Para publicar la demostración, quita esas dos líneas. La contraseña de la base de datos y la clave secreta nunca van en GitHub.
