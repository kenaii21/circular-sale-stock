const STORAGE_KEY = 'circular_sale_stock_v1';

const hoyISO = () => new Date().toISOString().slice(0, 10);
const haceDiasISO = (dias) => {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d.toISOString().slice(0, 10);
};

const SEED_DATA = {
  proveedores: [
    { id: 'prov-1', nombre: 'Distribuidora Sur', contacto: 'ventas@distsur.com | 11-4455-8899', diasEntrega: 3 },
    { id: 'prov-2', nombre: 'Importadora Global', contacto: 'WhatsApp 11-6677-2211', diasEntrega: 7 }
  ],
  productos: [
    {
      id: 'prod-1', sku: 'CS-001', nombre: 'Termo Acero 1L',
      categoria: 'Bazar', unidad: 'u.', costo: 12000, precio: 22500,
      stockMinimo: 5, ubicacion: 'Estante A1', proveedorId: 'prov-1'
    },
    {
      id: 'prod-2', sku: 'CS-002', nombre: 'Auriculares Bluetooth TWS',
      categoria: 'Electrónica', unidad: 'u.', costo: 8500, precio: 17900,
      stockMinimo: 6, ubicacion: 'Vitrina 2', proveedorId: 'prov-2'
    },
    {
      id: 'prod-3', sku: 'CS-003', nombre: 'Kit Destornilladores x24',
      categoria: 'Herramientas', unidad: 'pack', costo: 9200, precio: 18000,
      stockMinimo: 4, ubicacion: 'Estante B3', proveedorId: 'prov-1'
    },
    {
      id: 'prod-4', sku: 'CS-004', nombre: 'Gorra Negra Minimal',
      categoria: 'Indumentaria', unidad: 'u.', costo: 4000, precio: 9500,
      stockMinimo: 5, ubicacion: 'Caja C1', proveedorId: 'prov-1'
    }
  ],
  movimientos: [
    { id: 'm1', productoId: 'prod-1', tipo: 'entrada', cantidad: 12, fecha: haceDiasISO(15), motivo: 'Compra inicial', usuario: 'Admin' },
    { id: 'm2', productoId: 'prod-1', tipo: 'salida', cantidad: 4, fecha: haceDiasISO(3), motivo: 'Venta local', usuario: 'Admin' },
    { id: 'm3', productoId: 'prod-2', tipo: 'entrada', cantidad: 5, fecha: haceDiasISO(12), motivo: 'Stock inicial', usuario: 'Admin' },
    { id: 'm4', productoId: 'prod-2', tipo: 'salida', cantidad: 3, fecha: haceDiasISO(2), motivo: 'Venta Instagram', usuario: 'Admin' },
    { id: 'm5', productoId: 'prod-3', tipo: 'entrada', cantidad: 4, fecha: haceDiasISO(75), motivo: 'Compra mayorista', usuario: 'Admin' },
    { id: 'm6', productoId: 'prod-4', tipo: 'entrada', cantidad: 3, fecha: haceDiasISO(10), motivo: 'Compra lote', usuario: 'Admin' },
    { id: 'm7', productoId: 'prod-4', tipo: 'salida', cantidad: 3, fecha: haceDiasISO(1), motivo: 'Venta feria', usuario: 'Admin' }
  ]
};

function loadDB() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    saveDB(SEED_DATA);
    return structuredClone(SEED_DATA);
  }
  return JSON.parse(raw);
}

function saveDB(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function resetDemoDB() {
  saveDB(SEED_DATA);
  return structuredClone(SEED_DATA);
}