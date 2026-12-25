import {
  hoyISO,
  fetchStockDB,
  upsertProductoDB,
  insertMovimientoDB,
  upsertProveedorDB,
  subscribeStockChanges
} from './data.js';

let db = { productos: [], movimientos: [], proveedores: [] };
let loading = false;

// Exponer en window para compatibilidad con csv.js y handlers inline del HTML
window.db = db;
const fmtMoney = (n) => '$' + Number(n || 0).toLocaleString('es-AR');

export function calcularStock(productoId) {
  return db.movimientos
    .filter(m => m.productoId === productoId)
    .reduce((acc, m) => {
      if (m.tipo === 'entrada' || m.tipo === 'devolucion') return acc + Number(m.cantidad);
      if (m.tipo === 'salida') return acc - Number(m.cantidad);
      return acc + Number(m.cantidad); // ajuste (+ / -)
    }, 0);
}

export function getProveedorNombre(id) {
  const p = db.proveedores.find(x => x.id === id);
  return p ? p.nombre : '—';
}

window.calcularStock = calcularStock;
window.getProveedorNombre = getProveedorNombre;

function getEstado(stock, minimo) {
  if (stock <= 0) return { code: 'agotado', label: 'Agotado' };
  if (stock <= minimo) return { code: 'bajo', label: 'Stock Bajo' };
  return { code: 'ok', label: 'OK' };
}

function ultimoMovimientoDias(productoId) {
  const movs = db.movimientos.filter(m => m.productoId === productoId);
  if (!movs.length) return 999;
  const maxFecha = movs.map(m => m.fecha).sort().pop();
  const diffMs = new Date(hoyISO()) - new Date(maxFecha);
  return Math.floor(diffMs / 86400000);
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2800);
}

function switchView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('view-' + name).classList.add('active');
  document.querySelector(`.nav-btn[data-view="${name}"]`).classList.add('active');
  const titles = {
    dashboard: 'Dashboard',
    productos: 'Productos',
    movimientos: 'Historial de Movimientos',
    reposicion: 'Reposición Automática',
    proveedores: 'Proveedores'
  };
  document.getElementById('view-title').textContent = titles[name];
}
window.switchView = switchView;

function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
window.openModal = openModal;
window.closeModal = closeModal;

function renderDashboard() {
  const mesActual = hoyISO().slice(0, 7);
  let valorTotal = 0;
  let stockBajoCount = 0;
  let sinMovCount = 0;
  const criticos = [];

  db.productos.forEach(p => {
    const stock = calcularStock(p.id);
    if (stock > 0) valorTotal += stock * p.costo;
    const est = getEstado(stock, p.stockMinimo);
    if (est.code !== 'ok') {
      stockBajoCount++;
      criticos.push({ p, stock, est });
    }
    if (ultimoMovimientoDias(p.id) >= 60) sinMovCount++;
  });

  const salidasMes = db.movimientos
    .filter(m => m.tipo === 'salida' && m.fecha.startsWith(mesActual))
    .reduce((acc, m) => acc + Number(m.cantidad), 0);

  document.getElementById('kpi-valor-total').textContent = fmtMoney(valorTotal);
  document.getElementById('kpi-stock-bajo').textContent = stockBajoCount;
  document.getElementById('kpi-salidas-mes').textContent = `${salidasMes} u.`;
  document.getElementById('kpi-sin-mov').textContent = sinMovCount;
  document.getElementById('badge-reposicion').textContent = stockBajoCount;

  const tbodyCrit = document.querySelector('#table-dash-criticos tbody');
  tbodyCrit.innerHTML = criticos.length
    ? criticos.map(({ p, stock, est }) => `
        <tr class="row-${est.code}">
          <td><strong>${p.nombre}</strong><br><span class="text-muted">${p.sku}</span></td>
          <td>${stock} ${p.unidad}</td>
          <td>${p.stockMinimo}</td>
          <td><span class="pill pill-${est.code}">${est.label}</span></td>
        </tr>`).join('')
    : '<tr><td colspan="4" class="text-muted">Todo el stock está en niveles óptimos.</td></tr>';

  const ultimos = [...db.movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 6);
  document.querySelector('#table-dash-movs tbody').innerHTML = ultimos.map(m => {
    const p = db.productos.find(x => x.id === m.productoId);
    return `
      <tr>
        <td>${m.fecha}</td>
        <td><span class="pill pill-${m.tipo}">${m.tipo}</span></td>
        <td>${p ? p.nombre : 'Eliminado'}</td>
        <td>${m.tipo === 'salida' ? '-' : '+'}${m.cantidad}</td>
      </tr>`;
  }).join('');
}

function renderCategoriasFilter() {
  const select = document.getElementById('filter-categoria');
  const val = select.value;
  const cats = [...new Set(db.productos.map(p => p.categoria))].sort();
  select.innerHTML = '<option value="">Todas las categorías</option>' +
    cats.map(c => `<option value="${c}">${c}</option>`).join('');
  select.value = val;
}

function renderProductos() {
  renderCategoriasFilter();
  const q = document.getElementById('search-producto').value.toLowerCase();
  const cat = document.getElementById('filter-categoria').value;
  const estFilter = document.getElementById('filter-estado').value;

  const filtrados = db.productos.filter(p => {
    const stock = calcularStock(p.id);
    const est = getEstado(stock, p.stockMinimo).code;
    const matchQ = p.sku.toLowerCase().includes(q) || p.nombre.toLowerCase().includes(q) || (p.ubicacion || '').toLowerCase().includes(q);
    return matchQ && (!cat || p.categoria === cat) && (!estFilter || est === estFilter);
  });

  document.querySelector('#table-productos tbody').innerHTML = filtrados.map(p => {
    const stock = calcularStock(p.id);
    const est = getEstado(stock, p.stockMinimo);
    return `
      <tr class="row-${est.code}">
        <td><strong>${p.sku}</strong></td>
        <td>${p.nombre}</td>
        <td>${p.categoria}</td>
        <td>${p.ubicacion || '—'}</td>
        <td>${fmtMoney(p.costo)}</td>
        <td>${fmtMoney(p.precio)}</td>
        <td><strong>${stock}</strong> ${p.unidad}</td>
        <td>${p.stockMinimo}</td>
        <td><span class="pill pill-${est.code}">${est.label}</span></td>
        <td>
          <button class="btn btn-outline btn-sm" onclick="openMovModal('${p.id}')">± Mov</button>
          <button class="btn btn-ghost btn-sm" onclick="editProducto('${p.id}')">✏️</button>
        </td>
      </tr>`;
  }).join('');
}

function renderMovimientos() {
  const tipo = document.getElementById('filter-mov-tipo').value;
  const q = document.getElementById('search-mov').value.toLowerCase();

  const lista = [...db.movimientos]
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .filter(m => {
      const p = db.productos.find(x => x.id === m.productoId);
      const txt = `${p?.nombre || ''} ${p?.sku || ''} ${m.motivo || ''} ${m.usuario || ''}`.toLowerCase();
      return (!tipo || m.tipo === tipo) && txt.includes(q);
    });

  document.querySelector('#table-movimientos tbody').innerHTML = lista.map(m => {
    const p = db.productos.find(x => x.id === m.productoId);
    return `
      <tr>
        <td>${m.fecha}</td>
        <td><span class="pill pill-${m.tipo}">${m.tipo}</span></td>
        <td>${p ? `${p.nombre} (${p.sku})` : '—'}</td>
        <td><strong>${m.tipo === 'salida' ? '-' : (m.cantidad > 0 && m.tipo !== 'ajuste' ? '+' : '')}${m.cantidad}</strong></td>
        <td>${m.motivo || '—'}</td>
        <td>${m.usuario}</td>
      </tr>`;
  }).join('');
}

function renderReposicion() {
  const items = db.productos
    .map(p => ({ p, stock: calcularStock(p.id) }))
    .filter(({ p, stock }) => stock <= p.stockMinimo);

  document.querySelector('#table-reposicion tbody').innerHTML = items.length
    ? items.map(({ p, stock }) => {
        const sugerido = Math.max(1, p.stockMinimo * 2 - stock);
        const prov = db.proveedores.find(x => x.id === p.proveedorId);
        return `
          <tr>
            <td><strong>${p.sku}</strong></td>
            <td>${p.nombre}</td>
            <td>${stock} ${p.unidad}</td>
            <td>${p.stockMinimo}</td>
            <td><strong>+${sugerido} ${p.unidad}</strong></td>
            <td>${fmtMoney(sugerido * p.costo)}</td>
            <td>${prov ? `${prov.nombre} (${prov.diasEntrega}d)` : 'Sin asignar'}</td>
            <td><button class="btn btn-primary btn-sm" onclick="openMovModal('${p.id}', 'entrada', ${sugerido})">Cargar entrada</button></td>
          </tr>`;
      }).join('')
    : '<tr><td colspan="8" class="text-muted">No hay ítems bajo el stock mínimo.</td></tr>';
}

function renderProveedores() {
  document.querySelector('#table-proveedores tbody').innerHTML = db.proveedores.map(pr => `
    <tr>
      <td><strong>${pr.nombre}</strong></td>
      <td>${pr.contacto}</td>
      <td>${pr.diasEntrega} días</td>
      <td><button class="btn btn-ghost btn-sm" onclick="editProveedor('${pr.id}')">✏️ Editar</button></td>
    </tr>
  `).join('');
}

function renderAll() {
  window.db = db;
  renderDashboard();
  renderProductos();
  renderMovimientos();
  renderReposicion();
  renderProveedores();
}

async function refreshFromCloud(silent = false) {
  if (loading) return;
  loading = true;
  try {
    db = await fetchStockDB();
    renderAll();
    if (!silent) showToast('Stock sincronizado');
  } catch (err) {
    console.error(err);
    showToast('Error al conectar con Supabase');
  } finally {
    loading = false;
  }
}
window.refreshFromCloud = refreshFromCloud;

function populateSelects() {
  document.getElementById('prod-proveedor').innerHTML =
    '<option value="">Sin proveedor</option>' +
    db.proveedores.map(p => `<option value="${p.id}">${p.nombre}</option>`).join('');

  document.getElementById('mov-producto').innerHTML =
    db.productos.map(p => `<option value="${p.id}">${p.sku} — ${p.nombre} (Stock: ${calcularStock(p.id)})</option>`).join('');
}

function editProducto(id) {
  populateSelects();
  const p = db.productos.find(x => x.id === id);
  document.getElementById('modal-producto-title').textContent = 'Editar Producto';
  document.getElementById('prod-id').value = p.id;
  document.getElementById('prod-sku').value = p.sku;
  document.getElementById('prod-nombre').value = p.nombre;
  document.getElementById('prod-categoria').value = p.categoria;
  document.getElementById('prod-unidad').value = p.unidad;
  document.getElementById('prod-costo').value = p.costo;
  document.getElementById('prod-precio').value = p.precio;
  document.getElementById('prod-minimo').value = p.stockMinimo;
  document.getElementById('prod-ubicacion').value = p.ubicacion || '';
  document.getElementById('prod-proveedor').value = p.proveedorId || '';
  openModal('modal-producto');
}
window.editProducto = editProducto;

function openMovModal(productoId = '', tipo = 'salida', cantidad = '') {
  populateSelects();
  document.getElementById('form-movimiento').reset();
  document.getElementById('mov-fecha').value = hoyISO();
  document.getElementById('mov-usuario').value = 'Admin';
  if (productoId) document.getElementById('mov-producto').value = productoId;
  document.getElementById('mov-tipo').value = tipo;
  if (cantidad) document.getElementById('mov-cantidad').value = cantidad;
  openModal('modal-movimiento');
}
window.openMovModal = openMovModal;

function editProveedor(id) {
  const pr = db.proveedores.find(x => x.id === id);
  document.getElementById('modal-proveedor-title').textContent = 'Editar Proveedor';
  document.getElementById('prov-id').value = pr.id;
  document.getElementById('prov-nombre').value = pr.nombre;
  document.getElementById('prov-contacto').value = pr.contacto;
  document.getElementById('prov-dias').value = pr.diasEntrega;
  openModal('modal-proveedor');
}
window.editProveedor = editProveedor;

// Listeners
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

document.getElementById('btn-quick-mov').addEventListener('click', () => openMovModal());
document.getElementById('btn-new-producto').addEventListener('click', () => {
  populateSelects();
  document.getElementById('form-producto').reset();
  document.getElementById('prod-id').value = '';
  document.getElementById('modal-producto-title').textContent = 'Nuevo Producto';
  openModal('modal-producto');
});

document.getElementById('btn-new-proveedor').addEventListener('click', () => {
  document.getElementById('form-proveedor').reset();
  document.getElementById('prov-id').value = '';
  document.getElementById('modal-proveedor-title').textContent = 'Nuevo Proveedor';
  openModal('modal-proveedor');
});

document.getElementById('form-producto').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const obj = {
      id: document.getElementById('prod-id').value || '',
      sku: document.getElementById('prod-sku').value.trim(),
      nombre: document.getElementById('prod-nombre').value.trim(),
      categoria: document.getElementById('prod-categoria').value.trim(),
      unidad: document.getElementById('prod-unidad').value,
      costo: Number(document.getElementById('prod-costo').value),
      precio: Number(document.getElementById('prod-precio').value),
      stockMinimo: Number(document.getElementById('prod-minimo').value),
      ubicacion: document.getElementById('prod-ubicacion').value.trim(),
      proveedorId: document.getElementById('prod-proveedor').value
    };
    await upsertProductoDB(obj);
    closeModal('modal-producto');
    await refreshFromCloud(true);
    showToast('Producto guardado en Supabase');
  } catch (err) {
    alert('Error al guardar producto: ' + (err.message || err));
  }
});

document.getElementById('form-movimiento').addEventListener('submit', async (e) => {
  e.preventDefault();
  const productoId = document.getElementById('mov-producto').value;
  const tipo = document.getElementById('mov-tipo').value;
  const cantidad = Number(document.getElementById('mov-cantidad').value);
  const permitirNegativo = document.getElementById('mov-permitir-negativo').checked;

  const stockActual = calcularStock(productoId);
  let delta = cantidad;
  if (tipo === 'salida') delta = -Math.abs(cantidad);
  if (tipo === 'entrada' || tipo === 'devolucion') delta = Math.abs(cantidad);

  if (stockActual + delta < 0 && !permitirNegativo) {
    alert(`Stock insuficiente. Actual: ${stockActual}. Activá "Permitir negativo" si es una excepción.`);
    return;
  }

  try {
    await insertMovimientoDB({
      productoId,
      tipo,
      cantidad: tipo === 'ajuste' ? delta : Math.abs(cantidad),
      fecha: document.getElementById('mov-fecha').value,
      motivo: document.getElementById('mov-motivo').value.trim(),
      usuario: document.getElementById('mov-usuario').value.trim()
    });
    closeModal('modal-movimiento');
    await refreshFromCloud(true);
    showToast('Movimiento registrado en Supabase');
  } catch (err) {
    alert('Error al registrar movimiento: ' + (err.message || err));
  }
});

document.getElementById('form-proveedor').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await upsertProveedorDB({
      id: document.getElementById('prov-id').value || '',
      nombre: document.getElementById('prov-nombre').value.trim(),
      contacto: document.getElementById('prov-contacto').value.trim(),
      diasEntrega: Number(document.getElementById('prov-dias').value)
    });
    closeModal('modal-proveedor');
    await refreshFromCloud(true);
    showToast('Proveedor guardado en Supabase');
  } catch (err) {
    alert('Error al guardar proveedor: ' + (err.message || err));
  }
});

['search-producto', 'filter-categoria', 'filter-estado'].forEach(id => {
  document.getElementById(id).addEventListener('input', renderProductos);
});
['filter-mov-tipo', 'search-mov'].forEach(id => {
  document.getElementById(id).addEventListener('input', renderMovimientos);
});

document.getElementById('btn-export-xlsx').addEventListener('click', () => exportarProductos('xlsx'));
document.getElementById('btn-export-csv').addEventListener('click', () => exportarProductos('csv'));
document.getElementById('btn-export-reposicion').addEventListener('click', exportarReposicion);
document.getElementById('input-import').addEventListener('change', (e) => {
  if (e.target.files[0]) importarArchivo(e.target.files[0]);
  e.target.value = '';
});

// En nube el reset demo se desactiva para no borrar stock real por accidente
document.getElementById('btn-reset-demo').addEventListener('click', () => {
  refreshFromCloud(false);
});

// Init + Realtime
await refreshFromCloud(true);
subscribeStockChanges(() => {
  refreshFromCloud(true);
});
