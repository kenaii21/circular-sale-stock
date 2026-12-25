function exportarProductos(formato) {
  const rows = db.productos.map(p => ({
    SKU: p.sku,
    Nombre: p.nombre,
    Categoria: p.categoria,
    Unidad: p.unidad,
    Costo: p.costo,
    PrecioVenta: p.precio,
    StockActual: calcularStock(p.id),
    StockMinimo: p.stockMinimo,
    Ubicacion: p.ubicacion || '',
    Proveedor: getProveedorNombre(p.proveedorId)
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Productos');

  if (formato === 'csv') {
    XLSX.writeFile(wb, `circular-sale-stock-${hoyISO()}.csv`, { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, `circular-sale-stock-${hoyISO()}.xlsx`);
  }
  showToast(`Archivo ${formato.toUpperCase()} exportado`);
}

function exportarReposicion() {
  const criticos = db.productos
    .map(p => ({ p, stock: calcularStock(p.id) }))
    .filter(({ p, stock }) => stock <= p.stockMinimo)
    .map(({ p, stock }) => {
      const sugerido = Math.max(1, p.stockMinimo * 2 - stock);
      return {
        SKU: p.sku,
        Producto: p.nombre,
        StockActual: stock,
        StockMinimo: p.stockMinimo,
        CantidadSugerida: sugerido,
        CostoEstimado: sugerido * p.costo,
        Proveedor: getProveedorNombre(p.proveedorId)
      };
    });

  if (!criticos.length) return showToast('No hay productos para reponer');
  const ws = XLSX.utils.json_to_sheet(criticos);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Reposicion');
  XLSX.writeFile(wb, `circular-sale-reposicion-${hoyISO()}.xlsx`);
  showToast('Lista de reposición exportada');
}

function importarArchivo(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const wb = XLSX.read(e.target.result, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws);
      let agregados = 0;

      rows.forEach(r => {
        const sku = String(r.SKU || r.sku || '').trim();
        const nombre = String(r.Nombre || r.nombre || '').trim();
        if (!sku || !nombre) return;

        let prod = db.productos.find(p => p.sku.toLowerCase() === sku.toLowerCase());
        const costo = Number(r.Costo ?? r.costo ?? 0);
        const precio = Number(r.PrecioVenta ?? r.precio ?? 0);
        const stockMinimo = Number(r.StockMinimo ?? r.minimo ?? 1);

        if (!prod) {
          prod = {
            id: 'prod-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            sku,
            nombre,
            categoria: String(r.Categoria || r.categoria || 'General'),
            unidad: String(r.Unidad || r.unidad || 'u.'),
            costo,
            precio,
            stockMinimo,
            ubicacion: String(r.Ubicacion || r.ubicacion || ''),
            proveedorId: ''
          };
          db.productos.push(prod);
          agregados++;
        }

        const stockImportado = r.StockActual ?? r.stock;
        if (stockImportado !== undefined && stockImportado !== '') {
          const actual = calcularStock(prod.id);
          const diff = Number(stockImportado) - actual;
          if (diff !== 0) {
            db.movimientos.push({
              id: 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
              productoId: prod.id,
              tipo: 'ajuste',
              cantidad: diff,
              fecha: hoyISO(),
              motivo: 'Importación CSV/Excel',
              usuario: 'Admin'
            });
          }
        }
      });

      saveDB(db);
      renderAll();
      showToast(`Importación lista: ${agregados} productos nuevos`);
    } catch (err) {
      alert('Error al leer el archivo. Verificá que sea CSV o XLSX válido.');
    }
  };
  reader.readAsArrayBuffer(file);
}