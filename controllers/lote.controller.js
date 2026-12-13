// src/controllers/lote.controller.js
import db from "../config/db.js";

// Función auxiliar para generar número de lote único
const generarNumeroLoteUnico = async (connection, prefijo, idProducto) => {
  const fecha = new Date();
  const año = fecha.getFullYear();
  const mes = (fecha.getMonth() + 1).toString().padStart(2, '0');
  
  const baseLote = `${prefijo}-${año}${mes}`;
  
  const [lotesExistentes] = await connection.query(
    `SELECT numero_lote FROM lote_producto 
     WHERE numero_lote LIKE ? AND id_producto = ? AND activo = 1
     ORDER BY id_lote DESC LIMIT 1`,
    [`${baseLote}-%`, idProducto]
  );
  
  let consecutivo = 1;
  if (lotesExistentes.length > 0) {
    const ultimoLote = lotesExistentes[0].numero_lote;
    const partes = ultimoLote.split('-');
    if (partes.length > 2) {
      const ultimoConsecutivo = parseInt(partes[2]);
      if (!isNaN(ultimoConsecutivo)) {
        consecutivo = ultimoConsecutivo + 1;
      }
    }
  }
  
  return `${baseLote}-${consecutivo.toString().padStart(3, '0')}`;
};

// ============================================
// 📥 OBTENER TODOS LOS LOTES
// ============================================
export const getLotes = async (req, res) => {
  try {
    // ✅ FILTRO PROFESIONAL: Trae lotes activos O que tengan stock.
    // Los lotes inactivos con stock 0 (archivados) no se traen a la vista.
    const [rows] = await db.query(`
      SELECT 
        l.id_lote,
        l.id_producto,
        l.numero_lote,
        l.fecha_caducidad,
        l.cantidad_inicial,
        l.cantidad_actual,
        l.fecha_creacion,
        l.activo,
        p.nombre as nombre_producto,
        p.activo as producto_activo,
        m.nombre as nombre_marca,
        c.nombre as nombre_categoria
      FROM lote_producto l
      LEFT JOIN producto p ON l.id_producto = p.id_producto
      LEFT JOIN marcas m ON p.id_marca = m.id_marca
      LEFT JOIN categorias c ON p.id_categoria = c.id_categoria
      WHERE (l.activo = 1 OR l.cantidad_actual > 0) 
      ORDER BY l.activo DESC, l.fecha_caducidad ASC, l.fecha_creacion DESC
    `);
    
    const lotesMapeados = rows.map(lote => ({
      id_lote: lote.id_lote,
      id_producto: lote.id_producto,
      numero_lote: lote.numero_lote,
      fecha_caducidad: lote.fecha_caducidad,
      cantidad_inicial: lote.cantidad_inicial,
      cantidad_actual: lote.cantidad_actual,
      fecha_creacion: lote.fecha_creacion,
      activo: lote.activo,
      producto: {
        nombre: lote.nombre_producto,
        marca: lote.nombre_marca,
        categoria: lote.nombre_categoria,
        activo: Boolean(lote.producto_activo)
      }
    }));
    
    res.json(lotesMapeados);
  } catch (error) {
    console.error("Error al obtener lotes:", error);
    res.status(500).json({ message: "Error al obtener lotes" });
  }
};

// ============================================
// 🔍 OBTENER LOTE POR ID
// ============================================
export const getLoteById = async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        l.*,
        p.nombre as nombre_producto,
        m.nombre as nombre_marca,
        c.nombre as nombre_categoria
      FROM lote_producto l
      LEFT JOIN producto p ON l.id_producto = p.id_producto
      LEFT JOIN marcas m ON p.id_marca = m.id_marca
      LEFT JOIN categorias c ON p.id_categoria = c.id_categoria
      WHERE l.id_lote = ?`,
      [req.params.id]
    );
    
    if (rows.length === 0) {
      return res.status(404).json({ message: "Lote no encontrado" });
    }
    
    const lote = rows[0];
    const loteMapeado = {
      id_lote: lote.id_lote,
      id_producto: lote.id_producto,
      numero_lote: lote.numero_lote,
      fecha_caducidad: lote.fecha_caducidad,
      cantidad_inicial: lote.cantidad_inicial,
      cantidad_actual: lote.cantidad_actual,
      fecha_creacion: lote.fecha_creacion,
      activo: lote.activo,
      producto: {
        nombre: lote.nombre_producto,
        marca: lote.nombre_marca,
        categoria: lote.nombre_categoria
      }
    };
    
    res.json(loteMapeado);
  } catch (error) {
    console.error("Error al obtener lote:", error);
    res.status(500).json({ message: "Error al obtener lote" });
  }
};

// ============================================
// ➕ CREAR LOTE
// ============================================
export const createLote = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const { id_producto, numero_lote, fecha_caducidad, cantidad_inicial } = req.body;
    const id_usuario = req.user.id_usuario;

    const [productoRows] = await connection.query(
      "SELECT nombre FROM producto WHERE id_producto = ? AND activo = 1",
      [id_producto]
    );
    
    if (productoRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Producto no encontrado o inactivo" });
    }

    let numeroLoteFinal = numero_lote;
    if (!numero_lote || numero_lote.trim() === "") {
      const nombre = productoRows[0].nombre;
      let prefijo = "LOTE";
      if (nombre.includes("Bella")) prefijo = "BL";
      else if (nombre.includes("Viña")) prefijo = "VL";
      else if (nombre.includes("Paquete")) prefijo = "PK";

      numeroLoteFinal = await generarNumeroLoteUnico(connection, prefijo, id_producto);
    }

    const [result] = await connection.query(
      `INSERT INTO lote_producto 
        (id_producto, numero_lote, fecha_caducidad, cantidad_inicial, cantidad_actual) 
       VALUES (?, ?, ?, ?, ?)`,
      [id_producto, numeroLoteFinal, fecha_caducidad, cantidad_inicial, cantidad_inicial]
    );

    await connection.commit();

    res.status(201).json({
      id_lote: result.insertId,
      numero_lote: numeroLoteFinal,
      message: "Lote creado correctamente"
    });

  } catch (error) {
    await connection.rollback();
    console.error("❌ ERROR al crear lote:", error);
    res.status(500).json({ message: "Error al crear lote", error: error.message });
  } finally {
    connection.release();
  }
};

// ============================================
// ✏️ ACTUALIZAR LOTE
// ============================================
export const updateLote = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const { id_producto, numero_lote, fecha_caducidad, cantidad_actual, activo } = req.body;
    const id_lote = req.params.id;

    const [loteRows] = await connection.query(
      "SELECT * FROM lote_producto WHERE id_lote = ?",
      [id_lote]
    );
    
    if (loteRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Lote no encontrado" });
    }

    const loteActual = loteRows[0];
    const estadoAnterior = loteActual.activo;

    // CONSTRUIR QUERY DINÁMICA
    const updates = [];
    const values = [];

    if (id_producto !== undefined) { updates.push("id_producto = ?"); values.push(id_producto); }
    if (numero_lote !== undefined && numero_lote !== null) { updates.push("numero_lote = ?"); values.push(numero_lote); }
    if (fecha_caducidad !== undefined && fecha_caducidad !== null) { updates.push("fecha_caducidad = ?"); values.push(fecha_caducidad); }
    if (cantidad_actual !== undefined && cantidad_actual !== null) { updates.push("cantidad_actual = ?"); values.push(cantidad_actual); }
    if (activo !== undefined && activo !== null) { updates.push("activo = ?"); values.push(activo); }

    if (updates.length === 0) {
      await connection.rollback();
      return res.status(400).json({ message: "No se enviaron campos para actualizar" });
    }

    values.push(id_lote);
    const query = `UPDATE lote_producto SET ${updates.join(", ")} WHERE id_lote = ?`;
    await connection.query(query, values);

    const [loteUpdated] = await connection.query("SELECT * FROM lote_producto WHERE id_lote = ?", [id_lote]);
    const lote = loteUpdated[0];
    const id_usuario = req.user.id_usuario;

    // 🔴 CASO 1: DESACTIVACIÓN (1 -> 0)
    if (estadoAnterior === 1 && activo === 0 && lote.cantidad_actual > 0) {
      await connection.query(
        `INSERT INTO movimiento_stock (id_producto, tipo_movimiento, cantidad, descripcion, id_usuario, id_lote) 
         VALUES (?, 'egreso', ?, ?, ?, ?)`,
        [lote.id_producto, lote.cantidad_actual, `Desactivación de lote ${lote.numero_lote} - Stock removido`, id_usuario, id_lote]
      );
      await connection.query("UPDATE producto SET stock = stock - ? WHERE id_producto = ?", [lote.cantidad_actual, lote.id_producto]);
    }

    // 🟢 CASO 2: REACTIVACIÓN (0 -> 1)
    if (estadoAnterior === 0 && activo === 1 && lote.cantidad_actual > 0) {
      await connection.query(
        `INSERT INTO movimiento_stock (id_producto, tipo_movimiento, cantidad, descripcion, id_usuario, id_lote) 
         VALUES (?, 'ingreso', ?, ?, ?, ?)`,
        [lote.id_producto, lote.cantidad_actual, `Reactivación de lote ${lote.numero_lote} - Stock restaurado`, id_usuario, id_lote]
      );
      await connection.query("UPDATE producto SET stock = stock + ? WHERE id_producto = ?", [lote.cantidad_actual, lote.id_producto]);
    }

    // ⚖️ CASO 3: AJUSTE DE CANTIDAD (Solo si el lote está activo)
    if (cantidad_actual !== undefined && cantidad_actual !== null && cantidad_actual !== loteActual.cantidad_actual && lote.activo === 1) {
      const diferencia = cantidad_actual - loteActual.cantidad_actual;
      if (diferencia !== 0) {
        await connection.query(
          `INSERT INTO movimiento_stock (id_producto, tipo_movimiento, cantidad, descripcion, id_usuario, id_lote) 
           VALUES (?, 'ajuste', ?, ?, ?, ?)`,
          [loteActual.id_producto, Math.abs(diferencia), `Ajuste en lote ${loteActual.numero_lote} (${diferencia > 0 ? '+' : ''}${diferencia})`, id_usuario, id_lote]
        );
        await connection.query("UPDATE producto SET stock = stock + ? WHERE id_producto = ?", [diferencia, loteActual.id_producto]);
      }
    }

    await connection.commit();
    res.json({ message: "Lote actualizado correctamente", lote: lote });
  } catch (error) {
    await connection.rollback();
    console.error("Error al actualizar lote:", error);
    res.status(500).json({ message: "Error al actualizar lote", error: error.message });
  } finally {
    connection.release();
  }
};

// ============================================
// 🗑️ "ELIMINAR" LOTE (Soft Delete / Archivar)
// ============================================
export const deleteLote = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const id_lote = req.params.id;

    const [loteRows] = await connection.query("SELECT * FROM lote_producto WHERE id_lote = ?", [id_lote]);
    
    if (loteRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Lote no encontrado" });
    }

    const lote = loteRows[0];

    if (lote.activo === 1) {
      await connection.rollback();
      return res.status(400).json({ message: "No se puede archivar un lote activo. Primero debe desactivarlo." });
    }

    if (lote.cantidad_actual > 0) {
      await connection.rollback();
      return res.status(400).json({ message: `No se puede archivar un lote con stock (${lote.cantidad_actual} unidades). Primero debe vaciar el stock.` });
    }

    // ✅ SOFT DELETE: En lugar de borrar, nos aseguramos de que esté inactivo y con stock 0.
    // De esta forma, el getLotes ya no lo traerá y el usuario sentirá que se borró.
    await connection.query(
      "UPDATE lote_producto SET activo = 0, cantidad_actual = 0 WHERE id_lote = ?",
      [id_lote]
    );

    await connection.commit();
    res.json({ message: "Lote archivado y ocultado correctamente del inventario" });
  } catch (error) {
    await connection.rollback();
    console.error("Error al archivar lote:", error);
    res.status(500).json({ message: "Error al archivar lote", error: error.message });
  } finally {
    connection.release();
  }
};

// ============================================
// 🔄 REACTIVAR LOTE
// ============================================
// src/controllers/lote.controller.js

export const reactivarLote = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const id_lote = req.params.id;
    const id_usuario = req.user.id_usuario;

    // 1. Buscar el lote inactivo
    const [loteRows] = await connection.query(
      "SELECT * FROM lote_producto WHERE id_lote = ? AND activo = 0", 
      [id_lote]
    );
    
    if (loteRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Lote no encontrado o ya está activo" });
    }

    const lote = loteRows[0];

    // 2. Registrar el movimiento de ingreso (historial)
    if (lote.cantidad_actual > 0) {
      await connection.query(
        `INSERT INTO movimiento_stock (id_producto, tipo_movimiento, cantidad, descripcion, id_usuario, id_lote) 
         VALUES (?, 'ingreso', ?, ?, ?, ?)`,
        [lote.id_producto, lote.cantidad_actual, `Reactivación de lote ${lote.numero_lote}`, id_usuario, id_lote]
      );
    }

    // 3. Activar el lote
    await connection.query("UPDATE lote_producto SET activo = 1 WHERE id_lote = ?", [id_lote]);

    // ============================================
    // ✅ SOLUCIÓN PROFESIONAL: Recalcular stock del producto
    // ============================================
    // En lugar de hacer "stock = stock + cantidad", recalculamos el stock
    // basándonos en la suma real de todos sus lotes activos.
    
    const [lotesActivos] = await connection.query(`
      SELECT COALESCE(SUM(cantidad_actual), 0) as stock_real
      FROM lote_producto 
      WHERE id_producto = ? AND activo = 1
    `, [lote.id_producto]);

    const stockReal = Number(lotesActivos[0]?.stock_real) || 0;

    // Actualizamos el stock del producto al valor real calculado
    await connection.query(
      "UPDATE producto SET stock = ? WHERE id_producto = ?",
      [stockReal, lote.id_producto]
    );

    // ============================================

    await connection.commit();
    
    const [loteActualizado] = await connection.query("SELECT * FROM lote_producto WHERE id_lote = ?", [id_lote]);
    
    res.json({ 
      message: "Lote reactivado correctamente y stock sincronizado", 
      lote: loteActualizado[0],
      nuevo_stock_producto: stockReal // Devolvemos el stock calculado para verificación
    });
  } catch (error) {
    await connection.rollback();
    console.error("Error al reactivar lote:", error);
    res.status(500).json({ message: "Error al reactivar lote", error: error.message });
  } finally {
    connection.release();
  }
};

// ============================================
// 🗑️ VACIAR STOCK DEL LOTE
// ============================================
export const vaciarStockLote = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const id_lote = req.params.id;
    const id_usuario = req.user.id_usuario;

    const [loteRows] = await connection.query("SELECT * FROM lote_producto WHERE id_lote = ?", [id_lote]);
    
    if (loteRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Lote no encontrado" });
    }

    const lote = loteRows[0];
    
    if (lote.cantidad_actual === 0) {
      await connection.rollback();
      return res.status(400).json({ message: "El lote ya no tiene stock" });
    }

    await connection.query(
      `INSERT INTO movimiento_stock (id_producto, tipo_movimiento, cantidad, descripcion, id_usuario, id_lote) 
       VALUES (?, 'egreso', ?, ?, ?, ?)`,
      [lote.id_producto, lote.cantidad_actual, `Vaciar stock de lote ${lote.numero_lote}`, id_usuario, id_lote]
    );

    await connection.query("UPDATE producto SET stock = stock - ? WHERE id_producto = ?", [lote.cantidad_actual, lote.id_producto]);
    await connection.query("UPDATE lote_producto SET cantidad_actual = 0 WHERE id_lote = ?", [id_lote]);

    await connection.commit();
    res.json({ message: "Stock del lote vaciado correctamente", cantidad_eliminada: lote.cantidad_actual });
  } catch (error) {
    await connection.rollback();
    console.error("Error al vaciar stock del lote:", error);
    res.status(500).json({ message: "Error al vaciar stock del lote", error: error.message });
  } finally {
    connection.release();
  }
};

// ============================================
// 🔄 DESACTIVAR LOTES AGOTADOS AUTOMÁTICAMENTE
// ============================================
export const desactivarLotesAgotados = async (req, res) => {
  const connection = await db.getConnection();
  try {
    const [result] = await connection.query(`UPDATE lote_producto SET activo = 0 WHERE cantidad_actual = 0 AND activo = 1`);
    res.json({ message: `Se desactivaron ${result.affectedRows} lotes agotados` });
  } catch (error) {
    console.error("Error al desactivar lotes agotados:", error);
    res.status(500).json({ message: "Error al desactivar lotes agotados" });
  } finally {
    connection.release();
  }
};