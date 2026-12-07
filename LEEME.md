# BlackCasino (Vercel + Firebase)

## 1. Firebase (console.firebase.google.com, proyecto blackstore-99034)
1. **Authentication > Método de acceso**: activa **Correo electrónico/contraseña**.
2. **Realtime Database > Reglas**: pon el contenido de `database.rules.json` y publica.
   - OJO: si esa base ya la usa otra app, NO reemplaces todo: agrega solo el bloque
     `"blackcasino"` dentro de tu `"rules"`.
   - En la raíz de `rules` no debe haber `".read": true` ni `".write": true`
     (ni reglas "auth != null"): anularían la protección.

## 2. Cuenta de admin
1. **Authentication > Usuarios > Agregar usuario**
   - Correo: `admin@blackcasino.com`
   - Contraseña: `admin123`
2. Copia el **UID** de ese usuario.
3. **Realtime Database > Datos**: crea `blackcasino/admins/TU_UID` con valor
   `true` (booleano, no texto).

En la web entra con usuario `admin`.

**Cambia `admin123`** desde "Cambiar mi contraseña" antes de compartir la web:
es de las primeras que se prueban y esa cuenta controla todos los saldos.
Ese correo no recibe mensajes: si olvidas la clave, borra el usuario en la
consola, créalo de nuevo y registra el UID nuevo.

## 3. Vercel
Sube esta carpeta a un repositorio de GitHub e impórtalo en vercel.com
(Framework: Other), o desde la carpeta ejecuta `npx vercel --prod`.
No hay que compilar nada.

## Notas
- La `apiKey` de Firebase web es pública; lo que protege los datos son las reglas.
- Bloquear impide usar la web, pero no borra la cuenta de Authentication. Si
  agregas juegos o retiros, deben comprobar `bloqueado` del lado del servidor.
- Dinero real: los juegos de azar requieren autorización en Paraguay.
