# Monitoreo de contaminación lumínica — Uruguay

Sitio público de la red de monitoreo del brillo del cielo nocturno del
[Núcleo Interdisciplinario de estudios en contaminación lumínica (Núcleo ECL)](https://nucleoecl.cure.edu.uy/),
Departamento de Ciencias Físicas - CURE Rocha, Universidad de la República.

**Sitio:** https://sculptor-astro-soft.github.io/monitoreo-cl-cure/

Este repositorio sólo contiene el sitio ya generado (rama `gh-pages`). Los datos originales, el procesamiento y
el historial de cargas están en el repositorio privado del proyecto. No hay que editar nada aquí: cada vez que
se carga o modifica un dato, el sitio se regenera y se publica solo.

---

## Para visitantes

| Página | Qué muestra |
|---|---|
| **Mapa** | Los sitios de medición. El color indica el brillo típico del cielo en noches despejadas y sin Luna (cuanto más alto el número, más oscuro el cielo) y el ícono, el tipo de equipo. El selector de capas (arriba a la derecha) permite superponer la luz artificial vista desde el espacio (VIIRS), los límites departamentales y otras capas. |
| **Sitio** | Evolución del brillo de cielo en el tiempo y la radiancia satelital alrededor del lugar. |
| **Secuencia** | Una campaña de medición: valor representativo, clase de Bortle, calidad según la ordenanza de Rocha y, si está publicada completa, los gráficos noche a noche. |
| **Informe** | Versión imprimible (botón *Imprimir / guardar PDF*). |
| **Método** | Cómo se procesan los datos. |
| **Ordenanza de Rocha** | Resumen de la ordenanza departamental de protección del cielo oscuro y su texto completo. |

Unidades: el brillo del cielo se expresa en magnitudes por segundo de arco al cuadrado (mag/arcsec² o MPAS).
Un cielo natural sin luz artificial mide alrededor de 22; cada 0,75 menos equivale aproximadamente al doble de brillo.

---

## Para el equipo: cargar y editar datos

### 1. Acceso (una sola vez)

1. Pedir acceso con permiso *Write* al repositorio privado del proyecto (`sculptor-astro-soft/monitoreo-sqm-cure`).
2. Crear un token en https://github.com/settings/personal-access-tokens/new:
   - **Resource owner:** `sculptor-astro-soft`
   - **Repository access:** *Only select repositories* → `monitoreo-sqm-cure`
   - **Permissions → Contents:** *Read and write*
   - Copiar el token (empieza con `github_pat_`). Cuando venza, se crea otro igual.
3. En el sitio, entrar a **Cargar datos** y pegar el token. Marcar *recordar en este navegador* sólo en una
   computadora personal.

El token no se envía a ningún servidor del sitio: va directamente del navegador a GitHub.

### 2. Cargar una campaña de fotómetro autónomo

Al retirar el fotómetro del campo:

1. **Cargar datos → Cargar archivo nuevo**, tipo *Fotómetro autónomo*, y elegir el archivo `.dat`.
   El equipo se reconoce solo por su número de serie.
2. Elegir el lugar en el mapa (clic o arrastrando el marcador) o escribir las coordenadas.
3. Indicar la **hora local de colocación de las baterías**: se usa para corregir el reloj del sensor.
4. Elegir el **nivel de publicación** (ver abajo) y completar las notas de campo.
5. **Subir y procesar.** En unos minutos la campaña aparece procesada.

Para un **barrido TASS** es igual, eligiendo el tipo *Barrido de cúpula TASS* y el archivo `.txt`.

### 3. Cargar una medición con fotómetro de mano

Tipo *Fotómetro de mano*: no lleva archivo. Se cargan la fecha y hora, las lecturas separadas por espacios
(por ejemplo `21.45 21.47 21.46`) y el estado del cielo. El sitio promedia las lecturas y avisa si había
crepúsculo, Luna o nubes.

### 4. Nivel de publicación

Los datos se pueden reservar hasta publicar los artículos:

| Nivel | Qué se ve en este sitio |
|---|---|
| **Reservada** (por defecto) | Nada |
| **Sólo resumen** | Valor del sitio, Bortle y calidad según la ordenanza; sin gráficos ni informe |
| **Completa** | Además los gráficos y el informe imprimible |

Los archivos originales nunca se publican. Con *Reservada hasta* la campaña se publica completa
automáticamente a partir de esa fecha.

### 5. Editar y lacrar

- **Editar una secuencia:** corregir ubicación, nombre, zona de la ordenanza, nivel de publicación, etc. Cada
  cambio queda en el historial.
- **Lacrar:** cuando una campaña está revisada, *Lacrar secuencia* congela sus valores y registra la huella
  digital del archivo. Una secuencia lacrada no se puede editar; para modificarla hay que quitar el lacre
  indicando el motivo, y eso también queda registrado.

### 6. Informes de campañas reservadas

Los informes completos de todas las campañas, también las reservadas, se descargan desde el repositorio privado:
*Actions* → última ejecución de *Procesar datos y publicar el sitio* → artefacto **sitio-completo**.
Descomprimirlo y abrir el sitio localmente, por ejemplo con `python3 -m http.server` dentro de la carpeta,
y entrar a `http://localhost:8000`.

---

## Contacto

Núcleo ECL — [nucleo.ecl@cure.edu.uy](mailto:nucleo.ecl@cure.edu.uy)

Datos bajo licencia [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Software: Sculptor Astro Soft.
