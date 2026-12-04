# Cómo repartir el trabajo entre Codex y DeepSeek Harness

Guía en español para Dual-Brain Guard 1.2.0. Precios consultados el 4 de diciembre de 2026.

Codex y DeepSeek Harness (DSH) son aplicaciones que ejecutan modelos y les dan herramientas. Para elegir quién hace cada parte conviene separar tres preguntas: cuánto cuesta el modelo elegido, qué evidencia puede ver y quién puede comprobar el resultado. En el piloto, Codex trabaja sobre el proyecto y DSH aporta una segunda perspectiva en modo de solo lectura. Un segundo modelo puede coincidir en un error: la prueba de aceptación sigue siendo la referencia.

## Cuánto cuesta una segunda opinión

Estas son tarifas API de texto en USD por **un millón de tokens**, con el último ejemplo calculado para 20.000 tokens de entrada sin caché y 2.000 de salida. Los rangos de DeepSeek van de horario valle a punta. En OpenAI se usa la tarifa Standard. Sol y Astra son referencias explícitas para hacer la comparación reproducible. Comprueba el modelo seleccionado en tu sesión de Codex.

| Modelo | Entrada sin caché | Entrada en caché | Salida | Ejemplo por consulta |
|---|---:|---:|---:|---:|
| DeepSeek Flash | 0,15–0,30 | 0,003–0,006 | 0,60–1,20 | 0,0042–0,0084 |
| DeepSeek V4 Pro | 0,66–1,32 | 0,022–0,044 | 1,98–3,96 | 0,01716–0,03432 |
| GPT-6.2 Sol | 2,00 | 0,10 | 10,00 | 0,0600 |
| GPT-6.2 Astra | 8,00 | 0,40 | 40,00 | 0,2400 |

Para ese volumen, **Flash cuesta entre 7 y 14 veces menos que Sol por API**. Si se añade una revisión Flash a una ejecución Sol idéntica, el total **sube** de 0,0600 a 0,0642–0,0684 USD. El ahorro llega cuando la revisión evita retrabajo o desplaza una operación más cara. Si usas Codex con una cuota incluida en ChatGPT, una consulta adicional a DeepSeek puede aumentar tu factura aunque preserves cuota de Codex. Los reintentos, las herramientas y los tokens efectivamente facturados cambian el total. [Tarifas DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/) · [Tarifas API OpenAI](https://developers.openai.com/api/docs/pricing) · [Planes y facturación de Codex](https://developers.openai.com/codex/pricing/)

## Qué aporta cada uno y dónde falla el reparto

| Elección | Cuándo aporta más | Límite que importa |
|---|---|---|
| **Codex como responsable de la edición** | Cuando hay que seguir una llamada entre archivos, aplicar un parche, ejecutar la prueba y revisar el diff final. Mantener la edición en un agente evita que dos escritores se pisen. | Depende del acceso al repositorio, permisos y herramientas. Una prueba simulada puede pasar aun cuando la aplicación instalada use otro archivo. Pedir una segunda opinión completa a un modelo caro en cada paso multiplica el consumo. |
| **DSH con Flash como primera revisión** | Para proponer un caso límite, contrastar una fórmula o revisar un cambio pequeño con requisito explícito. Tiene el menor precio del cuadro. El modelo publicado admite visión y llamadas a herramientas. | En el piloto inicial recibe solo una categoría genérica. Puede sugerir cómo verificar algo, pero carece de evidencia para diagnosticar ese repositorio. El adaptador de texto del piloto tampoco le entrega imágenes. |
| **DSH con Pro para una discrepancia concreta** | Para obtener otra lectura de un cambio con varias condiciones cuando Flash y la prueba local discrepan. Adjunta el requisito, la evidencia autorizada y la pregunta pendiente. | Cuesta más que Flash y la ficha actual indica que carece de visión. Una mejora de calidad sobre Flash en tu código requiere medición. |
| **Sol o Astra dentro de Codex** | Usa Sol como referencia inicial de coste. Reserva un ensayo con Astra para casos que Sol deje sin resolver y compara el parche con las mismas pruebas. | A igual volumen en el ejemplo, Astra cuesta cuatro veces Sol. Su elección se justifica cuando mejora el resultado observado o reduce el número de intentos. |

Las propiedades de modelo proceden de las fichas de proveedor. La asignación de papeles es una recomendación de ingeniería. El piloto no establece un ganador universal en razonamiento, latencia o depuración. [Modelos DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/) · [Modelos OpenAI](https://developers.openai.com/api/docs/models) · [DeepSeek Harness](https://www.deepseek.com/harness/en/)

## Cómo colaborar sin pedir el relevo cada vez

1. **Al empezar**, un hook de proyecto de Codex, `UserPromptSubmit`, clasifica localmente la tarea. En el piloto, Flash recibe una de cinco categorías y propone un siguiente paso. Codex incorpora la propuesta junto con el contexto local. El prompt original y los archivos permanecen en el equipo en esta fase.
2. **Al editar**, Codex conserva la responsabilidad de los archivos. Registra en una línea por qué eligió el cambio, las rutas y la prueba de aceptación. Si DSH sugirió una hipótesis, intenta refutarla con una prueba local.
3. **Al revisar**, Codex prepara un caso sintético o material expresamente autorizado para DSH. Una consulta headless en modo de solo lectura devuelve evidencia y una última línea exacta, `VERDICT: PASS` o `VERDICT: BLOCK`. DSH puede terminar con código 0 en ambos casos. El adaptador debe interpretar el veredicto y tratar una respuesta incompleta como revisión pendiente.
4. **Al cerrar**, vincula el ID de decisión, el autor, el motivo, el material revisado, su SHA-256, el resultado de pruebas y el veredicto. Una edición posterior invalida la revisión anterior. Si los modelos discrepan, registra el contraejemplo y el resultado de la prueba reproducible.

El repositorio distribuye el adaptador base de hooks. La consulta automática por categoría y los recibos son extensiones probadas en un piloto local. Para reproducirlo, añade el hook inicial, configura un perfil autenticado de DSH, revisa las definiciones en `/hooks` y comprueba la carga del proyecto. El perfil headless puede necesitar una configuración de cuenta propia. La autenticación de la aplicación de escritorio por sí sola no garantiza la del proceso headless. [Adaptador Codex](../src/adapters/codex.hooks.json) · [Hooks y confianza](https://developers.openai.com/codex/hooks/) · [CLI de DSH](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cli-help.md)

## Qué se verificó y qué queda por medir

En una prueba funcional, DeepSeek detectó que una función que debía duplicar un entero devolvía 5 para la entrada 3. Emitió BLOCK y aprobó la corrección que devolvía 6. Con eventos de Codex simulados, el guard mantuvo bloqueado el intento de commit tras BLOCK, lo permitió tras PASS y volvió a bloquearlo después de otra edición. También se obtuvo una propuesta real de Flash al ejecutar el hook inicial con un evento sintético. El recibo identifica el material enviado. Para garantizar que coincide con lo que se publica, queda por vincular su huella al índice Git exacto en el momento del commit.

Para decidir si compensa en tu equipo, selecciona tareas históricas con resultado comprobable. Ejecuta en orden alternado Codex solo, DSH solo y el tándem sobre la misma revisión inicial, con los mismos permisos y presupuesto. Incluye cambios correctos para medir falsos bloqueos. Guarda el ID y versión de cada modelo, esfuerzo, aciertos con pruebas reservadas, defectos omitidos, coste total con reintentos, duración y minutos de revisión humana. **Compara el coste por tarea aceptada**: gasto total dividido por tareas que superan el mismo criterio. Así podrás detectar en qué tipo de trabajo pagar dos llamadas realmente mejora el resultado.
