import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, signOut, updatePassword, reauthenticateWithCredential, EmailAuthProvider,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {
  getDatabase, ref, get, set, update, push, onValue, increment, serverTimestamp,
  query, limitToLast,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
auth.languageCode = 'es';

const RAIZ = 'blackcasino';
const ADMIN_EMAIL = 'admin@blackcasino.com'; // escribir "admin" en el login equivale a este correo
const MAX_MONTO = 1_000_000_000;
const nodo = (r) => ref(db, `${RAIZ}/${r}`);

const $ = (s) => document.querySelector(s);
const numero = new Intl.NumberFormat('es-PY');
let sesion = null;      // usuario con sesión
let usuarios = [];
let escuchas = [];      // suscripciones activas a la base de datos
let nombreNuevo = null; // nombre elegido mientras se registra
let turno = 0;
const montos = new Map();

const ERRORES = {
  'auth/invalid-credential': 'Correo o contraseña incorrectos.',
  'auth/wrong-password': 'Correo o contraseña incorrectos.',
  'auth/user-not-found': 'Correo o contraseña incorrectos.',
  'auth/invalid-email': 'Correo no válido.',
  'auth/email-already-in-use': 'Ese correo ya está registrado.',
  'auth/weak-password': 'La contraseña es muy débil.',
  'auth/too-many-requests': 'Demasiados intentos. Espera un momento.',
  'auth/operation-not-allowed': 'Falta activar "Correo/contraseña" en Firebase Authentication.',
  'auth/network-request-failed': 'Sin conexión. Revisa tu internet.',
};

function avisar(texto, error = false) {
  const a = $('#aviso');
  a.textContent = texto;
  a.className = error ? 'error' : 'ok';
  a.hidden = !texto;
}

function mostrar(...vistas) {
  document.querySelectorAll('main > section').forEach((s) => { s.hidden = !vistas.includes(s.id); });
  $('#salir').hidden = !sesion;
}

function mostrarAcceso() {
  const vista = location.hash.slice(1);
  mostrar(['registro', 'olvide'].includes(vista) ? `v-${vista}` : 'v-login');
}

async function intentar(fn) {
  try {
    await fn();
  } catch (e) {
    console.error(e);
    const denegado = /permission.denied/i.test(`${e.code} ${e.message}`);
    avisar(ERRORES[e.code] || (denegado ? 'Operación no permitida (revisa el saldo o las reglas).' : 'Ocurrió un error.'), true);
  }
}

function detener() {
  escuchas.forEach((f) => f());
  escuchas = [];
}

const falloLectura = () => avisar('No se pudo leer la base de datos. Revisa las reglas.', true);

// ---------- Sesión ----------
onAuthStateChanged(auth, (u) => intentar(async () => {
  const mio = ++turno;
  detener();
  sesion = u;
  if (!u) {
    usuarios = [];
    montos.clear();
    $('#usuarios').replaceChildren();
    $('#movimientos').replaceChildren();
    return mostrarAcceso();
  }

  const esAdmin = (await get(nodo(`admins/${u.uid}`))).val() === true;
  if (mio !== turno) return;
  if (esAdmin || (u.email || '').toLowerCase() === ADMIN_EMAIL) {
    location.replace('admin.html');
    return;
  }

  const perfil = nodo(`usuarios/${u.uid}`);
  const existe = (await get(perfil)).exists();
  if (mio !== turno) return;
  if (!existe) {
    await set(perfil, {
      usuario: nombreNuevo || u.email.split('@')[0].slice(0, 20),
      email: u.email,
      saldo: 0,
      bloqueado: false,
      creado: serverTimestamp(),
    });
  }
  nombreNuevo = null;
  if (mio !== turno) return;

  // En vivo: el saldo se actualiza solo y el bloqueo expulsa al instante
  escuchas.push(onValue(perfil, async (s) => {
    const p = s.val();
    if (!p) return;
    if (p.bloqueado) {
      detener();
      await signOut(auth);
      return avisar('Tu cuenta está bloqueada. Contacta al administrador.', true);
    }
    $('#saludo').textContent = `Hola, ${p.usuario}`;
    $('#saldo').textContent = `₲ ${numero.format(p.saldo)}`;
    mostrar('v-cuenta', 'v-clave');
  }, falloLectura));
}));

// ---------- Panel de admin ----------
function celda(fila, texto) {
  const td = document.createElement('td');
  td.textContent = texto;
  fila.append(td);
  return td;
}

function boton(texto, clase, accion) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = texto;
  b.className = clase;
  b.onclick = accion;
  return b;
}

function abrirAdmin() {
  mostrar('v-admin', 'v-clave');
  escuchas.push(onValue(nodo('juegos/panda'), (s) => {
    const panda = s.val();
    if (!panda) {
      $('#panda-saldo-inicial').value = 0;
      $('#panda-apuestas').value = '1000, 2000, 5000, 10000, 20000, 50000, 100000';
      return;
    }
    $('#panda-saldo-inicial').value = panda.saldoInicial ?? 0;
    $('#panda-apuestas').value = Array.isArray(panda.apuestas)
      ? panda.apuestas.join(', ')
      : '1000, 2000, 5000, 10000, 20000, 50000, 100000';
  }, falloLectura));
  escuchas.push(onValue(nodo('usuarios'), (s) => {
    usuarios = Object.entries(s.val() || {}).map(([uid, d]) => ({ uid, ...d }))
      .sort((a, b) => b.creado - a.creado);
    pintarUsuarios();
  }, falloLectura));
  escuchas.push(onValue(query(nodo('movimientos'), limitToLast(20)), (s) => {
    const lista = Object.values(s.val() || {}).sort((a, b) => b.fecha - a.fecha);
    $('#movimientos').replaceChildren(...lista.map((m) => {
      const tr = document.createElement('tr');
      celda(tr, new Date(m.fecha).toLocaleString('es-PY'));
      celda(tr, m.usuario);
      celda(tr, (m.monto > 0 ? '+' : '') + numero.format(m.monto));
      return tr;
    }));
  }, falloLectura));
}

async function moverSaldo(u, signo) {
  const n = Number(montos.get(u.uid));
  if (!Number.isInteger(n) || n <= 0 || n > MAX_MONTO) return avisar('Escribe un monto entero mayor que cero.', true);
  const actual = usuarios.find((x) => x.uid === u.uid)?.saldo ?? 0;
  if (signo < 0 && n > actual) return avisar('El usuario no tiene saldo suficiente.', true);
  const verbo = signo > 0 ? 'Acreditar' : 'Quitar';
  if (!confirm(`¿${verbo} ₲ ${numero.format(n)} a ${u.usuario}?`)) return;
  await intentar(async () => {
    const id = push(nodo('movimientos')).key;
    // Saldo y movimiento se guardan juntos: o se aplican los dos o ninguno
    await update(ref(db, RAIZ), {
      [`usuarios/${u.uid}/saldo`]: increment(signo * n),
      [`movimientos/${id}`]: {
        uid: u.uid, usuario: u.usuario, monto: signo * n,
        adminUid: sesion.uid, fecha: serverTimestamp(),
      },
    });
    montos.delete(u.uid);
    pintarUsuarios();
    avisar(`${verbo}: ₲ ${numero.format(n)} (${u.usuario})`);
  });
}

function pintarUsuarios() {
  const q = $('#buscar').value.toLowerCase();
  const filas = usuarios
    .filter((u) => `${u.usuario} ${u.email}`.toLowerCase().includes(q))
    .map((u) => {
      const tr = document.createElement('tr');
      celda(tr, u.usuario);
      celda(tr, u.email);
      celda(tr, `₲ ${numero.format(u.saldo)}`);
      celda(tr, u.bloqueado ? 'Bloqueado' : 'Activo').className = u.bloqueado ? 'mal' : 'bien';

      const monto = document.createElement('input');
      monto.type = 'number';
      monto.min = '1';
      monto.step = '1';
      monto.placeholder = 'Monto';
      monto.value = montos.get(u.uid) || '';
      monto.oninput = () => montos.set(u.uid, monto.value);
      monto.setAttribute('aria-label', `Monto para ${u.usuario}`);

      const acciones = celda(tr, '');
      acciones.className = 'acciones';
      acciones.append(
        monto,
        boton('Acreditar', '', () => moverSaldo(u, 1)),
        boton('Quitar', 'secundario', () => moverSaldo(u, -1)),
        boton(u.bloqueado ? 'Desbloquear' : 'Bloquear', 'peligro', () => intentar(async () => {
          await update(nodo(`usuarios/${u.uid}`), { bloqueado: !u.bloqueado });
          avisar(`${u.usuario} ${u.bloqueado ? 'desbloqueado' : 'bloqueado'}.`);
        })),
        boton('Enviar clave', 'secundario', () => intentar(async () => {
          await sendPasswordResetEmail(auth, u.email);
          avisar(`Correo de recuperación enviado a ${u.email}.`);
        })),
      );
      return tr;
    });
  $('#usuarios').replaceChildren(...filas);
}

// ---------- Formularios ----------
function formulario(id, accion) {
  $(id).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const b = f.querySelector('button');
    b.disabled = true;
    avisar('');
    await intentar(() => accion(Object.fromEntries(new FormData(f)), f));
    b.disabled = false;
  });
}

formulario('#f-login', async (d, f) => {
  const id = d.usuario.trim();
  await signInWithEmailAndPassword(auth, id.toLowerCase() === 'admin' ? ADMIN_EMAIL : id, d.clave);
  f.reset();
});

formulario('#f-registro', async (d, f) => {
  nombreNuevo = d.usuario.trim();
  await createUserWithEmailAndPassword(auth, d.email.trim(), d.clave);
  f.reset();
  history.replaceState(null, '', location.pathname);
});

formulario('#f-olvide', async (d) => {
  await sendPasswordResetEmail(auth, d.email.trim());
  avisar('Si el correo está registrado, recibirás un enlace. Revisa también el spam.');
});

formulario('#f-clave', async (d, f) => {
  const u = auth.currentUser;
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, d.actual));
  await updatePassword(u, d.clave);
  f.reset();
  avisar('Contraseña cambiada.');
});

formulario('#f-panda', async (d) => {
  const saldoInicial = Number(d.saldoInicial);
  const apuestas = d.apuestas.split(',')
    .map((v) => Number(v.trim()))
    .filter((v) => Number.isSafeInteger(v) && v > 0);
  const apuestasOrdenadas = [...new Set(apuestas)].sort((a, b) => a - b);

  if (!Number.isSafeInteger(saldoInicial) || saldoInicial < 0) {
    throw new Error('Saldo inicial no válido');
  }
  if (apuestasOrdenadas.length < 2) {
    throw new Error('Se necesitan al menos dos apuestas');
  }
  if (apuestasOrdenadas.some((v) => v > MAX_MONTO)) {
    throw new Error('Una apuesta supera el límite permitido');
  }

  await set(nodo('juegos/panda'), {
    estado: 'En proceso',
    saldoInicial,
    apuestas: apuestasOrdenadas,
  });
  avisar('Configuración de Panda Fortune guardada.');
});

$('#salir').onclick = () => intentar(async () => {
  detener();
  avisar('');
  await signOut(auth);
});
$('#buscar').oninput = pintarUsuarios;
window.addEventListener('hashchange', () => { avisar(''); if (!sesion) mostrarAcceso(); });
