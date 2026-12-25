import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://llgharestgmxnocfvdim.supabase.co/rest/v1/';
const SUPABASE_ANON_KEY = 'sb_publishable_G7UYIZnscheJ1NvB5YjlGQ_kPepjFSt';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const hoyISO = () => new Date().toISOString().slice(0, 10);

export function haceDiasISO(dias) {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d.toISOString().slice(0, 10);
}

// Normaliza filas de Postgres (snake_case) al formato que usa la UI
function mapProveedor(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    contacto: row.contacto,
    diasEntrega: Number(row.dias_entrega ?? 0)
  };
}

function mapProducto(row) {
  return {
    id: row.id,
    sku: row.sku,
    nombre: row.nombre,
    categoria: row.categoria,
    unidad: row.unidad || 'u.',
    costo: Number(row.costo ?? 0),
    precio: Number(row.precio ?? 0),
    stockMinimo: Number(row.stock_minimo ?? 0),
    ubicacion: row.ubicacion || '',
    proveedorId: row.proveedor_id || ''
  };
}

function mapMovimiento(row) {
  return {
    id: row.id,
    productoId: row.producto_id,
    tipo: row.tipo,
    cantidad: Number(row.cantidad ?? 0),
    fecha: row.fecha,
    motivo: row.motivo || '',
    usuario: row.usuario || 'Admin'
  };
}

export async function fetchStockDB() {
  const [provRes, prodRes, movRes] = await Promise.all([
    supabase.from('proveedores').select('*').order('nombre', { ascending: true }),
    supabase.from('productos').select('*').order('sku', { ascending: true }),
    supabase.from('movimientos').select('*').order('fecha', { ascending: false })
  ]);

  if (provRes.error) throw provRes.error;
  if (prodRes.error) throw prodRes.error;
  if (movRes.error) throw movRes.error;

  return {
    proveedores: (provRes.data || []).map(mapProveedor),
    productos: (prodRes.data || []).map(mapProducto),
    movimientos: (movRes.data || []).map(mapMovimiento)
  };
}

export async function upsertProductoDB(prod) {
  const payload = {
    sku: prod.sku,
    nombre: prod.nombre,
    categoria: prod.categoria,
    unidad: prod.unidad,
    costo: prod.costo,
    precio: prod.precio,
    stock_minimo: prod.stockMinimo,
    ubicacion: prod.ubicacion || null,
    proveedor_id: prod.proveedorId || null
  };

  if (prod.id) {
    const { data, error } = await supabase
      .from('productos')
      .update(payload)
      .eq('id', prod.id)
      .select()
      .single();
    if (error) throw error;
    return mapProducto(data);
  }

  const { data, error } = await supabase
    .from('productos')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return mapProducto(data);
}

export async function insertMovimientoDB(mov) {
  const payload = {
    producto_id: mov.productoId,
    tipo: mov.tipo,
    cantidad: mov.cantidad,
    fecha: mov.fecha,
    motivo: mov.motivo || null,
    usuario: mov.usuario
  };

  const { data, error } = await supabase
    .from('movimientos')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return mapMovimiento(data);
}

export async function upsertProveedorDB(prov) {
  const payload = {
    nombre: prov.nombre,
    contacto: prov.contacto,
    dias_entrega: prov.diasEntrega
  };

  if (prov.id) {
    const { data, error } = await supabase
      .from('proveedores')
      .update(payload)
      .eq('id', prov.id)
      .select()
      .single();
    if (error) throw error;
    return mapProveedor(data);
  }

  const { data, error } = await supabase
    .from('proveedores')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return mapProveedor(data);
}

export function subscribeStockChanges(onChange) {
  const channel = supabase
    .channel('circular-sale-stock')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'movimientos' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'proveedores' }, onChange)
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
